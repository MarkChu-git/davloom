// Scratch: the owner's user row is written, then the credential row fails (a transient D1 error
// is simulated by a trigger that aborts the first INSERT into `account`). What state is left?
import { Database } from "bun:sqlite";
import {
  createBunSqliteDatabase,
  migrateBunSqliteDatabase,
} from "/home/user/davloom/packages/database/src/bun-sqlite";
import { createAuth } from "/home/user/davloom/packages/auth/src/auth";
import { createIdentity } from "/home/user/davloom/packages/auth/src/identity";

const sqlite = new Database(":memory:");
const db = createBunSqliteDatabase(sqlite);
migrateBunSqliteDatabase(db);
const auth = createAuth({
  database: db,
  secret: "a-test-secret-that-is-at-least-32-characters",
  baseURL: "http://localhost",
  checkLeakedPasswords: false,
  rateLimit: false,
});
const identity = createIdentity(auth);

// the fault: the FIRST insert into account fails, later ones would succeed
sqlite.run(`CREATE TABLE fault_once (x)`);
sqlite.run(`CREATE TRIGGER account_fault BEFORE INSERT ON account WHEN NOT EXISTS (SELECT 1 FROM fault_once)
            BEGIN INSERT INTO fault_once VALUES (1); SELECT RAISE(ABORT, 'simulated D1 error'); END`);

const body = {
  username: "owner",
  name: "Owner",
  email: null,
  password: "a long password nobody has used",
};
const first = await identity.registerOwner(body);
console.log("1st registration answer:", JSON.stringify(first));
const count = (t: string) => sqlite.query(`SELECT count(*) AS n FROM ${t}`).get() as { n: number };
console.log("user rows:", count("user").n, " account rows:", count("account").n);
const second = await identity.registerOwner(body); // the owner simply retries
console.log("retry answer:", JSON.stringify(second));
console.log("user rows:", count("user").n, " account rows:", count("account").n);
const signIn = await auth.handler(
  new Request("http://localhost/api/auth/sign-in/username", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost" },
    body: JSON.stringify({ username: "owner", password: body.password }),
  }),
);
console.log("sign-in status:", signIn.status);

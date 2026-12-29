import { describe, expect, it } from "vitest";
import { parameterExample, type Place } from "./parameters";

const LIST = ["a b", "c&d"];
const OBJECT = { x: 1, "y z": "é" };

// The forms of "Style Values" in the OpenAPI specification, percent-encoded.
describe("parameterExample", () => {
  it.each<[Place, object, unknown, string | undefined]>([
    ["query", {}, "a b", "n=a%20b"],
    ["query", {}, 3, "n=3"],
    ["query", {}, false, "n=false"],
    ["query", {}, "", "n="],
    ["query", {}, null, undefined],
    ["query", {}, undefined, undefined],
    ["query", {}, "\ud800", "n=%EF%BF%BD"],
    ["query", {}, LIST, "n=a%20b&n=c%26d"],
    ["query", {}, [], ""],
    ["query", {}, [null, { a: 1 }], "n=&n=%7B%22a%22%3A1%7D"],
    ["query", {}, OBJECT, "x=1&y%20z=%C3%A9"],
    ["query", { explode: false }, LIST, "n=a%20b,c%26d"],
    ["query", { explode: false }, OBJECT, "n=x,1,y%20z,%C3%A9"],
    ["query", { style: "spaceDelimited" }, [1, 2], "n=1%202"],
    ["query", { style: "pipeDelimited" }, [1, 2], "n=1%7C2"],
    ["query", { style: "pipeDelimited", explode: true }, [1, 2], "n=1&n=2"],
    [
      "query",
      { style: "deepObject" },
      { x: 1, y: { z: [2, 3] } },
      "n%5Bx%5D=1&n%5By%5D%5Bz%5D=2&n%5By%5D%5Bz%5D=3",
    ],
    ["query", { content: { "application/json": {} } }, { x: 1 }, "n=%7B%22x%22%3A1%7D"],
    ["query", { content: { "application/json": {} } }, "abc", "n=%22abc%22"],
    ["query", { content: { "text/plain": {} } }, "abc", "n=abc"],
    ["header", { content: { "application/json": {} } }, "abc", '"abc"'],
    ["path", {}, "a/b", "a%2Fb"],
    ["path", {}, [1, 2], "1,2"],
    ["path", {}, OBJECT, "x,1,y%20z,%C3%A9"],
    ["path", { explode: true }, OBJECT, "x=1,y%20z=%C3%A9"],
    ["path", { style: "label" }, 5, ".5"],
    ["path", { style: "label" }, [1, 2], ".1,2"],
    ["path", { style: "label", explode: true }, [1, 2], ".1.2"],
    ["path", { style: "label", explode: true }, { x: 1, y: 2 }, ".x=1.y=2"],
    ["path", { style: "matrix" }, 5, ";n=5"],
    ["path", { style: "matrix" }, [1, 2], ";n=1,2"],
    ["path", { style: "matrix", explode: true }, [1, 2], ";n=1;n=2"],
    ["path", { style: "matrix", explode: true }, { x: 1, y: 2 }, ";x=1;y=2"],
    ["header", {}, LIST, "a b,c&d"],
    ["header", {}, { x: 1 }, "x,1"],
    ["cookie", {}, "a;b", "n=a%3Bb"],
    ["cookie", {}, [1, 2], "n=1; n=2"],
    ["cookie", { explode: false }, [1, 2], "n=1,2"],
  ])("in a %s, %j writes %j as %j", (place, how, value, text) => {
    expect(parameterExample({ name: "n", ...how }, place, value)).toBe(text);
  });
});

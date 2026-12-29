import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DocsEngineProvider } from "../i18n/context";
import { createRequests, readOpenApi, type Operation, type ReferenceHost } from "../openapi";
import { PETSTORE } from "../openapi/petstore.testing";
import { DocsOperation, type DocsOperationProps } from "./DocsOperation";
import { DocsOperationList } from "./DocsOperationList";
import { FieldList } from "./FieldList";
import { operationSidebarEntries } from "./sidebar";

// The pages of a reference for a document of no real service, with a host that gives no more than
// it must: no site, no router and none of its words.

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const reference = readOpenApi(PETSTORE);
const host: ReferenceHost = {
  reference,
  requests: createRequests(reference),
  hrefOf: ({ slug }) => `/api/${slug}`,
};
const operation = (id: string, from = reference): Operation => {
  const found = from.operations.find((candidate) => candidate.id === id);
  if (found === undefined) throw new Error(`No operation ${id}`);
  return found;
};
const textOf = ({ id }: Operation) => ({ title: `T ${id}`, summary: `S ${id}` });
const show = (id: string, props: Partial<DocsOperationProps> = {}, locale = "en") =>
  render(
    <DocsEngineProvider locale={locale}>
      <DocsOperation
        host={host}
        operation={operation(id, props.host?.reference)}
        pageUrl="https://pets.example/api/x"
        {...props}
      />
    </DocsEngineProvider>,
  );
const headings = () => screen.getAllByRole("heading").map(({ textContent }) => textContent);
const text = () => document.body.textContent;

const body = (name: string) => ({
  content: { "application/json": { schema: { properties: { [name]: { type: "string" } } } } },
});

describe("the page of an operation", () => {
  it("shows every part the operation has under a heading of its own", () => {
    show("getPet");
    expect(headings()).toEqual([
      "One pet",
      "Path parameters",
      "Header parameters",
      "Responses",
      "Body of a refusal",
    ]);
    expect(document.querySelector("#path-petId")?.textContent).toContain("The pet's number.");
    expect(document.getElementById("header-X~00002dTrace")?.textContent).toContain("required");
    expect(document.querySelector("#response-200-kind")?.textContent).toContain("One of:catdog");
    // The summary is the title here, and is not said again under it.
    expect(screen.getAllByText("One pet")).toHaveLength(1);
  });

  it("shows the parameters of the query and of the cookies", () => {
    const made = readOpenApi({
      paths: {
        "/x": {
          get: {
            operationId: "x",
            parameters: [
              { name: "q", in: "query", schema: { type: "string" } },
              { name: "theme", in: "cookie", schema: { type: "string" } },
            ],
          },
        },
      },
    });
    show("x", { host: { ...host, reference: made, requests: createRequests(made) } });
    expect(headings()).toEqual(["x", "Query parameters", "Cookie parameters", "Responses"]);
    expect(document.querySelector("#cookie-theme")).not.toBeNull();
  });

  it("says by itself what to send and which variables the examples read", () => {
    show("getPet");
    expect(text()).toContain("Send your access token in the header Authorization");
    expect(text()).toContain("The examples read TOKEN from environment variables");
    cleanup();
    show("health");
    expect(text()).toContain("No key or sign-in needed.");
    expect(text()).not.toContain("environment variables");
  });

  it("says what the host does in its place", () => {
    show("getPet", { access: "Ask us.", requestNote: "Set it.", responsesNote: "See the codes." });
    expect(text()).toContain("Ask us.");
    expect(text()).toContain("Set it.");
    expect(text()).toContain("See the codes.");
    expect(text()).not.toContain("access token");
    expect(text()).not.toContain("environment variables");
    cleanup();
    show("getPet", { host: { ...host, accessOf: ({ id }) => `Knock for \`${id}\`.` } });
    expect(text()).toContain("Knock for getPet.");
  });

  it("does not call an operation open where the document says nothing of it", () => {
    const paths = { "/x": { get: { operationId: "x", description: "# Long\n\nWords." } } };
    const made = readOpenApi({ paths });
    show("x", { host: { ...host, reference: made, requests: createRequests(made) } });
    expect(text()).not.toContain("sign-in");
    // The headings of a description come under the title of the page.
    expect(
      screen.getAllByRole("heading", { level: 1 }).map(({ textContent }) => textContent),
    ).toEqual(["x"]);
    expect(screen.getByRole("heading", { level: 2, name: "Long" })).toBeDefined();
  });

  it.each(["> # Rights", "- # Rights", "1. > # Rights"])(
    "puts a heading in a quote or a list under the title: %s",
    (description) => {
      const made = readOpenApi({ paths: { "/x": { get: { operationId: "x", description } } } });
      show("x", { host: { ...host, reference: made, requests: createRequests(made) } });
      expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
      expect(screen.getByRole("heading", { level: 2, name: "Rights" })).toBeDefined();
    },
  );

  it.each([
    ["# \n\n## Rights", 3],
    ["# \r\n\r\n## Rights", 3],
    ["-     # code\n\n## Rights", 2],
    ["-     - # Title\n\n## Rights", 3],
    ["-     > # quoted code\n\n## Rights", 2],
    ["## Rights", 2],
  ])("draws no second title for %j", (description, level) => {
    const made = readOpenApi({ paths: { "/x": { get: { operationId: "x", description } } } });
    show("x", { host: { ...host, reference: made, requests: createRequests(made) } });
    expect(document.querySelectorAll("h1")).toHaveLength(1);
    expect(screen.getByRole("heading", { level, name: "Rights" })).toBeDefined();
  });

  it("tells operations of the same id apart", () => {
    const made = readOpenApi({
      paths: { "/x": { get: {} }, "/y": { post: { operationId: "get/x" } } },
    });
    const entries = operationSidebarEntries(
      { ...host, reference: made },
      made.operations[1],
    ).flatMap(({ items }) => items.map((item) => "isCurrent" in item && item.isCurrent));
    expect(entries).toEqual([false, true]);
  });

  it("keeps the level of a description's headings that are under the title already", () => {
    const description = "Words.\n\n```sh\n# a comment\n```\n\n## Rights\n\n### More";
    const paths = { "/x": { get: { operationId: "x", description } } };
    const made = readOpenApi({ paths });
    show("x", { host: { ...host, reference: made, requests: createRequests(made) } });
    expect(screen.getByRole("heading", { level: 2, name: "Rights" })).toBeDefined();
    expect(screen.getByRole("heading", { level: 3, name: "More" })).toBeDefined();
  });

  it("shows each body of a refusal under the statuses that have it", () => {
    const responses = {
      "200": body("done"),
      "403": body("basic"),
      "404": body("basic"),
      "422": body("invalid"),
    };
    const made = readOpenApi({ paths: { "/x": { get: { operationId: "x", responses } } } });
    show("x", { host: { ...host, reference: made, requests: createRequests(made) } });
    expect(headings()).toEqual([
      "x",
      "Responses",
      "Body of a refusal (403 and 404)",
      "Body of a refusal (422)",
    ]);
    for (const id of ["response-200-done", "refusal-basic", "refusals-422-invalid"]) {
      expect(document.getElementById(id), id).not.toBeNull();
    }
  });

  it("warns of a deprecated operation, and of no other", () => {
    show("savePet");
    expect(text()).toContain("Deprecated: this operation may be removed");
    cleanup();
    show("getPet");
    expect(text()).not.toContain("Deprecated");
  });

  it("names the type of a body that is not JSON, with no example of the request", () => {
    show("addPhoto");
    expect(text()).toContain("Body of type multipart/form-data");
    expect(screen.queryByRole("tab")).toBeNull();
  });

  it("draws the document's long description as Markdown", () => {
    const made = readOpenApi({
      paths: { "/x": { get: { operationId: "x", description: "Some *words*.\n\n- one\n- two" } } },
    });
    show("x", { host: { ...host, reference: made, requests: createRequests(made) } });
    expect(within(screen.getByRole("list")).getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByText("words").tagName).toBe("EM");
  });

  it("copies the TypeScript of a body and of an answer", async () => {
    const writeText = vi.fn<(code: string) => Promise<void>>(() => Promise.resolve());
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    show("placeOrder");
    fireEvent.click(screen.getByRole("button", { name: /request body's TypeScript/ }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "TypeScript type copied" })).toBeDefined(),
    );
    fireEvent.click(screen.getByRole("button", { name: /response's TypeScript/ }));
    expect(writeText.mock.calls.map(([code]) => code.split("\n")[0])).toEqual([
      "export interface Order {",
      "export interface Order {",
    ]);
  });

  it("leads to the operations before and after it, in the order of the groups", () => {
    show("placeOrder");
    const { previous, next } = reference.neighbours(operation("placeOrder"));
    expect(previous?.id).toBe("listOrders");
    expect(screen.getByRole("link", { name: "Previous: List the orders" })).toBeDefined();
    expect(screen.queryByRole("link", { name: /^Next/ }) !== null).toBe(next !== undefined);
  });

  it("speaks the language of the page, in the host's words where it has them", () => {
    show(
      "getPet",
      {
        host: {
          ...host,
          textOf: ({ id }) => ({ title: `标题 ${id}`, summary: "摘要" }),
          groupTitle: (title) => `组 ${title}`,
          describe: () => "说明",
        },
      },
      "zh-CN",
    );
    expect(headings()).toEqual([
      "标题 getPet",
      "路径参数",
      "请求头参数",
      "响应",
      "请求被拒绝时返回的内容",
    ]);
    expect(screen.getByText("组 Pets")).toBeDefined();
    expect(screen.getByText("摘要")).toBeDefined();
    expect(document.querySelector("#path-petId")?.textContent).toContain("说明");
    expect(text()).toContain("环境变量读取 TOKEN，");
  });
});

describe("the list of operations", () => {
  it("has every operation under its group, with a link to its page", () => {
    render(<DocsOperationList host={host} />);
    expect(headings()).toEqual(reference.groups.map(({ title }) => title));
    for (const { slug, path } of reference.operations) {
      const link = document.querySelector(`a[href="/api/${slug}"]`);
      expect(link?.closest("li")?.textContent).toContain(path);
    }
  });

  it("uses the host's words, and shows a summary that is not the title", () => {
    render(<DocsOperationList host={{ ...host, textOf, groupTitle: (title) => `G ${title}` }} />);
    expect(headings()[0]).toBe(`G ${reference.groups[0]?.title}`);
    expect(screen.getByText("S getPet")).toBeDefined();
  });
});

describe("the entries of the sidebar", () => {
  it("are the operations by group, the current one marked", () => {
    const entries = operationSidebarEntries(host, operation("getPet"));
    expect(entries.map(({ title }) => title)).toEqual(reference.groups.map(({ title }) => title));
    const items = entries.flatMap((entry) => entry.items);
    expect(items).toHaveLength(reference.operations.length);
    expect(
      items.flatMap((item) => ("href" in item && item.isCurrent === true ? [item.href] : [])),
    ).toEqual([`/api/${operation("getPet").slug}`]);
  });

  it("have the host's words, and no current one on another page", () => {
    const entries = operationSidebarEntries({ ...host, textOf, groupTitle: () => "G" }, undefined);
    expect(entries[0]).toMatchObject({ title: "G" });
    expect(entries.flatMap((entry) => entry.items)).toContainEqual(
      expect.objectContaining({ label: "T getPet", isCurrent: false }),
    );
  });
});

describe("a list of fields", () => {
  it("has no ids and no links to its rows without a prefix", () => {
    render(<FieldList fields={operation("getPet").pathParameters} />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(document.querySelector("body [id]")).toBeNull();
    expect(text()).toContain("petId");
  });
});

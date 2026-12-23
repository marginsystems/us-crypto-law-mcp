import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { describe, it } from "node:test";
import { forwardRpcMessage, normalizeMcpUrl, protocolHeaders, resolveConfig, runStdioBridge } from "../src/bridge.mjs";
import { SERVER } from "../src/server.mjs";

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const modern = (method, params = {}) => ({
  jsonrpc: "2.0",
  id: 1,
  method,
  params: { ...params, _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientCapabilities": {} } },
});

describe("the address", () => {
  it("is the hosted server unless another one is given", () => {
    assert.equal(resolveConfig({ env: {} }).url, SERVER.url);
    assert.equal(resolveConfig({ env: { [SERVER.urlVariable]: "  " } }).url, SERVER.url);
    assert.equal(resolveConfig({ env: { [SERVER.urlVariable]: "http://localhost:8787" } }).url, "http://localhost:8787/mcp");
    assert.equal(resolveConfig({ argv: ["--url=https://a.test"], env: { [SERVER.urlVariable]: "https://b.test" } }).url, "https://a.test/mcp");
    assert.equal(resolveConfig({ argv: ["--url", "https://a.test/other/"], env: {} }).url, "https://a.test/other");
    assert.throws(() => resolveConfig({ argv: ["--port=1"], env: {} }), /Unknown option/);
  });

  it("has to be a web address", () => {
    assert.equal(normalizeMcpUrl(`${SERVER.url}/`), SERVER.url);
    assert.throws(() => normalizeMcpUrl("ftp://a.test"), /Unsupported URL protocol/);
    assert.throws(() => normalizeMcpUrl("not an address"), /Invalid URL/);
  });

  it("holds no user name or password", () => {
    for (const secret of ["https://someone:token@a.test/mcp", "https://token@a.test/mcp"]) {
      assert.throws(() => normalizeMcpUrl(secret), { message: "The URL must not contain a user name or a password." });
    }
  });
});

describe("the protocol headers", () => {
  it("repeat what a request of version 2026-07-28 says about itself", () => {
    assert.deepEqual(protocolHeaders(modern("tools/list"), "2025-06-18"), { "MCP-Protocol-Version": "2026-07-28", "Mcp-Method": "tools/list" });
    assert.deepEqual(protocolHeaders(modern("tools/call", { name: "a_tool" })), {
      "MCP-Protocol-Version": "2026-07-28",
      "Mcp-Method": "tools/call",
      "Mcp-Name": "a_tool",
    });
  });

  it("encode a name that a header cannot carry", () => {
    const nameHeader = (name) => protocolHeaders(modern("tools/call", { name }))["Mcp-Name"];
    assert.equal(nameHeader("Hello, 世界"), "=?base64?SGVsbG8sIOS4lueVjA==?=");
    assert.equal(nameHeader(" padded "), "=?base64?IHBhZGRlZCA=?=");
    assert.equal(nameHeader("=?base64?literal?="), "=?base64?PT9iYXNlNjQ/bGl0ZXJhbD89?=");
  });

  it("carry the version agreed on with initialize for older clients", () => {
    assert.deepEqual(protocolHeaders({ jsonrpc: "2.0", id: 1, method: "initialize" }), {});
    assert.deepEqual(protocolHeaders({ jsonrpc: "2.0", id: 2, method: "tools/list" }, "2025-06-18"), { "MCP-Protocol-Version": "2025-06-18" });
  });
});

describe("one message", () => {
  const send = (message, reply) => forwardRpcMessage(message, { url: SERVER.url, fetchImpl: async () => reply() });
  const ping = { jsonrpc: "2.0", id: 7, method: "ping" };

  it("gets its answer, also as a stream", async () => {
    assert.deepEqual(await send(ping, () => json({ jsonrpc: "2.0", id: 7, result: {} })), { jsonrpc: "2.0", id: 7, result: {} });
    const events = [": hello", 'event: message\r\ndata: {"jsonrpc":"2.0","method":"notifications/progress"}', "data: still working", 'data: {"jsonrpc":"2.0","id":7,"result":{}}'];
    const stream = events.map((event) => `${event}\r\n\r\n`).join("");
    const streamed = await send(ping, () => new Response(stream, { headers: { "Content-Type": "Text/Event-Stream" } }));
    assert.deepEqual(streamed, { jsonrpc: "2.0", id: 7, result: {} });
  });

  it("keeps its id when the server answers without one", async () => {
    const tooLarge = { jsonrpc: "2.0", error: { code: -32600, message: "The request is larger than 1 MB" } };
    assert.deepEqual(await send(ping, () => json(tooLarge, 413)), { ...tooLarge, id: 7 });
  });

  it("becomes an error when the server cannot be reached or sends a web page", async () => {
    const down = await send(ping, () => {
      throw new TypeError("fetch failed", { cause: new Error("getaddrinfo ENOTFOUND") });
    });
    assert.deepEqual([down.id, down.error.code], [7, -32603]);
    assert.match(down.error.message, /ENOTFOUND/);
    const page = await send(ping, () => new Response("<html></html>", { status: 502 }));
    assert.match(page.error.message, /HTTP 502/);
    assert.match((await send(ping, () => json(null))).error.message, /no JSON-RPC message/);
    assert.match((await send(ping, () => json({ error: "blocked" }, 403))).error.message, /HTTP 403 and no JSON-RPC message/);
    assert.match((await send(ping, () => json({ jsonrpc: "2.0", id: 9, result: {} }))).error.message, /no JSON-RPC message for this request/);
  });

  it("becomes an error that leaves out what follows the path of the address", async () => {
    const url = normalizeMcpUrl("https://a.test/mcp?key=token");
    const down = await forwardRpcMessage(ping, { url, fetchImpl: async () => Promise.reject(new Error("no route")) });
    assert.equal(down.error.message, "Could not reach https://a.test/mcp: no route");
    const refused = await forwardRpcMessage(ping, { url, fetchImpl: async () => new Response("no", { status: 401 }) });
    assert.match(refused.error.message, /^https:\/\/a\.test\/mcp answered with HTTP 401/);
  });

  it("becomes an error when the server stalls", async (context) => {
    context.mock.method(AbortSignal, "timeout", () => AbortSignal.abort(new DOMException("The operation timed out", "TimeoutError")));
    const fetchImpl = async (url, { signal }) => signal.throwIfAborted();
    const stalled = await forwardRpcMessage(ping, { url: SERVER.url, fetchImpl });
    assert.deepEqual([stalled.id, stalled.error.code], [7, -32603]);
    assert.match(stalled.error.message, /timed out/);
  });

  it("becomes an error when the server accepts it without answering", async () => {
    const accepted = await send(ping, () => new Response(null, { status: 202 }));
    assert.deepEqual([accepted.id, accepted.error.code], [7, -32603]);
    assert.match(accepted.error.message, /HTTP 202/);
    const emptyStream = await send(ping, () => new Response("", { headers: { "Content-Type": "text/event-stream" } }));
    assert.deepEqual([emptyStream.id, emptyStream.error.code], [7, -32603]);
  });

  it("gets no answer when it is a notification", async () => {
    const note = { jsonrpc: "2.0", method: "notifications/initialized" };
    assert.equal(await send(note, () => new Response(null, { status: 202 })), null);
    assert.equal(await send(note, () => json({ jsonrpc: "2.0", error: { code: -32600, message: "no" } }, 400)), null);
    assert.equal(
      await send(note, () => {
        throw new Error("offline");
      }),
      null,
    );
  });
});

describe("the bridge", () => {
  const agent = `${SERVER.packageName}/${SERVER.version}`;
  const note = { jsonrpc: "2.0", method: "notifications/initialized" };
  const serve = ({ id, method }) => {
    if (id === undefined) return new Response(null, { status: 202 });
    return json({ jsonrpc: "2.0", id, result: method === "initialize" ? { protocolVersion: "2025-06-18" } : { ok: true } });
  };

  async function run(lines, reply = serve) {
    const seen = [];
    const fetchImpl = async (url, { headers, body }) => {
      const message = JSON.parse(body);
      seen.push([url, message.method, headers["MCP-Protocol-Version"], headers["User-Agent"]]);
      return reply(message);
    };
    const input = new PassThrough();
    const output = new PassThrough({ encoding: "utf8" });
    const done = runStdioBridge({ input, output, url: SERVER.url, fetchImpl });
    input.end(lines.map((line) => (typeof line === "string" ? line : JSON.stringify(line))).join("\n"));
    await done;
    output.end();
    const written = (await output.toArray()).join("").split("\n").filter(Boolean);
    return { seen, answers: written.map((line) => JSON.parse(line)) };
  }

  const hello = { jsonrpc: "2.0", id: 1, method: "initialize" };

  it("passes a whole session on, also when it is sent in one go", async () => {
    const { seen, answers } = await run([hello, "", note, { jsonrpc: "2.0", id: 2, method: "tools/list" }]);
    assert.deepEqual(seen, [
      [SERVER.url, "initialize", undefined, agent],
      [SERVER.url, "notifications/initialized", "2025-06-18", agent],
      [SERVER.url, "tools/list", "2025-06-18", agent],
    ]);
    assert.deepEqual(answers, [
      { jsonrpc: "2.0", id: 1, result: { protocolVersion: "2025-06-18" } },
      { jsonrpc: "2.0", id: 2, result: { ok: true } },
    ]);
  });

  it("keeps the agreed version when initialize comes in a batch", async () => {
    const { seen } = await run([[hello, note], { jsonrpc: "2.0", id: 2, method: "tools/list" }]);
    assert.deepEqual(seen.map(([, method, version]) => [method, version]), [
      ["initialize", undefined],
      ["notifications/initialized", "2025-06-18"],
      ["tools/list", "2025-06-18"],
    ]);
  });

  it("answers a line that is no message", async () => {
    const { seen, answers } = await run(["not json", "42", "[]"]);
    assert.deepEqual(seen, []);
    assert.deepEqual(answers.map(({ id, error }) => [id, error.code]).sort(), [[null, -32600], [null, -32600], [null, -32700]]);
  });

  it("sends the messages of a batch one by one and answers them together", async () => {
    const list = { jsonrpc: "2.0", id: 2, method: "tools/list" };
    const reply = (message) => (message.id === 2 ? new Response("busy", { status: 503 }) : serve(message));
    const { seen, answers } = await run([[modern("ping"), note, list]], reply);
    assert.deepEqual(seen.map(([, method, version]) => [method, version]), [
      ["ping", "2026-07-28"],
      ["notifications/initialized", undefined],
      ["tools/list", undefined],
    ]);
    assert.equal(answers.length, 1);
    const [[pong, failed]] = answers;
    assert.deepEqual(pong, { jsonrpc: "2.0", id: 1, result: { ok: true } });
    assert.deepEqual([failed.id, failed.error.code], [2, -32603]);
  });

  it("writes nothing for a batch without a request", async () => {
    const { seen, answers } = await run([[note, note]]);
    assert.equal(seen.length, 2);
    assert.deepEqual(answers, []);
  });
});

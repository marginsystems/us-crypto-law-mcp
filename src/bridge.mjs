import { createInterface } from "node:readline";
import { SERVER } from "./server.mjs";

const USER_AGENT = `${SERVER.packageName}/${SERVER.version}`;
const TIME_LIMIT_MS = 60_000;
const VERSION_IN_BODY = "io.modelcontextprotocol/protocolVersion";
const NAME_IN_PARAMS = { "tools/call": "name", "prompts/get": "name", "resources/read": "uri" };

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const reasonOf = (error) => (error instanceof Error ? (error.cause?.message ?? error.message) : String(error));
const rpcError = (id, code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });
const isAnswer = (value) => isObject(value) && ("result" in value || isObject(value.error));

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export function normalizeMcpUrl(raw) {
  const url = new URL(raw.trim());
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error(`Unsupported URL protocol: ${url.protocol}`);
  if (url.username || url.password) throw new Error("The URL must not contain a user name or a password.");
  url.pathname = url.pathname.replace(/\/+$/, "") || "/mcp";
  return url.toString();
}

export function resolveConfig({ argv = [], env = process.env } = {}) {
  let flagUrl;
  let showHelp = false;
  let showVersion = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") showHelp = true;
    else if (arg === "-v" || arg === "--version") showVersion = true;
    else if (arg === "--url" && argv[i + 1]) flagUrl = argv[++i];
    else if (arg.startsWith("--url=")) flagUrl = arg.slice("--url=".length);
    else throw new Error(`Unknown option: ${arg}`);
  }
  if (showHelp || showVersion) return { url: SERVER.url, showHelp, showVersion };
  const custom = [flagUrl, env[SERVER.urlVariable]].find((value) => value?.trim());
  return { url: normalizeMcpUrl(custom ?? SERVER.url), showHelp, showVersion };
}

function encodeHeader(value) {
  const isPlain = /^[\x21-\x7e](?:[\x20-\x7e]*[\x21-\x7e])?$/.test(value);
  const looksEncoded = /^=\?base64\?.*\?=$/.test(value);
  return isPlain && !looksEncoded ? value : `=?base64?${Buffer.from(value, "utf8").toString("base64")}?=`;
}

export function protocolHeaders(message, agreedVersion) {
  const params = isObject(message.params) ? message.params : {};
  const claimed = params._meta?.[VERSION_IN_BODY];
  if (typeof claimed !== "string") return agreedVersion ? { "MCP-Protocol-Version": agreedVersion } : {};
  const headers = { "MCP-Protocol-Version": claimed };
  if (typeof message.method === "string") headers["Mcp-Method"] = message.method;
  const name = params[NAME_IN_PARAMS[message.method]];
  if (typeof name === "string") headers["Mcp-Name"] = encodeHeader(name);
  return headers;
}

function parseEventStream(text) {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n\n")
    .map((event) =>
      event
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice("data:".length).replace(/^ /, ""))
        .join("\n"),
    )
    .map(parseJson)
    .filter(isAnswer);
}

export async function forwardRpcMessage(message, { url, agreedVersion, fetchImpl = fetch }) {
  const { origin, pathname } = new URL(url);
  const address = `${origin}${pathname}`;
  const isRequest = Object.hasOwn(message, "id") && !("result" in message) && !("error" in message);
  const fail = (text) => (isRequest ? rpcError(message.id, -32603, text) : null);

  let response;
  let text;
  try {
    response = await fetchImpl(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "User-Agent": USER_AGENT,
        ...protocolHeaders(message, agreedVersion),
      },
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(TIME_LIMIT_MS),
    });
    text = await response.text();
  } catch (error) {
    return fail(`Could not reach ${address}: ${reasonOf(error)}`);
  }
  if (!isRequest) return null;

  const isStream = (response.headers.get("Content-Type") ?? "").toLowerCase().includes("text/event-stream");
  const answers = isStream ? parseEventStream(text) : [parseJson(text)].filter(isAnswer);
  const answer = answers.find(({ id }) => (id ?? message.id) === message.id);
  if (!answer) return fail(`${address} answered with HTTP ${response.status} and no JSON-RPC message for this request.`);
  return { ...answer, jsonrpc: "2.0", id: message.id };
}

export async function runStdioBridge({ input, output, url, fetchImpl = fetch }) {
  const pending = new Set();
  let agreedVersion;
  let handshake;
  const write = (answer) => output.write(`${JSON.stringify(answer)}\n`);
  const answerTo = async (message) => {
    if (!isObject(message)) return rpcError(null, -32600, "Invalid request: a JSON-RPC message is an object.");
    const answer = await forwardRpcMessage(message, { url, agreedVersion, fetchImpl });
    const version = answer?.result?.protocolVersion;
    if (message.method === "initialize" && typeof version === "string") agreedVersion = version;
    return answer;
  };
  const handle = async (message, earlierHandshake) => {
    await earlierHandshake;
    const isBatch = Array.isArray(message) && message.length > 0;
    const answers = [];
    for (const part of isBatch ? message : [message]) {
      const answer = await answerTo(part);
      if (answer) answers.push(answer);
    }
    if (answers.length > 0) write(isBatch ? answers : answers[0]);
  };

  for await (const line of createInterface({ input, crlfDelay: Number.POSITIVE_INFINITY })) {
    if (!line.trim()) continue;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      write(rpcError(null, -32700, "Parse error: this line is not JSON."));
      continue;
    }
    const task = handle(message, handshake).finally(() => pending.delete(task));
    if ([message].flat().some((part) => part?.method === "initialize")) handshake = task;
    pending.add(task);
  }
  await Promise.all(pending);
}

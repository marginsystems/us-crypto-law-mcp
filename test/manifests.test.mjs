import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { SERVER } from "../src/server.mjs";

const TOOLS = ["get_bill_status","search_crypto_bills","state_crypto_law","agency_actions"];
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const json = (path) => JSON.parse(read(path));

describe("the files that describe the server", () => {
  const pkg = json("package.json");
  const entry = json("server.json");
  const [npm] = entry.packages;
  const name = entry.name.split("/")[1];

  it("name the same package, version and server", () => {
    assert.equal(pkg.name, SERVER.packageName);
    assert.equal(npm.identifier, SERVER.packageName);
    assert.equal(pkg.mcpName, entry.name);
    assert.equal(entry.title, SERVER.title);
    const versions = [pkg, entry, npm, json("gemini-extension.json"), json(".claude-plugin/plugin.json"), json(".cursor-plugin/plugin.json")];
    assert.deepEqual(new Set(versions.map(({ version }) => version)), new Set([SERVER.version]));
  });

  it("point at the hosted server", () => {
    assert.equal(entry.remotes[0].url, SERVER.url);
    assert.equal(json("mcp.json").mcpServers[name].url, SERVER.url);
    assert.equal(json(".mcp.json").mcpServers[name].url, SERVER.url);
    assert.equal(json("gemini-extension.json").mcpServers[name].httpUrl, SERVER.url);
    assert.equal(npm.environmentVariables[0].name, SERVER.urlVariable);
  });

  it("fit the limits of the MCP Registry", () => {
    assert.match(entry.name, /^[a-zA-Z0-9.-]+\/[a-zA-Z0-9._-]+$/);
    assert.ok(entry.title.length <= 100);
    assert.ok(entry.description.length <= 100);
  });

  it("tell about every tool in the README", () => {
    const rows = [...read("README.md").matchAll(/^\| `([a-z_]+)` \|/gm)].map(([, tool]) => tool);
    assert.deepEqual(rows, TOOLS);
  });
});

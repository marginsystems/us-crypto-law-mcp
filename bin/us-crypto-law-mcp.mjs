#!/usr/bin/env node
import { resolveConfig, runStdioBridge } from "../src/bridge.mjs";
import { SERVER } from "../src/server.mjs";

const HELP = `${SERVER.packageName} ${SERVER.version}
Connects a local stdio MCP client to ${SERVER.title} (${SERVER.url})

Usage:
  npx -y ${SERVER.packageName} [--url <url>]

Environment:
  ${SERVER.urlVariable}   Another MCP address (default: ${SERVER.url})

Clients that support remote MCP servers can connect to ${SERVER.url} directly.
No account or API key is needed.
`;

try {
  const config = resolveConfig({ argv: process.argv.slice(2), env: process.env });
  if (config.showHelp) process.stdout.write(HELP);
  else if (config.showVersion) process.stdout.write(`${SERVER.version}\n`);
  else await runStdioBridge({ input: process.stdin, output: process.stdout, url: config.url });
} catch (error) {
  process.stderr.write(`${SERVER.packageName}: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}

# US Crypto Law MCP server

[![npm version](https://img.shields.io/npm/v/us-crypto-law-mcp.svg)](https://www.npmjs.com/package/us-crypto-law-mcp)
[![CI](https://github.com/marginsystems/us-crypto-law-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/marginsystems/us-crypto-law-mcp/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Is it law yet? This MCP server answers that for US crypto bills, agency rules and state laws, each time with the official document.

It knows how far each bill got in Congress, what the SEC, the CFTC, the Treasury and others have proposed or ordered, and what each state says about bitcoin ATMs and bitcoin reserves.

Made by [Bitcoin News US](https://bitcoinnews.us). No account, no API key.

| | |
| --- | --- |
| Remote MCP server | `https://bitcoinnews.us/mcp` |
| The same tool as a web page | [bitcoinnews.us/tools/us-crypto-law-tracker](https://bitcoinnews.us/tools/us-crypto-law-tracker) |
| REST API | [bitcoinnews.us/v1](https://bitcoinnews.us/v1), [OpenAPI](https://bitcoinnews.us/v1/openapi.json) |
| Local stdio bridge | `npx -y us-crypto-law-mcp` |
| MCP Registry name | `io.github.marginsystems/us-crypto-law` |

If it helps you, a star on this repo helps other people find it.

## Ask your agent

> Did the CLARITY Act pass?

> Which crypto tax bills are in Congress, and how far did each one get?

> What are the rules for bitcoin ATMs in Arizona?

> Which crypto rules are open for public comment right now?

## Tools

| Tool | What it does |
| --- | --- |
| `get_bill_status` | Whether a bill passed: the furthest stage it reached, failed votes, the last official action and what has to happen next. Takes a number or a name. |
| `search_crypto_bills` | The crypto bills of the US Congress by words, topic, chamber, stage or date. |
| `state_crypto_law` | What each state's law says about bitcoin ATMs or a state bitcoin reserve, with the day the text was read. |
| `agency_actions` | Rules, proposals, orders and press releases on crypto, with effective dates and comment deadlines. |

Every tool is read-only. The limit is 60 calls a minute per network address.

## What an answer looks like

On December 23, 2026, `get_bill_status` answered the question about the CLARITY Act like this:

> H.R. 3633, Digital Asset Market Clarity Act: Not law. Passed the House 294 to 134 on July 17, 2025. On the Senate calendar since June 1, 2026, waiting for a floor vote. On September 15, 2026: The Senate voted 49 to 50 on ending debate on whether to take it up. It needed 60 votes. This is not legal advice.

The full answer also holds the data behind it, the sources and the time it is from.

## Connect

### Claude Code

```bash
claude mcp add --transport http us-crypto-law https://bitcoinnews.us/mcp
```

### Claude and ChatGPT

Add a custom connector with this address and no sign-in:

```text
https://bitcoinnews.us/mcp
```

### Cursor and other `mcpServers` clients

```json
{
  "mcpServers": {
    "us-crypto-law": {
      "url": "https://bitcoinnews.us/mcp"
    }
  }
}
```

### VS Code

In `.vscode/mcp.json`:

```json
{
  "servers": {
    "us-crypto-law": {
      "type": "http",
      "url": "https://bitcoinnews.us/mcp"
    }
  }
}
```

### Gemini CLI

```bash
gemini extensions install https://github.com/marginsystems/us-crypto-law-mcp
```

### Clients that only run local servers

The bridge in this repo passes messages between a local client and the hosted server. It needs Node.js 20 or newer and has no dependencies.

```bash
claude mcp add us-crypto-law -- npx -y us-crypto-law-mcp
```

```json
{
  "mcpServers": {
    "us-crypto-law": {
      "command": "npx",
      "args": ["-y", "us-crypto-law-mcp"]
    }
  }
}
```

`US_CRYPTO_LAW_MCP_URL` or `--url` points it at another address.

## Use it without MCP

Every tool also answers over plain HTTP:

```bash
curl "https://bitcoinnews.us/v1/get_bill_status?bill=CLARITY%20Act"
```

An answer has a `summary` in plain words, the `data` behind it, the `sources` and the time it is from (`asOf`).

## Where the answers come from

Bills come from the bill status files of the [Government Publishing Office](https://www.govinfo.gov), agency documents from the [Federal Register](https://www.federalregister.gov) and the agencies' own press releases. State laws are read by hand from the official text.

## Good to know

- A state marked `not_checked_yet` has not been read. It does not mean that there is no law.
- It predicts nothing, and it is not legal advice.

## Develop

```bash
npm test
node bin/us-crypto-law-mcp.mjs --help
```

## License

MIT

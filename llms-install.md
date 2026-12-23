# Installing the US Crypto Law MCP server

For AI coding agents (Cline, Claude Code, Cursor, Windsurf, Codex) that set this server up. It needs no account, API key or OAuth.

## Option 1: remote server (recommended)

- Server name: `us-crypto-law`
- Transport: Streamable HTTP
- URL: `https://bitcoinnews.us/mcp`

```json
{
  "mcpServers": {
    "us-crypto-law": {
      "url": "https://bitcoinnews.us/mcp"
    }
  }
}
```

## Option 2: local stdio bridge

Needs Node.js 20 or newer.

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

## Check that it works

Call `get_bill_status` with `{"bill":"CLARITY Act"}`. The answer has to say the furthest stage the bill reached and its last official action.

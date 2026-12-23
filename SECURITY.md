# Security policy

## Supported versions

Security fixes go to the latest `us-crypto-law-mcp` on npm and to the hosted server at `https://bitcoinnews.us/mcp`.

## How it works

- The hosted server needs no account and no API key. Every tool is read-only and says so in its annotations.
- It counts calls per day, tool and client name. Our database and logs hold no IP address and nothing about who asked.
- The limit of 60 calls a minute is counted per network address by Cloudflare's rate limiter, outside our database.
- The bridge in this repo holds no credentials. It passes messages to the hosted server and does nothing else.

## Reporting a vulnerability

Do not open a public issue for a vulnerability. Write to `contact@bitcoinnews.us` with the steps to reproduce it.

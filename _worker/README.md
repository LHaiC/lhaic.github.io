# OpenHAI Worker

The Worker uses the same completion module as the local Playground.
Each completion gets a fresh ID. Introductions and default replies vary in wording.
It only fetches published site JSON. It never forwards prompts to an upstream model.
No API keys, Cloudflare storage bindings or separate site build are required for deployment.

## Local development

Run these commands from the repository root with Node.js 24 and the Jekyll site
running on port 4000. The override points the local Worker at the local site.

```sh
cd _worker
npm ci
npx wrangler@4 dev --port 18787 --var SITE_ORIGIN:http://127.0.0.1:4000
```

The site SDK examples target production. For local checks below use
`BASE=http://127.0.0.1:18787/v1`. Omit the override to read published data.

## Publish separately

1. Publish the site and check the public data. Missing profile or model JSON causes HTTP 502 on the corresponding Worker endpoint.

   ```sh
   curl -fsS https://lhaic.top/openhai/v1/models.json
   curl -fsS https://lhaic.top/openhai/v1/profile.json
   curl -fsS https://lhaic.top/api/publications.json
   ```

2. From `_worker`, authenticate with the account managing the lhaic.top zone.
   Check the account and confirm the subdomain is unused before deployment.

   ```sh
   npx wrangler@4 login
   npx wrangler@4 whoami
   npx wrangler@4 deploy --dry-run
   npx wrangler@4 deploy
   ```

   The [custom domain](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)
   in wrangler.jsonc lets Cloudflare configure DNS and TLS for openhai.lhaic.top.
   Leave the apex site and GitHub Pages CNAME unchanged.

3. Verify both GET resources and both non-streaming POST formats.

   ```sh
   BASE=https://openhai.lhaic.top/v1
   curl -fsS "$BASE/models"
   curl -fsS "$BASE/profile"
   curl -fsS "$BASE/completions" -H 'Content-Type: application/json' \
     -d '{"model":"hai-0.1","prompt":"List your publications."}'
   curl -fsS "$BASE/chat/completions" -H 'Content-Type: application/json' \
     -d '{"model":"hai-0.1","messages":[{"role":"user","content":"Introduce yourself."}]}'
   ```

Republish the Worker when changing the shared completion code or the Worker.
Profile and publication edits require only a site build. Worker subrequests
request a five-minute cache lifetime for public JSON. A failed upstream read returns 502.

## Replay a generation

Both POST routes accept the generation settings documented under SDK & Examples.
Pass the returned `sampling.seed` with the same prompt, history and settings to
reproduce the choices against unchanged site data. IDs and timestamps are independent.
The fingerprint is a non-cryptographic checksum of the effective sampling input,
not an identifier for the user or a checksum of the published site.

The Worker retains no chat state. Send previous turns in `messages` or supply
newline-separated `context`. Compression removes old text without summarizing it.
Effort sets the number of lines searched for a topic. The counters use HAI's
word and punctuation rules, not an external tokenizer.

## Agent tools

Run `npm ci` in this directory before building or deploying. The Worker uses the
official MCP SDK for stateless Streamable HTTP on /mcp. No SDK code runs on the
website. Test handshake, discovery and the six tools with
`node test.mjs http://127.0.0.1:18787/mcp` or pass the production URL.
The search filters are combined with AND. Pass IDs from search to the two detail
tools. No tool sends email or writes to the site.

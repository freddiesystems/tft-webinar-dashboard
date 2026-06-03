# claude-proxy

A tiny HTTP wrapper around the **Claude Code CLI** so external tools (like n8n)
can call Claude **without an Anthropic API key**. Every request runs through the
locally-installed `claude` binary, which uses whatever account Claude Code is
logged into. If you ran `claude login` with a **Pro/Max subscription**, usage is
drawn from that subscription ("the chats") rather than per-token API billing.

```
┌──────────┐  POST /ask          ┌──────────────────────┐  subscription   ┌────────┐
│   n8n    │ ──────────────────► │  claude-proxy         │ ──────────────► │ Claude │
│ workflow │ ◄────────────────── │  (wraps `claude -p`)  │ ◄────────────── │        │
└──────────┘  { "answer": ... }  │  runs on YOUR host    │  (your usage)   └────────┘
                                 └──────────────────────┘
```

## Requirements

- Node.js 18+
- The `claude` CLI installed and on `PATH`
- A working login: `claude -p "hello" --output-format json` must return a result

## Run

```bash
npm install
PROXY_SECRET="some-long-random-string" node claude-proxy.mjs
# listening on :8787
```

Environment variables:

| Var            | Default     | Purpose                                        |
| -------------- | ----------- | ---------------------------------------------- |
| `PORT`         | `8787`      | Port to listen on                              |
| `PROXY_SECRET` | `change-me` | Shared secret required in the `x-proxy-secret` header |
| `MAX_PROMPT`   | `100000`    | Max prompt length (characters)                 |

## Endpoints

- `GET /health` → `{ "ok": true }` (does **not** spend Claude usage)
- `POST /ask` → body `{ "prompt": "..." }`, header `x-proxy-secret: <PROXY_SECRET>`
  → returns `{ "answer": "..." }`

```bash
curl -s http://localhost:8787/ask \
  -H "content-type: application/json" \
  -H "x-proxy-secret: some-long-random-string" \
  -d '{"prompt":"Say hello in one sentence."}'
```

## Use from n8n

A matching workflow ("Claude via Subscription (proxy)") is already set up. Its
nodes are: **Webhook → HTTP Request → Respond to Webhook**. To finish wiring:

1. Set the **HTTP Request** node's URL to this proxy's `/ask` endpoint.
2. Create the **"Claude Proxy Secret"** header-auth credential:
   - Name: `x-proxy-secret`
   - Value: your `PROXY_SECRET`
3. POST `{ "prompt": "..." }` to the webhook URL → get `{ "answer": "..." }`.

If n8n runs in the cloud (or a different host), expose the proxy with a tunnel
(e.g. Cloudflare Tunnel / ngrok) and use that public URL instead of `localhost`.

## Caveats — read before relying on this

- **It's your personal login.** Every request hits Claude as *you*; there's no
  per-user identity or billing.
- **Subscription rate limits** are sized for one interactive human, not
  automation traffic — heavy use will throttle.
- **Keep `/ask` private.** The secret header is the minimum; don't expose it
  openly. It is effectively your Claude account on a URL.
- Good for **personal / internal automation**. For anything shared or
  commercial, use the Anthropic API with an API key — that's what it's built for.

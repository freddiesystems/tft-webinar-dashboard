// claude-proxy — a tiny HTTP wrapper around Claude Code's headless mode.
//
// It lets tools like n8n call Claude WITHOUT an Anthropic API key. Instead,
// every request runs through the locally-installed `claude` CLI, which uses
// whatever account Claude Code is logged into. If you ran `claude login` with
// a Pro/Max subscription, usage is drawn from that subscription ("the chats")
// rather than per-token API billing.
//
// Run on a host where:
//   1. the `claude` CLI is installed and on PATH, and
//   2. `claude -p "hi" --output-format json` works (i.e. you're logged in).
//
// Usage:
//   npm install
//   PROXY_SECRET="some-long-random-string" node claude-proxy.mjs
//
// Then POST to http://<host>:8787/ask with header `x-proxy-secret: <secret>`
// and body { "prompt": "..." }. Response: { "answer": "..." }.

import express from "express";
import { execFile } from "node:child_process";

const app = express();
app.use(express.json({ limit: "2mb" }));

const PORT = Number(process.env.PORT ?? 8787);
const SECRET = process.env.PROXY_SECRET ?? "change-me";
// Hard cap on prompt size so a runaway caller can't pin the host.
const MAX_PROMPT = Number(process.env.MAX_PROMPT ?? 100_000);

if (SECRET === "change-me") {
  console.warn(
    "[claude-proxy] WARNING: PROXY_SECRET is unset — using the default. " +
      "Set PROXY_SECRET to a long random string before exposing this."
  );
}

// Liveness check that does NOT spend any Claude usage.
app.get("/health", (_req, res) => res.json({ ok: true }));

app.post("/ask", (req, res) => {
  if (req.headers["x-proxy-secret"] !== SECRET) {
    return res.status(401).json({ error: "unauthorized" });
  }

  const prompt = String(req.body?.prompt ?? "");
  if (!prompt) return res.status(400).json({ error: "missing prompt" });
  if (prompt.length > MAX_PROMPT) {
    return res.status(413).json({ error: `prompt exceeds ${MAX_PROMPT} chars` });
  }

  // `-p` is headless "print" mode. Passing the prompt as an argv element (not
  // via a shell string) avoids shell injection entirely.
  execFile(
    "claude",
    ["-p", prompt, "--output-format", "json"],
    { maxBuffer: 20 * 1024 * 1024, timeout: 120_000 },
    (err, stdout, stderr) => {
      if (err) {
        console.error("[claude-proxy] claude failed:", stderr || err.message);
        return res
          .status(502)
          .json({ error: "claude invocation failed", detail: stderr || err.message });
      }
      try {
        const parsed = JSON.parse(stdout);
        // `--output-format json` returns an object with a `result` field.
        res.json({ answer: parsed.result ?? parsed });
      } catch {
        res.json({ answer: stdout }); // fall back to raw text
      }
    }
  );
});

app.listen(PORT, () => console.log(`claude-proxy listening on :${PORT}`));

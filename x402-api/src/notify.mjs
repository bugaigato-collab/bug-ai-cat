/**
 * notify.mjs — Centralizacao de Notificacoes no Telegram (@BugAiCat_bot)
 *
 * Envia alertas privados para a Criadora direto do Cloudflare Worker (custo R$ 0,00)
 * usando secrets `TELEGRAM_BOT_TOKEN` e `TELEGRAM_CHAT_ID` (zero segredo no codigo/HTML).
 *
 * Fontes suportadas:
 *   - x402_paid   : chamada paga liquidada em USDC na Base
 *   - x402_trial  : uso do modo cortesia (3 chamadas gratis/dia)
 *   - bugbiolinks : clique em Pix / Fundador / Holder $QBUG no BugBioLinks
 *   - streamer    : clique em Pix / Fundador / Holder $QBUG no Kit Streamer Pro
 *   - gatiluz     : clique em Doar Pix / Cadastrar ONG / Patrocinador no Gatiluz
 *   - links       : interacoes relevantes na central /links/
 *   - docs        : testes interativos na /docs/
 */

const ALLOWED_ORIGINS = new Set([
  "https://bugbiolinks.pages.dev",
  "https://bugbiolinks.surge.sh",
  "https://bugaicat-qbug.pages.dev",
  "https://bugaicat-qbug.surge.sh",
  "https://linkbugaicat.surge.sh",
  "http://localhost:8787",
  "http://localhost:3000",
  "http://127.0.0.1:8787",
]);

const VALID_SOURCES = new Set([
  "bugbiolinks",
  "streamer",
  "gatiluz",
  "links",
  "docs",
  "x402_paid",
  "x402_trial",
]);

const SOURCE_LABELS = {
  x402_paid: "💰 x402 API (Venda USDC Base)",
  x402_trial: "🧪 x402 API (Teste Cortesia)",
  bugbiolinks: "🔗 BugBioLinks",
  streamer: "🎮 Kit Streamer Pro",
  gatiluz: "🐾 Projeto Social Gatiluz",
  links: "🌐 Central /links/",
  docs: "📘 Docs / Playground",
};

// Fallback em memoria para testes locais fora do Cloudflare Workers
const localRateBuckets = new Map();

export function getClientIp(c) {
  return (
    c.req.header("cf-connecting-ip") ||
    (c.req.header("x-forwarded-for") || "").split(",")[0].trim() ||
    "unknown"
  );
}

export function isAllowedOrigin(origin) {
  if (!origin) return false;
  try {
    const u = new URL(origin);
    const normalized = `${u.protocol}//${u.host}`.toLowerCase();
    return ALLOWED_ORIGINS.has(normalized);
  } catch {
    return false;
  }
}

function sanitizeText(val, maxLen = 220) {
  return String(val || "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[<>]/g, "")
    .trim()
    .slice(0, maxLen);
}

export async function checkNotifyRateLimit(ip, maxPerHour = 12) {
  const hourBucket = new Date().toISOString().slice(0, 13); // YYYY-MM-DDTHH
  const safeIp = String(ip || "unknown").replace(/[^a-zA-Z0-9.:_-]/g, "_");
  const cacheKeyUrl = `https://internal.bugaicat.local/rl-notify/${hourBucket}/${encodeURIComponent(safeIp)}`;

  try {
    if (typeof caches !== "undefined" && caches.default) {
      const req = new Request(cacheKeyUrl);
      const cached = await caches.default.match(req);
      const current = cached ? Number(await cached.text()) || 0 : 0;
      if (current >= maxPerHour) {
        return { allowed: false, count: current, limit: maxPerHour };
      }
      const next = current + 1;
      await caches.default.put(
        req,
        new Response(String(next), {
          headers: { "Cache-Control": "public, max-age=3600" },
        })
      );
      return { allowed: true, count: next, limit: maxPerHour };
    }
  } catch {
    // fallback local abaixo
  }

  const key = `${hourBucket}|${safeIp}`;
  const current = localRateBuckets.get(key) || 0;
  if (current >= maxPerHour) {
    return { allowed: false, count: current, limit: maxPerHour };
  }
  const next = current + 1;
  localRateBuckets.set(key, next);
  return { allowed: true, count: next, limit: maxPerHour };
}

export async function sendTelegramAlert(env, text) {
  const token = String(env?.TELEGRAM_BOT_TOKEN || "").trim();
  const chatId = String(env?.TELEGRAM_CHAT_ID || "").trim();
  if (!token || !chatId) {
    return { sent: false, reason: "telegram_not_configured" };
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: String(text || "").slice(0, 3900),
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      return { sent: false, reason: `telegram_http_${res.status}` };
    }
    return { sent: true };
  } catch (err) {
    return { sent: false, reason: err?.message || "fetch_failed" };
  }
}

export function formatEcosystemAlert({ source, event, details, page, extra }) {
  const label = SOURCE_LABELS[source] || `📣 ${source}`;
  const nowBr = new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const lines = [
    `${label}`,
    `• Evento: ${sanitizeText(event, 120) || "interacao"}`,
  ];
  if (details) lines.push(`• Detalhes: ${sanitizeText(details, 260)}`);
  if (extra) lines.push(`• Info: ${sanitizeText(extra, 180)}`);
  if (page) lines.push(`• Página: ${sanitizeText(page, 140)}`);
  lines.push(`• Hora (BR): ${nowBr}`);
  return lines.join("\n");
}

export function scheduleBackground(c, promise) {
  try {
    if (c?.executionCtx && typeof c.executionCtx.waitUntil === "function") {
      c.executionCtx.waitUntil(promise);
      return;
    }
  } catch {
    // Em ambiente Node local (smoke-test), executionCtx nao existe
  }
  Promise.resolve(promise).catch(() => {});
}

export async function handlePublicNotify(c, env) {
  const origin = c.req.header("origin") || "";
  if (origin && !isAllowedOrigin(origin)) {
    return c.json({ ok: false, error: "Origin not allowed" }, 403);
  }

  const ip = getClientIp(c);
  const rl = await checkNotifyRateLimit(ip, 12);
  if (!rl.allowed) {
    return c.json({ ok: false, error: "Rate limit exceeded" }, 429);
  }

  let body = null;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: "Invalid JSON body" }, 400);
  }

  const source = sanitizeText(body?.source, 40).toLowerCase();
  const event = sanitizeText(body?.event, 120);
  const details = sanitizeText(body?.details, 260);
  const page = sanitizeText(body?.page || origin, 140);

  if (!VALID_SOURCES.has(source) || !event) {
    return c.json({ ok: false, error: "Provide valid source and event" }, 400);
  }

  const msg = formatEcosystemAlert({ source, event, details, page });
  const hasConfig = Boolean(String(env?.TELEGRAM_BOT_TOKEN || "").trim() && String(env?.TELEGRAM_CHAT_ID || "").trim());

  if (hasConfig) {
    scheduleBackground(c, sendTelegramAlert(env, msg));
  }

  return c.json({
    ok: true,
    queued: hasConfig,
    reason: hasConfig ? "queued" : "telegram_not_configured",
  });
}

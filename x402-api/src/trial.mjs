/**
 * trial.mjs — Modo Cortesia / Teste Gratis para a API x402 (R$ 0,00 de infraestrutura)
 *
 * Permite 3 chamadas gratuitas por IP por dia UTC em rotas de demonstracao
 * sem desativar ou quebrar o HTTP 402 + PAYMENT-REQUIRED das 12 rotas pagas /api/*.
 */

export const TRIAL_DAILY_LIMIT = 3;

const localDailyBuckets = new Map();

function getUtcDateKey() {
  return new Date().toISOString().slice(0, 10); // YYYY-MM-DD
}

function getNextUtcMidnightIso() {
  const now = new Date();
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0));
  return next.toISOString();
}

export async function consumeTrialQuota(ip, limit = TRIAL_DAILY_LIMIT) {
  const day = getUtcDateKey();
  const resetAt = getNextUtcMidnightIso();
  const safeIp = String(ip || "unknown").replace(/[^a-zA-Z0-9.:_-]/g, "_");
  const cacheKeyUrl = `https://internal.bugaicat.local/trial-v1/${day}/${encodeURIComponent(safeIp)}`;

  try {
    if (typeof caches !== "undefined" && caches.default) {
      const req = new Request(cacheKeyUrl);
      const cached = await caches.default.match(req);
      const used = cached ? Number(await cached.text()) || 0 : 0;
      if (used >= limit) {
        return { allowed: false, used, remaining: 0, limit, resetAt };
      }
      const nextUsed = used + 1;
      await caches.default.put(
        req,
        new Response(String(nextUsed), {
          headers: { "Cache-Control": "public, max-age=86400" },
        })
      );
      return {
        allowed: true,
        used: nextUsed,
        remaining: Math.max(0, limit - nextUsed),
        limit,
        resetAt,
      };
    }
  } catch {
    // fallback local abaixo
  }

  const key = `${day}|${safeIp}`;
  const used = localDailyBuckets.get(key) || 0;
  if (used >= limit) {
    return { allowed: false, used, remaining: 0, limit, resetAt };
  }
  const nextUsed = used + 1;
  localDailyBuckets.set(key, nextUsed);
  return {
    allowed: true,
    used: nextUsed,
    remaining: Math.max(0, limit - nextUsed),
    limit,
    resetAt,
  };
}

export function resetLocalTrialBuckets() {
  localDailyBuckets.clear();
}

/**
 * worker.mjs — Entrada oficial para Cloudflare Workers (100.000 requisicoes gratis/dia)
 */

import { createApp } from "./app.mjs";

let cachedApp = null;
let cachedKey = "";

export default {
  fetch(request, env, ctx) {
    const key = `${env?.X402_PAY_TO || ""}|${env?.X402_NETWORK || ""}|${env?.X402_FACILITATOR_URL || ""}`;
    if (!cachedApp || cachedKey !== key) {
      cachedApp = createApp(env || {});
      cachedKey = key;
    }
    return cachedApp.fetch(request, env, ctx);
  },
};

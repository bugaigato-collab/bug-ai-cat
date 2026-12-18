/**
 * server.mjs — Servidor Node.js local / Render / Railway para a API x402 do BUG AI CAT
 */

import { serve } from "@hono/node-server";
import { createApp } from "./app.mjs";

const port = Number(process.env.PORT || 4020);
const app = createApp({
  X402_PAY_TO: process.env.X402_PAY_TO,
  X402_NETWORK: process.env.X402_NETWORK,
  X402_FACILITATOR_URL: process.env.X402_FACILITATOR_URL,
});

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`[BUG AI CAT x402 API] Rodando em http://127.0.0.1:${info.port}`);
  console.log(`[BUG AI CAT x402 API] Rede: ${process.env.X402_NETWORK || "eip155:8453"} | Recebedor: ${process.env.X402_PAY_TO || "0x033de097AcbbbfcB04D0f913F6698D614075f637"}`);
});

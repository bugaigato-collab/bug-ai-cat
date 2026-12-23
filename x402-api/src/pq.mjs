/**
 * pq.mjs — Assinatura Pos-Quantica NIST FIPS 204 (ML-DSA-65) para a API x402 do BUG AI CAT ($QBUG)
 *
 * Usa @noble/post-quantum (100% pure JS, auditavel, compativel com Cloudflare Workers e Node.js).
 * - Camada de transporte: TLS 1.3 X25519MLKEM768 (NIST FIPS 203) ativo nativamente na borda Cloudflare.
 * - Camada de aplicacao: ML-DSA-65 (NIST FIPS 204) assinando laudos JSON da API x402.
 */

import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";

const PUBKEY_URL = "https://bug-ai-cat-x402-api.bug-ai-cat-x402-api.workers.dev/.well-known/pq-pubkey.json";

let cachedSeedTag = null;
let cachedKeypair = null;

function bytesToBase64(bytes) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(b64) {
  const binary = atob(String(b64 || "").trim());
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex) {
  const clean = String(hex || "").trim().replace(/^0x/i, "");
  if (!/^[a-fA-F0-9]{64}$/.test(clean)) return null;
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function sha256Hex(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return bytesToHex(new Uint8Array(digest));
}

export async function getPqKeypair(seedHex = "") {
  const normalized = String(seedHex || "").trim();
  const parsedSeed = hexToBytes(normalized);
  const tag = parsedSeed ? `secret:${normalized.slice(0, 12)}` : "ephemeral";

  if (cachedKeypair && cachedSeedTag === tag) {
    return cachedKeypair;
  }

  let seed;
  let keyMode;
  if (parsedSeed) {
    seed = parsedSeed;
    keyMode = "configured-secret";
  } else {
    seed = new Uint8Array(32);
    crypto.getRandomValues(seed);
    keyMode = "ephemeral-instance";
  }

  const { secretKey, publicKey } = ml_dsa65.keygen(seed);
  const pubSha = await sha256Hex(publicKey);
  const keyId = `qbug-mldsa65-${pubSha.slice(0, 16)}`;

  cachedSeedTag = tag;
  cachedKeypair = {
    algorithm: "ML-DSA-65",
    standard: "NIST FIPS 204",
    securityLevel: ml_dsa65.securityLevel || 3,
    keyId,
    keyMode,
    publicKey,
    secretKey,
    publicKeyBase64: bytesToBase64(publicKey),
    publicKeySha256: pubSha,
    publicKeyBytes: publicKey.length,
    signatureBytes: ml_dsa65.lengths?.signature || 3309,
  };
  return cachedKeypair;
}

export async function getPqPublicManifest(seedHex = "") {
  const kp = await getPqKeypair(seedHex);
  return {
    ok: true,
    provider: "BUG AI CAT ($QBUG)",
    transportLayer: {
      protocol: "TLS 1.3",
      keyExchange: "X25519MLKEM768",
      standard: "NIST FIPS 203",
      status: "ACTIVE_ON_CLOUDFLARE_EDGE",
    },
    applicationLayer: {
      algorithm: kp.algorithm,
      standard: kp.standard,
      nistSecurityCategory: kp.securityLevel,
      keyId: kp.keyId,
      keyMode: kp.keyMode,
      publicKeyBytes: kp.publicKeyBytes,
      signatureBytes: kp.signatureBytes,
      publicKeySha256: kp.publicKeySha256,
      publicKeyBase64: kp.publicKeyBase64,
    },
    verification: {
      messageSigned: "UTF-8 bytes of the HTTP response JSON body WITHOUT the top-level pqAttestation field (exact JSON string whose SHA-256 matches X-PQ-Payload-Sha256)",
      headers: ["X-PQ-Alg", "X-PQ-Key-Id", "X-PQ-Payload-Sha256", "X-PQ-Signature"],
      library: "@noble/post-quantum (ml_dsa65.verify(sigBytes, msgBytes, pubKeyBytes))",
    },
  };
}

export async function signReportObject(reportObj, seedHex = "") {
  const kp = await getPqKeypair(seedHex);
  const canonicalPayload = JSON.stringify(reportObj);
  const msgBytes = new TextEncoder().encode(canonicalPayload);
  const payloadSha256 = await sha256Hex(msgBytes);
  const sigBytes = ml_dsa65.sign(msgBytes, kp.secretKey);
  const signatureBase64 = bytesToBase64(sigBytes);

  return {
    signedObject: {
      ...reportObj,
      pqAttestation: {
        algorithm: kp.algorithm,
        standard: kp.standard,
        keyId: kp.keyId,
        keyMode: kp.keyMode,
        payloadSha256,
        signatureBase64,
        publicKeyUrl: PUBKEY_URL,
      },
    },
    headers: {
      "X-PQ-Alg": kp.algorithm,
      "X-PQ-Key-Id": kp.keyId,
      "X-PQ-Payload-Sha256": payloadSha256,
      "X-PQ-Signature": signatureBase64,
    },
  };
}

export function verifyReportSignature(unsignedJsonString, signatureBase64, publicKeyBase64) {
  const msgBytes = new TextEncoder().encode(String(unsignedJsonString));
  const sigBytes = base64ToBytes(signatureBase64);
  const pubBytes = base64ToBytes(publicKeyBase64);
  return ml_dsa65.verify(sigBytes, msgBytes, pubBytes);
}

// api/shopee-affiliate.js
export const config = { runtime: "edge" };

function jsonStableStringify(obj) {
  return JSON.stringify(obj, Object.keys(obj).sort());
}

function assertProxyKey(req) {
  const required = process.env.PROXY_KEY;
  if (!required) return true;
  const got = req.headers.get("x-proxy-key");
  return got && got === required;
}

function corsHeaders(origin) {
  const allowOrigin = process.env.ALLOW_ORIGIN || origin || "*";
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Proxy-Key",
    "Vary": "Origin",
  };
}

export default async function handler(req) {
  const origin = req.headers.get("origin") || "";
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }

  try {
    if (req.method !== "POST") {
      return new Response(JSON.stringify({ error: "Use POST" }), {
        status: 405,
        headers: { "Content-Type": "application/json", ...corsHeaders(origin) },
      });
    }

    if (!assertProxyKey(req)) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json", ...corsHeaders(origin) },
      });
    }

    const { query, variables, operationName } = await req.json();
    const payload = { query, variables: variables || {}, operationName: operationName ?? null };

    const appId = process.env.SHOPEE_APP_ID;
    const secret = process.env.SHOPEE_SECRET;
    if (!appId || !secret) {
      return new Response(JSON.stringify({ error: "Missing env SHOPEE_APP_ID/SHOPEE_SECRET" }), {
        status: 500,
        headers: { "Content-Type": "application/json", ...corsHeaders(origin) },
      });
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const rawBody = jsonStableStringify(payload);

    const encoder = new TextEncoder();
    const data = encoder.encode(appId + String(timestamp) + rawBody + secret);
    const digest = await crypto.subtle.digest("SHA-256", data);
    const signature = Array.from(new Uint8Array(digest))
      .map(b => b.toString(16).padStart(2, "0"))
      .join("");

    const upstream = await fetch("https://open-api.affiliate.shopee.co.id/graphql", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `SHA256 Credential=${appId},Timestamp=${timestamp},Signature=${signature}`,
      },
      body: rawBody,
    });

    const text = await upstream.text();
    return new Response(text, {
      status: upstream.status,
      headers: { "Content-Type": "application/json", ...c

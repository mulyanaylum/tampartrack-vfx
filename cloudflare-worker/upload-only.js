const MAX_UPLOAD_BYTES = 25 * 1000 * 1000;
const MEDIA_TYPE = "video/mp4";
const MEDIA_KEY_PATTERN = /^[A-Za-z0-9_-]{1,80}\/versions\/media_[A-Za-z0-9_-]{1,80}$/;
const ALLOWED_ORIGINS = new Set([
  "http://localhost:8765",
  "http://127.0.0.1:8765",
  "https://tampartrack.web.app",
  "https://tampartrack.firebaseapp.com"
]);

function corsHeaders(origin) {
  const headers = {
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "PUT, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
  if (ALLOWED_ORIGINS.has(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

function jsonResponse(body, status, headers) {
  return new Response(JSON.stringify(body), {
    status,
    headers: Object.assign({}, headers, { "Content-Type": "application/json" })
  });
}

function hasMp4Signature(body) {
  const bytes = new Uint8Array(body);
  return bytes.length >= 12 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const headers = corsHeaders(origin);
    if (!ALLOWED_ORIGINS.has(origin)) {
      return jsonResponse({ error: "Origin is not allowed." }, 403, headers);
    }

    if (request.method === "OPTIONS") {
      if (request.headers.get("Access-Control-Request-Method") !== "PUT") {
        return jsonResponse({ error: "Only PUT uploads are supported." }, 405, headers);
      }
      return new Response(null, { status: 204, headers });
    }

    if (request.method === "DELETE") {
      return jsonResponse({ error: "R2 deletion is disabled; remove media manually from the bucket." }, 405, headers);
    }
    if (request.method !== "PUT") {
      return jsonResponse({ error: "Only PUT uploads are supported." }, 405, headers);
    }

    const objectKey = new URL(request.url).searchParams.get("key") || "";
    if (!MEDIA_KEY_PATTERN.test(objectKey)) {
      return jsonResponse({ error: "Invalid project version media path." }, 400, headers);
    }

    const contentType = (request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
    if (contentType !== MEDIA_TYPE) {
      return jsonResponse({ error: "Only video/mp4 uploads are supported." }, 415, headers);
    }

    const declaredLength = request.headers.get("Content-Length");
    if (declaredLength !== null) {
      const parsedLength = Number(declaredLength);
      if (!Number.isSafeInteger(parsedLength) || parsedLength <= 0) {
        return jsonResponse({ error: "Invalid upload size." }, 400, headers);
      }
      if (parsedLength > MAX_UPLOAD_BYTES) {
        return jsonResponse({ error: "MP4 uploads must be no larger than 25 MB." }, 413, headers);
      }
    }

    let body;
    try {
      body = await request.arrayBuffer();
    } catch (error) {
      return jsonResponse({ error: "Could not read the MP4 upload." }, 400, headers);
    }
    if (body.byteLength === 0) {
      return jsonResponse({ error: "The MP4 file is empty." }, 400, headers);
    }
    if (body.byteLength > MAX_UPLOAD_BYTES) {
      return jsonResponse({ error: "MP4 uploads must be no larger than 25 MB." }, 413, headers);
    }
    if (declaredLength !== null && Number(declaredLength) !== body.byteLength) {
      return jsonResponse({ error: "Upload size did not match Content-Length." }, 400, headers);
    }
    if (!hasMp4Signature(body)) {
      return jsonResponse({ error: "The uploaded file does not have an MP4 signature." }, 415, headers);
    }
    if (!env.MEDIA_BUCKET || typeof env.MEDIA_BUCKET.put !== "function") {
      return jsonResponse({ error: "The R2 bucket binding MEDIA_BUCKET is not configured." }, 500, headers);
    }

    let publicBase;
    try {
      publicBase = new URL(env.R2_PUBLIC_DOMAIN);
    } catch (error) {
      return jsonResponse({ error: "R2_PUBLIC_DOMAIN must be a valid HTTPS URL." }, 500, headers);
    }
    if (publicBase.protocol !== "https:" || publicBase.pathname !== "/" || publicBase.search || publicBase.hash) {
      return jsonResponse({ error: "R2_PUBLIC_DOMAIN must be an HTTPS origin without a path." }, 500, headers);
    }

    try {
      await env.MEDIA_BUCKET.put(objectKey, body, {
        httpMetadata: {
          contentType: MEDIA_TYPE
        }
      });
    } catch (error) {
      console.error("R2 upload failed:", error);
      return jsonResponse({ error: "Could not store the MP4 in R2." }, 502, headers);
    }

    const publicUrl = `${publicBase.origin}/${objectKey}`;
    return jsonResponse({ objectKey, publicUrl }, 201, headers);
  }
};

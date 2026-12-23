const ALLOWED_ORIGINS = new Set([
  "https://gridbolt.github.io",
  "https://gridbolt.dev",
  "https://gridbolt-optin.ideolyst.com",
]);

const ALLOWED_TAGS = new Set(["team-mcp-governance"]);
const REDIRECT_URL = "https://gridbolt.github.io/gridbolt/#updates";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const RATE_LIMIT_PER_HOUR = 10;

function corsHeaders(origin) {
  const headers = { Vary: "Origin" };
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type, Accept";
    headers["Access-Control-Max-Age"] = "86400";
  }
  return headers;
}

function jsonResponse(body, status, origin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...corsHeaders(origin),
    },
  });
}

function successResponse(request, origin) {
  const accept = request.headers.get("Accept") || "";
  if (accept.includes("application/json")) {
    return jsonResponse({ ok: true }, 200, origin);
  }
  return new Response(null, {
    status: 303,
    headers: {
      Location: REDIRECT_URL,
      "Cache-Control": "no-store",
      ...corsHeaders(origin),
    },
  });
}

async function sha256Hex(input) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

function sanitizeTags(rawTags) {
  const flat = Array.isArray(rawTags) ? rawTags : rawTags ? [rawTags] : [];
  const valid = new Set();
  for (const item of flat) {
    if (typeof item !== "string") continue;
    for (const part of item.split(",")) {
      const t = part.trim();
      if (ALLOWED_TAGS.has(t)) valid.add(t);
    }
  }
  return Array.from(valid).sort();
}

async function parsePayload(request) {
  const contentType = (request.headers.get("Content-Type") || "").toLowerCase();
  if (contentType.includes("application/json")) {
    const body = await request.json();
    if (!body || typeof body !== "object") {
      throw new Error("invalid_body");
    }
    const rawTags = [];
    if (Array.isArray(body.tags)) rawTags.push(...body.tags);
    else if (typeof body.tags === "string") rawTags.push(body.tags);
    if (Array.isArray(body.tag)) rawTags.push(...body.tag);
    else if (typeof body.tag === "string") rawTags.push(body.tag);
    return {
      email: body.email,
      tags: rawTags,
      companyWebsite: body.company_website,
    };
  }

  if (
    contentType.includes("multipart/form-data") ||
    contentType.includes("application/x-www-form-urlencoded")
  ) {
    const form = await request.formData();
    const rawTags = [...form.getAll("tag"), ...form.getAll("tags")];
    return {
      email: form.get("email"),
      tags: rawTags,
      companyWebsite: form.get("company_website"),
    };
  }

  throw new Error("unsupported_media_type");
}

function parseStoredTags(raw) {
  try {
    const parsed = JSON.parse(raw || "[]");
    return sanitizeTags(parsed);
  } catch {
    return [];
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";

    if (request.method === "GET" && url.pathname === "/health") {
      return jsonResponse({ ok: true }, 200, origin);
    }

    if (url.pathname === "/subscribe" && request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    if (url.pathname === "/subscribe" && request.method === "POST") {
      if (origin && !ALLOWED_ORIGINS.has(origin)) {
        return jsonResponse({ ok: false, error: "forbidden_origin" }, 403, origin);
      }

      let payload;
      try {
        payload = await parsePayload(request);
      } catch {
        return jsonResponse({ ok: false, error: "invalid_body" }, 400, origin);
      }

      if (String(payload.companyWebsite || "").trim() !== "") {
        return successResponse(request, origin);
      }

      const email = String(payload.email || "").trim().toLowerCase();
      if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
        return jsonResponse({ ok: false, error: "invalid_email" }, 400, origin);
      }

      const submittedTags = sanitizeTags(payload.tags);
      const now = new Date();
      const windowHour = now.toISOString().slice(0, 13);
      const cutoffHour = new Date(now.getTime() - 48 * 3600 * 1000).toISOString().slice(0, 13);
      const ip = request.headers.get("CF-Connecting-IP") || "unknown";
      const ipHash = await sha256Hex(`${ip}:${windowHour}`);

      const rateRow = await env.DB.prepare(
        `INSERT INTO rate_limits (ip_hash, window_hour, count)
         VALUES (?, ?, 1)
         ON CONFLICT(ip_hash, window_hour)
         DO UPDATE SET count = count + 1
         RETURNING count`
      )
        .bind(ipHash, windowHour)
        .first();

      // Opportunistically prune hourly rate-limit buckets older than 48 hours.
      await env.DB.prepare(`DELETE FROM rate_limits WHERE window_hour < ?`).bind(cutoffHour).run();

      if (rateRow && Number(rateRow.count) > RATE_LIMIT_PER_HOUR) {
        return jsonResponse({ ok: false, error: "rate_limited" }, 429, origin);
      }

      const existing = await env.DB.prepare(
        `SELECT tags FROM subscribers WHERE email = ?`
      )
        .bind(email)
        .first();

      const mergedTags = Array.from(
        new Set([...parseStoredTags(existing?.tags), ...submittedTags])
      ).sort();

      await env.DB.prepare(
        `INSERT INTO subscribers (email, tags, source)
         VALUES (?, ?, 'website')
         ON CONFLICT(email)
         DO UPDATE SET
           tags = excluded.tags,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`
      )
        .bind(email, JSON.stringify(mergedTags))
        .run();

      return successResponse(request, origin);
    }

    return jsonResponse({ ok: false, error: "not_found" }, 404, origin);
  },
};

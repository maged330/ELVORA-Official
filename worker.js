
const TMDB_BASE = "https://api.themoviedb.org";

const ALLOWED = [
  /^\/3\/search\/(movie|tv|multi|person)$/,
  /^\/3\/discover\/(movie|tv)$/,
  /^\/3\/trending\/(all|movie|tv)\/(day|week)$/,
  /^\/3\/genre\/(movie|tv)\/list$/,
  /^\/3\/configuration$/,
  /^\/3\/movie\/\d+$/,
  /^\/3\/movie\/\d+\/(credits|images|videos|recommendations|similar)$/,
  /^\/3\/tv\/\d+$/,
  /^\/3\/tv\/\d+\/(credits|images|videos|recommendations|similar)$/,
  /^\/3\/tv\/\d+\/season\/\d+$/,
  /^\/3\/tv\/\d+\/season\/\d+\/episode\/\d+$/,
  /^\/3\/person\/\d+$/,
  /^\/3\/person\/\d+\/(images|combined_credits|movie_credits|tv_credits)$/
];

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    const headers = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Content-Type": "application/json; charset=utf-8"
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers });
    }

    if (url.pathname === "/" || url.pathname === "/health") {
      return Response.json({
        service: "ELVORA API",
        status: "online",
        configured: Boolean(env.TMDB_READ_ACCESS_TOKEN)
      }, { headers });
    }

    if (request.method !== "GET") {
      return Response.json({ error: "Method not allowed" },
        { status: 405, headers });
    }

    if (!ALLOWED.some(pattern => pattern.test(url.pathname))) {
      return Response.json({ error: "Endpoint not allowed" },
        { status: 404, headers });
    }

    if (!env.TMDB_READ_ACCESS_TOKEN) {
      return Response.json({ error: "TMDB token missing" },
        { status: 503, headers });
    }

    if (!url.searchParams.has("language")) {
      url.searchParams.set("language", "ar-SA");
    }

    if (!url.searchParams.has("include_image_language")) {
      url.searchParams.set("include_image_language", "ar,en,null");
    }

    const cacheKey = new Request(url.toString(), { method: "GET" });
    const cached = await caches.default.match(cacheKey);

    if (cached) {
      const cachedHeaders = new Headers(cached.headers);
      Object.entries(headers).forEach(([k, v]) => cachedHeaders.set(k, v));
      cachedHeaders.set("X-ELVORA-Cache", "HIT");
      return new Response(cached.body, {
        status: cached.status,
        headers: cachedHeaders
      });
    }

    try {
      const response = await fetch(
        new URL(url.pathname + url.search, TMDB_BASE),
        {
          headers: {
            Authorization: `Bearer ${env.TMDB_READ_ACCESS_TOKEN}`,
            Accept: "application/json"
          }
        }
      );

      const body = await response.text();

      if (!response.ok) {
        return new Response(body, {
          status: response.status,
          headers
        });
      }

      const ttl = url.pathname.startsWith("/3/search/") ? 300 : 21600;

      const result = new Response(body, {
        status: 200,
        headers: {
          ...headers,
          "Cache-Control": `public, max-age=${ttl}`,
          "X-ELVORA-Cache": "MISS"
        }
      });

      ctx.waitUntil(
        caches.default.put(cacheKey, result.clone())
      );

      return result;

    } catch (error) {
      return Response.json({
        error: "TMDB connection failed"
      }, { status: 502, headers });
    }
  }
};

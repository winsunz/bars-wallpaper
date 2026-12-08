// bars-wallpaper serving worker (img.sslimgs.com) — Git-deployed edition.
// Repo root holds whole files (no chunk assembly):
//  /latest-collection.jpg, /w.jpg   archive fixed image (static asset)
//  /latest-minimal.jpg, /m.jpg      minimal fixed image (static asset)
//  /master.jpg, /master-minimal.jpg high-res masters (1440x3216)
//  /sid.txt                         current issue sid (etag / cache-bust)
//  /api/wallpaper?width=&height=    archive at exact pixels via cf.image
//  /api/minimal?width=&height=      minimal, same contract
// Contract: dims default 1242x2688, integers 100-5000, invalid -> 400;
// default size returns fixed-image bytes unchanged; cover-crop inside
// virtual-height band 2500-2950, fit=pad outside (#080808 / #000000).
const DEF_W = 1242, DEF_H = 2688;
const MIN_DIM = 100, MAX_DIM = 5000;

async function currentSid(env, request) {
  try {
    const res = await env.ASSETS.fetch(new Request(new URL("/sid.txt", request.url)));
    if (res.ok) return (await res.text()).trim() || "0";
  } catch (e) { /* fall through */ }
  return "0";
}

async function handleApi(request, env, url, style) {
  function parseDim(raw, def) {
    if (raw === null) return def;
    if (!/^\d+$/.test(raw)) return null;
    const v = parseInt(raw, 10);
    if (v < MIN_DIM || v > MAX_DIM) return null;
    return v;
  }
  const w = parseDim(url.searchParams.get("width"), DEF_W);
  const h = parseDim(url.searchParams.get("height"), DEF_H);
  if (w === null || h === null) {
    return new Response("invalid width/height: integers between 100 and 5000", {
      status: 400, headers: { "Content-Type": "text/plain; charset=utf-8" }
    });
  }
  const minimal = style === "minimal";
  const sid = await currentSid(env, request);
  const etag = minimal
    ? "\"" + sid + "-minimal-" + w + "x" + h + "\""
    : "\"" + sid + "-" + w + "x" + h + "\"";
  if (w === DEF_W && h === DEF_H) {
    const res = await env.ASSETS.fetch(new Request(
      new URL(minimal ? "/m.jpg" : "/w.jpg", request.url)));
    if (!res.ok) return new Response("asset missing", { status: 502 });
    return new Response(res.body, { headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "public, max-age=300",
      "ETag": etag
    }});
  }
  const vh = Math.round(1242 * h / w);
  const inBand = vh >= 2500 && vh <= 2950;
  const img = { width: w, height: h, fit: inBand ? "cover" : "pad", format: "jpeg", quality: 90 };
  if (!inBand) img.background = minimal ? "#000000" : "#080808";
  let res;
  try {
    res = await fetch(url.origin + (minimal ? "/master-minimal.jpg" : "/master.jpg")
      + "?sid=" + encodeURIComponent(sid), { cf: { image: img } });
  } catch (e) {
    return new Response("resize failed", { status: 502 });
  }
  if (!res.ok) return new Response("resize failed", { status: 502 });
  return new Response(res.body, { headers: {
    "Content-Type": "image/jpeg",
    "Cache-Control": "public, max-age=300",
    "ETag": etag
  }});
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/wallpaper") return handleApi(request, env, url, "archive");
    if (url.pathname === "/api/minimal") return handleApi(request, env, url, "minimal");
    return env.ASSETS.fetch(request);
  }
};

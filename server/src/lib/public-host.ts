/**
 * Talon's public address is APP_URL (talontime.andrewjeanette.com). That domain
 * is in a different Cloudflare account, so a proxy Worker there passes requests
 * to this Worker at talontime.org. See docs/DEPLOYMENT.md, "Domains".
 */

const ORIGIN_HOST = "talontime.org";
const PROXY_ZONE = "andrewjeanette.com";
/** Cloudflare sends this as CF-Connecting-IP when another zone's Worker calls us. */
const CROSS_ZONE_WORKER_IP = "2a06:98c0:3600::103";

/**
 * Sends people who open a page on talontime.org to the same page at APP_URL.
 * /api is left alone so tabs that were already open keep working. X-Talon-Proxy
 * only prevents a redirect loop; it grants nothing, so it isn't verified.
 */
export function redirectToPublicHost(request: Request, appUrl: string | undefined): Response | null {
  const url = new URL(request.url);
  if (url.hostname !== ORIGIN_HOST || isApiPath(url.pathname)) return null;
  if (request.headers.has("X-Talon-Proxy") || !appUrl?.startsWith("https://")) return null;

  const target = new URL(appUrl);
  if (target.hostname === ORIGIN_HOST) return null;
  target.pathname = url.pathname;
  target.search = url.search;
  // Temporary, so browsers don't remember it if the address changes again.
  return new Response(null, { status: 302, headers: { Location: target.href, "Cache-Control": "no-store" } });
}

export function isApiPath(pathname: string): boolean {
  return pathname === "/api" || pathname.startsWith("/api/");
}

/**
 * The visitor's IP address. X-Talon-Client-IP is believed only when Cloudflare
 * itself marks the request as coming from our proxy's zone: it sets both
 * headers checked here, so a visitor can't use this to fake an address.
 */
export function clientIp(headers: Headers): string | null {
  const connecting = headers.get("CF-Connecting-IP");
  const viaProxy = connecting === CROSS_ZONE_WORKER_IP && headers.get("CF-Worker") === PROXY_ZONE;
  return (viaProxy && headers.get("X-Talon-Client-IP")) || connecting;
}

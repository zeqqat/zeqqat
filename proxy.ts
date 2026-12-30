import { NextResponse, type NextRequest } from "next/server";
import { connectionRoute, internalMcpPath, MCP_INTERNAL_PREFIX, parseConnectionPath } from "./lib/connection-paths";
import { CATALOG_LINK, DISCOVERY_PATHS } from "./lib/discovery-paths";
import { GA_CONNECT_ORIGINS, gaMeasurementId } from "./lib/google-analytics";
import { placeOf } from "./lib/paths";
import { isRecordedPage } from "./lib/umami-pages";

// Kept in step with lib/workspace.ts (not imported: that file pulls in the
// database).
const PLACE_ORG_HEADER = "x-zq-org";
const PLACE_WS_HEADER = "x-zq-ws";
const PATH_HEADER = "x-zq-path";

// A nonce-based policy rather than 'unsafe-inline': the consent screen
// renders a client name that the client itself chose at registration, so
// script injection there is the one XSS route an attacker actually
// controls. React escapes it, and this is the second lock on that door.
function buildCsp(nonce: string, path: string): string {
  return [
    "default-src 'self'",
    // 'strict-dynamic' lets Next's own bootstrap script load the chunks it
    // needs without naming each one; CSP3 browsers ignore the host source
    // alongside it, and older ones fall back to 'self'.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    // Next injects inline <style> for its CSS; there's no nonce path for it.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https:",
    // next/font self-hosts at build time, so no font CDN is needed.
    "font-src 'self'",
    `connect-src 'self'${analyticsOrigin()}`,
    ...frameSrc(path),
    "form-action 'self'",
    frameAncestors(path),
    "base-uri 'self'",
    "object-src 'none'",
  ].join("; ");
}

// The Umami tracker posts its events back to its own origin, and Google
// Analytics to Google's (lib/google-analytics.ts). Unset (every self-hosted
// install by default) means nothing extra is allowed. gtag.js itself loads
// under 'strict-dynamic' from its nonced tag, so script-src needs nothing.
function analyticsOrigin(): string {
  let origins = "";
  const src = process.env.UMAMI_SCRIPT_URL?.trim();
  if (src) {
    try {
      origins += ` ${new URL(src).origin}`;
    } catch {
      // A bad URL adds nothing.
    }
  }
  if (gaMeasurementId()) origins += ` ${GA_CONNECT_ORIGINS.join(" ")}`;
  return origins;
}

// A blog post can show a YouTube video (lib/blog.ts). Everywhere else
// default-src keeps other sites out of frames.
function frameSrc(path: string): string[] {
  return path.startsWith("/i/blog/") ? ["frame-src 'self' https://www.youtube-nocookie.com"] : [];
}

// No page may be framed, except that Umami's heatmaps show a public page in
// a frame on Umami's own origin (lib/umami-pages.ts). Browsers that read
// frame-ancestors ignore the X-Frame-Options: DENY from next.config.ts.
function frameAncestors(path: string): string {
  const src = process.env.UMAMI_SCRIPT_URL?.trim();
  if (src && isRecordedPage(path)) {
    try {
      return `frame-ancestors 'self' ${new URL(src).origin}`;
    } catch {
      // A bad URL allows nothing.
    }
  }
  return "frame-ancestors 'none'";
}

// The blog, the /i guide pages, sitemap and robots.txt belong to zeqqat.com. A self-hosted
// install serves no blog and asks crawlers to stay out, decided here at
// runtime because the same image runs both editions.
function selfHostedOnly(path: string): NextResponse | null {
  if (process.env.ZEQQAT_EDITION === "cloud") return null;
  if (path === "/robots.txt") {
    return new NextResponse("User-agent: *\nDisallow: /\n", { headers: { "content-type": "text/plain" } });
  }
  const site = ["/blog", "/i/blog", "/i/mcp-gateway", "/i/mcp-servers", "/i/why-zeqqat", "/i/who-its-for"];
  if (path === "/sitemap.xml" || path === "/rss.xml" || DISCOVERY_PATHS.includes(path) || site.some((p) => path === p || path.startsWith(`${p}/`))) {
    return new NextResponse(null, { status: 404 });
  }
  return null;
}

function withCsp(request: NextRequest) {
  const nonce = crypto.randomUUID().replace(/-/g, "");
  const csp = buildCsp(nonce, request.nextUrl.pathname);

  // Next reads the nonce back off the request headers to stamp it onto the
  // scripts it generates itself, so the CSP has to go on both sides.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("content-security-policy", csp);

  // Which account and workspace the URL is about (lib/paths.ts). Always
  // overwritten, so a client can't send its own.
  const path = request.nextUrl.pathname;
  const place = placeOf(path);
  requestHeaders.delete(PLACE_ORG_HEADER);
  requestHeaders.delete(PLACE_WS_HEADER);
  requestHeaders.set(PATH_HEADER, path + request.nextUrl.search);
  if (place) requestHeaders.set(PLACE_ORG_HEADER, place.org);
  if (place?.kind === "workspace") requestHeaders.set(PLACE_WS_HEADER, place.ws);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("content-security-policy", csp);
  // The front page points AI registries at the catalog (lib/ai-catalog.ts).
  if (path === "/" && process.env.ZEQQAT_EDITION === "cloud") response.headers.append("link", CATALOG_LINK);
  return response;
}

export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;

  // The internal MCP handler is only reachable through a connection URL.
  if (path === MCP_INTERNAL_PREFIX || path.startsWith(`${MCP_INTERNAL_PREFIX}/`)) {
    return new NextResponse(null, { status: 404 });
  }

  const blocked = selfHostedOnly(path);
  if (blocked) return blocked;

  const conn = parseConnectionPath(path);
  if (!conn) return withCsp(request);

  // A connection URL is both the MCP endpoint and a page (naming doc v2,
  // section 8). Vary: Accept on every response, so a cache in front of us
  // (Cloudflare) never hands cached HTML to an MCP client.
  const route = connectionRoute(request.method, request.headers.get("accept"));
  if (route === "mcp") {
    const url = request.nextUrl.clone();
    url.pathname = internalMcpPath(conn);
    const response = NextResponse.rewrite(url);
    response.headers.set("vary", "Accept");
    return response;
  }
  if (route === "page") {
    // Next builds the Vary header of a rendered page itself and drops this
    // one. What keeps a cache from storing the HTML is that every page is
    // dynamic and served `Cache-Control: private, no-store`; the MCP and
    // 405 responses, the ones a cache could otherwise mix up, carry
    // Vary: Accept.
    const response = withCsp(request);
    response.headers.set("vary", "Accept");
    return response;
  }
  return new NextResponse(null, { status: 405, headers: { allow: "GET, POST", vary: "Accept" } });
}

export const config = {
  matcher: [
    // Connection URLs always go through the proxy, prefetch or not: the
    // method and Accept header decide whether they get MCP or a page.
    "/:org/mcp/:name/:id",
    "/mcp-internal/:path*",
    // Static assets are served straight from disk and carry no markup, so
    // there's nothing for a policy to protect there.
    // Prefetches too: the page they fetch depends on which account and
    // workspace the URL names, which the proxy passes on.
    "/((?!_next/static|_next/image|favicon.ico).*)",
  ],
};

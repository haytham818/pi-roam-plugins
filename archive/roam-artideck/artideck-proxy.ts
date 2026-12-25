// The server-side proxy that serves Artideck's viewer inside Pi Roam's own origin: the side panel opens an
// Artideck artifact at Pi Roam's /embed/... path, whose HTML points its assets at /x/roam.artideck/proxy/..., calls
// the /api/... routes through this proxy and opens the viewer's WebSocket at /ws through this proxy's socket. The
// response's CSP frame-ancestors is rewritten so Pi Roam may frame it; everything else stays as Artideck served it.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { join } from "node:path";
import type { Ctx, JsonValue } from "@earendil-works/pi-roam/v1";
import {
	type HttpContribution,
	type HttpRequest,
	type HttpResponse,
	WebSocket,
	type WebSocketHandle,
} from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { type ArtideckRuntime, artideckServerHomes } from "./artideck-cli.ts";
import { roamArtideckPlugin } from "./plugin.ts";

/** The plugin's static proxy path under `/x/<plugin>/`: assets rewritten from Artideck's root paths load here. */
export const PROXY_PREFIX = roamArtideckPlugin.route("proxy");

/** The route the page calls with its bearer sign-in to set the cookie native iframe requests carry. */
export const AUTH_PATH = roamArtideckPlugin.route("auth");

/** The cookie name the proxy routes and WebSocket read: the person's Pi sign-in token, kept HttpOnly. */
const COOKIE_NAME = "roam_artideck";

/** How long a verified token is trusted in memory before asking the sign-ins again. */
const TOKEN_CACHE_MS = 15_000;

/** The viewer app's asset tags whose root-relative URLs are rewritten to the proxy prefix. */
const ASSET_TAG = "script|img|source|video|audio|track|embed|input|iframe";

/** The largest request body the proxy reads (Artideck comment images and API JSON). */
const MAX_REQUEST_BYTES = 64 * 1024 * 1024;

/** The largest upstream response the proxy reads (viewer chunks, previews and media). */
const MAX_RESPONSE_BYTES = 128 * 1024 * 1024;

/** A resolved Artideck server. */
type Upstream = {
	/** Loopback address to connect to. */
	readonly host: string;
	readonly port: number;
	/** The host name Artideck prints and accepts in `Host`. */
	readonly urlHost: string;
};

/** A JSON response for the proxy. */
function json(status: number, value: JsonValue): HttpResponse {
	return { kind: "json", status, value };
}

/** Whether `host` names this machine's loopback. */
function isLoopback(host: string): boolean {
	const bare = host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;
	return bare === "127.0.0.1" || bare === "localhost" || bare === "::1";
}

/** A host formatted for a URL authority. */
function hostForUrl(host: string): string {
	return host.includes(":") && !host.startsWith("[") ? `[${host}]` : host;
}

/** Reads Artideck's `server-info` from its server home candidates; undefined when no valid server is recorded. */
function readUpstream(runtime: ArtideckRuntime): Upstream | undefined {
	for (const home of artideckServerHomes(runtime)) {
		let raw: string;
		try {
			raw = readFileSync(join(home, "server-info"), "utf8");
		} catch {
			continue;
		}
		let info: unknown;
		try {
			info = JSON.parse(raw);
		} catch {
			continue;
		}
		if (typeof info !== "object" || info === null) continue;
		const record = info as {
			readonly host?: unknown;
			readonly port?: unknown;
			readonly urlHost?: unknown;
		};
		const host = typeof record.host === "string" ? record.host.trim().toLowerCase() : "";
		const port = typeof record.port === "number" ? record.port : Number.NaN;
		if (!isLoopback(host) || !Number.isInteger(port) || port < 1 || port > 65535) continue;
		const rawUrlHost = typeof record.urlHost === "string" ? record.urlHost.trim().toLowerCase() : "";
		const urlHost = isLoopback(rawUrlHost) ? rawUrlHost.replace(/^\[|\]$/g, "") : host.replace(/^\[|\]$/g, "");
		return {
			host: host === "localhost" ? "127.0.0.1" : host.replace(/^\[|\]$/g, ""),
			port,
			urlHost,
		};
	}
	return undefined;
}

/** A small page shown in the panel while no Artideck server runs; it reloads itself once the server is up. */
const OFFLINE_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Artideck</title>
<style>
  :root { color-scheme: light dark; --bg: #fafafa; --fg: #18181b; --muted: #71717a; --card: #fff; --line: #e4e4e7; }
  @media (prefers-color-scheme: dark) { :root { --bg: #09090b; --fg: #f4f4f5; --muted: #a1a1aa; --card: #18181b; --line: #27272a; } }
  html, body { height: 100%; margin: 0; }
  body { display: grid; place-items: center; padding: 24px; background: var(--bg); color: var(--fg); font: 14px/1.5 system-ui, sans-serif; }
  main { max-width: 360px; padding: 20px; text-align: center; background: var(--card); border: 1px solid var(--line); border-radius: 12px; }
  h1 { margin: 0 0 8px; font-size: 15px; }
  p { margin: 0; color: var(--muted); }
  code { font: 12px/1.4 ui-monospace, monospace; }
</style>
</head>
<body>
<main>
  <h1>Artideck is not running</h1>
  <p>Start it with <code>adeck start</code>, or ask the agent to open an artifact. This panel reloads when it is up.</p>
</main>
<script>setTimeout(function () { location.reload(); }, 2000);</script>
</body>
</html>`;

/** The small same-origin script injected into the viewer page: keep its home links from leaving the panel. */
const SHIM_JS = `(function () {
  if (window.__roamArtideckShim) return;
  window.__roamArtideckShim = true;
  // Pi Roam's HTTP baseline refuses cross-site byte responses; sandboxed artifact iframes with an opaque origin
  // request their runtime scripts and assets as cross-site, so keep them same-origin (still sandboxed).
  function withSameOrigin(value) {
    if (typeof value !== "string") return value;
    if (/\\ballow-same-origin\\b/.test(value)) return value;
    return value.length === 0 ? "allow-same-origin" : value + " allow-same-origin";
  }
  var setAttribute = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (name, value) {
    if (String(name).toLowerCase() === "sandbox") value = withSameOrigin(String(value));
    return setAttribute.call(this, name, value);
  };
  try {
    var sandboxDescriptor = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, "sandbox");
    if (sandboxDescriptor && sandboxDescriptor.get && sandboxDescriptor.set) {
      Object.defineProperty(HTMLIFrameElement.prototype, "sandbox", {
        configurable: sandboxDescriptor.configurable,
        enumerable: sandboxDescriptor.enumerable,
        get: sandboxDescriptor.get,
        set: function (value) {
          sandboxDescriptor.set.call(this, withSameOrigin(String(value)));
        },
      });
    }
  } catch (error) {}
  if (window.MutationObserver) {
    var observer = new MutationObserver(function (records) {
      for (var i = 0; i < records.length; i++) {
        var added = records[i].addedNodes;
        for (var j = 0; j < added.length; j++) {
          var node = added[j];
          if (!node || node.nodeType !== 1) continue;
          if (node.tagName === "IFRAME" && node.getAttribute("sandbox") !== null) {
            setAttribute.call(node, "sandbox", node.getAttribute("sandbox"));
          }
          var frames = node.querySelectorAll ? node.querySelectorAll("iframe[sandbox]") : [];
          for (var k = 0; k < frames.length; k++) {
            setAttribute.call(frames[k], "sandbox", frames[k].getAttribute("sandbox"));
          }
        }
      }
    });
    observer.observe(document.documentElement || document, { childList: true, subtree: true });
  }
  function normalizeUrl(url) {
    if (typeof url !== "string") return url;
    try {
      var parsed = new URL(url, window.location.href);
      if (parsed.origin === window.location.origin && parsed.pathname === "/" && !parsed.search && !parsed.hash) {
        return "/index.html";
      }
    } catch (error) {}
    return url;
  }
  var pushState = window.history.pushState;
  window.history.pushState = function (state, title, url) {
    return pushState.call(this, state, title, normalizeUrl(url));
  };
  var replaceState = window.history.replaceState;
  window.history.replaceState = function (state, title, url) {
    return replaceState.call(this, state, title, normalizeUrl(url));
  };
  window.addEventListener(
    "click",
    function (event) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      var node = event.target;
      var anchor = node && node.closest ? node.closest("a[href]") : null;
      if (!anchor) return;
      var href = anchor.getAttribute("href");
      if (href === "/" || href === "") anchor.setAttribute("href", "/index.html");
    },
    true,
  );
})();
`;

/** Rewrites root-relative asset attributes of `tagPattern` to the proxy prefix. */
function prefixAttributes(html: string, tagPattern: string, attr: string, prefix: string): string {
	const re = new RegExp(`(<(?:${tagPattern})\\b[^>]*?\\b${attr}=)(["'])\\/(?!\\/)`, "gi");
	return html.replace(re, (_match, lead: string, quote: string) => `${lead}${quote}${prefix}/`);
}

/** The viewer page's HTML with its assets under the proxy prefix and its embed parent set to Pi Roam's origin. */
export function rewriteHtml(html: string, origin: string, prefix: string): string {
	const viewer = /<script\b[^>]*\bsrc=["']\/index\.js["']/i.test(html) || /data-ryugi-artifact-id=/i.test(html);
	let out = prefixAttributes(html, ASSET_TAG, "src", prefix);
	out = prefixAttributes(out, "link", "href", prefix);
	out = out.replace(
		/(\bposter=)(["'])\/(?!\/)/gi,
		(_match, lead: string, quote: string) => `${lead}${quote}${prefix}/`,
	);
	if (!viewer) return out;
	const safeOrigin = origin.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
	out = out.replace(/data-ryugi-embed-parent="[^"]*"/g, `data-ryugi-embed-parent="${safeOrigin}"`);
	const shim = `<script src="${prefix}/_roam-artideck.js"></script>`;
	if (/<head\b[^>]*>/i.test(out)) {
		out = out.replace(/<head\b[^>]*>/i, (match) => `${match}\n    ${shim}`);
	} else if (/<html\b[^>]*>/i.test(out)) {
		out = out.replace(/<html\b[^>]*>/i, (match) => `${match}\n<head>${shim}</head>`);
	}
	return out;
}

/** Rewrites root-relative `url(...)` and `@import` references in a stylesheet to the proxy prefix. */
export function rewriteCss(css: string, prefix: string): string {
	return css
		.replace(/url\((\s*["']?)\/(?!\/)/gi, (_match, lead: string) => `url(${lead}${prefix}/`)
		.replace(/@import\s+(["'])\/(?!\/)/gi, (_match, quote: string) => `@import ${quote}${prefix}/`);
}

/** Rewrites a CSP's `frame-ancestors` to allow Pi Roam's own page to frame the response. */
export function rewriteCsp(value: string): string {
	const directives = value
		.split(";")
		.map((part) => part.trim())
		.filter((part) => part.length > 0);
	let found = false;
	const out: string[] = [];
	for (const directive of directives) {
		if (/^frame-ancestors(?:\s|$)/i.test(directive)) {
			if (!found) {
				out.push("frame-ancestors 'self'");
				found = true;
			}
			continue;
		}
		if (/^sandbox(?:\s|$)/i.test(directive) && !/\ballow-same-origin\b/i.test(directive)) {
			out.push(`${directive} allow-same-origin`);
			continue;
		}
		out.push(directive);
	}
	if (!found) out.push("frame-ancestors 'self'");
	return out.join("; ");
}

/** A response header's first string value, or undefined. */
function headerFirst(headers: Record<string, unknown>, name: string): string | undefined {
	const value = headers[name];
	if (typeof value === "string") return value;
	if (Array.isArray(value) && typeof value[0] === "string") return value[0];
	return undefined;
}

/** Copies the upstream response headers worth keeping, without the hop-by-hop or length ones. */
function keptHeaders(upstreamHeaders: Record<string, unknown>): Record<string, string> {
	const headers: Record<string, string> = {};
	const drop = new Set([
		"connection",
		"keep-alive",
		"proxy-connection",
		"transfer-encoding",
		"upgrade",
		"content-length",
		"content-encoding",
		"set-cookie",
		"content-security-policy",
		"x-frame-options",
	]);
	for (const [name, value] of Object.entries(upstreamHeaders)) {
		const lower = name.toLowerCase();
		if (drop.has(lower) || value === undefined) continue;
		const text = Array.isArray(value) ? value.join(", ") : String(value);
		if (text.length === 0) continue;
		headers[lower] = text;
	}
	return headers;
}

/** The response for a stopped Artideck server: the reload page for navigations, 503 JSON for requests. */
function offlineResponse(request: HttpRequest): HttpResponse {
	const accept = request.headers.get("accept") ?? "";
	const page =
		request.path.startsWith("/embed/") ||
		/^\/(?:artboard|document|whiteboard|html|slides|report|storyboard|table|verify)\//.test(request.path);
	if (request.method === "GET" && (page || accept.includes("text/html"))) {
		return {
			kind: "html",
			status: 200,
			body: OFFLINE_HTML,
			headers: {
				"cache-control": "no-store",
				"content-security-policy": "frame-ancestors 'self'",
			},
		};
	}
	return json(503, { ok: false, error: "roam-artideck: Artideck's server is not running" });
}

/** Reads a request's body as one buffer, bounded by `MAX_REQUEST_BYTES`. */
async function readBody(request: HttpRequest): Promise<Buffer> {
	const chunks: Buffer[] = [];
	for await (const chunk of request.body(MAX_REQUEST_BYTES)) chunks.push(Buffer.from(chunk));
	return Buffer.concat(chunks);
}

/** Fetches one upstream Artideck response, buffered. */
function fetchUpstream(
	upstream: Upstream,
	method: string,
	path: string,
	headers: Record<string, string>,
	body: Buffer | undefined,
	signal: AbortSignal | undefined,
): Promise<{ readonly status: number; readonly headers: Record<string, unknown>; readonly body: Buffer }> {
	return new Promise((resolve, reject) => {
		const req = httpRequest(
			{
				host: upstream.host,
				port: upstream.port,
				method,
				path,
				headers,
			},
			(res) => {
				const chunks: Buffer[] = [];
				let total = 0;
				res.on("data", (chunk: Buffer) => {
					total += chunk.length;
					if (total > MAX_RESPONSE_BYTES) {
						req.destroy(new Error("Artideck response too large"));
						return;
					}
					chunks.push(chunk);
				});
				res.on("end", () => {
					resolve({
						status: res.statusCode ?? 502,
						headers: res.headers as Record<string, unknown>,
						body: Buffer.concat(chunks),
					});
				});
				res.on("error", reject);
			},
		);
		req.on("error", reject);
		const onAbort = () => req.destroy(new Error("aborted"));
		if (signal?.aborted === true) {
			onAbort();
			return;
		}
		signal?.addEventListener("abort", onAbort, { once: true });
		req.on("close", () => signal?.removeEventListener("abort", onAbort));
		if (body !== undefined && body.length > 0) req.write(body);
		req.end();
	});
}

/** Rewrites an upstream redirect's Location to a path on Pi Roam's origin. */
function rewriteLocation(location: string | undefined, upstream: Upstream): string | undefined {
	if (location === undefined) return undefined;
	if (!/^https?:\/\//i.test(location)) return location;
	try {
		const parsed = new URL(location);
		const sameHost = isLoopback(parsed.hostname) && Number(parsed.port || 80) === upstream.port;
		return sameHost ? `${parsed.pathname}${parsed.search}${parsed.hash}` : location;
	} catch {
		return location;
	}
}

/** Whether `path` (without its leading slash) is one of Artideck's content-token paths, which are public
 * capability URLs so sandboxed artifact iframes can load their runtime and assets without cookies. */
function isPublicContent(path: string): boolean {
	if (!path.startsWith("c/")) return false;
	const rest = path.slice(2);
	const slash = rest.indexOf("/");
	if (slash <= 0) return false;
	const token = rest.slice(0, slash);
	if (!/^[A-Za-z0-9_-]+$/.test(token)) return false;
	const lower = rest.toLowerCase();
	return !(lower.includes("..") || lower.includes("%2e") || lower.includes("%2f") || lower.includes("%5c"));
}

/** The absolute loopback origins Artideck prints for its own main server. */
function loopbackOrigins(upstream: Upstream): string[] {
	const hosts = new Set([upstream.host, upstream.urlHost, "localhost", "127.0.0.1", "::1"]);
	const origins: string[] = [];
	for (const host of hosts) {
		for (const scheme of ["http", "https"]) {
			origins.push(`${scheme}://${hostForUrl(host)}:${upstream.port}`);
		}
	}
	return origins.sort((a, b) => b.length - a.length);
}

/** Rewrites absolute loopback URLs in text to the proxy prefix, so links and assets stay on Pi Roam's origin. */
function rewriteLoopback(text: string, upstream: Upstream, prefix: string): string {
	let out = text;
	for (const origin of loopbackOrigins(upstream)) out = out.replaceAll(origin, prefix);
	return out;
}

/** Rewrites JSON values: strips the board server's loopback port/path so Artideck falls back to the proxied content
 * base, and rewrites absolute loopback URLs to the proxy prefix. */
function rewriteJson(value: unknown, upstream: Upstream, prefix: string): unknown {
	if (typeof value === "string") return rewriteLoopback(value, upstream, prefix);
	if (Array.isArray(value)) return value.map((item) => rewriteJson(item, upstream, prefix));
	if (value !== null && typeof value === "object") {
		const out: Record<string, unknown> = {};
		for (const [key, item] of Object.entries(value)) {
			if (key === "boardPort" || key === "boardPath") continue;
			out[key] = rewriteJson(item, upstream, prefix);
		}
		return out;
	}
	return value;
}

/** The token of a `Cookie` header's named cookie, decoded, or undefined. */
function cookieToken(header: string | null, name: string): string | undefined {
	if (header === null) return undefined;
	for (const part of header.split(";")) {
		const at = part.indexOf("=");
		if (at < 0) continue;
		if (part.slice(0, at).trim() !== name) continue;
		const value = part.slice(at + 1).trim();
		try {
			return value.length > 0 ? decodeURIComponent(value) : undefined;
		} catch {
			return undefined;
		}
	}
	return undefined;
}

/** The token of an `Authorization: Bearer <token>` header, or undefined. */
function bearerToken(header: string | null): string | undefined {
	if (header === null) return undefined;
	const match = /^Bearer\s+(.+)$/i.exec(header.trim());
	return match?.[1];
}

/** Makes the cookie header that carries `token` for Pi Roam's origin. */
function authCookie(token: string, origin: string): string {
	const secure = origin.startsWith("https:") ? "; Secure" : "";
	return `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000${secure}`;
}

/**
 * Whether `request` carries a valid Pi sign-in token, in the proxy's cookie or as a bearer token. Native iframe loads
 * and WebSocket upgrades carry the cookie; a fetch or test may carry the bearer token.
 */
async function authorized(request: HttpRequest, ctx: Ctx, cache: Map<string, number>): Promise<boolean> {
	const token =
		cookieToken(request.headers.get("cookie"), COOKIE_NAME) ?? bearerToken(request.headers.get("authorization"));
	if (token === undefined) return false;
	const key = createHash("sha256").update(token).digest("hex");
	const now = Date.now();
	const until = cache.get(key);
	if (until !== undefined && until > now) return true;
	const signIns = await ctx.get(SignIns, {});
	const principal = await signIns.verify(token, ctx);
	if (principal?.kind !== "person") return false;
	if (cache.size > 256) cache.clear();
	cache.set(key, now + TOKEN_CACHE_MS);
	return true;
}

/** Proxies one HTTP request to Artideck and turns its answer into a Pi Roam Http response. */
async function proxyRequest(
	runtime: ArtideckRuntime,
	request: HttpRequest,
	ctx: Ctx,
	upstreamPath: string,
): Promise<HttpResponse> {
	const upstream = readUpstream(runtime);
	if (upstream === undefined) return offlineResponse(request);
	const upstreamHost = `${hostForUrl(upstream.urlHost)}:${upstream.port}`;
	const upstreamOrigin = `http://${upstreamHost}`;
	const headers: Record<string, string> = {
		host: upstreamHost,
		"accept-encoding": "identity",
	};
	for (const name of [
		"accept",
		"accept-language",
		"content-type",
		"user-agent",
		"sec-fetch-site",
		"sec-fetch-mode",
		"sec-fetch-dest",
	]) {
		const value = request.headers.get(name);
		if (value !== null) headers[name] = value;
	}
	const originHeader = request.headers.get("origin");
	if (originHeader !== null) headers.origin = upstreamOrigin;
	const refererHeader = request.headers.get("referer");
	if (refererHeader !== null) {
		try {
			const parsed = new URL(refererHeader);
			headers.referer = `${upstreamOrigin}${parsed.pathname}${parsed.search}`;
		} catch {
			headers.referer = upstreamOrigin;
		}
	}
	const needsBody = request.method !== "GET" && request.method !== "HEAD";
	let body: Buffer | undefined;
	if (needsBody) {
		body = await readBody(request);
		headers["content-length"] = String(body.length);
	}
	let upstreamResponse: Awaited<ReturnType<typeof fetchUpstream>>;
	try {
		upstreamResponse = await fetchUpstream(upstream, request.method, upstreamPath, headers, body, ctx.abortSignal);
	} catch (error) {
		const code = (error as { readonly code?: unknown })?.code;
		if (code === "ECONNREFUSED" || code === "EHOSTUNREACH" || code === "ECONNRESET") {
			return offlineResponse(request);
		}
		if (ctx.abortSignal?.aborted === true) return { kind: "error", status: 499 };
		return json(502, { ok: false, error: "roam-artideck: Artideck did not answer" });
	}
	const status = upstreamResponse.status;
	const contentType = headerFirst(upstreamResponse.headers, "content-type") ?? "";
	const type = contentType.toLowerCase();
	const responseHeaders = keptHeaders(upstreamResponse.headers);
	const csp = headerFirst(upstreamResponse.headers, "content-security-policy");

	if (status >= 300 && status < 400) {
		const location = rewriteLocation(headerFirst(upstreamResponse.headers, "location"), upstream);
		if (location !== undefined) {
			return {
				kind: "redirect",
				status: status === 303 || status === 307 ? status : 302,
				to: location,
			};
		}
	}
	if (type.includes("text/html")) {
		const text = upstreamResponse.body.toString("utf8");
		const rewritten = rewriteHtml(text, request.origin, PROXY_PREFIX);
		return {
			kind: "html",
			status,
			body: rewritten,
			headers: {
				...responseHeaders,
				"content-security-policy": rewriteCsp(csp ?? "default-src 'self'"),
			},
		};
	}
	if (type.includes("text/css") && status >= 200 && status < 300) {
		const text = rewriteLoopback(
			rewriteCss(upstreamResponse.body.toString("utf8"), PROXY_PREFIX),
			upstream,
			PROXY_PREFIX,
		);
		const out = Buffer.from(text, "utf8");
		return {
			kind: "bytes",
			inline: true,
			mime: contentType,
			size: out.length,
			ranges: true,
			headers: responseHeaders,
			read: async (offset, length) => out.subarray(offset, offset + length),
		};
	}
	if (type.includes("application/json") && status >= 200 && status < 300) {
		try {
			const parsed: unknown = JSON.parse(upstreamResponse.body.toString("utf8"));
			const rewritten = rewriteJson(parsed, upstream, PROXY_PREFIX);
			const out = Buffer.from(JSON.stringify(rewritten), "utf8");
			return {
				kind: "bytes",
				inline: true,
				mime: contentType,
				size: out.length,
				ranges: true,
				headers: responseHeaders,
				read: async (offset, length) => out.subarray(offset, offset + length),
			};
		} catch {
			// fall through to the raw bytes answer below
		}
	}
	if (status >= 200 && status < 300) {
		if (status === 204 || status === 205) return { kind: "json", status, value: null };
		const out = upstreamResponse.body;
		return {
			kind: "bytes",
			inline: true,
			mime: contentType.length > 0 ? contentType : "application/octet-stream",
			size: out.length,
			ranges: true,
			headers: responseHeaders,
			read: async (offset, length) => out.subarray(offset, offset + length),
		};
	}
	if (type.includes("application/json")) {
		try {
			return json(status, JSON.parse(upstreamResponse.body.toString("utf8")) as JsonValue);
		} catch {
			// fall through to the plain error answer below
		}
	}
	const text = upstreamResponse.body.toString("utf8").trim();
	return { kind: "error", status, message: text.length > 0 ? text.slice(0, 400) : undefined };
}

/** The `Origin` header Artideck's WebSocket checks: its listener's loopback host, not its printed `localhost` name. */
export function socketUpstreamOrigin(upstream: { readonly host: string; readonly port: number }): string {
	return `http://${hostForUrl(upstream.host)}:${upstream.port}`;
}

/** Proxies one WebSocket connection to Artideck's `/ws` endpoints. */
function proxySocket(runtime: ArtideckRuntime, socket: WebSocketHandle, request: HttpRequest, ctx: Ctx): void {
	const upstream = readUpstream(runtime);
	if (upstream === undefined) {
		socket.close(1011, "Artideck server is not running");
		return;
	}
	const upstreamOrigin = socketUpstreamOrigin(upstream);
	const search = request.query.toString();
	const path = `${request.path}${search.length > 0 ? `?${search}` : ""}`;
	const upstreamWs = new WebSocket(`ws://${hostForUrl(upstream.host)}:${upstream.port}${path}`, {
		headers: { Origin: upstreamOrigin },
		handshakeTimeout: 10_000,
	});
	const queued: Array<{ readonly data: unknown; readonly binary: boolean }> = [];
	let ended = false;
	const end = (code = 1000, reason = "") => {
		if (ended) return;
		ended = true;
		ctx.abortSignal?.removeEventListener("abort", onAbort);
		try {
			if (upstreamWs.readyState === WebSocket.OPEN || upstreamWs.readyState === WebSocket.CONNECTING) {
				upstreamWs.close(code, reason);
			}
		} catch {
			// already gone
		}
		try {
			if (socket.readyState === socket.OPEN || socket.readyState === socket.CONNECTING) socket.close(code, reason);
		} catch {
			// already gone
		}
	};
	const onAbort = () => end(1000, "Pi Roam closed the pane");
	ctx.abortSignal?.addEventListener("abort", onAbort, { once: true });
	upstreamWs.on("open", () => {
		for (const item of queued.splice(0)) {
			if (item.binary) upstreamWs.send(item.data as Buffer, { binary: true });
			else upstreamWs.send(String(item.data), { binary: false });
		}
	});
	upstreamWs.on("message", (data: string | Buffer | Buffer[] | ArrayBuffer, isBinary: boolean) => {
		if (socket.readyState !== socket.OPEN) return;
		if (isBinary) socket.send(data as Buffer, { binary: true });
		else socket.send(data.toString(), { binary: false });
	});
	upstreamWs.on("close", (code: number, reason: Buffer) => end(code, reason.toString()));
	upstreamWs.on("error", () => end(1011, "Artideck socket failed"));
	socket.on("message", (data: string | Buffer | Buffer[] | ArrayBuffer, isBinary: boolean) => {
		if (upstreamWs.readyState === WebSocket.OPEN) {
			if (isBinary) upstreamWs.send(data as Buffer, { binary: true });
			else upstreamWs.send(data.toString(), { binary: false });
		} else if (upstreamWs.readyState === WebSocket.CONNECTING) {
			queued.push({ data, binary: isBinary });
		}
	});
	socket.on("close", () => end());
	socket.on("error", () => end(1011, "Pi Roam socket failed"));
}

/** The HTTP and socket contributions that proxy Artideck's viewer and API through Pi Roam's origin. */
export function artideckProxy(runtime: () => ArtideckRuntime): HttpContribution {
	const tokens = new Map<string, number>();
	const withQuery = (request: HttpRequest, path: string): string => {
		const search = request.query.toString();
		return `${path}${search.length > 0 ? `?${search}` : ""}`;
	};
	const guarded = (
		handler: (request: HttpRequest, ctx: Ctx) => Promise<HttpResponse>,
	): { readonly public: true; readonly handler: (request: HttpRequest, ctx: Ctx) => Promise<HttpResponse> } => ({
		public: true,
		handler: async (request, ctx) => {
			if (!(await authorized(request, ctx, tokens))) {
				return json(401, { ok: false, error: "roam-artideck: sign in to view Artideck" });
			}
			return handler(request, ctx);
		},
	});
	const api = guarded((request, ctx) => proxyRequest(runtime(), request, ctx, withQuery(request, request.path)));
	const routes: Record<
		string,
		| { readonly public: true; readonly handler: (request: HttpRequest, ctx: Ctx) => Promise<HttpResponse> }
		| ((request: HttpRequest, ctx: Ctx) => Promise<HttpResponse>)
	> = {
		[`POST ${AUTH_PATH}`]: async (request, ctx) => {
			if (ctx.principal?.kind !== "person") return json(401, { ok: false, error: "roam-artideck: sign in first" });
			const token = bearerToken(request.headers.get("authorization"));
			if (token === undefined) return json(401, { ok: false, error: "roam-artideck: no sign-in token" });
			return {
				kind: "json",
				value: { ok: true },
				headers: { "set-cookie": authCookie(token, request.origin), "cache-control": "no-store" },
			};
		},
		[`GET ${PROXY_PREFIX}/*`]: {
			public: true,
			handler: async (request, ctx) => {
				const rest = request.params["*"] ?? "";
				if (rest === "_roam-artideck.js") {
					if (!(await authorized(request, ctx, tokens))) {
						return json(401, { ok: false, error: "roam-artideck: sign in to view Artideck" });
					}
					const script = Buffer.from(SHIM_JS, "utf8");
					return {
						kind: "bytes",
						inline: true,
						mime: "application/javascript; charset=utf-8",
						size: script.length,
						headers: { "cache-control": "no-store" },
						read: async (offset, length) => script.subarray(offset, offset + length),
					};
				}
				// Artideck's sandboxed artifact iframes have an opaque origin, so their runtime scripts and content
				// requests carry no cookie; /c/<contentToken>/... is already an unguessable capability URL.
				if (!rest.startsWith("c/") && !(await authorized(request, ctx, tokens))) {
					return json(401, { ok: false, error: "roam-artideck: sign in to view Artideck" });
				}
				return proxyRequest(runtime(), request, ctx, withQuery(request, `/${rest}`));
			},
		},
		"GET /embed/:type/:id": guarded((request, ctx) =>
			proxyRequest(runtime(), request, ctx, withQuery(request, request.path)),
		),
		"GET /index.html": guarded((request, ctx) =>
			proxyRequest(runtime(), request, ctx, withQuery(request, "/index.html")),
		),
		"GET /api/*": api,
		"POST /api/*": api,
		"PUT /api/*": api,
		"PATCH /api/*": api,
		"DELETE /api/*": api,
		"GET /c/*": {
			public: true,
			handler: (request, ctx) => {
				if (!isPublicContent(request.path.slice(1))) {
					return Promise.resolve(json(404, { ok: false, error: "roam-artideck: not found" }));
				}
				return proxyRequest(runtime(), request, ctx, withQuery(request, request.path));
			},
		},
		"GET /_ryugi/*": api,
	};
	for (const type of [
		"artboard",
		"document",
		"whiteboard",
		"html",
		"slides",
		"report",
		"storyboard",
		"table",
		"verify",
	]) {
		routes[`GET /${type}/:id`] = api;
	}
	return {
		routes,
		sockets: {
			"/ws/*": {
				public: true,
				handler: async (socket, request, ctx) => {
					if (!(await authorized(request, ctx, tokens))) {
						socket.close(4401, "unauthorized");
						return;
					}
					proxySocket(runtime(), socket, request, ctx);
				},
			},
		},
	};
}

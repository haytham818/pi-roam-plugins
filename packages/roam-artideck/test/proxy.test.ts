// The Artideck proxy: its HTML, CSS and CSP rewrites, and the Pi routes that serve Artideck's viewer, API and static
// assets through Pi Roam's own origin (and answer offline when no Artideck server runs).

import assert from "node:assert/strict";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import {
	owner,
	type PagePerson,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { PROXY_PREFIX, rewriteCsp, rewriteCss, rewriteHtml, socketUpstreamOrigin } from "../artideck-proxy.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

it("rewrites HTML asset URLs, the embed parent and the CSP for Pi Roam framing", () => {
	const html = `<!doctype html>
<html data-ryugi-artifact-id="test"><head>
<script type="module" crossorigin src="/index.js"></script>
<link rel="modulepreload" href="/route-abc.js">
<link rel="stylesheet" href="/route.css">
</head><body data-ryugi-embed-parent="https://artideck.dev" data-ryugi-artifact-id="test"><img src="/app-icon.png"></body></html>`;
	const out = rewriteHtml(html, "https://pi.example", "/x/roam.artideck/proxy");
	assert.ok(out.includes('src="/x/roam.artideck/proxy/index.js"'), out);
	assert.ok(out.includes('href="/x/roam.artideck/proxy/route-abc.js"'), out);
	assert.ok(out.includes('href="/x/roam.artideck/proxy/route.css"'), out);
	assert.ok(out.includes('src="/x/roam.artideck/proxy/app-icon.png"'), out);
	assert.ok(out.includes('<script src="/x/roam.artideck/proxy/_roam-artideck.js"></script>'), out);
	assert.ok(out.includes('data-ryugi-embed-parent="https://pi.example"'), out);
	assert.equal(
		rewriteCsp("default-src 'self'; frame-ancestors 'none'; style-src 'self' 'unsafe-inline'"),
		"default-src 'self'; frame-ancestors 'self'; style-src 'self' 'unsafe-inline'",
	);
	assert.equal(
		rewriteCsp("sandbox allow-scripts allow-modals; frame-ancestors 'none'"),
		"sandbox allow-scripts allow-modals allow-same-origin; frame-ancestors 'self'",
	);
	assert.equal(
		rewriteCss('a{background:url(/bg.png)} @import "/a.css";', "/p"),
		'a{background:url(/p/bg.png)} @import "/p/a.css";',
	);
	// Artideck's WebSocket refuses an Origin naming localhost; it wants its listener's loopback host.
	assert.equal(socketUpstreamOrigin({ host: "127.0.0.1", port: 27319 }), "http://127.0.0.1:27319");
});

let t: TestServer;
let user: PagePerson;
let token: string;
let upstream: Server;
let upstreamPort: number;
const seen: {
	readonly method: string;
	readonly url: string;
	readonly body: string;
	readonly headers: IncomingMessage["headers"];
}[] = [];

/** Starts the fake Artideck server and writes its `server-info` under the test Pi's home. */
async function startUpstream(): Promise<void> {
	seen.length = 0;
	upstream = createServer((req: IncomingMessage, res: ServerResponse) => {
		let body = "";
		req.on("data", (chunk: Buffer) => {
			body += chunk.toString("utf8");
		});
		req.on("end", () => {
			const url = req.url ?? "/";
			seen.push({ method: req.method ?? "GET", url, body, headers: req.headers });
			if (url === "/index.html" || url === "/") {
				res.writeHead(200, {
					"content-type": "text/html; charset=utf-8",
					"content-security-policy": "default-src 'self'; frame-ancestors 'none'",
				});
				res.end(
					`<!doctype html><html><head><script type="module" src="/index.js"></script></head><body>Library</body></html>`,
				);
				return;
			}
			if (url.startsWith("/embed/document/test")) {
				res.writeHead(200, {
					"content-type": "text/html; charset=utf-8",
					"content-security-policy":
						"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
					"x-kept": "yes",
				});
				res.end(
					`<!doctype html><html data-ryugi-artifact-id="test"><head><script type="module" src="/index.js"></script><link rel="stylesheet" href="/route.css"></head><body data-ryugi-embed-parent="https://artideck.dev"><a href="/">Home</a></body></html>`,
				);
				return;
			}
			if (url === "/index.js") {
				res.writeHead(200, { "content-type": "application/javascript; charset=utf-8" });
				res.end("console.log('viewer');");
				return;
			}
			if (url === "/route.css") {
				res.writeHead(200, { "content-type": "text/css; charset=utf-8" });
				res.end("body{background:url(/bg.png)}");
				return;
			}
			if (url === "/api/artifacts") {
				res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
				res.end(JSON.stringify({ project: "proj", artifacts: [] }));
				return;
			}
			if (url === "/api/artifacts/artboard/test") {
				res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
				res.end(
					JSON.stringify({
						contentBase: "/c/token123/artboard/test/",
						boardPort: 27329,
						boardPath: "/c/artboard/test/",
						link: `http://localhost:${upstreamPort}/document/abc`,
					}),
				);
				return;
			}
			if (url.startsWith("/c/token123/")) {
				res.writeHead(200, {
					"content-type": "text/javascript; charset=utf-8",
					"access-control-allow-origin": "*",
				});
				res.end("console.log('runtime');");
				return;
			}
			if (url === "/api/echo") {
				res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
				res.end(
					JSON.stringify({
						method: req.method,
						body,
						origin: req.headers.origin ?? null,
						host: req.headers.host ?? null,
					}),
				);
				return;
			}
			if (url === "/document/test") {
				res.writeHead(302, { location: `http://localhost:${upstreamPort}/document/abc` });
				res.end();
				return;
			}
			res.writeHead(404, { "content-type": "application/json" });
			res.end(JSON.stringify({ error: "not found" }));
		});
	});
	await new Promise<void>((resolve) => upstream.listen(0, "127.0.0.1", resolve));
	const address = upstream.address();
	if (address === null || typeof address === "string") throw new Error("no upstream port");
	upstreamPort = address.port;
	const dir = join(t.home, ".artideck", "server");
	await mkdir(dir, { recursive: true });
	await writeFile(
		join(dir, "server-info"),
		JSON.stringify({ host: "127.0.0.1", port: upstreamPort, urlHost: "localhost" }),
	);
}

beforeEach(async () => {
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	user = await owner(t, context);
	const issued = await t.host.root(
		async (root) =>
			(await root.get(SignIns, {})).issue(
				{
					person: user.person,
					name: user.name,
					provider: "test",
					subject: user.person,
					label: "test",
					kind: "browser",
				},
				root,
			),
		context,
	);
	token = issued.token;
	await startUpstream();
});

afterEach(async () => {
	await new Promise<void>((resolve) => upstream.close(() => resolve()));
	await t?.close(context);
});

function auth(extra: Record<string, string> = {}): Record<string, string> {
	return { authorization: `Bearer ${token}`, ...extra };
}

it("serves an Artideck embed page through Pi Roam with its assets and CSP rewritten", async () => {
	const response = await fetch(`http://127.0.0.1:${t.port}/embed/document/test?panel`, {
		headers: auth({ accept: "text/html" }),
	});
	assert.equal(response.status, 200);
	const html = await response.text();
	assert.ok(html.includes('src="/x/roam.artideck/proxy/index.js"'), html);
	assert.ok(html.includes('href="/x/roam.artideck/proxy/route.css"'), html);
	assert.ok(html.includes('<script src="/x/roam.artideck/proxy/_roam-artideck.js"></script>'), html);
	assert.match(html, /data-ryugi-embed-parent="http:\/\/[^"]+"/);
	assert.equal(response.headers.get("x-kept"), "yes");
	const csp = response.headers.get("content-security-policy") ?? "";
	assert.match(csp, /frame-ancestors 'self'/);
	assert.ok(!csp.includes("frame-ancestors 'none'"));

	const library = await fetch(`http://127.0.0.1:${t.port}/index.html`, {
		headers: auth({ accept: "text/html" }),
	});
	assert.equal(library.status, 200);
	const libraryHtml = await library.text();
	assert.ok(libraryHtml.includes('src="/x/roam.artideck/proxy/index.js"'), libraryHtml);
	assert.ok(libraryHtml.includes("/x/roam.artideck/proxy/_roam-artideck.js"), libraryHtml);
});

it("sets the proxy cookie from a bearer sign-in and accepts it on iframe loads", async () => {
	const auth = await fetch(`http://127.0.0.1:${t.port}/x/roam.artideck/auth`, {
		method: "POST",
		headers: { authorization: `Bearer ${token}` },
	});
	assert.equal(auth.status, 200);
	const setCookie = auth.headers.get("set-cookie") ?? "";
	assert.match(setCookie, /roam_artideck=/);
	const cookie = setCookie.split(";")[0] ?? "";
	const page = await fetch(`http://127.0.0.1:${t.port}/embed/document/test?panel`, {
		headers: { cookie, accept: "text/html" },
	});
	assert.equal(page.status, 200);
	assert.match(await page.text(), /x\/roam\.artideck\/proxy\/index\.js/);
	const withoutCookie = await fetch(`http://127.0.0.1:${t.port}/embed/document/test?panel`, {
		headers: { accept: "text/html" },
	});
	assert.equal(withoutCookie.status, 401);
});

it("proxies static assets, CSS and API requests to Artideck", async () => {
	const js = await fetch(`http://127.0.0.1:${t.port}${PROXY_PREFIX}/index.js`, { headers: auth() });
	assert.equal(js.status, 200);
	assert.equal(await js.text(), "console.log('viewer');");

	const css = await fetch(`http://127.0.0.1:${t.port}${PROXY_PREFIX}/route.css`, { headers: auth() });
	assert.equal(css.status, 200);
	assert.equal(await css.text(), "body{background:url(/x/roam.artideck/proxy/bg.png)}");

	const shim = await fetch(`http://127.0.0.1:${t.port}${PROXY_PREFIX}/_roam-artideck.js`, { headers: auth() });
	assert.equal(shim.status, 200);
	assert.match(await shim.text(), /__roamArtideckShim/);

	const list = await fetch(`http://127.0.0.1:${t.port}/api/artifacts`, { headers: auth() });
	assert.equal(list.status, 200);
	assert.deepEqual(await list.json(), { project: "proj", artifacts: [] });

	const echo = await fetch(`http://127.0.0.1:${t.port}/api/echo`, {
		method: "POST",
		headers: auth({ "content-type": "application/json", origin: `http://127.0.0.1:${t.port}` }),
		body: JSON.stringify({ hello: "world" }),
	});
	assert.equal(echo.status, 200);
	const answer = (await echo.json()) as {
		readonly method: string;
		readonly body: string;
		readonly origin: string;
		readonly host: string;
	};
	assert.equal(answer.method, "POST");
	assert.equal(answer.body, JSON.stringify({ hello: "world" }));
	assert.equal(answer.origin, PROXY_PREFIX);
	const echoRequest = seen.find((entry) => entry.method === "POST" && entry.url === "/api/echo");
	assert.equal(echoRequest?.headers.origin, `http://localhost:${upstreamPort}`);
	assert.equal(answer.host, `localhost:${upstreamPort}`);

	const unauthorized = await fetch(`http://127.0.0.1:${t.port}/api/artifacts`);
	assert.equal(unauthorized.status, 401);

	// Sandboxed artifact iframes request cross-site without cookies; content-token paths answer inline.
	const runtime = await fetch(`http://127.0.0.1:${t.port}/x/roam.artideck/proxy/c/token123/runtime/runtime.js`);
	assert.equal(runtime.status, 200);
	assert.equal(runtime.headers.get("content-disposition"), "inline");
	assert.equal(await runtime.text(), "console.log('runtime');");
	const rootRuntime = await fetch(`http://127.0.0.1:${t.port}/c/token123/runtime/runtime.js`);
	assert.equal(rootRuntime.status, 200);
	assert.equal(rootRuntime.headers.get("content-disposition"), "inline");

	const board = await fetch(`http://127.0.0.1:${t.port}/api/artifacts/artboard/test`, {
		headers: auth(),
	});
	assert.equal(board.status, 200);
	assert.deepEqual(await board.json(), {
		contentBase: "/c/token123/artboard/test/",
		link: `${PROXY_PREFIX}/document/abc`,
	});

	const redirect = await fetch(`http://127.0.0.1:${t.port}/document/test`, {
		headers: auth(),
		redirect: "manual",
	});
	assert.equal(redirect.status, 302);
	assert.equal(redirect.headers.get("location"), "/document/abc");
});

it("answers offline when Artideck's server is not recorded, and 503 for API requests", async () => {
	await rm(join(t.home, ".artideck", "server", "server-info"));
	const page = await fetch(`http://127.0.0.1:${t.port}/embed/document/test?panel`, {
		headers: auth({ accept: "text/html" }),
	});
	assert.equal(page.status, 200);
	assert.match(await page.text(), /Artideck is not running/);
	const api = await fetch(`http://127.0.0.1:${t.port}/api/artifacts`, { headers: auth() });
	assert.equal(api.status, 503);
	assert.equal(((await api.json()) as { ok?: boolean }).ok, false);
});

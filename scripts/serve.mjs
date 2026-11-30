import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";

const root = resolve(import.meta.dirname, "..");
const port = Number.parseInt(process.env.CHARACTER_KIT_PORT ?? "4173", 10);
const host = process.env.CHARACTER_KIT_HOST ?? "127.0.0.1";
const mediaTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".png": "image/png",
  ".rs": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".toml": "text/plain; charset=utf-8",
  ".wasm": "application/wasm"
};
const corsHeaders = {
  "Access-Control-Allow-Headers": "Content-Type, Range",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Expose-Headers": "Content-Length",
  "Cross-Origin-Resource-Policy": "cross-origin"
};

function respond(response, status, body, contentType = "text/plain; charset=utf-8") {
  response.writeHead(status, {
    ...corsHeaders,
    "Cache-Control": "no-store",
    "Content-Type": contentType,
    "X-Content-Type-Options": "nosniff"
  });
  response.end(body);
}

const server = createServer((request, response) => {
  if (request.method === "OPTIONS") {
    response.writeHead(204, {
      ...corsHeaders,
      "Access-Control-Max-Age": "86400"
    });
    response.end();
    return;
  }

  if (request.method !== "GET" && request.method !== "HEAD") {
    respond(response, 405, "Method not allowed");
    return;
  }

  const url = new URL(request.url, `http://${request.headers.host ?? host}`);
  if (url.pathname === "/api/health") {
    respond(response, 200, JSON.stringify({ ok: true }), "application/json; charset=utf-8");
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    respond(response, 400, "Invalid URL");
    return;
  }

  const requestedPath = pathname === "/" ? "index.html" : pathname.slice(1);
  const filePath = resolve(root, requestedPath);
  if (filePath !== root && !filePath.startsWith(`${root}${sep}`)) {
    respond(response, 403, "Forbidden");
    return;
  }

  if (!existsSync(filePath) || !statSync(filePath).isFile()) {
    respond(response, 404, "Not found");
    return;
  }

  const headers = {
    ...corsHeaders,
    "Cache-Control":
      pathname.startsWith("/packs/") &&
      /^[a-f0-9]{64}$/.test(url.searchParams.get("characterPackRoot") ?? "")
        ? "public, max-age=31536000, immutable"
        : "no-store",
    "Content-Length": statSync(filePath).size,
    "Content-Type": mediaTypes[extname(filePath)] ?? "application/octet-stream",
    "X-Content-Type-Options": "nosniff"
  };
  response.writeHead(200, headers);
  if (request.method === "HEAD") {
    response.end();
  } else {
    createReadStream(filePath).pipe(response);
  }
});

server.listen(port, host, () => {
  console.log(`Character Kit running at http://${host}:${port}`);
});

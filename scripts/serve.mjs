// Serves out/ the way a host would: node scripts/serve.mjs [port]
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { createGzip } from "node:zlib";

const ROOT = fileURLToPath(new URL("../out/", import.meta.url));
const PORT = Number(process.argv[2] ?? 4000);
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".glb": "model/gltf-binary",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
};
const SMALLER = new Set([".html", ".js", ".css", ".json", ".txt", ".svg"]);

if (!existsSync(join(ROOT, "index.html"))) {
  console.error("Nothing in out/ yet. Run npm run build first.");
  process.exit(1);
}

// path start -> headers
const rules = [];
for (const line of readFileSync(join(ROOT, "_headers"), "utf8").split(/\r?\n/)) {
  if (line.startsWith("/")) rules.push({ start: line.replace("*", ""), headers: {} });
  else if (/^\s+\S+:/.test(line)) {
    const [, name, value] = /^\s+([^:]+):\s*(.*)$/.exec(line);
    rules.at(-1).headers[name] = value;
  }
}

createServer((request, response) => {
  let path;
  try {
    path = decodeURIComponent(new URL(request.url, "http://x").pathname);
  } catch {
    return response.writeHead(400).end();
  }
  let file = normalize(join(ROOT, path));
  if (!file.startsWith(normalize(ROOT))) return response.writeHead(403).end();
  if (path.endsWith("/")) file = join(file, "index.html");
  const found = existsSync(file) && statSync(file).isFile();
  if (!found) file = join(ROOT, "404.html");

  const kind = extname(file);
  const { size } = statSync(file);
  const headers = { "Content-Type": TYPES[kind] ?? "application/octet-stream", "Cache-Control": "no-cache" };
  for (const { start, headers: more } of rules) if (found && path.startsWith(start)) Object.assign(headers, more);

  // videos ask for pieces
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range ?? "");
  if (found && range && (range[1] || range[2])) {
    const from = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const to = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (from > to) return response.writeHead(416, { "Content-Range": `bytes */${size}` }).end();
    response.writeHead(206, { ...headers, "Accept-Ranges": "bytes", "Content-Range": `bytes ${from}-${to}/${size}`, "Content-Length": to - from + 1 });
    return createReadStream(file, { start: from, end: to }).on("error", () => response.destroy()).pipe(response);
  }

  const packed = SMALLER.has(kind) && /\bgzip\b/.test(request.headers["accept-encoding"] ?? "");
  Object.assign(headers, packed ? { "Content-Encoding": "gzip", Vary: "Accept-Encoding" } : { "Accept-Ranges": "bytes", "Content-Length": size });
  response.writeHead(found ? 200 : 404, headers);
  if (request.method === "HEAD") return response.end();
  const stream = createReadStream(file).on("error", () => response.destroy());
  if (packed) stream.pipe(createGzip()).pipe(response);
  else stream.pipe(response);
}).listen(PORT, () => console.log(`http://localhost:${PORT}`));

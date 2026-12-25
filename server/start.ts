/**
 * HAID on a server of your own: the built app, and the cloud that keeps the
 * shops' records.
 *
 *   npm run build && npm start
 *
 *   PORT          where it listens (8080)
 *   HAID_DATA     the folder everything is kept in (.haid-data). Back this up.
 *   HAID_ORIGINS  other sites the app may be opened from, separated by commas
 *   HAID_PROXY    1 when it stands behind a proxy that passes on who is asking
 */

import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer, type ServerResponse } from "node:http";
import { networkInterfaces } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createGzip } from "node:zlib";
import { createApi } from "./api.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const app = path.join(root, "dist");
const folder = path.resolve(root, process.env.HAID_DATA || ".haid-data");
const port = Number(process.env.PORT) || 8080;

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml", ".txt": "text/plain; charset=utf-8", ".wasm": "application/wasm", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".webp": "image/webp", ".ico": "image/x-icon", ".woff2": "font/woff2", ".mp3": "audio/mpeg", ".pdf": "application/pdf",
};

const isFile = async (file: string) => {
  try {
    return (await stat(file)).isFile();
  } catch {
    return false;
  }
};

/** A file of the built app; any other address is a page of it. */
async function sendApp(address: string, zip: boolean, res: ServerResponse) {
  let wanted = "/";
  try {
    wanted = decodeURIComponent(address);
  } catch {
    /* the first page */
  }
  let file = path.join(app, path.normalize(`/${wanted}`));
  if (!file.startsWith(app + path.sep) || !(await isFile(file))) {
    if (path.extname(wanted)) {
      res.statusCode = 404;
      return void res.end();
    }
    file = path.join(app, "index.html");
  }
  if (!(await isFile(file))) {
    res.statusCode = 503;
    return void res.end("The app has not been built yet: npm run build");
  }
  const kind = path.extname(file);
  res.setHeader("content-type", TYPES[kind] || "application/octet-stream");
  res.setHeader("x-content-type-options", "nosniff");
  // Files with a mark of their content in the name never change; the rest is asked for again
  res.setHeader("cache-control", file.startsWith(path.join(app, "assets")) ? "public, max-age=31536000, immutable" : "no-cache");
  const text = [".html", ".js", ".css", ".json", ".svg", ".txt", ".wasm"].includes(kind);
  const stream = createReadStream(file).on("error", () => res.destroy());
  if (!zip || !text) return void stream.pipe(res);
  res.setHeader("content-encoding", "gzip");
  res.setHeader("vary", "accept-encoding");
  stream.pipe(createGzip()).pipe(res);
}

const api = createApi({
  folder,
  origins: (process.env.HAID_ORIGINS || "").split(",").map(o => o.trim()).filter(Boolean),
  proxy: process.env.HAID_PROXY === "1",
});

createServer((req, res) =>
  api(req, res, () => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.statusCode = 405;
      return void res.end();
    }
    void sendApp((req.url || "/").split("?")[0], /\bgzip\b/.test(String(req.headers["accept-encoding"] || "")), res).catch(() => res.destroy());
  })
).listen(port, "0.0.0.0", () => {
  const near = Object.values(networkInterfaces()).flat().filter(a => a && a.family === "IPv4" && !a.internal).map(a => `http://${a!.address}:${port}`);
  console.log(`HAID is running\n  On this computer      http://localhost:${port}${near.length ? `\n  On the same Wi-Fi     ${near.join("  ")}` : ""}\n  Records are kept in   ${folder}`);
});

import { collections, listId, sourcePath } from "./formats.js";
// This entry is never imported by the Worker.
import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:http";
import { createHash, randomBytes } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { resolve, extname } from "node:path";
import {
  mkdirSync,
  unlinkSync,
  renameSync,
  rmSync,
  readFileSync,
  readdirSync,
  writeFileSync,
  cpSync,
  existsSync,
  statSync,
} from "node:fs";
import { handle } from "./worker.js";
import { check } from "./util.js";
const test = !!process.env.STUDIO_TEST;
const dirName = test ? ".local/test-" + process.pid : ".local";
const portBase = test ? 4490 : 4390;
const root = dirName + "/site";
mkdirSync(root, { recursive: true });
for (const path of [
  "src",
  "public",
  "astro.config.mjs",
  "tsconfig.json",
  "package.json",
])
  if (!existsSync(root + "/" + path))
    cpSync("../" + path, root + "/" + path, { recursive: true });
const sqlite = new DatabaseSync(dirName + "/private.sqlite");
sqlite.exec(readFileSync("schema.sql", "utf8"));
const DB = {
  async batch(statements) {
    sqlite.exec("BEGIN");
    try {
      const result = statements.map((s) => s.run());
      sqlite.exec("COMMIT");
      return result;
    } catch (e) {
      sqlite.exec("ROLLBACK");
      throw e;
    }
  },
  prepare(sql) {
    const s = sqlite.prepare(sql);
    return {
      bind(...a) {
        return {
          first: () => s.get(...a),
          run: () => ({ meta: s.run(...a) }),
          all: () => ({ results: s.all(...a) }),
        };
      },
    };
  },
};
const hash = (s) => createHash("sha1").update(s).digest("hex");
const key = process.env.STUDIO_KEY || randomBytes(6).toString("hex");
let building = false;
const repo = {
  key,
  read() {
    const text = readFileSync(root + "/" + sourcePath(listId), "utf8");
    const files = { [listId]: { text, base: hash(text) } };
    for (const section of collections) {
      const dir = root + "/src/content/" + section;
      for (const name of readdirSync(dir).filter((x) => x.endsWith(".md"))) {
        const text = readFileSync(dir + "/" + name, "utf8");
        files[section + "/" + name] = { text, base: hash(text) };
      }
    }
    return { files, head: hash(JSON.stringify(files)) };
  },
  async commit(head, posts, images) {
    check(
      !building && head === repo.read().head,
      "正在构建或文章已变更，请稍后重试",
      409,
    );
    building = true;
    const backups = new Map();
    function write(path, content) {
      const file = root + "/" + path;
      backups.set(file, existsSync(file) ? readFileSync(file) : null);
      if (content === undefined) unlinkSync(file);
      else writeFileSync(file, content);
    }
    try {
      mkdirSync(root + "/public/image/studio", { recursive: true });
      for (const { name, data } of images)
        write("public/image/studio/" + name, Buffer.from(data, "base64"));
      for (const { path, text, deleted, previous } of posts) {
        if (previous) write(sourcePath(previous));
        write(sourcePath(path), deleted ? undefined : text);
      }
      await promisify(execFile)(
        resolve("../node_modules/.bin/astro"),
        ["build", "--outDir", "./dist-next"],
        { cwd: root },
      );
      const dist = root + "/dist";
      rmSync(root + "/dist-previous", { recursive: true, force: true });
      if (existsSync(dist)) renameSync(dist, root + "/dist-previous");
      renameSync(root + "/dist-next", dist);
      return hash(crypto.randomUUID());
    } catch (e) {
      console.error(e.stderr || e.message);
      for (const [file, old] of backups) {
        if (old !== null) writeFileSync(file, old);
        else if (existsSync(file)) unlinkSync(file);
      }
      if (!existsSync(root + "/dist") && existsSync(root + "/dist-previous"))
        renameSync(root + "/dist-previous", root + "/dist");
      check(false, "本地构建失败，草稿已保留", 500);
    } finally {
      building = false;
    }
  },
  status: () => "本地已发布",
};
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".xml": "application/xml",
  ".ico": "image/x-icon",
};
for (const port of [portBase, portBase + 1]) {
  const origin = "http://127.0.0.1:" + port;
  createServer(async (req, res) => {
    try {
      check(req.headers.host === origin.slice(7));
      const url = new URL(req.url, origin);
      const p = decodeURIComponent(url.pathname);
      if (port === portBase && p.startsWith("/api/")) {
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          check(size < 2000000);
          chunks.push(chunk);
        }
        const result = await handle(
          new Request(url, {
            method: req.method,
            headers: req.headers,
            body: chunks.length ? Buffer.concat(chunks) : undefined,
          }),
          { DB },
          repo,
        );
        res.writeHead(result.status, Object.fromEntries(result.headers));
        return res.end(Buffer.from(await result.arrayBuffer()));
      }
      const dir = resolve(
        port === portBase + 1
          ? root + "/dist"
          : p.startsWith("/image/")
            ? root + "/public"
            : "dist",
      );
      let file = resolve(dir, "." + p);
      check(file === dir || file.startsWith(dir + "/"));
      if (statSync(file).isDirectory()) file += "/index.html";
      check(types[extname(file)]);
      res.setHeader("Content-Type", types[extname(file)]);
      res.setHeader("Cache-Control", "no-store");
      res.end(readFileSync(file));
    } catch {
      res.writeHead(404);
      res.end("Not found");
    }
  }).listen(port, "127.0.0.1");
}
if (test)
  process.on("SIGTERM", () => {
    sqlite.close();
    rmSync(dirName, { recursive: true, force: true });
    process.exit();
  });
console.log("写作后台 http://127.0.0.1:" + portBase + "/  本地口令", key);

import { splitQuestions } from "./questions.js";
import { destination, postUrl } from "./formats.js";
import {
  lyricPattern,
  collections,
  listId,
  kind,
  pack,
  unpack,
} from "./formats.js";
import { github } from "./github.js";
import { check, encode } from "./util.js";
import YAML from "yaml";
const json = Response.json.bind(Response);
const random = () => crypto.randomUUID().replaceAll("-", "");
const url64 = (bytes) =>
  encode(bytes).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
const mediaPath = /^\/api\/image\/([a-f0-9]{32}\.webp)$/;
const conflict = "文章已在别处修改，请保留当前文字并刷新核对版本";
const categories = ["diary", "tennis", "fitness", "diet", "other"];
function validRef(d) {
  return (
    d &&
    ((d.id === listId && d.section === "list") ||
      (/^(diary|thoughts|belongings)\/[a-zA-Z0-9_-]+\.md$/.test(d.id) &&
        collections.includes(d.section))) &&
    Number.isSafeInteger(d.version) &&
    d.version >= 0
  );
}

function parse(id, { base, text }) {
  const match = text.match(
    /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*\r?\n?([\s\S]*)$/,
  );
  check(match, "无法读取 " + id);
  const meta = YAML.parse(match[1]);
  const body = match[2];
  const type = kind(id);
  const parts = type ? unpack(type, body) : null;
  const locked = type
    ? !parts
    : /<(?!img\b|br\b)[a-z!]/i.test(
        splitQuestions(body).intro.replace(lyricPattern, ""),
      );
  return {
    ...meta,
    id,
    base,
    parts,
    section: id === listId ? "list" : id.split("/")[0],
    body,
    locked,
    draft: !!meta.draft,
    version: 0,
  };
}
function serialize(d) {
  const type = kind(d.id);
  if (type) {
    const blocks = d.parts?.blocks;
    check(
      blocks?.length &&
        blocks.every(
          (b) =>
            b.name.trim() &&
            !/[\r\n]/.test(b.name) &&
            (type === "list"
              ? b.items.every(
                  (i) =>
                    i.text.trim() &&
                    !/[\r\n]/.test(i.text) &&
                    !/^~~.*~~$/.test(i.text.trim()),
                )
              : b.text.trim()),
        ),
      "请填写每个分组的名称和条目，完成状态请使用勾选框",
    );
    d.body = pack(type, d.parts);
    check(unpack(type, d.body), "无法保留原有排版，请检查输入");
    if (type === "list") {
      check(d.title.trim(), "请填写清单标题");
      return (
        "---\n" +
        YAML.stringify({
          layout: "../layouts/ListLayout.astro",
          title: d.title,
          subtitle: d.subtitle,
          description: d.description,
        }) +
        "---\n\n" +
        d.body +
        "\n"
      );
    }
  }
  const { title, date, description, excerpt, mood, category, section } = d;
  check(title?.trim() && d.body.trim(), "请填写标题和正文");
  check(
    /^\d{4}-\d\d-\d\d$/.test(date) &&
      (section === "belongings" || date >= "2026-01-01") &&
      Number.isFinite(Date.parse(date)) &&
      new Date(date).toISOString().startsWith(date),
    "请选择 2026 年起的有效日期，早期文章会被博客隐藏",
  );
  const meta = {
    title,
    description,
    excerpt,
    ...(section === "diary"
      ? { category: category || "other" }
      : section === "belongings"
        ? { cover: d.cover || undefined, subtitle: d.subtitle }
        : { mood }),
  };
  if (section === "diary") check(categories.includes(meta.category));
  for (const v of Object.values(meta))
    check(v === undefined || typeof v === "string");
  return (
    "---\n" +
    YAML.stringify(meta) +
    "date: " +
    date +
    "\ndraft: false\n---\n\n" +
    d.body.trimEnd() +
    "\n"
  );
}
async function route(req, env, local) {
  const { origin, pathname: p, searchParams: q } = new URL(req.url);
  const db = (sql, ...args) => env.DB.prepare(sql).bind(...args);
  const cookie = (k) =>
    req.headers
      .get("Cookie")
      ?.split(/;\s*/)
      .find((x) => x.startsWith(k + "="))
      ?.slice(k.length + 1);
  const set = (k, v, age) =>
    k +
    "=" +
    v +
    "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" +
    age +
    (local ? "" : "; Secure");
  const post = req.method === "POST";
  check(
    req.method === "GET" ||
      (post &&
        req.headers.get("Origin") === origin &&
        req.headers.get("X-Studio") === "1"),
    "来源无效",
    403,
  );
  const now = Date.now();
  const sessionName = local ? "studio" : "__Host-studio";
  async function login(token) {
    const id = random();
    await db("DELETE FROM sessions WHERE expires<=?", now).run();
    await db(
      "INSERT INTO sessions VALUES(?,?,?)",
      id,
      token,
      now + 6 * 3600000,
    ).run();
    const headers = { "Set-Cookie": set(sessionName, id, 21600) };
    return local
      ? json(true, { headers })
      : new Response(null, {
          status: 302,
          headers: { ...headers, Location: "/" },
        });
  }
  if (p === "/api/local" && local && post) {
    check((await req.json()).key === local.key, "本地口令错误", 403);
    return login("local");
  }
  if (!local && (p === "/api/login" || p === "/api/callback")) {
    check(
      env.CLIENT_ID && env.CLIENT_SECRET && /^\d+$/.test(env.OWNER_ID),
      "尚未配置 GitHub 登录",
      503,
    );
    const params = {
      client_id: env.CLIENT_ID,
      redirect_uri: origin + "/api/callback",
    };
    if (p === "/api/login") {
      const state = random(),
        verifier = random() + random();
      const code_challenge = url64(
        new Uint8Array(
          await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode(verifier),
          ),
        ),
      );
      const url =
        "https://github.com/login/oauth/authorize?" +
        new URLSearchParams({
          ...params,
          state,
          code_challenge,
          code_challenge_method: "S256",
        });
      return new Response(null, {
        status: 302,
        headers: {
          Location: url,
          "Set-Cookie": set("__Host-pkce", state + "." + verifier, 600),
        },
      });
    }
    const [state, code_verifier] = (cookie("__Host-pkce") || "").split(".");
    check(
      state && code_verifier && q.get("state") === state && q.get("code"),
      "登录已失效，请重新登录",
      403,
    );
    const res = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { Accept: "application/json" },
      body: new URLSearchParams({
        ...params,
        code: q.get("code"),
        code_verifier,
        client_secret: env.CLIENT_SECRET,
      }),
    });
    const { access_token } = await res.json();
    check(
      access_token &&
        String((await github(access_token).user()).id) === env.OWNER_ID,
      "仅博客作者可以登录",
      403,
    );
    return login(access_token);
  }
  const sid = cookie(sessionName) || "";
  const session = await db(
    "SELECT token FROM sessions WHERE id=? AND expires>?",
    sid,
    now,
  ).first();
  if (p === "/api/me") return json({ local: !!local, ok: !!session });
  check(session, "请重新登录", 401);
  if (p === "/api/logout" && post) {
    await db("DELETE FROM sessions WHERE id=?", sid).run();
    return json(true, { headers: { "Set-Cookie": set(sessionName, "", 0) } });
  }
  const repo = local || github(session.token);
  if (p === "/api/history") {
    const { results } = await db(
      "SELECT * FROM releases ORDER BY created DESC LIMIT 30",
    ).all();
    const runs =
      local || !results.length
        ? new Map()
        : await repo.recentRuns().catch(() => new Map());
    return json(
      results.map((r) => ({
        ...r,
        entries: JSON.parse(r.entries),
        status: local ? "本地已发布" : runs.get(r.sha) || "查看部署",
      })),
    );
  }
  if (p === "/api/list") {
    const { files } = await repo.read();
    const list = new Map(
      Object.entries(files).map(([id, f]) => [id, parse(id, f)]),
    );
    const { results } = await db("SELECT * FROM drafts").all();
    for (const r of results) {
      const d = JSON.parse(r.data);
      list.set(r.id, {
        ...d,
        original: list.get(r.id) || null,
        version: r.version,
        updated: r.updated,
        draft: true,
        stale: (files[r.id]?.base || null) !== d.base,
      });
    }
    return json([...list.values()]);
  }
  if (p === "/api/status" && /^[a-f0-9]{40}$/.test(q.get("sha")))
    return json(await repo.status(q.get("sha")));
  if (mediaPath.test(p)) {
    const img = await db(
      "SELECT data FROM media WHERE name=?",
      p.split("/").pop(),
    ).first();
    check(img, "图片不存在", 404);
    return new Response(
      Uint8Array.from(atob(img.data), (c) => c.charCodeAt(0)),
      { headers: { "Content-Type": "image/webp" } },
    );
  }
  check(post);
  if (p === "/api/image") {
    const bytes = new Uint8Array(await req.arrayBuffer());
    check(
      bytes.length < 1400000 &&
        String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
        String.fromCharCode(...bytes.slice(8, 12)) === "WEBP",
      "图片过大或格式无效",
    );
    const name = random() + ".webp";
    await db("INSERT INTO media VALUES(?,?)", name, encode(bytes)).run();
    return json("/api/image/" + name);
  }
  const d = await req.json();
  if (p === "/api/batch" || p === "/api/publish" || p === "/api/withdraw") {
    const batch = p !== "/api/publish";
    const refs = batch ? d.items : [d];
    check(
      Array.isArray(refs) &&
        refs.length &&
        refs.every(validRef) &&
        new Set(refs.map((x) => x.id)).size === refs.length,
    );
    const keys = JSON.stringify(
      refs.map(({ id, version }) => ({ id, version })),
    );
    const match = `(id,version) IN (SELECT json_extract(value,'$.id'),json_extract(value,'$.version') FROM json_each(?))`;
    const readDrafts = async () => {
      const { results } = await db(
        "SELECT id,version,data FROM drafts WHERE " + match,
        keys,
      ).all();
      const rows = new Map(results.map((r) => [r.id, JSON.parse(r.data)]));
      return refs.map((r) => {
        const doc = rows.get(r.id);
        check(
          doc &&
            validRef(doc) &&
            doc.id === r.id &&
            doc.section === r.section &&
            Boolean(doc.deleting) === Boolean(r.deleting) &&
            (!doc.deleting ||
              (doc.ready &&
                doc.base &&
                doc.base === r.base &&
                doc.id !== listId)) &&
            (!batch || doc.ready === true),
          r.id + " 版本或待发布状态已改变，请刷新",
          409,
        );
        return doc;
      });
    };
    const drafts = await readDrafts();
    if (p === "/api/withdraw") {
      const result = await db(
        `UPDATE drafts SET data=json_remove(json_set(data,'$.ready',json('false')),'$.deleting'),version=version+1,updated=? WHERE ${match} AND (SELECT count(*) FROM drafts WHERE ${match})=?`,
        now,
        keys,
        keys,
        refs.length,
      ).run();
      check(result.meta.changes === refs.length, conflict, 409);
      return json(true);
    }
    const { head, files } = await repo.read();
    const paths = new Set(),
      images = new Map(),
      posts = [];
    for (const draft of drafts) {
      const path = destination(draft);
      const source = files[draft.id];
      check(
        (source?.base || null) === draft.base,
        "《" + draft.title + "》" + conflict,
        409,
      );
      const previous = draft.base && draft.id !== path ? draft.id : undefined;
      const route = postUrl(path);
      check(
        !paths.has(route) &&
          !Object.keys(files).some(
            (id) => id !== draft.id && postUrl(id) === route,
          ),
        "目标链接 " + route + " 已存在，为避免覆盖已停止发布。",
        409,
      );
      paths.add(route);
      if (draft.deleting) {
        const original = parse(draft.id, source);
        check(!original.draft, "只能删除已发布的文章");
        posts.push({ path, title: original.title, deleted: true });
        continue;
      }
      if (path !== draft.id) {
        check(!kind(path) && !kind(draft.id), "专用页面无法迁移");
        const other = await db(
          "SELECT id FROM drafts WHERE lower(id)=lower(?)",
          path,
        ).first();
        check(!other, "目标位置已有同名草稿，请先处理草稿。", 409);
      }
      let text;
      try {
        text = serialize(draft);
      } catch (e) {
        if (e instanceof Response)
          check(false, "《" + draft.title + "》" + (await e.text()));
        throw e;
      }
      for (const name of new Set(
        [...text.matchAll(/\/api\/image\/([a-f0-9]{32}\.webp)/g)].map(
          (m) => m[1],
        ),
      )) {
        if (!images.has(name)) {
          const image = await db(
            "SELECT data FROM media WHERE name=?",
            name,
          ).first();
          check(image, "《" + draft.title + "》草稿图片丢失");
          images.set(name, { name, data: image.data });
        }
        text = text.replaceAll("/api/image/" + name, "/image/studio/" + name);
      }
      check(!text.includes("/api/image/"), "图片地址异常");
      posts.push({ path, text, title: draft.title, previous });
    }
    // Recheck after network reads. Concurrent saves during the commit survive cleanup.
    await readDrafts();
    const sha = await repo.commit(head, posts, [...images.values()]);
    const entries = posts.map(({ text, ...entry }) => entry);
    const release = { sha, path: entries[0].path, entries };
    try {
      await env.DB.batch([
        db(
          "INSERT INTO releases VALUES(?,?,?)",
          sha,
          Date.now(),
          JSON.stringify(entries),
        ),
        db("DELETE FROM drafts WHERE " + match, keys),
      ]);
    } catch {
      release.warning =
        "提交成功，但发布记录和草稿清理失败，请核对 GitHub 后再操作。";
    }
    return json(release);
  }
  check(validRef(d));
  if (p === "/api/discard") {
    const result = await db(
      "DELETE FROM drafts WHERE id=? AND version=?",
      d.id,
      d.version,
    ).run();
    check(result.meta.changes, conflict, 409);
    return json(true);
  }
  if (p === "/api/save") {
    delete d.original;
    delete d.stale;
    if (d.deleting)
      check(
        d.deleting === true && d.id !== listId && d.ready === true && !!d.base,
        "只能删除已发布的文章",
      );
    else if (d.ready) serialize({ ...d });
    const data = JSON.stringify(d);
    check(data.length < 300000 && typeof d.body === "string", "文章过长");
    const result =
      d.version === 0
        ? await db(
            "INSERT OR IGNORE INTO drafts VALUES(?,1,?,?)",
            d.id,
            data,
            now,
          ).run()
        : await db(
            "UPDATE drafts SET data=?,updated=?,version=version+1 WHERE id=? AND version=?",
            data,
            now,
            d.id,
            d.version,
          ).run();
    check(result.meta.changes, conflict, 409);
    return json(d.version + 1);
  }
  check(false, "接口不存在", 404);
}
export async function handle(req, env, local) {
  let res;
  try {
    res = await route(req, env, local);
  } catch (e) {
    if (e instanceof Response) res = e;
    else {
      console.error(e.message);
      res = new Response("服务异常，请稍后重试", { status: 500 });
    }
  }
  res.headers.set("Cache-Control", "private, no-store");
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("Referrer-Policy", "no-referrer");
  return res;
}
export default {
  fetch(req, env) {
    return handle(req, env);
  },
};

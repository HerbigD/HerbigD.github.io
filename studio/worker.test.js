import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import worker from "./worker.js";
test("owner-only login, CSRF, draft conflicts and remote edits", async (t) => {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync("schema.sql", "utf8"));
  const env = {
    OWNER_ID: "123",
    CLIENT_ID: "test",
    CLIENT_SECRET: "test",
    DB: {
      prepare(sql) {
        const stmt = db.prepare(sql);
        return {
          bind(...a) {
            return {
              first: () => stmt.get(...a),
              run: () => ({ meta: stmt.run(...a) }),
              all: () => ({ results: stmt.all(...a) }),
            };
          },
        };
      },
    },
  };
  const origin = "https://example.org";
  let cookie = "";
  const request = (path, data, source = origin) =>
    new Request(origin + "/api/" + path, {
      headers: { cookie, origin: source, "X-Studio": "1" },
      ...(data ? { method: "POST", body: JSON.stringify(data) } : {}),
    });
  const call = (...a) => worker.fetch(request(...a), env);
  assert.equal((await call("list")).status, 401);
  assert.equal((await call("local", { key: "testing" })).status, 401);
  assert.equal((await call("image/" + "a".repeat(32) + ".webp")).status, 401);
  const login = await call("login");
  const state = new URL(login.headers.get("Location")).searchParams.get(
    "state",
  );
  cookie = login.headers.get("set-cookie").split(";")[0];
  assert.equal((await call("callback?state=bad&code=x")).status, 403);
  let owner = 456;
  t.mock.method(globalThis, "fetch", async (url) =>
    Response.json(
      url.endsWith("/graphql")
        ? {
            data: {
              repository: {
                ref: { target: { oid: "abc" } },
                diary: {
                  entries: [
                    { name: "test.md", oid: "new", object: { text: "draft" } },
                  ],
                },
                thoughts: { entries: [] },
                annual: { oid: "123", text: "list" },
                belongings: { entries: [] },
              },
            },
          }
        : url.endsWith("/user")
          ? { id: owner }
          : { access_token: "dummy" },
    ),
  );
  const callback = "callback?code=x&state=" + state;
  assert.equal((await call(callback)).status, 403);
  owner = 123;
  const result = await call(callback);
  assert.equal(result.status, 302);
  cookie = result.headers.get("set-cookie").split(";")[0];
  const d = {
    id: "diary/test.md",
    section: "diary",
    version: 0,
    body: "first",
    title: "title",
    base: "original",
    date: "2026-05-01",
  };
  assert.equal((await call("save", d, "https://other.org")).status, 403);
  assert.equal(
    (await call("save", { ...d, id: "diary/../test.md" })).status,
    400,
  );
  assert.equal(await (await call("save", d)).json(), 1);
  assert.equal((await call("save", d)).status, 409);
  d.version++;
  assert.equal(await (await call("save", d)).json(), 2);
  assert.equal((await call("publish", d)).status, 409);
  d.version++;
  assert.equal((await call("publish", d)).status, 409);
  assert.equal((await call("logout", {})).status, 200);
  assert.equal((await call("list")).status, 401);
});

import { pack, unpack, kind, sourcePath, listId } from "./formats.js";
for (const id of [
  listId,
  "belongings/nownownow.md",
  "belongings/between-the-lines.md",
]) {
  test("preserve blocks and comments in " + id, () => {
    const type = kind(id);
    const source = readFileSync("../" + sourcePath(id), "utf8");
    const parts = unpack(
      type,
      source
        .split(/\n---\r?\n/)
        .slice(1)
        .join("\n---\n"),
    );
    assert(parts?.blocks.length);
    assert.deepEqual(unpack(type, pack(type, parts)), parts);
  });
}

import { handle } from "./worker.js";
import { github } from "./github.js";
test("batch is all-or-nothing, deduplicates media and retains later changes", async () => {
  const sql = new DatabaseSync(":memory:");
  sql.exec(readFileSync("schema.sql", "utf8"));
  const DB = {
    batch: async (queries) => queries.map((q) => q.run()),
    prepare(query) {
      const stmt = sql.prepare(query);
      return {
        bind(...args) {
          return {
            run: () => ({ meta: stmt.run(...args) }),
            first: () => stmt.get(...args),
            all: () => ({ results: stmt.all(...args) }),
          };
        },
      };
    },
  };
  sql
    .prepare("INSERT INTO sessions VALUES (?,?,?)")
    .run("test", "local", Date.now() + 10000);
  const image = "a".repeat(32) + ".webp";
  sql.prepare("INSERT INTO media VALUES (?,?)").run(image, "AQID");
  let commits = 0,
    fail = true;
  const files = { "diary/test.md": { base: "remote" } };
  const repo = {
    read: () => ({ head: "head", files }),
    async commit(head, posts, images) {
      commits++;
      if (fail) throw new Response("changed", { status: 409 });
      assert.equal(head, "head");
      assert.equal(posts.length, 2);
      assert.equal(images.length, 1);
      assert(posts.every((p) => p.text.includes("/image/studio/" + image)));
      sql.exec("UPDATE drafts SET version=version+1 WHERE id='diary/test.md'");
      return "f".repeat(40);
    },
  };
  const origin = "https://example.test";
  const post = (path, data) =>
    handle(
      new Request(origin + "/api/" + path, {
        method: "POST",
        headers: { cookie: "studio=test", origin, "X-Studio": "1" },
        body: JSON.stringify(data),
      }),
      { DB },
      repo,
    );
  const moved = {
    id: "thoughts/test.md",
    section: "diary",
    title: "move",
    body: "move",
    date: "2026-12-16",
    version: 0,
    base: "base",
    ready: true,
  };
  files[moved.id] = { base: "base" };
  moved.version = await (await post("save", moved)).json();
  assert.equal((await post("publish", moved)).status, 409);
  assert.equal((await post("discard", moved)).status, 200);
  assert.equal(
    (
      await post("save", {
        ...moved,
        id: listId,
        section: "list",
        deleting: true,
        version: 0,
      })
    ).status,
    400,
  );
  assert.equal(
    (await post("save", { ...moved, deleting: true, version: 0, base: null }))
      .status,
    400,
  );
  const deletion = {
    ...moved,
    section: "thoughts",
    deleting: true,
    version: 0,
  };
  deletion.version = await (await post("save", deletion)).json();
  assert.equal(
    (await post("publish", { ...deletion, deleting: false })).status,
    409,
  );
  files[moved.id].base = "changed";
  assert.equal((await post("publish", deletion)).status, 409);
  assert.equal((await post("discard", deletion)).status, 200);
  delete files[moved.id];
  const items = ["one", "test", "other"].map((name) => ({
    id: "diary/" + name + ".md",
    section: "diary",
    version: 0,
    title: name,
    date: "2026-11-01",
    body: "![](/api/image/" + image + ")",
    base: name === "test" ? "old" : null,
    ready: name !== "other",
  }));
  for (const d of items) d.version = await (await post("save", d)).json();
  assert.equal((await post("batch", { items })).status, 409);
  const batch = { items: items.slice(0, 2) };
  assert.equal((await post("batch", batch)).status, 409);
  assert.equal(commits, 0);
  files["diary/test.md"].base = "old";
  assert.equal((await post("batch", batch)).status, 409);
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM drafts").get().n, 3);
  fail = false;
  assert.equal((await post("batch", batch)).status, 200);
  assert.equal(commits, 2);
  assert.deepEqual(
    sql
      .prepare("SELECT id FROM drafts ORDER BY id")
      .all()
      .map((d) => d.id),
    ["diary/other.md", "diary/test.md"],
  );
  assert.equal(
    JSON.parse(sql.prepare("SELECT entries FROM releases").get().entries)
      .length,
    2,
  );
});
test("one GitHub mutation contains all paths with expected head", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async (_, opts) => {
    const input = JSON.parse(opts.body).variables.input;
    assert.equal(input.expectedHeadOid, "before");
    assert.deepEqual(input.fileChanges.deletions, [
      { path: "src/content/thoughts/test.md" },
      { path: "src/content/diary/old.md" },
    ]);
    assert.deepEqual(
      input.fileChanges.additions.map((a) => a.path),
      [
        "src/pages/2026-list.md",
        "src/content/diary/test.md",
        "public/image/studio/a.webp",
      ],
    );
    return Response.json({
      data: { createCommitOnBranch: { commit: { oid: "after" } } },
    });
  });
  assert.equal(
    await github("dummy").commit(
      "before",
      [
        { path: listId, text: "清单" },
        { path: "diary/test.md", text: "日记", previous: "thoughts/test.md" },
        { path: "diary/old.md", deleted: true },
      ],
      [{ name: "a.webp", data: "AQID" }],
    ),
    "after",
  );
  assert.equal(mock.mock.callCount(), 1);
});

import { questionList, splitQuestions } from "./questions.js";
test("preserve the introduction and accept only generated bilingual list markup", () => {
  const pairs = Array.from({ length: 40 }, (_, i) => [
    "Q " + i + " <a> & B",
    "问题 " + i,
  ]);
  const intro = "原文\n\n&nbsp;\n\n";
  const list = questionList(pairs);
  assert.deepEqual(splitQuestions(intro + list), { intro, list });
  assert(!list.includes("<a>"));
  assert.equal(splitQuestions(list.replace("English", "<script>")).list, "");
  assert.throws(() => questionList(pairs.slice(1)));
});

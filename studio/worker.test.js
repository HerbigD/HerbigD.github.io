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

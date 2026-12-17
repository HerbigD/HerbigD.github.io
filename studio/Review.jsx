import { publicationWarning, operation, postUrl } from "./formats.js";
import React, { useState, useEffect } from "react";
import { diffLines } from "diff";
import { ArrowLeft } from "lucide-react";
const github = "https://github.com/HerbigD/HerbigD.github.io";
const labels = {
  title: "标题",
  section: "栏目",
  date: "日期",
  category: "分类",
  mood: "心情",
  cover: "封面",
  subtitle: "副标题",
  description: "描述",
  excerpt: "摘要",
};
function content(doc) {
  if (!doc || doc.deleting) return "";
  return [
    ...Object.entries(labels)
      .filter(([key]) => doc[key])
      .map(([key, label]) => label + " · " + doc[key]),
    "",
    doc.body.trim(),
    "",
  ].join("\n");
}
export function Changes({ doc }) {
  const [open, toggle] = useState(false);
  const changes = open
    ? diffLines(content(doc.original), content(doc), {
        timeout: 200,
        maxEditLength: 3000,
      })
    : [];
  return (
    <details className="changes" onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>{doc.stale ? "对比当前仓库版本" : "修改对比"}</summary>
      {open && (
        <>
          <small>− 原内容　＋ 本次内容（含排版标记）</small>
          {changes ? (
            <pre>
              {changes.map((c, i) => (
                <span
                  key={i}
                  className={c.added ? "add" : c.removed ? "remove" : ""}
                >
                  {c.value
                    .trimEnd()
                    .split("\n")
                    .map(
                      (line) =>
                        (c.added ? "+ " : c.removed ? "− " : "  ") + line,
                    )
                    .join("\n") + "\n"}
                </span>
              ))}
            </pre>
          ) : (
            <>
              <pre>{content(doc.original)}</pre>
              <pre>{content(doc)}</pre>
            </>
          )}
        </>
      )}
    </details>
  );
}
export function Review({ docs, api, close, local, history, preview, edit }) {
  const [selected, select] = useState(() => docs.map((d) => d.id)),
    [busy, lock] = useState(false),
    [err, error] = useState(""),
    [records, setRecords] = useState(null);
  const chosen = docs.filter((d) => selected.includes(d.id));
  const count = chosen.length;
  useEffect(() => {
    window.scrollTo(0, 0);
    if (history)
      api("history")
        .then(setRecords)
        .catch((e) => error(e.message));
  }, []);
  async function run(action) {
    const publish = action === "batch";
    if (
      publish &&
      !confirm(
        [
          publicationWarning(chosen),
          chosen.some((d) => d.deleting)
            ? "删除会丢弃该文章未发布的修改。"
            : "",
          local
            ? "将所选 " + count + " 项发布到本地副本？"
            : "确认将所选 " + count + " 项一次提交至 GitHub 并更新网站？",
        ]
          .filter(Boolean)
          .join("\n"),
      )
    )
      return;
    lock(true);
    try {
      const result = await api(action, {
        items: chosen.map(({ id, version, section, deleting, base }) => ({
          deleting,
          base,
          id,
          version,
          section,
        })),
      });
      await close(publish ? result : null);
    } catch (e) {
      error(e.message);
      lock(false);
    }
  }
  return (
    <section className="shelf review">
      <header className="bar">
        <button disabled={busy} onClick={() => close()}>
          <ArrowLeft />
          写作台
        </button>
        {local && <small>本地体验</small>}
      </header>
      <div className="hero">
        <div>
          <p className="hero-label">
            {history ? "PUBLICATION LOG" : "READY TO PUBLISH"}
          </p>
          <h1>
            {history ? "发布记录" : "待发布"}
            <span>.</span>
          </h1>
        </div>
      </div>
      {err && <p role="alert">{err}</p>}
      {history ? (
        <>
          {!records && !err && "读取中…"}
          {records?.length === 0 && <p>暂无发布记录</p>}
          {records?.map((r) => (
            <article key={r.sha}>
              <div className="bar">
                <small>
                  {new Date(r.created).toLocaleString("zh-CN")} ·{" "}
                  {r.entries.length} 项
                </small>
                {local ? (
                  <small>{r.status}</small>
                ) : (
                  <a
                    target="_blank"
                    rel="noreferrer"
                    href={github + "/actions?query=" + r.sha}
                  >
                    {r.status} ↗
                  </a>
                )}
              </div>
              {r.entries.map((e) =>
                e.deleted ? (
                  <p key={e.path} className="record">
                    已删除 · {e.title}
                  </p>
                ) : (
                  <a
                    key={e.path}
                    target="_blank"
                    rel="noreferrer"
                    className="record"
                    href={
                      (local
                        ? "http://127.0.0.1:" + (Number(location.port) + 1)
                        : "https://herbigd.github.io") +
                      "/" +
                      e.path.replace(/\.md$/, "").toLowerCase() +
                      "/"
                    }
                  >
                    {e.previous ? "已迁移 · " : ""}
                    {e.title} ↗
                  </a>
                ),
              )}
              {!local && (
                <a
                  href={github + "/commit/" + r.sha}
                  target="_blank"
                  rel="noreferrer"
                >
                  <small>查看提交 {r.sha.slice(0, 7)} ↗</small>
                </a>
              )}
            </article>
          ))}
        </>
      ) : !docs.length ? (
        <p>暂无待发布内容。编辑文章后，点击「加入待发布」。</p>
      ) : (
        <>
          <div className="bar">
            <label>
              <input
                type="checkbox"
                disabled={busy}
                checked={count === docs.length}
                onChange={(e) =>
                  select(e.target.checked ? docs.map((d) => d.id) : [])
                }
              />{" "}
              全选
            </label>
            <small>
              已选 {count} / {docs.length}
            </small>
          </div>
          {docs.map((d) => (
            <article key={d.id}>
              <div className="bar">
                <label>
                  <input
                    type="checkbox"
                    checked={selected.includes(d.id)}
                    disabled={busy}
                    onChange={(e) =>
                      select(
                        e.target.checked
                          ? [...selected, d.id]
                          : selected.filter((id) => id !== d.id),
                      )
                    }
                  />{" "}
                  {d.deleting ? d.original?.title || d.title : d.title}
                </label>
                <aside>
                  <button disabled={busy} onClick={() => preview(d)}>
                    预览
                  </button>
                  <button disabled={busy} onClick={() => edit(d)}>
                    {d.deleting ? "管理删除" : "编辑"}
                  </button>
                </aside>
              </div>
              <small>
                {operation(d)} ·{" "}
                {d.deleting
                  ? postUrl(d.id)
                  : operation(d) === "迁移"
                    ? d.id.split("/")[0] + " → " + d.section
                    : d.section === "list"
                      ? "2026 List"
                      : d.section}
              </small>
              {d.deleting && (
                <p className="wine">
                  发布时删除此文，图片和 Git 历史保留。退回草稿箱可取消删除。
                </p>
              )}
              {d.stale && (
                <p role="alert">仓库版本已变化，请先取消勾选或处理冲突。</p>
              )}
              <Changes doc={d} />
            </article>
          ))}
          <div className="bar batchActions">
            <button disabled={busy || !count} onClick={() => run("withdraw")}>
              退回草稿箱
            </button>
            <button
              className="primary"
              disabled={busy || !count || chosen.some((d) => d.stale)}
              onClick={() => run("batch")}
            >
              {busy
                ? "处理中…"
                : (local ? "本地发布 " : "发布 ") + count + " 项"}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

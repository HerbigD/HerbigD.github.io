import { splitQuestions } from "./questions.js";
import { Review, Changes } from "./Review.jsx";
import { Lyric, normalizeLyrics } from "./lyric.js";
import Blocks from "./Blocks.jsx";
import {
  kind,
  pack,
  destination,
  postUrl,
  publicationWarning,
} from "./formats.js";
import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import { Markdown } from "@tiptap/markdown";
import {
  Feather,
  Search,
  ArrowLeft,
  Plus,
  Bold,
  Italic,
  Strikethrough,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Quote,
  Link,
  ImagePlus,
  Minus,
  Undo2,
  Redo2,
  Eye,
  Check,
  ChevronRight,
  SunMoon,
  LogOut,
} from "lucide-react";
import avatar from "../public/image/avatar.jpg";
import "../src/styles/global.css";
import "./style.css";

const sections = { thoughts: "随想", diary: "日记", belongings: "Belongings" };
const categories = {
  diary: "日常",
  tennis: "网球",
  fitness: "健身",
  diet: "饮食",
  other: "其他",
};
let local = false;
const blog = () =>
  local ? "http://localhost:4321" : "https://herbigd.github.io";
const today = () =>
  new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
async function api(path, data) {
  const res = await fetch(
    "/api/" + path,
    data === undefined
      ? {}
      : {
          method: "POST",
          headers: { "X-Studio": "1" },
          body: data instanceof Blob ? data : JSON.stringify(data),
        },
  );
  if (!res.ok) throw Error(await res.text());
  return res.json();
}
document.documentElement.dataset.theme = localStorage.theme || "";
function theme() {
  const el = document.documentElement;
  localStorage.theme = el.dataset.theme =
    getComputedStyle(el).colorScheme === "dark" ? "light" : "dark";
}
function App() {
  const [panel, setPanel] = useState(""),
    [peek, setPeek] = useState(null);
  const [auth, setAuth] = useState(null),
    [list, setList] = useState(null),
    [doc, setDoc] = useState(null),
    [err, error] = useState(""),
    [filter, tab] = useState("全部"),
    [query, search] = useState(""),
    [release, setRelease] = useState(null);
  async function refresh() {
    error("");
    try {
      const me = await api("me");
      local = me.local;
      setAuth(me.ok);
      if (me.ok) setList(await api("list"));
    } catch (e) {
      error(e.message);
    }
  }
  useEffect(() => {
    refresh();
  }, []);
  useEffect(() => {
    if (!release || local) return;
    let alive = true;
    const timer = setInterval(async () => {
      try {
        const status = await api("status?sha=" + release.sha);
        if (!alive) return;
        setRelease({ ...release, status });
        if (!["已提交", "部署中"].includes(status)) clearInterval(timer);
      } catch (e) {
        error(e.message);
        clearInterval(timer);
      }
    }, 5000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [release?.sha]);
  const annual = list?.find((d) => d.section === "list");
  const pending = (list || []).filter((d) => d.ready);
  async function close(result) {
    if (result) {
      setRelease({
        ...result,
        status: local ? "本地已发布" : "已提交",
        path: result.entries?.[0]?.deleted
          ? "/" + result.path.split("/")[0] + "/"
          : postUrl(result.path),
      });
      tab("全部");
      search("");
    }
    setPanel("");
    setDoc(null);
    setList(null);
    window.scrollTo({ top: 0, behavior: "instant" });
    await refresh();
  }
  if (doc) return <Desk initial={doc} close={close} />;
  if (panel && list)
    return (
      <>
        <div hidden={!!peek}>
          <Review
            docs={pending}
            close={close}
            local={local}
            api={api}
            preview={setPeek}
            edit={setDoc}
            history={panel === "history"}
          />
        </div>
        {peek && <Desk initial={peek} readOnly close={() => setPeek(null)} />}
      </>
    );
  const rows = (list || [])
    .filter(
      (d) =>
        ((filter === "全部" && d.section !== "list") ||
          filter === sections[d.section] ||
          (filter === "草稿箱" && d.draft && !d.ready)) &&
        (d.title + " " + d.body)
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
    .sort(
      (a, b) =>
        (b.date || "").localeCompare(a.date || "") ||
        (b.updated || 0) - (a.updated || 0),
    );
  return (
    <div className="shelf">
      <header className="bar">
        <a className="site-logo" href={blog()}>
          <img className="site-avatar" src={avatar} />
          D.
        </a>
        <aside>
          {local && <small>本地体验</small>}
          {auth && (
            <button onClick={() => setPanel("history")}>发布记录</button>
          )}
          <button title="切换明暗" onClick={theme}>
            <SunMoon />
          </button>
          {auth && (
            <button
              title="退出登录"
              onClick={async () => {
                await api("logout", {});
                location.reload();
              }}
            >
              <LogOut />
            </button>
          )}
        </aside>
      </header>
      {err && (
        <p role="alert">
          {err} <button onClick={refresh}>重试</button>
        </p>
      )}
      {auth === false ? (
        <section className="login">
          <Feather size={36} />
          <p className="hero-label">HERE AND NOW.</p>
          <h1 className="hero-title">现实太闷，到梦境旅行。</h1>
          {local ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api("local", { key: e.target.key.value });
                  await refresh();
                } catch (e) {
                  error(e.message);
                }
              }}
            >
              <input
                type="password"
                name="key"
                placeholder="输入本地口令"
                required
              />
              <button className="primary">进入写作台</button>
              <p>独立的本地副本，发布不会同步到 GitHub。</p>
            </form>
          ) : (
            <a className="primary" href="/api/login">
              使用 GitHub 登录
            </a>
          )}
        </section>
      ) : !list ? (
        <p>正在读取文章…</p>
      ) : (
        <>
          <section className="hero">
            <div>
              <p className="hero-label">WRITING ROOM</p>
              <h1>
                写作台<span>.</span>
              </h1>
            </div>
            <aside className="createActions">
              <button className="pending" onClick={() => setPanel("queue")}>
                待发布 ({pending.length})
              </button>
              <button
                className="primary"
                onClick={() =>
                  setDoc({
                    title: "",
                    body: "",
                    section:
                      filter === "Belongings"
                        ? "belongings"
                        : filter === "日记"
                          ? "diary"
                          : "thoughts",
                    date: today(),
                    base: null,
                    version: 0,
                  })
                }
              >
                <Plus />
                {filter === "Belongings" ? "新建物品" : "新建文章"}
              </button>
            </aside>
          </section>
          {release && (
            <div className="notice">
              {release.warning || release.status}{" "}
              {release.entries?.length > 1 && (
                <button onClick={() => setPanel("history")}>
                  查看 {release.entries.length} 项发布记录
                </button>
              )}{" "}
              <a
                target="_blank"
                rel="noopener"
                href={
                  local
                    ? "http://127.0.0.1:" +
                      (Number(location.port) + 1) +
                      release.path
                    : release.status === "已上线"
                      ? blog() + release.path
                      : "https://github.com/HerbigD/HerbigD.github.io/actions"
                }
              >
                {local || release.status === "已上线"
                  ? release.entries?.[0]?.deleted
                    ? "查看栏目 ↗"
                    : "查看文章 ↗"
                  : "查看部署 ↗"}
              </a>
            </div>
          )}
          <div className="filters">
            <aside>
              {[
                "全部",
                "随想",
                "日记",
                "Belongings",
                "2026 List",
                "草稿箱",
              ].map((x) => (
                <button
                  key={x}
                  className={filter === x ? "active" : ""}
                  onClick={() => (x === "2026 List" ? setDoc(annual) : tab(x))}
                >
                  {x}
                  {x === "草稿箱" && (
                    <sup>{list.filter((d) => d.draft && !d.ready).length}</sup>
                  )}
                </button>
              ))}
            </aside>
            <label>
              <Search />
              <input
                type="search"
                placeholder="搜索文章"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            </label>
          </div>
          {rows.map((d) => (
            <button className="entry" key={d.id} onClick={() => setDoc(d)}>
              <time>{d.date?.replaceAll("-", ".") || "2026 List"}</time>
              <div>
                <strong>{d.title || "无标题"}</strong>
                <p>
                  {(d.excerpt || d.description || d.body)
                    .replace(/<[^>]*>|!\[.*?\]\(.*?\)/g, "")
                    .trim()
                    .slice(0, 80)}
                </p>
              </div>
              <small>{sections[d.section] || "清单"}</small>
              <small className={d.draft ? "wine" : ""}>
                {d.stale
                  ? "冲突"
                  : d.deleting
                    ? "待删除"
                    : d.ready
                      ? "待发布"
                      : d.draft
                        ? "草稿"
                        : d.section !== "belongings" && d.date < "2026"
                          ? "隐藏"
                          : "已发布"}
              </small>
              <ChevronRight />
            </button>
          ))}
          {!rows.length && <p className="empty">没有符合条件的文章</p>}
        </>
      )}
    </div>
  );
}
const picture = Image.extend({
  renderHTML({ HTMLAttributes: a }) {
    return [
      "img",
      {
        ...a,
        src: a.src?.startsWith("/image/") && !local ? blog() + a.src : a.src,
      },
    ];
  },
  renderMarkdown(node) {
    const { src, alt, width } = node.attrs;
    if (width && /^\d+$/.test(width))
      return (
        '<img src="' +
        src.replaceAll('"', "%22") +
        '" alt="' +
        (alt || "").replaceAll('"', "&quot;") +
        '" width="' +
        width +
        '" />'
      );
    return "![" + (alt || "").replace(/[\[\]]/g, "") + "](" + src + ")";
  },
});
async function upload(file) {
  if (!file.type.startsWith("image/") || file.size > 25000000)
    throw Error("请选择 25 MB 以内的图片");
  const image = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const ratio = Math.min(1, 1920 / Math.max(image.width, image.height));
  canvas.width = Math.round(image.width * ratio);
  canvas.height = Math.round(image.height * ratio);
  canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  for (const quality of [0.85, 0.65, 0.45]) {
    const blob = await new Promise((r) =>
      canvas.toBlob(r, "image/webp", quality),
    );
    if (blob?.size < 1400000) return api("image", blob);
  }
  throw Error("压缩后仍过大，请缩小图片");
}
function Desk({ initial, close, readOnly = false }) {
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);
  const [doc, setDoc] = useState(initial),
    [preview, show] = useState(readOnly),
    [busy, lock] = useState(false),
    [saving, say] = useState(initial.version ? "已保存" : ""),
    [err, error] = useState(""),
    [loading, load] = useState(false);
  const current = useRef(initial),
    saved = useRef(initial),
    version = useRef(initial.version),
    queue = useRef(Promise.resolve()),
    timer = useRef(),
    file = useRef(),
    uploading = useRef(false);
  const annual = doc.section === "list",
    item = doc.section === "belongings";
  const original = initial.original || (initial.base ? initial : null);
  const published = original && !original.draft && !annual;
  const deleting = !!doc.deleting;
  const frozen = readOnly || initial.locked || initial.stale || deleting;
  const moving = doc.base && !deleting && destination(doc) !== doc.id;
  function change(fields) {
    const next = { ...current.current, ready: false, ...fields };
    if (!next.id)
      next.id =
        next.section +
        "/" +
        today() +
        "-" +
        crypto.randomUUID().slice(0, 8) +
        ".md";
    current.current = next;
    setDoc(next);
    say("待保存");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => save().catch(() => {}), 850);
  }
  function save() {
    clearTimeout(timer.current);
    const job = queue.current.then(async () => {
      const data = current.current;
      if (data === saved.current) return;
      say("保存中…");
      error("");
      try {
        version.current = await api("save", {
          ...data,
          original: undefined,
          version: version.current,
        });
        saved.current = data;
        if (data === current.current) {
          say("已保存");
        }
      } catch (e) {
        error(e.message);
        say("保存失败");
        throw e;
      }
    });
    queue.current = job.catch(() => {});
    return job;
  }
  useEffect(() => {
    function warn(e) {
      if (current.current !== saved.current || uploading.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    }
    window.addEventListener("beforeunload", warn);
    return () => {
      clearTimeout(timer.current);
      window.removeEventListener("beforeunload", warn);
    };
  }, []);
  async function add(files, cover = false) {
    if (!files.length || uploading.current || frozen) return;
    uploading.current = true;
    load(true);
    try {
      if (cover) {
        change({ cover: await upload(files[0]) });
        return;
      }
      for (const f of files)
        editor
          .chain()
          .focus()
          .setImage({ src: await upload(f) })
          .run();
    } catch (e) {
      error(e.message);
    } finally {
      uploading.current = false;
      load(false);
    }
  }
  function intercept(_, e) {
    const files = Array.from((e.dataTransfer || e.clipboardData).files);
    if (!files.length) return false;
    e.preventDefault();
    add(files);
    return true;
  }
  const questions = React.useMemo(
    () => splitQuestions(initial.body),
    [initial.body],
  );
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ underline: false, link: { openOnClick: false } }),
      Lyric,
      picture,
      Markdown,
    ],
    editable: !frozen,
    content: initial.parts
      ? ""
      : normalizeLyrics(
          questions.list
            ? questions.intro.replace(/(?:\s|&nbsp;)+$/, "")
            : questions.intro,
        ),
    contentType: "markdown",
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: { class: "prose", "aria-label": "正文" },
      handlePaste: intercept,
      handleDrop: intercept,
    },
    onUpdate: ({ editor }) =>
      change({
        body:
          editor.getMarkdown() +
          (questions.list ? "\n\n" + questions.list : ""),
      }),
  });
  useEffect(() => {
    editor?.setEditable(!busy && !preview && !frozen, false);
  }, [editor, busy, preview, frozen]);
  async function enqueue() {
    lock(true);
    try {
      change({ ready: true });
      await save();
      await close();
    } catch (e) {
      error(e.message);
      lock(false);
    }
  }
  async function toggleDeletion() {
    if (
      !deleting &&
      !confirm(
        "将《" +
          original.title +
          "》标记为待删除？确认发布前，线上文章仍然可见。",
      )
    )
      return;
    lock(true);
    try {
      if (deleting && doc.cleanRemoval) {
        clearTimeout(timer.current);
        await queue.current;
        if (version.current)
          await api("discard", {
            id: doc.id,
            section: doc.section,
            version: version.current,
          });
        await close();
      } else {
        change({
          deleting: !deleting,
          ready: !deleting,
          cleanRemoval: !deleting && initial === doc && !initial.version,
        });
        await save();
      }
    } catch (e) {
      error(e.message);
    } finally {
      lock(false);
    }
  }
  async function discard() {
    if (
      !confirm(
        initial.base
          ? "放弃这篇的所有草稿修改并恢复仓库版本？"
          : "删除这份未发布草稿？",
      )
    )
      return;
    clearTimeout(timer.current);
    lock(true);
    try {
      await queue.current;
      if (version.current)
        await api("discard", {
          id: doc.id,
          version: version.current,
          section: doc.section,
        });
      await close();
    } catch (e) {
      error(e.message);
      lock(false);
    }
  }
  async function finish(publish) {
    if (busy || loading) return;
    if (
      publish &&
      !confirm(
        [
          publicationWarning([doc]),
          local
            ? "确认提交到本地博客副本？"
            : deleting
              ? "确认从 GitHub 仓库删除这篇文章并更新网站？未发布的修改也会丢弃。"
              : "确认将正文和图片提交到 GitHub 并公开发布？",
        ]
          .filter(Boolean)
          .join("\n"),
      )
    )
      return;
    lock(true);
    try {
      if (publish && !version.current && current.current === saved.current)
        saved.current = null;
      await save();
      const sha = publish
        ? await api("publish", {
            deleting,
            base: doc.base,
            id: doc.id,
            section: doc.section,
            version: version.current,
          })
        : null;
      await close(sha);
    } catch (e) {
      error(e.message);
      lock(false);
    }
  }
  function field(name, fallback = "") {
    return {
      value: doc[name] ?? fallback,
      onChange: (e) => change({ [name]: e.target.value }),
    };
  }
  function link() {
    const href = prompt(
      "链接地址（清空可取消链接）",
      editor.getAttributes("link").href || "https://",
    );
    if (href === null) return;
    const chain = editor.chain().focus().extendMarkRange("link");
    if (!href) chain.unsetLink().run();
    else if (/^https?:\/\//.test(href)) chain.setLink({ href }).run();
    else error("请输入 http 或 https 链接");
  }
  const tools = [
    [
      Heading2,
      "二级标题",
      (c) => c.toggleHeading({ level: 2 }),
      "heading",
      { level: 2 },
    ],
    [
      Heading3,
      "三级标题",
      (c) => c.toggleHeading({ level: 3 }),
      "heading",
      { level: 3 },
    ],
    [Bold, "加粗", (c) => c.toggleBold(), "bold"],
    [Italic, "斜体", (c) => c.toggleItalic(), "italic"],
    [Strikethrough, "删除线", (c) => c.toggleStrike(), "strike"],
    [Quote, "引用", (c) => c.toggleBlockquote(), "blockquote"],
    [List, "无序列表", (c) => c.toggleBulletList(), "bulletList"],
    [ListOrdered, "有序列表", (c) => c.toggleOrderedList(), "orderedList"],
    [Link, "链接", link, "link"],
    [ImagePlus, "插入图片", () => file.current.click()],
    [Minus, "分割线", (c) => c.setHorizontalRule()],
    [Undo2, "撤销", (c) => c.undo()],
    [Redo2, "重做", (c) => c.redo()],
  ];
  const unavailable =
    busy ||
    loading ||
    frozen ||
    !doc.title.trim() ||
    !doc.body.trim() ||
    (!doc.version && !doc.draft && initial === doc);
  const count = editor?.getText().replace(/\s/g, "").length || 0;
  return (
    <div className="desk">
      <header className="bar">
        <button disabled={busy || loading} onClick={() => finish(false)}>
          <ArrowLeft />
          {readOnly ? "返回待发布" : "写作台"}
        </button>
        {!readOnly && (
          <aside>
            <small role="status">
              {loading ? "上传中…" : busy ? "处理中…" : saving}
            </small>
            <button onClick={() => show(!preview)}>
              <Eye />
              {preview ? "编辑" : "预览"}
            </button>
            <button
              className="pending"
              disabled={unavailable || doc.ready}
              onClick={enqueue}
            >
              {doc.ready ? "已待发布" : "加入待发布"}
            </button>
            <button
              className="primary"
              disabled={deleting ? busy || loading || doc.stale : unavailable}
              onClick={() => finish(true)}
            >
              {deleting
                ? local
                  ? "本地确认删除"
                  : "确认删除"
                : local
                  ? "本地发布"
                  : "立即发布"}
            </button>
          </aside>
        )}
      </header>
      {err && (
        <div role="alert">
          {err} <button onClick={() => save().catch(() => {})}>重试保存</button>{" "}
          <button
            onClick={() => {
              if (confirm("放弃未保存的修改？")) close();
            }}
          >
            放弃修改
          </button>
        </div>
      )}
      {!readOnly && (doc.stale || initial.locked) && (
        <div className="notice">
          {doc.stale
            ? "仓库版本已改变，草稿已保留。请复制内容后核对原文件。"
            : "包含特殊 HTML 排版，已保护为只读。"}
        </div>
      )}
      {!readOnly && initial.ready && !doc.ready && (
        <small>修改后已退回草稿，请重新加入待发布。</small>
      )}
      {!readOnly && !preview && published && !initial.stale && (
        <div className="managePost">
          {deleting ? (
            <span>待删除 · 返回写作台可批量发布，也可在此确认删除。</span>
          ) : moving ? (
            <span>
              {postUrl(doc.id)} → {postUrl(destination(doc))}
              。发布后旧链接失效。
            </span>
          ) : (
            <span>已发布 · {postUrl(doc.id)}</span>
          )}
          <button
            className="removePost"
            disabled={busy || loading}
            onClick={toggleDeletion}
          >
            {deleting ? "撤销删除" : "删除已发布文章"}
          </button>
        </div>
      )}
      {!preview &&
        (!deleting || initial.stale) &&
        (initial.version > 0 || doc !== initial) && (
          <div className="draftControls">
            <Changes
              doc={{
                ...doc,
                original: initial.original || (initial.base ? initial : null),
              }}
            />
            <button disabled={busy || loading} onClick={discard}>
              {initial.base ? "放弃修改并恢复原文" : "删除草稿"}
            </button>
          </div>
        )}
      <section className="paper">
        {preview ? (
          <header className="post-header">
            <p className="post-kicker">{doc.section}</p>
            <h1>{doc.title || "无标题"}</h1>
            {doc.subtitle && (item || annual) && (
              <p className="post-subtitle">{doc.subtitle}</p>
            )}
            {!annual && (
              <div className="post-meta">
                {doc.date} · 约 {Math.max(1, Math.round(count / 400))} 分钟
              </div>
            )}
          </header>
        ) : (
          <fieldset disabled={busy || frozen}>
            <input
              autoFocus={!initial.id}
              className="title"
              aria-label="标题"
              placeholder="文章标题"
              {...field("title")}
            />
            {!annual && (
              <div className="meta">
                <select
                  aria-label="栏目"
                  disabled={!!kind(initial.id)}
                  {...field("section")}
                >
                  {Object.entries(sections).map(([v, t]) => (
                    <option value={v} key={v}>
                      {t}
                    </option>
                  ))}
                </select>
                <input type="date" aria-label="日期" {...field("date")} />
                {doc.section === "diary" ? (
                  <select aria-label="分类" {...field("category", "other")}>
                    {Object.entries(categories).map(([v, t]) => (
                      <option value={v} key={v}>
                        {t}
                      </option>
                    ))}
                  </select>
                ) : (
                  !item && (
                    <input placeholder="心情（可选）" {...field("mood")} />
                  )
                )}
              </div>
            )}
            {(item || annual) && (
              <div className="itemFields">
                {item && (
                  <div className="coverInput">
                    {doc.cover && (
                      <img
                        alt="封面预览"
                        src={
                          doc.cover.startsWith("/image/") && !local
                            ? blog() + doc.cover
                            : doc.cover
                        }
                      />
                    )}
                    <label>
                      {doc.cover ? "更换封面" : "上传封面"}
                      <input
                        hidden
                        aria-label="上传封面"
                        type="file"
                        accept="image/*"
                        disabled={loading}
                        onChange={(e) => {
                          add(Array.from(e.target.files), true);
                          e.target.value = "";
                        }}
                      />
                    </label>
                    {doc.cover && (
                      <button onClick={() => change({ cover: "" })}>
                        移除
                      </button>
                    )}
                  </div>
                )}
                <input placeholder="副标题（可选）" {...field("subtitle")} />
                <input
                  placeholder={annual ? "页面描述" : "物品卡片描述"}
                  {...field("description")}
                />
              </div>
            )}
            {!annual && (
              <textarea
                rows="2"
                placeholder="摘要（留空时自动截取正文）"
                {...field("excerpt")}
              />
            )}
            <input
              hidden
              type="file"
              multiple
              accept="image/*"
              ref={file}
              onChange={(e) => {
                add(Array.from(e.target.files));
                e.target.value = "";
              }}
            />
          </fieldset>
        )}
        {doc.parts ? (
          <Blocks
            type={kind(doc.id)}
            parts={doc.parts}
            disabled={busy || frozen}
            preview={preview}
            onChange={(parts) =>
              change({ parts, body: pack(kind(doc.id), parts) })
            }
          />
        ) : (
          <>
            {!preview && !frozen && (
              <div className="toolbar">
                {tools.map(([Icon, t, action, mark, opts]) => (
                  <button
                    key={t}
                    title={t}
                    aria-label={t}
                    className={
                      mark && editor?.isActive(mark, opts) ? "selected" : ""
                    }
                    disabled={busy || loading}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => action(editor.chain().focus())?.run?.()}
                  >
                    <Icon />
                  </button>
                ))}
              </div>
            )}
            <EditorContent
              editor={editor}
              className={
                preview
                  ? "preview"
                  : questions.list
                    ? "write short-intro"
                    : "write"
              }
            />
            {questions.list && (
              <div
                className="question-preview"
                dangerouslySetInnerHTML={{ __html: questions.list }}
              />
            )}
            {preview ? (
              <p className="post-end">— 完 —</p>
            ) : (
              <footer>
                {count} 字 · 约 {Math.max(1, Math.round(count / 400))} 分钟{" "}
                {local && "　仅保存于本机"}
              </footer>
            )}
          </>
        )}
      </section>
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);

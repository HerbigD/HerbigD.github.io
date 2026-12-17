export const listId = "2026-list.md";
export const collections = ["diary", "thoughts", "belongings"];
export const sourcePath = (id) =>
  id === listId ? "src/pages/" + listId : "src/content/" + id;
export const kind = (id) =>
  ({
    [listId]: "list",
    "belongings/nownownow.md": "now",
    "belongings/between-the-lines.md": "lyrics",
  })[id];

const decode = (s) =>
  s.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
const escape = (s) =>
  s
    .trim()
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
export function unpack(type, body) {
  const comments = body.match(/<!--[\s\S]*?-->/g) || [];
  const raw = body.replace(/<!--[\s\S]*?-->/g, "").trim();
  const blocks = [];
  let intro = "";
  if (type === "list") {
    for (const line of raw
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)) {
      if (line.startsWith("## "))
        blocks.push({ name: decode(line.slice(3)), items: [] });
      else if (line.startsWith("- ") && blocks.length) {
        const value = line.slice(2);
        const done = /^~~.*~~$/.test(value);
        blocks.at(-1).items.push({
          text: decode(done ? value.slice(2, -2) : value),
          done,
        });
      } else return null;
    }
  } else if (type === "now") {
    const rest = raw.replace(
      /<div class="now">\s*## ([^\n]+)\n([\s\S]*?)<\/div>/g,
      (_, name, text) => {
        blocks.push({
          name: decode(name.trim()),
          text: decode(text.trim().replace(/ +\n/g, "\n")),
        });
        return "";
      },
    );
    if (rest.trim()) return null;
  } else if (type === "lyrics") {
    const chunks = raw.split('<figure class="lyric">');
    intro = decode(chunks.shift().trim());
    for (const chunk of chunks) {
      const m = chunk.match(
        /^\s*<blockquote>([\s\S]*?)<\/blockquote>\s*<figcaption>([\s\S]*?)<\/figcaption>\s*<\/figure>([\s\S]*)$/,
      );
      if (!m) return null;
      blocks.push({
        name: decode(m[2].trim()),
        text: decode(
          m[1]
            .split(/<br\s*\/?>/)
            .map((s) => s.trim())
            .join("\n")
            .trim(),
        ),
        note: decode(m[3].trim()),
      });
    }
  }
  return blocks.length ? { blocks, comments, intro } : null;
}

export function pack(type, { blocks, comments, intro }) {
  const content = blocks.map((b) => {
    const name = escape(b.name);
    if (type === "list")
      return (
        "## " +
        name +
        "\n\n" +
        b.items
          .map((item) => {
            const text = escape(item.text);
            return "- " + (item.done ? "~~" + text + "~~" : text);
          })
          .join("\n")
      );
    const text = escape(b.text);
    if (type === "now")
      return (
        '<div class="now">\n\n## ' +
        name +
        "\n" +
        text.replaceAll("\n", "  \n") +
        "\n</div>"
      );
    return (
      '<figure class="lyric">\n  <blockquote>\n    ' +
      text.replaceAll("\n", "<br>\n    ") +
      "\n  </blockquote>\n  <figcaption>" +
      name +
      "</figcaption>\n</figure>\n\n" +
      escape(b.note)
    );
  });
  return [escape(intro), ...comments, ...content]
    .filter(Boolean)
    .join("\n\n")
    .trim();
}

// Older diary entries sometimes omit the closing figure tag.
export const lyricPattern =
  /<figure class="lyric">\s*<blockquote>((?:[^<]|<br\s*\/?>)*)<\/blockquote>(?:\s*<figcaption>([^<]*)<\/figcaption>)?(?:\s*<\/figure>)?/gi;

export function destination(doc) {
  if (doc.id === listId || doc.deleting) return doc.id;
  return doc.section + "/" + doc.id.split("/")[1];
}
export const postUrl = (id) =>
  "/" + id.replace(/\.md$/, "").toLowerCase() + "/";
export function operation(doc) {
  if (doc.deleting) return "删除";
  if (!doc.base) return "新增";
  return destination(doc) === doc.id ? "修改" : "迁移";
}
export function publicationWarning(docs) {
  return docs
    .map((d) => {
      if (d.deleting)
        return (
          "删除《" +
          (d.original?.title || d.title) +
          "》 " +
          postUrl(d.id) +
          "（保留图片和 Git 历史）"
        );
      if (operation(d) === "迁移")
        return (
          "迁移《" +
          d.title +
          "》 " +
          postUrl(d.id) +
          " → " +
          postUrl(destination(d)) +
          "，旧链接将失效"
        );
      return "";
    })
    .filter(Boolean)
    .join("\n");
}

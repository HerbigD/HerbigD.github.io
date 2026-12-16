import { Node } from "@tiptap/react";
import { lyricPattern } from "./formats.js";
const escape = (text) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
export function normalizeLyrics(body) {
  return body.replace(
    lyricPattern,
    (_, text, caption) =>
      '\n\n<figure class="lyric"><blockquote>' +
      text.trim().replace(/\s*<br\s*\/?>\s*/g, "<br>") +
      "</blockquote>" +
      (caption ? "<figcaption>" + caption + "</figcaption>" : "") +
      "</figure>\n\n",
  );
}
export const Lyric = Node.create({
  name: "lyric",
  group: "block",
  content: "(text|hardBreak)*",
  marks: "",
  isolating: true,
  addAttributes() {
    return {
      caption: {
        default: "",
        parseHTML: (el) => el.querySelector("figcaption")?.textContent || "",
      },
    };
  },
  parseHTML() {
    return [{ tag: "figure.lyric", contentElement: "blockquote" }];
  },
  renderHTML({ node }) {
    return [
      "figure",
      { class: "lyric" },
      ["blockquote", {}, 0],
      ...(node.attrs.caption ? [["figcaption", {}, node.attrs.caption]] : []),
    ];
  },
  renderMarkdown(node) {
    const text = (node.content || [])
      .map((child) =>
        child.type === "hardBreak" ? "<br>" : escape(child.text || ""),
      )
      .join("");
    return (
      '<figure class="lyric"><blockquote>' +
      text +
      "</blockquote>" +
      (node.attrs.caption
        ? "<figcaption>" + escape(node.attrs.caption) + "</figcaption>"
        : "") +
      "</figure>"
    );
  },
});

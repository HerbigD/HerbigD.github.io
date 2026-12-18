// The list is static Markdown-compatible HTML. No network request is needed to switch languages.
const start = '<section class="year-questions" aria-label="年度四十问">';
const escapeText = (s) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\n", "&#10;");
const decodeText = (s) =>
  s
    .replaceAll("&#10;", "\n")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");

export function questionList(pairs) {
  if (pairs.length !== 40) throw Error("需要完整的 40 题");
  const rows = pairs.map(
    ([en, zh]) =>
      `<li><span lang="en">${escapeText(en)}</span><span lang="zh-Hans">${escapeText(zh)}</span></li>`,
  );
  return [
    start,
    '<div class="yq-head"><span>01 — 40</span><div class="yq-switch" role="radiogroup" aria-label="问题语言">',
    '<label lang="en"><input type="radio" name="year-language" value="en" checked>English</label>',
    '<label lang="zh-Hans"><input type="radio" name="year-language" value="zh">中文</label>',
    "</div></div>",
    '<ol role="list">',
    ...rows,
    "</ol>",
    '<div class="yq-source"><a href="https://stephango.com/40-questions">Steph Ango · 原文</a> <span>／</span> <a href="https://github.com/kepano/40-questions/blob/master/translations/zh-hans/year.md">简体中文译文</a></div>',
    "</section>",
  ].join("\n");
}

// Keep the list outside Tiptap so re-saving the introduction cannot strip the language controls.
export function splitQuestions(body) {
  const index = body.lastIndexOf(start);
  if (index >= 0) {
    const html = body.slice(index).trimEnd();
    const pairs = [
      ...html.matchAll(
        /<li><span lang="en">([^<]*)<\/span><span lang="zh-Hans">([^<]*)<\/span><\/li>/g,
      ),
    ].map(([, en, zh]) => [decodeText(en), decodeText(zh)]);
    if (pairs.length === 40 && questionList(pairs) === html)
      return { intro: body.slice(0, index), list: questionList(pairs) };
  }
  return { intro: body, list: "" };
}

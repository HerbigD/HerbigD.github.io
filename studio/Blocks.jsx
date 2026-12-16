import React, { useRef } from "react";
import { ArrowUp, ArrowDown, Trash2, Plus, GripVertical } from "lucide-react";

function Order({ index, length, move, remove }) {
  return (
    <aside className="order">
      <button
        title="上移"
        disabled={!index}
        onClick={() => move(index, index - 1)}
      >
        <ArrowUp />
      </button>
      <button
        title="下移"
        disabled={index === length - 1}
        onClick={() => move(index, index + 1)}
      >
        <ArrowDown />
      </button>
      <button title="删除" onClick={remove}>
        <Trash2 />
      </button>
    </aside>
  );
}
function ordered(arr, from, to) {
  const next = [...arr];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}
export default function Blocks({ type, parts, onChange, preview, disabled }) {
  const { blocks, intro } = parts;
  const list = type === "list",
    lyrics = type === "lyrics";
  const drag = useRef(null);
  const update = (patch) => onChange({ ...parts, ...patch });
  const setBlocks = (blocks) => update({ blocks });
  const move = (from, to) => setBlocks(ordered(blocks, from, to));
  const label = list ? "分类" : lyrics ? "摘录" : "栏目";
  if (preview)
    return (
      <article className={"prose blocksPreview" + (list ? " list-page" : "")}>
        {lyrics && <p>{intro}</p>}
        {blocks.map((b, i) =>
          list ? (
            <React.Fragment key={i}>
              <h2>{b.name}</h2>
              <ul>
                {b.items.map((a, j) => (
                  <li key={j}>{a.done ? <del>{a.text}</del> : a.text}</li>
                ))}
              </ul>
            </React.Fragment>
          ) : lyrics ? (
            <React.Fragment key={i}>
              <figure className="lyric">
                <blockquote>{b.text}</blockquote>
                <figcaption>{b.name}</figcaption>
              </figure>
              {b.note && <p>{b.note}</p>}
            </React.Fragment>
          ) : (
            <div key={i} className="now">
              <h2>{b.name}</h2>
              <p>{b.text}</p>
            </div>
          ),
        )}
      </article>
    );
  return (
    <fieldset className="blocks" disabled={disabled}>
      {lyrics && (
        <textarea
          placeholder="前言"
          value={intro}
          onChange={(e) => update({ intro: e.target.value })}
        />
      )}
      {blocks.map((b, i) => {
        const patch = (fields) =>
          setBlocks(blocks.map((v, k) => (k === i ? { ...v, ...fields } : v)));
        const items = b.items;
        const reorder = (from, to) =>
          patch({ items: ordered(items, from, to) });
        return (
          <section key={i}>
            <div className="blockRow heading">
              <input
                value={b.name}
                aria-label={lyrics ? "出处" : label + "名称"}
                placeholder={lyrics ? "歌名 · 歌手" : label + "名称"}
                onChange={(e) => patch({ name: e.target.value })}
              />
              {list && (
                <small>
                  {items.filter((x) => x.done).length} / {items.length}
                </small>
              )}
              <Order
                index={i}
                length={blocks.length}
                move={move}
                remove={() => {
                  if (confirm("删除整个" + label + "及其内容？"))
                    setBlocks(blocks.filter((_, k) => i !== k));
                }}
              />
            </div>
            {list ? (
              <>
                {items.map((a, j) => {
                  const edit = (fields) =>
                    patch({
                      items: items.map((v, k) =>
                        j === k ? { ...v, ...fields } : v,
                      ),
                    });
                  return (
                    <div
                      key={j}
                      className="blockRow"
                      onDragOver={(e) => {
                        if (drag.current?.i === i) e.preventDefault();
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (drag.current?.i === i) reorder(drag.current.j, j);
                        drag.current = null;
                      }}
                    >
                      <span
                        draggable
                        title="拖动排序"
                        onDragStart={(e) => {
                          drag.current = { i, j };
                          e.dataTransfer.setData("text/plain", "");
                        }}
                        onDragEnd={() => (drag.current = null)}
                      >
                        <GripVertical size={15} />
                      </span>
                      <input
                        type="checkbox"
                        aria-label="已完成"
                        checked={a.done}
                        onChange={() => edit({ done: !a.done })}
                      />
                      <input
                        value={a.text}
                        aria-label="条目"
                        placeholder="名称、作者或日期"
                        onChange={(e) => edit({ text: e.target.value })}
                      />
                      <Order
                        index={j}
                        length={items.length}
                        move={reorder}
                        remove={() => {
                          if (!a.text || confirm("删除「" + a.text + "」？"))
                            patch({ items: items.filter((_, k) => j !== k) });
                        }}
                      />
                    </div>
                  );
                })}
                <button
                  className="append"
                  onClick={() =>
                    patch({ items: [...items, { text: "", done: false }] })
                  }
                >
                  <Plus />
                  添加条目
                </button>
              </>
            ) : (
              <>
                <textarea
                  rows={Math.max(3, b.text.split("\n").length + 1)}
                  value={b.text}
                  placeholder={lyrics ? "摘录正文" : "栏目内容"}
                  onChange={(e) => patch({ text: e.target.value })}
                />
                {lyrics && (
                  <textarea
                    placeholder="感想（可选）"
                    value={b.note}
                    onChange={(e) => patch({ note: e.target.value })}
                  />
                )}
              </>
            )}
          </section>
        );
      })}
      <button
        className="append"
        onClick={() =>
          setBlocks([
            ...blocks,
            list ? { name: "", items: [] } : { name: "", text: "", note: "" },
          ])
        }
      >
        <Plus />
        新增{label}
      </button>
    </fieldset>
  );
}

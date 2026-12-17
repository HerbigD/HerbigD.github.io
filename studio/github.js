import { collections, listId, sourcePath } from "./formats.js";
import { check, encode } from "./util.js";
const repo = "HerbigD/HerbigD.github.io";
const api = "https://api.github.com";
export function github(token) {
  async function call(path, body) {
    const res = await fetch(api + path, {
      headers: {
        Authorization: "Bearer " + token,
        "User-Agent": "herbigd-studio",
        "Content-Type": "application/json",
      },
      ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
    });
    check(res.status !== 401, "登录已过期，请重新登录", 401);
    check(res.ok, "GitHub 请求失败 " + res.status, 502);
    return res.json();
  }
  async function graph(query, variables) {
    const r = await call("/graphql", { query, variables });
    check(!r.errors, "GitHub 读写失败，请核对权限或刷新检查远程版本", 409);
    return r.data;
  }
  return {
    user: () => call("/user"),
    async read() {
      const fields = collections
        .map(
          (s) =>
            s +
            ':object(expression:"master:src/content/' +
            s +
            '"){... on Tree{entries{name oid object{... on Blob{text isTruncated}}}}}',
        )
        .join(" ");
      const { repository: target } = await graph(
        'query {repository(owner:"HerbigD",name:"HerbigD.github.io"){ref(qualifiedName:"refs/heads/master"){target{oid}} annual:object(expression:"master:src/pages/2026-list.md"){oid ... on Blob{text isTruncated}} ' +
          fields +
          "}}",
      );
      check(
        target.annual?.text && !target.annual.isTruncated,
        "无法读取年度清单",
      );
      const files = {
        [listId]: { text: target.annual.text, base: target.annual.oid },
      };
      for (const s of collections)
        for (const entry of target[s].entries) {
          if (!entry.name.endsWith(".md")) continue;
          check(
            !entry.object.isTruncated && typeof entry.object.text === "string",
            "文章过大，无法读取",
          );
          files[s + "/" + entry.name] = {
            base: entry.oid,
            text: entry.object.text,
          };
        }
      return { head: target.ref.target.oid, files };
    },
    async commit(head, posts, images) {
      const deletions = posts
        .map((p) => (p.deleted ? p.path : p.previous))
        .filter(Boolean)
        .map((id) => ({ path: sourcePath(id) }));
      const input = {
        branch: { repositoryNameWithOwner: repo, branchName: "master" },
        expectedHeadOid: head,
        message: {
          headline:
            posts.length === 1
              ? (posts[0].deleted
                  ? "Delete "
                  : posts[0].previous
                    ? "Move "
                    : "Publish ") + posts[0].path
              : "Publish " + posts.length + " blog updates",
          body: posts.map((p) => p.path).join("\n"),
        },
        fileChanges: {
          deletions,
          additions: [
            ...posts
              .filter((p) => !p.deleted)
              .map(({ path, text }) => ({
                path: sourcePath(path),
                contents: encode(new TextEncoder().encode(text)),
              })),
            ...images.map(({ name, data }) => ({
              path: "public/image/studio/" + name,
              contents: data,
            })),
          ],
        },
      };
      const data = await graph(
        "mutation($input:CreateCommitOnBranchInput!){createCommitOnBranch(input:$input){commit{oid}}}",
        { input },
      );
      return data.createCommitOnBranch.commit.oid;
    },
    async recentRuns() {
      const r = await call(
        "/repos/" + repo + "/actions/workflows/deploy.yml/runs?per_page=100",
      );
      const statuses = new Map();
      for (const run of r.workflow_runs)
        if (!statuses.has(run.head_sha))
          statuses.set(run.head_sha, runStatus(run));
      return statuses;
    },
    async status(sha) {
      const r = await call(
        "/repos/" + repo + "/actions/workflows/deploy.yml/runs?head_sha=" + sha,
      );
      return runStatus(r.workflow_runs[0]);
    },
  };
}
function runStatus(run) {
  return !run
    ? "已提交"
    : run.status !== "completed"
      ? "部署中"
      : run.conclusion === "success"
        ? "已上线"
        : "部署失败 · " + run.conclusion;
}

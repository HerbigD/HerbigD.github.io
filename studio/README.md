# 写作台

随想、日记、Belongings 沿用 Astro 内容集合。2026 List 单独写入 src/pages/2026-list.md。前台继续由 GitHub Pages 托管。管理界面和 API 同源，正式环境使用独立的 Worker。

## 本地体验

使用 Node 22.23 或更新的兼容版本。仓库根目录运行 `npm ci` 和 `npm run dev`。另开终端在仓库根目录执行以下命令。

```sh
cd studio
npm ci
npm run dev
```

打开 http://localhost:4321/admin 或 http://127.0.0.1:4390/ ，输入启动时终端显示的随机口令。此服务只绑定回环地址，限本机使用，勿经隧道公开。退出登录会注销当前会话。重启会生成新口令，已建立的会话最多保留六小时。

- 首次启动将当前博客（包括未提交文章）复制到 `studio/.local/site`。后续启动保留副本，原仓库的新变化不会自动同步。草稿和上传图片保存在 `studio/.local/private.sqlite`。
- 本地发布在副本内执行 Astro 构建，成功后点击“查看文章”打开 http://127.0.0.1:4391/ 下的静态页面。4321 上的原博客保持原状。
- 正式环境不会自动导入本地稿件。重要内容请备份上述副本和数据库。请勿将 .local、.dev.vars 或任何凭证提交到 Git。
- 在 studio 目录用 `npm test` 测试接口。运行 `npm run smoke`，使用安装的 Chrome 和独立的临时测试副本。

## 上线配置

以下操作会创建云资源。先确认账号和仓库写权限。命令在 studio 目录执行。

1. 用 `npx wrangler login` 登录 Cloudflare，然后运行 `npx wrangler d1 create herbigd-studio`。将返回的 database_id 填入 wrangler.toml，保留绑定名 DB。
2. 执行 `npx wrangler d1 execute herbigd-studio --remote --file=schema.sql`，然后 `npm run deploy` 获取 Worker 的 HTTPS 地址。此时未配置登录，接口默认拒绝访问。
3. 创建仅自己可安装的 GitHub App。主页填写 Worker 地址，回调地址为该地址加 /api/callback，关闭 Webhook，仅安装到 HerbigD/HerbigD.github.io。仓库权限配置 Contents 读写、Actions 只读。确保 master 允许该账号提交，并核对协作者权限。后台白名单不会改变直接通过 Git 操作仓库的权限。
4. 分别运行 `npx wrangler secret put CLIENT_ID`、`npx wrangler secret put CLIENT_SECRET` 和 `npx wrangler secret put OWNER_ID`。前两项使用 App 的 OAuth 客户端凭证，第三项填写本人 GitHub 数字 ID，可从 https://api.github.com/users/HerbigD 的 id 字段核对。请勿将 OAuth 密钥放进前台变量。
5. 正式地址由 src/pages/admin.astro 指定，构建环境可用 PUBLIC_STUDIO_URL 覆盖。推送到 master 后由原 Pages 工作流部署前台。后台代码更新需单独执行 `npm run deploy`。
6. 上线后先检查匿名读取返回 401，用本人账号测试登录和私有草稿，确认仓库无新提交。用可公开的内容验证发布和部署状态。

## 内容与限制

- 修改旧文沿用原文件名，首次修改会另存为私有草稿。已有仓库中的 draft 文件仍在仓库历史内。日记中的歌词与署名使用独立节点保留。无法识别的特殊排版仍受只读保护。普通 Markdown 在富文本往返后可能规范化空行及标记。预览复用博客样式，最终以 Astro 构建为准。
- 私有图片转换成 WebP，最长边 1920 像素，单张压缩后小于 1.4 MB。发布将文稿及引用的图片合为一次提交。媒体表暂不自动清理，需关注 D1 容量。
- 同一稿件的并发保存使用版本号检查。线上发布检查原文 blob 和 master 当前提交。冲突时请先复制文字，再刷新核对。不会自动合并。
- 作者 ID 在 OAuth 回调中校验。会话和 GitHub 用户令牌存储在服务端数据库，限制数据库管理权限。登录时清理过期会话。操作超过六小时可另开标签页登录后重试保存。
- 参考 [GitHub App 用户授权](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app) 和 [D1 限制](https://developers.cloudflare.com/d1/platform/limits/)。

## 栏目操作

- 点 Belongings → 新建物品，填写标题、封面、卡片描述、副标题和正文。旧物品的日期可以早于 2026 年。between the lines 支持按摘录、出处和感想编辑，nownownow 支持按栏目编辑。
- 点 2026 List 直接编辑年度清单。勾选会在发布后显示删除线。拖动条目左侧手柄可在分类内排序，手机上可用上下箭头。分类可新增、改名、移动和删除。发布前填完新增的条目，空分类可以保留。
- 两个栏目共用草稿、预览和发布流程。清单始终写回同一页面。新格式无法解析时编辑器会打开只读保护。

## 一次发布多项

1. 普通自动保存只存入私有草稿。编辑完点击「加入待发布」，继续写下一篇。继续修改已入队的稿件会自动退回草稿，需要再次加入。
2. 进入「待发布」，勾选本次内容。可以预览、查看与仓库版本的修改对比、退回草稿箱。单篇可在编辑器中直接发布。放弃草稿修改不改动仓库。
3. 确认后，写作台将所选文件和去重后的图片合并到一次提交。检测到版本变化时整批停止，先刷新核对。如果 GitHub 已接收提交，部署失败不会撤销提交，可从「发布记录」检查构建并重试工作流。
4. 发布记录从启用此版本起保留，页面展示最近 30 次，部署状态从最近 100 次工作流获取。旧环境升级先执行 schema.sql 中新增的 releases 建表语句，原草稿无需转换。

## 修改栏目和删除已发布文章

- 在标题下选择新栏目，检查新旧链接后点击「立即发布」或「加入待发布」。保留文件名，旧链接在部署后失效。若目标已存在同名文章或草稿，发布会中止。2026 List、nownownow 和 between the lines 使用专用编辑器，栏目固定。
- 点「删除已发布文章」并确认，只把删除加入待发布。可以点「撤销删除」，也可在待发布列表退回草稿箱。点「确认删除」或批量发布并确认后才会删除仓库中的原文和这份草稿。图片和 Git 历史保留，引用原文的手写链接需单独更新。
- 2026 List 是固定页面，可在页面内删除条目，不能删除整个页面。普通草稿仍使用「删除草稿」或「放弃修改并恢复原文」。

# fewgood.io 搜索引擎收录 & Cloudflare Pages 迁移指南（操作清单）

这份清单专为非技术背景产品负责人整理，全程只需在网页后台点几下鼠标，不需要自己买服务器或运维。

---

## 第一部分：5 分钟让 Bing 和 Google 收录 `fewgood.io`

代码里已经帮你配好了全站地图（`https://fewgood.io/sitemap.xml`）、爬虫规则（`https://fewgood.io/robots.txt`）和首页结构化名片。现在只需要去两大搜索引擎后台「递名片」：

### 1. 先提交 Google Search Console（约 3 分钟）

1. 打开 Google Search Console：https://search.google.com/search-console
2. 点左上角 **添加资源（Add property）** → 选左侧的 **网域（Domain）**，输入 `fewgood.io`。
3. 按页面提示复制一条 `TXT` 验证记录，添加到你域名服务商（如 Cloudflare / 阿里云 / GoDaddy / Namecheap）的 DNS 解析里，点 **验证**。
   > 小提示：如果你用 Cloudflare 管域名，Google 新版支持一键跳转授权自动写入，点「Verify」即可。
4. 验证通过后，在左侧菜单点 **站点地图（Sitemaps）**。
5. 在「添加新的站点地图」输入框里填入：
   ```text
   https://fewgood.io/sitemap.xml
   ```
   然后点 **提交（Submit）**。

### 2. 再提交 Bing 网站管理员工具（约 1 分钟，必做）

> 国内搜索、Edge 浏览器默认搜索、以及微软/ChatGPT 部分检索都高度依赖 Bing 索引。

1. 打开 Bing Webmaster Tools：https://www.bing.com/webmasters
2. 登录（微软账号 / Google 账号 / GitHub 账号均可）。
3. 页面会提示 **从 Google Search Console 导入（Import from GSC）** —— 直接点它授权，**10 秒钟自动完成验证并同步站点地图**。
4. 如果你想手动检查：在左侧 **站点地图（Sitemaps）** 点 **提交站点地图**，同样填入：
   ```text
   https://fewgood.io/sitemap.xml
   ```

### 3. 顺手补上 GitHub 仓库的官网链接（30 秒）

1. 打开你的 GitHub 仓库主页。
2. 点右上角 **About** 旁边的小齿轮图标。
3. 在 **Website** 一栏填入 `https://fewgood.io` 并保存，这样即使搜到 GitHub 也能直接导流到官网。

---

## 第二部分：把网站静态托管迁到 Cloudflare Pages（更快 CDN + 自动开启埋点代理）

### 为什么要迁过去？

1. **访问更快更稳**：GitHub Pages 在国内和亚洲边缘网络经常偏慢，Cloudflare Pages 自带全球免费 CDN，HTML 和图片加载会明显更稳定。
2. **埋点数据更完整**：代码里已经内置了一个路径为 `/fg-pulse` 的 Cloudflare 转发代理。只要网站构建在 Cloudflare Pages 上，系统会**自动**把 PostHog 埋点从直连海外切到同域名的 `/fg-pulse` 转发，绕开大部分网络丢包和常见统计域名拦截；而在迁移完成前，现在的 GitHub Pages 线上版本仍然保持直连不报错，零中断平滑切换。
3. **每日自动更新继续生效**：你的 GitHub Action（`daily-refresh.yml`）每天自动把最新筛选的视频推送到 GitHub 仓库，Cloudflare Pages 监测到提交后会自动重新构建并上线，不需要人工干预。

---

### 迁移 4 步走

#### 第 1 步：在 Cloudflare 创建 Pages 项目

1. 登录 Cloudflare 控制台：https://dash.cloudflare.com
2. 左侧菜单进入 **Compute (Workers) → Workers & Pages**（或旧版菜单的 **Workers & Pages**）。
3. 点 **Create（创建）** → 切换到 **Pages** 标签 → 点 **Connect to Git（连接到 Git）**。
4. 授权并选择 GitHub 仓库（`ganghuxie/fewgood-v2`）。

#### 第 2 步：填写构建配置（照抄即可）

在 **Set up builds and deployments** 页面，严格按下面填写：

| 设置项 | 填写内容 | 说明 |
| :--- | :--- | :--- |
| **Production branch（生产分支）** | `master` | 与每日数据更新的目标分支一致 |
| **Framework preset（框架预设）** | `Astro`（或 `None`） | 选 Astro 或留空均可 |
| **Build command（构建命令）** | `npm run build` | 固定不变 |
| **Build output directory（输出目录）** | `dist` | 固定不变 |
| **Root directory（根目录，在 Path 里展开）** | `site` | **非常关键！一定要填 `site`** |

展开 **Environment variables（环境变量）**，添加以下变量（Production 环境）：

| 变量名（Variable name） | 值（Value） | 作用 |
| :--- | :--- | :--- |
| `NODE_VERSION` | `24` | 满足 Astro 和 Supabase 客户端的 Node 版本要求 |
| `PUBLIC_SITE` | `https://fewgood.io` | 生成正确的 `canonical` 和 `sitemap.xml` |
| `PUBLIC_BASE` | `/` | 根域名访问 |
| `ASTRO_TELEMETRY_DISABLED` | `1` | 关闭 Astro 遥测，加快构建 |

> 说明：Cloudflare Pages 构建时会自动注入 `CF_PAGES=1`，代码识别到它就会**自动把 PostHog 埋点地址切换到 `/fg-pulse`**，你不需要手动改代码或再配 `PUBLIC_POSTHOG_HOST`。

点 **Save and Deploy（保存并部署）**，等待约 1–2 分钟。部署成功后你会得到一个测试地址（例如 `https://fewgood-xxxx.pages.dev`），可以先点开看一遍页面是否正常。

#### 第 3 步：绑定正式域名 `fewgood.io`

1. 在刚才建好的 Cloudflare Pages 项目里，点顶部 **Custom domains（自定义域）**。
2. 点 **Set up a custom domain**，输入 `fewgood.io`（如果也要用 `www.fewgood.io`，再绑定一条并设置重定向）。
3. 按你的域名 DNS 当前所在位置操作：
   - **情况 A：域名已经托管在 Cloudflare DNS**：Cloudflare 会提示自动帮你把 `fewgood.io` 的解析记录改成指向 Pages 的 CNAME，直接点 **Activate domain**。
   - **情况 B：域名在其他 DNS 服务商**：先在 Cloudflare 添加 `fewgood.io`，核对迁入的 DNS 记录，再到域名注册商更换为 Cloudflare 分配的名称服务器。Cloudflare DNS 生效后，回到 Pages 绑定根域名。[Cloudflare Pages 自定义域名文档](https://developers.cloudflare.com/pages/configuration/custom-domains/)
     去原域名服务商后台，把 `fewgood.io` 原本指向 GitHub Pages 的 `A 记录`（`185.199.108.153` 等 4 个 IP）或 `CNAME 记录` 删掉，改成指向刚才 Cloudflare 给你的 `xxxx.pages.dev` CNAME 记录（如果服务商根域名不支持 CNAME，建议把域名的 NS 服务器免费迁到 Cloudflare，一劳永逸）。
4. 建议顺手在 GitHub 仓库 → **Settings → Pages** 里把旧的 Custom domain 解绑或关闭 GitHub Pages 自动覆盖（等 Cloudflare 这边生效后再关也不迟）。

#### 第 4 步：2 分钟验收上线效果

等几分钟域名生效后，用浏览器做下面 3 个检查：

1. 打开 `https://fewgood.io/robots.txt` → 能看到 `Sitemap: https://fewgood.io/sitemap.xml`。
2. 打开 `https://fewgood.io/sitemap.xml` → 能看到密密麻麻的 `<url>` 列表，说明站点地图正常。
3. 打开首页 `https://fewgood.io/`，按 `F12` 打开开发者工具 → 切到 **Network（网络）** → 在筛选框输入 `fg-pulse`，刷新页面或随便点一个视频：
   - 只要看到发往 `fewgood.io/fg-pulse/...` 的请求状态码是 `200`，就说明**全站 CDN + Cloudflare 埋点转发代理已经全部打通**，随后回到 PostHog 后台看 Live Events 即可确认数据入库。

---

## 备选方案：如果暂不迁托管，只想先单独部署埋点代理

仓库里的 `cloudflare/posthog-proxy/worker.js` 是一份独立可粘贴的 Cloudflare Worker 脚本：

1. 在 Cloudflare 控制台 → **Workers & Pages → Create → Create Worker**，取名 `fewgood-posthog-proxy`。
2. 把 `cloudflare/posthog-proxy/worker.js` 的内容整段复制粘贴进去并点 **Deploy**。
3. 给它绑定一个自定义子域名（如 `pulse.fewgood.io`），然后把仓库 `site/.env.production`（或构建环境变量）里的 `PUBLIC_POSTHOG_HOST` 改成 `https://pulse.fewgood.io` 即可。

> 但如果你打算直接上 Cloudflare Pages（第二部分），**不需要**单独建这个 Worker —— Cloudflare Pages 已经自带 `/fg-pulse` 代理函数，一套搞定、零额外配置。

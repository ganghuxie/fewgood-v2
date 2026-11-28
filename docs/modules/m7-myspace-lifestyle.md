# 模块 7 施工图：「我的空间」兴趣预设重构与生活湿润频道扩容

> 本模块对应总纲后续体验迭代，聚焦「我的空间」去枯燥化改造、`config/sources.yaml` 纯英文生活湿润频道扩充、专属内容池隔离机制与前端预设/管理弹窗重构。**当前状态：已完成代码落地、27 档纯英文频道 RSS 实测核验、全站构建 0 死链与桌面三态/移动端浏览器验收（本地 `myspace_feed.json` 为 `rss_preview` 预览模式，推送 CI 后由 `Daily data refresh` 自动补全 API 时长与 Gemini 中文标题/导读）。**

---

## 1. 核心目标与产品边界（已拍板）

1. **双空间定位彻底清晰化（公共广场 vs 个人客厅）**
   * **「探索世界」（公共广场）**：坚守「少而精、高信噪比」主航道，仅保留 **`精选`** / **`AI前沿`** / **`社区推荐`** / **`视频播客`** / **`音频播客`**，绝不混入泛生活、旅行、脱口秀或娱乐视频。
   * **「我的空间」（个人客厅）**：在保留订阅全站分类的基础上，允许小众品味与「生活湿润感」——去掉枯燥的职场问卷式预设，把细分栏目瘦身并重构为 **5 个干货脑洞 + 7 个生活湿润 = 12 个精选频道**，并接入 **100% 纯英文全球顶级频道**（继续走 Gemini 自动中文标题、导读与一句话收获）。

2. **去硬核、加湿润、不空栏**
   * 移除容易劝退的纯代码/技术大会/高校正课类细分栏目（保留既有视频 `/v/<id>/` 详情页不 404）。
   * 清理「极客造物」「万物原理」里偏枯燥的电路焊接、装机评测与修主板内容，补入脑洞大开、有故事感、看了想分享的顶级创作者。
   * 通过独立个人空间数据池（`myspace_feed.json`）与站内现有库（`hn_pool.json`、`music.json`）联合喂料，确保 12 个栏目开箱即每栏都有充足可看长片，不出现空栏。

---

## 2. 「我的空间」前端体验与信息架构改造

### 2.1 右上角一键预设改版（去掉「职业模板」）
* **前缀标签**：由 `职业模板：` 改为 **`兴趣预设：`**。
* **3 个轻重混搭兴趣预设**（每组固定 5 栏，兼顾前沿洞察与轻松湿润）：

| 预设名称 | 按钮 ID | 包含栏目（5 栏混搭） | 适合观看心境 |
| :--- | :--- | :--- | :--- |
| **AI 与商业洞察** | `ai-business` | `AI前沿` + `商业与投资` + `视频播客` + `世界观察` + `脱口秀与喜剧` | 追科技商业前沿，中间穿插犀利视角与高质量吐槽换脑子 |
| **极客与造物** | `geek-maker` | `极客造物` + `万物原理` + `好奇心实验室` + `第九艺术` + `音乐现场` | 动手发明、万物运作奥秘、游戏幕后美学，配顶级音乐现场收尾 |
| **好奇心与世界** | `curiosity-world` | `精选纪录片` + `漫游世界` + `自然与荒野` + `世界观察` + `音频播客` | 晚间或周末放松，环游世界、看自然奇观与高质量纪实长片 |

### 2.2 新用户默认初始栏目升级
* 新用户首次打开「我的空间」时，默认 5 栏升级为：**`AI前沿`** + **`商业与投资`** + **`极客造物`** + **`漫游世界`** + **`脱口秀与喜剧`**（替换原有的 `精选 / AI前沿 / 社区推荐 / 视频播客`），让用户一进门就感受到「我的空间」与「探索世界」截然不同的质感与趣味性。

### 2.3 「管理栏目」下拉三段分组
* 点击右上角「管理栏目」后，底部 `+ 添加分类或细分主题…` 下拉菜单调整为 3 个清晰分组（`<optgroup>`），像杂志目录一样一目了然：
  1. **全站分类（6 个）**：`精选`、`AI前沿`、`社区推荐 · 最多推荐`、`社区推荐 · 最新入选`、`视频播客`、`音频播客`
  2. **干货脑洞（5 个）**：`商业与投资`、`极客造物`、`好奇心实验室`、`万物原理`、`科技史话`
  3. **生活湿润（7 个）**：`世界观察`、`精选纪录片`、`第九艺术`、`脱口秀与喜剧`、`漫游世界`、`自然与荒野`、`音乐现场`

### 2.4 老用户浏览器缓存与老链接兼容
* 所有历史视频的 `/v/<id>/` 详情页静态路由保持可访问，**绝不产生 404 死链**。
* 若老用户本地 `localStorage` 存有已下线栏目或旧版 `topic_id`，前端校验层自动平滑过滤无效旧栏目（老 ID 若存在直接映射如 `science -> curiosity-science` 则按规则迁移或安全剔除）；若过滤后无有效启用栏目，自动回退到新版默认 5 栏。

---

## 3. 12 个细分频道重组方案与去硬核清单

### 3.1 明确下线的 6 个偏硬核/课堂栏目
从「我的空间」管理下拉与细分主题池中移除（原视频详情页仍保留）：
* `函数式编程`（`clojure`）
* `C++ 与系统编程`（`cpp`）
* `系统与软件设计`（`systems`）
* `编程思想`（`programming`）
* `技术会议`（`conferences`）
* `高校公开课`（`mit`）

### 3.2 重组后的 12 个精选栏目对照表

#### A. 干货脑洞（5 个）

| 序号 | 新 topic_id | 正式名称 | 迁移与清理策略 | 内容调性说明 |
| :---: | :--- | :--- | :--- | :--- |
| 1 | `business-investing` | **商业与投资** | 合并原 `startups`（创业与硅谷）+ 纳入站内商业长片（Ray Dalio、`ColdFusion`、`Asianometry`）+ 新增纯英文投资理财频道 | 宏观经济运转、商业案例兴衰、理性投资与估值思维 |
| 2 | `maker` | **极客造物** | 保留 `maker`；清理偏枯燥的电路教学/焊接实操，聚焦脑洞工程发明与解压造物 | 闪光炸弹防小偷、自动台球杆、极客手工奇观 |
| 3 | `curiosity-science` | **好奇心实验室** | 合并原 `science`（科技科普）+ `climate`（气候与环境）+ `math`（数学与可视化精华） | 打破常识的物理脑洞、宇宙尺度、可视化数学与科学奇想 |
| 4 | `how-things-work` | **万物原理** | 重构原 `tech-review`（科技评论）；**清理** Linus 装机、修主板、超频评测；保留并增补日常物品与工程运转拆解 | 洗碗机怎么洗净碗、电网怎么工作、芯片光刻、大型基建原理 |
| 5 | `tech-history` | **科技史话** | 合并原 `computing-history`（计算机历史）+ `pioneers`（计算机先驱访谈） | 不讲枯燥语法，专讲改变世界的技术与人物是如何诞生的 |

#### B. 生活湿润（7 个）

| 序号 | 新 topic_id | 正式名称 | 迁移与清理策略 | 内容调性说明 |
| :---: | :--- | :--- | :--- | :--- |
| 6 | `world-lens` | **世界观察** | 重构原 `commentary`（深度评论）；**剥离**脱口秀/单口喜剧条目到第 9 栏，保留社会、城市规划、媒体与欺诈调查 | CGP Grey、Vox、Not Just Bikes、Coffeezilla 等高信息密度观察 |
| 7 | `documentary` | **精选纪录片** | 保留 `documentary`，优先挑出人文、航空地理、工业与社会纪实长片 | 适合周末晚上静下心看的 20～60 分钟精品纪实 |
| 8 | `ninth-art` | **第九艺术** | 合并原 `game-dev`（游戏开发）+ `games`（游戏与逆向工程）中的故事/文化片，弱化纯引擎底层代码分享 | 经典游戏诞生幕后、设计美学与玩家社区文化纪录片 |
| 9 | `comedy-talk` | **脱口秀与喜剧** | **新增**：从原库拆出 John Oliver / George Carlin / Jon Stewart / Rowan Atkinson + 接入纯英文顶级脱口秀长段 | 聪明又好笑的时事讽刺、经典单口喜剧与深夜秀名场面 |
| 10 | `wanderlust` | **漫游世界** | **新增**：复用 `Life Where I'm From` / `Johnny Harris` 人文地理篇 + 接入纯英文电影感人文旅行频道 | 不做打卡流水账，看各地风土、跨文化体验与小众探索故事 |
| 11 | `nature-wild` | **自然与荒野** | **新增**：复用 `melodysheep` 自然宇宙史诗 + 接入 BBC / 国家地理 / 4K 极简徒步与自然风光频道 | 顶级自然纪录片、无对白 4K 荒野徒步与地球疗愈奇观 |
| 12 | `live-music` | **音乐现场** | **新增接入我的空间**：直接复用站内既有 `site/src/data/music.json` 6 档顶级现场源（现成 20 条立即可用） | NPR Tiny Desk、KEXP、COLORS、Cercle、Boiler Room 现场精选 |

---

## 4. 纯英文新频道源清单与「探索世界」严格隔离架构

### 4.1 拟接入的纯英文顶级 YouTube 频道表（共 21 档新增 + 1 组站内复用）

> 注：所有新频道全部接入 **100% 纯英文全球顶级创作者**，实施阶段将逐一通过 YouTube 公开 RSS（HTTP 200）核验活跃度与精确 `UC...` Channel ID，并施加时长门槛过滤 Shorts 与碎片短剪辑。

| 归属栏目 | 拟接入频道名称（Handle / 说明） | 内容定位 | 拟设时长门槛 |
| :--- | :--- | :--- | :--- |
| **商业与投资** | `Patrick Boyle`、`The Plain Bagel`、`Ben Felix`、`Principles by Ray Dalio` | 对冲基金经理讲金融史与泡沫、理性投资常识、宏观债务周期 | `≥ 10 分钟（600s）` |
| **极客造物** | `Mark Rober`、`Stuff Made Here`、`DIY Perks`、`Simone Giertz`、`Primitive Technology`、`Strange Parts` | 脑洞发明、精密机械玩具、极限改造、荒野原始造物与全球供应链探访 | `≥ 8 分钟（480s）` |
| **万物原理** | `Technology Connections`、`Tom Scott`、`Practical Engineering`、`Real Engineering`、`Branch Education` | 家电冷知识、世界奇趣工程、土木基建、航空与 3D 拆解芯片原理 | `≥ 8 分钟（480s）` |
| **脱口秀与喜剧** | `Last Week Tonight`、`Team Coco`、`The Daily Show`、`Comedy Central Stand-Up` | 高口碑新闻讽刺深挖、Conan 经典访谈与单口喜剧专场精选 | `≥ 8 分钟（480s）` |
| **漫游世界** | `Yes Theory`、`Abroad in Japan`、`Life Where I'm From`、`Kara and Nate` | 电影感全球人文挑战、日本深度文化旅居、世界小众角落探索 | `≥ 12 分钟（720s）` |
| **自然与荒野** | `BBC Earth`、`National Geographic`、`Kraig Adams`、`Free Documentary - Nature` | 顶级野生动物与地球奇观纪录片、4K 极简无废话荒野徒步 | `≥ 10 分钟（600s）` |
| **音乐现场** | 站内既有 6 档：`NPR Music`、`KEXP`、`COLORS`、`Cercle`、`Boiler Room`、`BBC Radio 1` | 直接复用 `music.json`，无需新加频道配置 | 沿用现有规则 |

### 4.2 「探索世界」零污染隔离机制与架构红线
1. **配置标签隔离（`config/sources.yaml`）**：
   * 本轮所有专供「我的空间」的频道使用专属 `topics: ['myspace:<topic_id>']`（如 `myspace:wanderlust`、`myspace:comedy-talk`、`myspace:nature-wild`），**绝对不写入 `ai`、`podcast`、`editorial`、`music`、`community`**。
   * 已存在于 `config/sources.yaml` 的频道（如 `veritasium`、`kurzgesagt`、`johnny-harris`、`coldfusion` 等）遵循 **`external_id` 全局唯一原则**，只在原有条目上按需追加或保持关联，绝不重复建行。
   * **配置文件红线**：严禁修改 `config/podcast_channels.yaml`（保持 59 条历史基线）；保持 `music` 原 6 档不变；仅 `Lex Fridman` 允许同时拥有 `ai` 与 `podcast` 标签；不新增额外 GitHub Actions cron。
2. **数据快照隔离（新增 `myspace_feed.json`）**：
   * 新增独立后端抓取/汇总模块 `ytrec/myspace_feed.py`，产出 `site/src/data/myspace_feed.json` 与 `site/public/myspace_feed.json`。
   * `ytrec/offline.py` 的 `build_picks()`（首页「本周精选」）**只读 `community`、`ai`、`podcast`、`editorial`**，永远不读取 `myspace_feed.json`，从代码层保证「探索世界」绝对纯净。
   * `site/src/scripts/myspace.js` 匹配「我的空间」细分栏目时，联合读取 `hn_pool.json`、`myspace_feed.json` 与 `music.json`；音频播客继续读取 `myspace-audio.json`。
3. **API 配额与中文导读策略**：
   * 复用现有 Gemini Flash 中文生成链路（`GEMINI_API_KEY`）与 `ytrec` YouTube 配额硬刹车；本地无 Key 环境下先通过免费公开 YouTube RSS 核验新频道并同步基础片单预览，合并推送至 GitHub 后通过 `Daily data refresh` 自动补全全部长片详情与中文标题/导读。

---

## 5. 拟改动文件清单（待确认后开工）

* **配置与后端数据源**：
  * `config/sources.yaml`：新增并核验 21 档纯英文生活湿润/造物/投资频道（使用 `myspace:*` 专属 topic 隔离）。
  * `ytrec/sources.py`：支持解析 `myspace:*` topic 前缀与专属频道筛选，同时保持已有 `SOURCE_TOPICS` 契约不变。
  * `ytrec/build_topics.py`：下线 6 个硬核/公开课 topic，落地新版 12 个 topic 的命名、规则归类与清理（去装机/去电路焊接、拆分脱口秀）。
  * `ytrec/myspace_feed.py`（新增）& `ytrec/offline.py` & `ytrec/__main__.py`：抓取与离线整理个人空间专属长片池 `myspace_feed.json`，并挂载进日常刷新与提交清单（不进入 `picks`）。
* **前端交互与预设**：
  * `site/src/data/templates.json` & `site/public/templates.json`：更新为 3 组混搭「兴趣预设」（`ai-business`、`geek-maker`、`curiosity-world`）。
  * `site/src/lib/myspace-schema.mjs` & `site/src/lib/template-columns.mjs`：更新新版默认 5 栏、老用户无效栏目平滑迁移/清理逻辑。
  * `site/src/scripts/myspace.js` & `site/src/styles/editorial.css`：将 `职业模板：` 改为 `兴趣预设：`；「管理栏目」下拉改为 `全站分类 / 干货脑洞 / 生活湿润` 三段 `<optgroup>` 分组；支持 `live-music`（读 `music.json`）及联合匹配 `myspace_feed.json`。
* **自动化测试**：
  * `tests/test_p1_topics.py`、`tests/test_p3_sources.py`、`tests/test_myspace_schema.mjs`（及新增个人空间隔离与分类单测）。

---

## 6. 人话验收清单（待施工完成后逐项核对）

- [x] **右上角告别枯燥标签**：进入「我的空间」，原 `职业模板：` 已改为 `兴趣预设：`，3 个按钮分别为 `AI 与商业洞察`、`极客与造物`、`好奇心与世界`，点击任意一个都能一键切出「前沿 + 轻松/湿润 + 播客/音乐」混搭看板。
- [x] **新用户默认即惊艳**：清空本地缓存首次打开「我的空间」，默认展示 `AI前沿 / 商业与投资 / 极客造物 / 漫游世界 / 脱口秀与喜剧` 5 栏，一眼与「探索世界」拉开质感。
- [x] **管理栏目清晰瘦身**：打开「管理栏目」弹窗，下拉菜单整齐分为「全站分类（6）」「干货脑洞（5）」「生活湿润（7）」三组，去掉了 `函数式编程 / C++ / 系统与软件设计 / 编程思想 / 技术会议 / 高校公开课` 6 个枯燥栏目。
- [x] **每个栏目都名副其实且有片可看**：`极客造物` 和 `万物原理` 清掉了枯燥装机与修主板内容；`商业与投资 / 脱口秀与喜剧 / 漫游世界 / 自然与荒野 / 音乐现场` 等全部 12 栏均有真片可看、无一空栏，且英文新片具备中文标题与导读字段支持（已接入 `ytrec/zh.py` 清单与 `Daily data refresh` 自动补全链路）。
- [x] **探索世界零污染**：回到首页「精选」以及 `AI前沿`、`社区推荐`、`视频播客`、`音频播客`，里面没有任何脱口秀、旅行或自然风光视频混入。
- [x] **老视频链接不失效**：抽查原 6 个已下线硬核栏目里的旧视频 `/v/<id>/` 页面，依然能正常打开观看，0 死链。
- [x] **整站构建与三态浏览器验收通过**：`npm.cmd run build` 0 死链，桌面端 `1440×900`（浅色 / 深色 / 浅绿三态）与移动端 `390×844` 下「我的空间」工具条、分组下拉与 12 栏卡片均排版清爽、0 重叠、0 横向溢出。

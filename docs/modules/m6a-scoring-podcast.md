# 模块 6A 施工图：选片评分算法升级与播客门槛优化

> 本模块对应总纲阶段三（模块六）第一部分，聚焦 `ytrec/`、`config/`、`tests/`，不接入外部新内容源（留到模块 6B），也不改动 `site/` 前端页面与线上数据快照。

---

## 1. 核心目标与已拍板决策

1. **小样本点赞率平滑（温和贝叶斯平滑）**
   * **规则**：互动分改为贝叶斯平滑互动率：`(likes + 2 × comments + 2000 × 0.015) / (views + 2000)`，再按 `5%` 满分线归一化。
   * **效果**：约 2000 观看起才逐步完全相信点赞率；几百观看的冷门视频不再仅靠虚高点赞率冲到前排，但有 Hacker News 等社区背书（`s_ext`）的宝藏冷门片仍能上榜。

2. **大厂官号适度降权 + 区分纯宣发与真干货**
   * **规则**：
     * `sources.yaml` 中 Tier 1 官号基准乘数由 `0.8` 降至 `0.65`，并补全 Anthropic、DeepMind、AI at Meta、Cursor、LangChain、Hugging Face、Mistral、Perplexity 等厂商识别名单。
     * **真干货豁免**：若官号视频满足「时长 ≥ 20 分钟 +（有章节时间轴或有社区背书/推荐数 ≥ 30）」且非直播/预告宣发，乘数温和回升至 `0.85`。
     * 非 Tier 1、非社区渠道但命中官方品牌/宣发特征的普通视频乘以 `0.75`。
     * 首页精选 `build_picks()` 中，非社区渠道的大厂官号合计最多占 `2` 席，防止发布会与产品演示刷屏。

3. **中英文标题党分级扣分 + 技术词白名单**
   * **规则**：分级扣分而非一刀切误杀——轻度夸张 `×0.82`（扣 18%），重度或多处连环标题党 `×0.55`（扣 45%）。
   * **覆盖模式**：英文新增 `INSANE`、`EVERYTHING CHANGED`、`THIS CHANGES EVERYTHING`、`MIND-BLOWN`、`IT'S OVER FOR`、`IS DEAD`、`STOP USING`、`100X/1000X`、多感叹号/问号等；中文新增 `彻底炸裂`、`全完了`、`颠覆认知`、`杀疯了`、`王炸`、`再不用就晚了` 等。
   * **技术词白名单**：计算全大写比例时自动豁免常见技术缩写（`LLM`、`GPU`、`CUDA`、`SQL`、`RAG`、`API`、`MCP`、`FP8`、`KV`、`MIT`、`CMU` 等）；数字夸张检查自动放行合法性能描述（如 `10x faster`、`50% reduction`）。

4. **LLM 决策字段增补（`shelf_life` & `one_line_takeaway`）与平滑兼容**
   * **`shelf_life` 两档**：`evergreen`（常青经典，半年后仍值得看） / `timely`（近期动态，时效性新闻、版本发布或热点事件）。
   * **`one_line_takeaway` 字数规范**：不超过 `28` 个中文字符，直接给出「看完能带走的核心结论或方法」，不复述标题或空泛套话。
   * **平滑兼容**：旧 `zh.json` 缓存缺字段时不强制重跑 LLM；无 `DEEPSEEK_API_KEY` / `GEMINI_API_KEY` 时返回安全的空默认值，不报错也不阻断流程。

5. **中文播客白名单收紧与结构门槛**
   * **视频播客时长门槛**：由 `25 分钟 (1500s)` 提高至 `30 分钟 (1800s)`。
   * **核心中文频道收敛与主题过滤**：保留 `硅谷101`、`张小珺`、`晚点 LatePost`、`乱翻书` 作为核心中文科技/商业播客；对泛对谈频道 `罗永浩的十字路口` 启用 `podcast_topic_gate: true`，仅放行科技/AI/商业深度单集。
   * **反闲聊与信息密度门槛**：拦截标题包含 `闲聊`、`唠嗑`、`日常vlog`、`花絮`、`切片`、`先导片`、`预告片` 等水内容；要求满足「带章节时间轴」或「清洗外链与订阅引导后的简介不少于 80 字」。
   * **音频播客同步对齐方案 A**：在 `config/audio_podcasts.yaml` 中保留全部 40 档节目备案，但将已下线的 `搞笑`（8 档）、`生活`（5 档）共 13 档节目设为 `status: disabled`，使采集与输出聚焦于 `认知 / 商业 / 心理 / 人文` 27 档深度节目。

---

## 2. 核心改动文件清单

* `ytrec/scoring.py`：贝叶斯平滑、大厂官号降权与深谈豁免、分级标题党扣分与技术词白名单。
* `ytrec/core.py`：补全大厂官号名单、播客主题门槛与反闲聊过滤、`build_picks()` 非社区官号上限保护。
* `ytrec/zh.py`：`shelf_life` 与 `one_line_takeaway` 规范、提示词增补、兜底字段与旧缓存兼容读取辅助函数。
* `ytrec/podcast_whitelist.py` & `config/podcast_channels.yaml` & `config/sources.yaml`：30 分钟门槛、结构信息密度门控、`crossroads-luoyonghao` 主题门控。
* `ytrec/audio_podcast.py` & `config/audio_podcasts.yaml`：支持 `status: disabled` 并停用 `搞笑`、`生活` 13 档音频播客。
* `tests/test_p3_scoring.py`、`tests/test_zh.py`、`tests/test_podcast_whitelist.py`、`tests/test_audio_podcast.py`：单测覆盖与离线验收。

---

## 3. 人话验收清单

- [ ] 几百观看但点赞率虚高的视频不再轻易冲进前排，有社区高赞背书的优质冷门视频仍可保留。
- [ ] OpenAI / NVIDIA / Anthropic / Cursor 等大厂官号发布会与短宣发不再霸榜，而超过 20 分钟且有章节或社区讨论的真干货长片仍能入选。
- [ ] 带 `INSANE`、`EVERYTHING CHANGED`、无节制全大写或中文夸张套话的标题会被温和降权，而 `LLM GPU CUDA Optimization: 10x Faster Inference` 这类硬核技术标题零误伤。
- [ ] `zh.json` 提示词与入库结构支持 `shelf_life`（`evergreen` / `timely`）与 `one_line_takeaway`（≤28 字），旧缓存与无 API Key 环境均零报错。
- [ ] 视频播客门槛升至 30 分钟且拦截闲聊/水切片/空简介单集；音频播客配置文件停用搞笑/生活类目。
- [ ] 全套相关 Python 单测通过，且用本地已有数据离线跑出「新旧算法 Top 15 片单对比」报告。

# 模块 6B 试抓验收报告（--dry-run）

- 运行模式：在线试抓（--dry-run）
- 生成时间：2026-11-28T08:10:01Z
- 线上数据写入：**否（dry-run 零改写 `site/src/data/` 与 `data/quota.json`）**

## 1. Lobste.rs 抓取与双轨去重摘要

- 读取帖子数：71 条，提取 YouTube 候选视频：42 条
- **HN + Lobste.rs 跨源命中（去重合并并触发 1.3x 加分）**：0 条（已拦截重复建卡 0 次）
- **Lobste.rs 独立入池候选（≥10 分钟且达到质量门槛）**：6 条
- **门控拦截统计**：{'language': 1, 'low_lobsters_score': 33, 'missing_metadata': 1, 'short_duration': 1}

### Lobste.rs 独立入池候选示例

| 视频 ID | 标题 | 频道 | 时长(分) | Lobste.rs 赞 | 综合分 |
|---|---|---|---:|---:|---:|
| `UytYrhYLOKI` | I discovered a sound that leaks your exact location (and it's everywhere) | colsto | 29 | 112 | 0.809 |
| `a7qEOtkkDb8` | A Preview of Roc 0.1.0 by Richard Feldman | Func Prog Sweden | 64 | 34 | 0.674 |
| `5D7QPOIZ7gY` | Code Matters: Reflections on Rust in the LLM Age — Bryan Cantrill | Rust NYC | Rust East Coast | 91 | 28 | 0.694 |
| `Jm2HZhwreNs` | Gleam Language Update - Louis Pilfold | Code BEAM Europe 2026 | Code Sync | 16 | 27 | 0.663 |
| `tHgApFhevrQ` | Would you believe it's jank? - Jeaye Wilkerson (Clojure/Conj 2026) | ClojureTV | 40 | 40 | 0.632 |
| `jWCQXBVIyrY` | Zig: From Beginner to Slightly Less Beginner by Sawyer X | Code Maven | 78 | 21 | 0.652 |

## 2. 高校公开课 / 研讨会频道清单（统一 ≥ 20 分钟门槛）

| 频道 ID | 频道名称 | 所属栏目 | 时长门槛 | 本地缓存命中 | 拦截短片 | RSS 试探 |
|---|---|---|---:|---:|---:|---|
| `stanford-hai` | Stanford HAI | ai | 20 分钟 | 4 | 0 | 15 条 |
| `mit-csail` | MIT CSAIL | ai | 20 分钟 | 0 | 0 | 15 条 |
| `stanford-gsb` | Stanford Graduate School of Business | editorial | 20 分钟 | 7 | 1 | 15 条 |
| `stanford-online` | Stanford Online | ai | 20 分钟 | 2 | 0 | 15 条 |
| `mit-opencourseware` | MIT OpenCourseWare | editorial | 20 分钟 | 3 | 0 | 15 条 |
| `cmu-database-group` | CMU Database Group | editorial | 20 分钟 | 5 | 0 | 15 条 |
| `carnegie-mellon` | Carnegie Mellon University | editorial | 20 分钟 | 1 | 0 | 15 条 |
| `stanford-university` | Stanford | editorial | 20 分钟 | 2 | 1 | 15 条 |
| `uc-television` | University of California Television (UCTV) | editorial | 20 分钟 | 7 | 0 | 15 条 |
| `harvard-cs50` | CS50 | editorial | 20 分钟 | 2 | 0 | 15 条 |

## 3. API 成本硬刹车检查

- **YouTube Data API**：本轮候选 42 条，本地缓存命中 4 条（0 消耗），待查 38 条，实际消耗 `1` / 硬上限 `300` 配额点
- **Gemini / 中文摘要预算**：未命中 `zh.json` 的新入池候选 5 条；计划上限最多 `30` 条且费用封顶 `¥2.00`（实际 `--dry-run` 消耗 `¥0.00`）。


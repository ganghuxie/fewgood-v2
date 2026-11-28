# 模块 6B 试抓验收报告（--dry-run）

- 运行模式：离线样例试跑（样例：`tests/fixtures/m6b_lobsters_sample.json`）
- 生成时间：2026-11-28T06:54:53Z
- 线上数据写入：**否（dry-run 零改写 `site/src/data/` 与 `data/quota.json`）**

## 1. Lobste.rs 抓取与双轨去重摘要

- 读取帖子数：5 条，提取 YouTube 候选视频：5 条
- **HN + Lobste.rs 跨源命中（去重合并并触发 1.3x 加分）**：1 条（已拦截重复建卡 1 次）
- **Lobste.rs 独立入池候选（≥10 分钟且达到质量门槛）**：2 条
- **门控拦截统计**：{'low_lobsters_score': 1, 'short_duration': 1}

### 跨源共识命中示例（HN + Lobste.rs）

| 视频 ID | 标题 | HN 推荐 | Lobste.rs 赞 | 加分前 | 加分后 |
|---|---|---:|---:|---:|---:|
| `ji5_MqicxSo` | Randy Pausch's Last Lecture: Achieving Your Childhood Dreams | 63 | 42 | 0.525 | 0.639 |

### Lobste.rs 独立入池候选示例

| 视频 ID | 标题 | 频道 | 时长(分) | Lobste.rs 赞 | 综合分 |
|---|---|---|---:|---:|---:|
| `m6bCmuDb001` | CMU Database Systems: Query Optimization & Vectorized Execution | CMU Database Group | 73 | 38 | 0.887 |
| `m6bRustRf02` | Writing a Lock-Free Ring Buffer in Rust and C++20 | Systems Craft | 32 | 27 | 0.857 |

## 2. 高校公开课 / 研讨会频道清单（统一 ≥ 20 分钟门槛）

| 频道 ID | 频道名称 | 所属栏目 | 时长门槛 | 本地缓存命中 | 拦截短片 | RSS 试探 |
|---|---|---|---:|---:|---:|---|
| `stanford-hai` | Stanford HAI | ai | 20 分钟 | 4 | 0 | 未探测 |
| `mit-csail` | MIT CSAIL | ai | 20 分钟 | 0 | 0 | 未探测 |
| `stanford-gsb` | Stanford Graduate School of Business | editorial | 20 分钟 | 6 | 2 | 未探测 |
| `stanford-online` | Stanford Online | ai | 20 分钟 | 0 | 0 | 未探测 |
| `mit-opencourseware` | MIT OpenCourseWare | editorial | 20 分钟 | 2 | 0 | 未探测 |
| `cmu-database-group` | CMU Database Group | editorial | 20 分钟 | 0 | 0 | 未探测 |
| `carnegie-mellon` | Carnegie Mellon University | editorial | 20 分钟 | 1 | 0 | 未探测 |
| `stanford-university` | Stanford | editorial | 20 分钟 | 2 | 1 | 未探测 |
| `uc-television` | University of California Television (UCTV) | editorial | 20 分钟 | 1 | 0 | 未探测 |
| `harvard-cs50` | CS50 | editorial | 20 分钟 | 0 | 0 | 未探测 |

## 3. API 成本硬刹车检查

- **YouTube Data API**：本轮候选 4 条，本地缓存命中 4 条（0 消耗），待查 0 条，实际消耗 `0` / 硬上限 `300` 配额点
- **DeepSeek 中文摘要预算**：未命中 `zh.json` 的新入池候选 2 条；计划上限最多 `30` 条且费用封顶 `¥2.00`（实际 `--dry-run` 消耗 `¥0.00`）。


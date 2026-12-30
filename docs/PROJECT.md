# 项目状态

## 项目概览

Quantumult X、Loon、Shadowrocket、Surge 的插件脚本与订阅仓库。命令、架构、约束见 `AGENTS.md`。

## 技术决策日志

| 编号 | 状态 | 决策 | 理由 |
| --- | --- | --- | --- |
| DEC-001 | active | 订阅引用 jsDelivr `@main`，不用 commit ID | 用户要求 |
| DEC-002 | active | 不提供 Clash 支持 | 用户要求 |
| DEC-003 | active | 阿里云盘账号按 `user_id` 与云端合并；手动删除记 `removed`，上传成功后清除 | 多设备共用同一 CookieCloud 时不互相清空 |
| DEC-004 | active | 阿里云盘配置页请求在脚本出错时返回错误页，不放行 | 表单含 CookieCloud 密码，不得发到阿里云盘 |

## 模块状态

| 模块 | 状态 | 说明 |
| --- | --- | --- |
| `Scripts/aliyunpan` | in_progress | 模拟测试通过，未做实机验证 |

## 当前工作

completed：阿里云盘插件已推送到 `main` 并刷新 jsDelivr 缓存（2026-12-30）。

## 已知问题与限制

- `parseCloud` 把 HTTP 200 且正文含 `error` 的响应当作空数据，可能整份覆盖云端；官方服务端是否返回此类响应待确认（源码下载失败）。
- 合并后的 CookieCloud 数据超过约 150 万字符时无法上传。
- 无 `user_id` 的账号在多设备间无法区分。
- `aliyunpan.js` 超过 800 行：客户端要求单文件。

## 最新交接摘要

- 移除 Clash（47af76e）、新增阿里云盘插件（7ae3da4）已推送；下一步是四客户端实机验证。

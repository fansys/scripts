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
| DEC-005 | active | 夸克插件同时提取网页 Cookie 与 App 的 `kps`/`sign`/`vcode` | 网页 Cookie 不能签到 |
| DEC-006 | active | 夸克账号列表只写 `local_storage_data`，`.quark.cn` 只放真实 Cookie | 消费方整域拼接 Cookie 头时不混入 JSON |
| DEC-007 | active | 夸克脚本仅把 HTTP 404 当作云端无数据，其余异常响应停止上传 | 官方服务端无文件时返回 404 |
| DEC-008 | active | 夸克账号按根目录 `owner_ucid` 去重；两边都取不到时才按 `__uid`，否则按登录凭据 | `kps` 重新登录后变化，`__uid` 唯一性未确认 |
| DEC-009 | active | 夸克插件“每次都上传”开关默认关闭；Loon 插件参数优先于配置页设置 | 验证时需要即时上传，常开会增加延迟并触发 CookieCloud 限流 |
| DEC-010 | active | 夸克登录信息被动读取 `coral2.quark.cn` 登录历史响应中 `currentLogin` 项，按请求 `kps` 归属 | 无需自己发请求；接口返回脱敏手机号和昵称 |
| DEC-011 | active | 夸克账号另按登录历史的 `account` 去重；`owner_ucid` 明确不同或一个值对应多个 `owner_ucid` 时不合并 | 用户要求；`account` 是脱敏值，可能撞号 |
| DEC-012 | active | Raw 版订阅放在生成的 `raw` 分支，只含订阅和链接列表，脚本仍引用 `main`；GitHub Actions 在推送 `main` 后生成 | 用户要求，避免人工维护；jsDelivr 分支缓存约 12 小时 |

## 模块状态

| 模块 | 状态 | 说明 |
| --- | --- | --- |
| `Scripts/aliyunpan` | in_progress | 模拟测试通过，未做实机验证 |
| `Scripts/quark` | in_progress | 模拟测试通过，未做实机验证 |

## 当前工作

completed：`raw` 分支自动生成已推送（a9be109，266 项测试通过），Actions 首次运行成功，`origin/raw` 订阅可访问，未做客户端验证（2026-12-31）。

## 已知问题与限制

- `parseCloud` 把 HTTP 200 且正文含 `error` 的响应当作空数据，可能整份覆盖云端；官方服务端不会返回此类响应（`api/app.js`：无文件 404、异常 500），仅非官方服务端或中间代理有风险。
- 合并后的 CookieCloud 数据超过约 150 万字符时无法上传。
- 无 `user_id` 的账号在多设备间无法区分。
- `aliyunpan.js`、`quark.js` 超过 800 行：客户端要求单文件。
- 夸克 App 是否证书固定、`__uid` 与 `kps` 是否稳定，均未实机确认。

## 最新交接摘要

- 移除 Clash（47af76e）、新增阿里云盘插件（7ae3da4）已推送；下一步是四客户端实机验证。
- 夸克插件账号信息功能已推送；下一步是实机验证。
- `raw` 分支自动生成（DEC-012）已上线；本机 SSH 推拉 GitHub 偶发超时，重试或改用 HTTPS 拉取。

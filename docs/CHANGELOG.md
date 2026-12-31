# 修改历史

## 2026-12-31 新增 `raw` 分支自动生成

- 新增 `Scripts/raw-branch` 与 GitHub Actions 工作流：推送 `main` 后生成引用 GitHub raw 地址的订阅到 `raw` 分支。

## 2026-12-31 夸克插件增加账号信息

- 读取 App 登录历史的当前账号（脱敏手机号、昵称），按 `account` 去重；订阅增加响应脚本和 `coral2.quark.cn`。
- 网页账号增加会员类型与容量；配置页增加账号备注。

## 2026-12-31 夸克插件增加“每次都上传”开关

- 默认关闭；Loon 在插件参数切换，其他平台在配置页切换。

## 2026-12-31 夸克插件按账号 ID 去重

- 同一账号重新登录后更新原条目；上传数据增加 `account_id`，用于配对网页 Cookie 与签到参数。
- 缺账号 ID 时每小时补查；夸克请求禁用客户端 Cookie 缓存；修复误合并、删除后云端残留、达到上限时误删账号。

## 2026-12-31 新增夸克网盘插件

- 新增 `Scripts/quark` 及四平台订阅：提取网页 Cookie 与 App 签到参数上传 CookieCloud，支持多账号。

## 2026-12-30 阿里云盘插件修复

- Quantumult X 配置页改用 `script-analyze-echo-response` 以读取 POST 正文。
- 上传改为与云端账号合并；只改写阿里云盘域名下的 Cookie。
- 配置页出错不再放行表单；字符串 `$argument` 保留 `+` 与非法 `%`。
- 请求超时 8 秒；匹配增加 `token/get`；AES 性能优化。

## 2026-12-30 新增阿里云盘插件，移除 Clash

- 新增 `Scripts/aliyunpan` 及四平台订阅：提取 `refresh_token` 上传 CookieCloud，支持多账号。
- 移除 `Clash/`。

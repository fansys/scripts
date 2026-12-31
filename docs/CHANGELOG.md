# 修改历史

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

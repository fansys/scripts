# 阿里云盘签到 Token

在本机拦截阿里云盘登录或刷新响应，只提取 `refresh_token`，按账号合并后上传到**你自己的** [CookieCloud](https://github.com/easychen/CookieCloud)。脚本不提供签到，也不会把 token 发到脚本作者的服务器。

更新时间：2026-12-30 18:16

## 文件

| 文件 | 作用 |
| --- | --- |
| [aliyunpan.js](./aliyunpan.js) | 四个平台共用的提取、合并和上传脚本 |
| [icon.png](./icon.png) | 阿里云盘官网 512×512 图标，取自首页 `apple-touch-icon` |

## 配置

1. 导入对应平台的订阅，开启 HTTPS 解密并信任证书。需要解密的主机只有 `auth.aliyundrive.com`、`auth.alipan.com`、`api.aliyundrive.com`、`api.alipan.com`。
2. Loon 在插件详情的参数里填写 CookieCloud 地址、UUID 和密码。这三项保存在 Loon 本机，远程订阅更新不会清掉。留空的项继续使用已经保存的值。
3. 其他平台用 Safari 打开配置页：`https://auth.aliyundrive.com/aliyunpan-cookiecloud`。地址只允许 `http` 或 `https`，可以带端口和路径前缀（对应服务端 `API_ROOT`），不能是阿里云盘域名。示例：`http://192.168.1.6:8088` 或 `https://cookie.example.com/cc`。
4. 保存后用 Safari 登录阿里云盘。登录或刷新 token 时，脚本会更新本机账号并上传。

配置页的表单带有只保存在本机的校验值，其他网页不能借此改掉上传地址。密码不会回显；留空表示不修改。订阅更新不会清掉已经保存在本机的配置和账号。Loon 参数里填了的项优先于配置页。

也可以在本地订阅的脚本参数里写 `host`、`uuid` 和 `password`。参数里的 `&` 写成 `%26`，`%` 写成 `%25`。远程订阅更新可能覆盖这种写在文件里的参数。不要把密码写进公开订阅。

## 多账号

同一个阿里云盘用户会覆盖自己的旧 token。响应里有 `user_id` 时按用户保存，本机最多 20 个。没有 `user_id` 时：只有一个已保存账号则更新它；已经有多个账号时，记入「未识别账号」，避免改错其他人。

上传使用 CookieCloud 当前的加密方式。新数据使用官方扩展也能解密的 `legacy`（OpenSSL salted AES-256-CBC）。如果云端已经是 `aes-128-cbc-fixed`，则继续用固定 IV 的 AES-128-CBC。密钥都是 `MD5(uuid + "-" + password)` 的前 16 位。上传前会先读取云端数据：解不开就停止，不会覆盖。

上传时先读取云端的 `aliyunpan_accounts`，与本机账号按用户合并，同一用户保留 `updated_at` 较新的一份。所以多台设备可以共用一个 CookieCloud，各自抓到的账号不会互相覆盖。本机没有账号时，“立即上传”不会发起请求。

删除账号会同时从本机和云端删除。上传失败时删除记录留在本机，下次上传时生效。另一台设备仍保存着该账号时，它下次上传会把账号加回来，需要在那台设备上也删除。

CookieCloud 没有并发写保护，两台设备在同一瞬间上传时，后写入的一方生效；缺失的账号可在对应设备上点“立即上传”补回。

合并时只替换 `.aliyundrive.com` 和 `.alipan.com` 上由本插件管理的 Cookie，其他网站（包括同名的 `refresh_token`）和同域名下的其他 Cookie 会保留：

| Cookie | 内容 |
| --- | --- |
| `aliyunpan_accounts` | 全部账号的 JSON，`version` 为 `1` |
| `refresh_token`、`aliyundrive_refresh_token` | 最近更新的那个账号 |
| `refresh_token__用户ID` | 对应用户的 refresh token |

`www.aliyundrive.com` 和 `www.alipan.com` 的 `local_storage_data` 里也会写入同名的 `aliyunpan_accounts`，不改动该域名下的其他键。

`aliyunpan_accounts` 的结构：

```json
{
  "version": 1,
  "accounts": [
    {
      "user_id": "10001",
      "nick_name": "昵称",
      "user_name": "登录名",
      "default_drive_id": "drive-id",
      "refresh_token": "仅此字段用于换新 token",
      "updated_at": "2026-12-30T07:04:00.000Z"
    }
  ]
}
```

签到脚本可以用 CookieCloud 的 `POST /get/UUID`（正文带 `password`）拿到解密结果，再读取上面的 Cookie。浏览器扩展若随后做全量上传，会用浏览器里的 Cookie 覆盖整份云端数据；这种情况下打开配置页点“立即上传”。网页已登录时重新打开不一定会刷新 token，不能靠它触发上传。

## 限制

- 只处理登录和刷新接口（`account/token`、`oauth/token`、`token/refresh`、`token/get`）里的 `refresh_token`，不保存 `access_token`。官方 App 如果做了证书固定，系统代理解不开它的请求；Safari 网页登录是可靠路径。
- 响应里没有 `user_id` 的账号归为“未识别账号”，多台设备之间无法区分：云端只保留较新的一个，在任一设备上删除会一并删掉它。
- 合并后的 CookieCloud 数据超过约 150 万字符时停止上传，云端保持原样。
- 脚本每个 CookieCloud 请求最多等 8 秒。自动上传发生在登录或刷新响应放行之前，服务器慢时登录会相应变慢。
- 配置页借用 `auth.aliyundrive.com` 地址。脚本出错时返回本地错误页；但脚本没有下载到或插件被停用时，提交的表单会发到阿里云盘服务器，提交前请确认页面标题是“阿里云盘 CookieCloud”且插件处于启用状态。
- CookieCloud 密码和 token 明文存在代理客户端的本机存储里。通知和配置页只显示昵称、用户 ID 和打码后的 token。
- 本插件没有在四个客户端上实机验证，平台差异由兼容测试覆盖。

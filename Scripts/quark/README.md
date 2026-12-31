# 夸克网盘 Cookie

在本机提取夸克网盘的网页 Cookie 和 App 签到参数，按账号合并后上传到**你自己的** [CookieCloud](https://github.com/easychen/CookieCloud)。脚本不提供签到或转存，也不会把凭据发到脚本作者的服务器。

更新时间：2026-12-31 12:36

## 文件

| 文件 | 作用 |
| --- | --- |
| [quark.js](./quark.js) | 四个平台共用的提取、合并和上传脚本 |
| [icon.png](./icon.png) | App Store 中夸克网盘的 512×512 图标 |

## 两种凭据

| 类型 | 来源 | 用途 | 怎么触发 |
| --- | --- | --- | --- |
| 网页 Cookie（含 `__pus`） | `pan`、`drive`、`drive-pc.quark.cn` | 挂载、转存 | 用 Safari 登录 `https://pan.quark.cn` 并打开文件列表 |
| 签到参数 `kps`、`sign`、`vcode` | `drive-m.quark.cn` | 网盘签到 | 打开夸克 App 的网盘签到页 |

网页 Cookie 不能用于签到。只需要其中一种时，做对应的一步即可。

另外会从 `coral2.quark.cn` 的登录历史响应里读取当前登录账号的脱敏手机号和昵称，用来区分账号。

## 配置

1. 导入对应平台的订阅，开启 HTTPS 解密并信任证书。需要解密的主机：`pan.quark.cn`、`drive.quark.cn`、`drive-pc.quark.cn`、`drive-m.quark.cn`、`coral2.quark.cn`。
2. Loon 在插件详情的参数里填写 CookieCloud 地址、UUID 和密码。留空的项沿用已保存的值。
3. 其他平台用 Safari 打开配置页：`https://drive-pc.quark.cn/quark-cookiecloud`。地址只允许 `http` 或 `https`，可以带端口和路径前缀，不能是夸克域名。
4. 按上表触发提取。首次提取和重新登录后会弹通知。

配置页还可以查看账号、删除账号、“立即上传”和切换上传方式。密码与凭据不回显。

## 上传频率

开关“每次都上传”默认关闭。Loon 在插件参数里切换（以插件开关为准），其他平台在配置页切换。

开启后，每个匹配到的请求都会读写一次 CookieCloud：网页请求明显变多变慢，[官方服务端](https://github.com/easychen/CookieCloud)默认限制每个 IP 15 分钟 100 次请求（约 50 次上传），超出后上传失败。同一 UUID 的其他写入方（浏览器扩展、阿里云盘插件、另一台设备）的改动也更容易被并发上传覆盖。适合验证时临时开启。开启时失败通知 10 分钟内只弹一次。

默认方式：

- 新账号或重新登录：立即上传。
- 同一登录状态下 Cookie 变化：最多每小时上传一次。
- 上传失败：10 分钟后的下一次请求再试。
- 改了 CookieCloud 地址、UUID 或密码：下一次请求就上传。

## CookieCloud 中的数据

| 位置 | 内容 |
| --- | --- |
| `cookie_data[".quark.cn"]` | 最近更新的网页账号的各个 Cookie，整域拼接即可使用 |
| `local_storage_data["pan.quark.cn"].quark_accounts` | 全部账号的 JSON 字符串 |

其他域名和 `.quark.cn` 下无关的 Cookie 保留。

`quark_accounts` 的结构：

```json
{
  "version": 1,
  "accounts": [
    { "id": "web:0123456789abcdef", "type": "web", "account_id": "账号 ID", "nickname": "昵称", "login_account": "188****1111", "phone": "188****1111", "nickname_mask": "麻***果", "login_type": "UC_SMS", "login_updated_at": "2026-12-31T02:00:00.000Z", "remark": "备注", "remark_at": "2026-12-31T02:00:00.000Z", "member_type": "SUPER_VIP", "total_capacity": 6597069766656, "used_capacity": 1610612736, "member_updated_at": "2026-12-31T02:00:00.000Z", "cookie": "__uid=…; __pus=…; __puus=…", "updated_at": "2026-12-31T02:00:00.000Z" },
    { "id": "app:fedcba9876543210", "type": "app", "account_id": "账号 ID", "nickname": "昵称", "login_account": "188****1111", "phone": "188****1111", "nickname_mask": "麻***果", "login_type": "UC_SMS", "login_updated_at": "2026-12-31T02:00:00.000Z", "remark": "备注", "remark_at": "2026-12-31T02:00:00.000Z", "member_type": "SUPER_VIP", "total_capacity": 6597069766656, "used_capacity": 1610612736, "member_updated_at": "2026-12-31T02:00:00.000Z", "cookie": "kps=…; sign=…; vcode=…;", "updated_at": "2026-12-31T02:00:00.000Z" }
  ]
}
```

账号信息字段：

| 字段 | 来源 |
| --- | --- |
| `nickname` | 网页账号昵称 |
| `login_account`、`phone`、`nickname_mask`、`login_type`、`login_updated_at` | App 登录历史里当前登录的那一项（`account`、`title`、`nicknameMask`、`loginType`），手机号和昵称是接口返回的脱敏值 |
| `member_type`、`total_capacity`、`used_capacity`、`member_updated_at` | 会员类型（接口原值）、总容量和已用容量（字节），取不到时为空字符串或 `null` |
| `remark`、`remark_at` | 在配置页手填的备注及其修改时间 |

`account_id` 相同的 `web` 和 `app` 条目互相沿用登录信息（来自 `app`）、会员信息（来自 `web`）和备注。

登录信息：App 请求 `coral2.quark.cn` 的 `/quark/v2/getLoginHistoryByUtdid` 时读取响应（不修改、不自己发这个请求），按请求里的 `kps` 归属到对应的签到账号，其他历史账号不记录。还没提取到该账号的签到参数时先缓存在本机，提取到后带上。

会员信息只能用网页 Cookie 查询，随上传刷新，凭据没有变化时不更新。

备注：在配置页账号列表的输入框里填写后点“保存备注”，会用作通知里的账号名称。

`app` 条目的值已做过一次 URL 解码。用 [quark-auto-save](https://github.com/Cp0204/quark-auto-save) 签到时，把它接在网页 Cookie 后面即可。`account_id` 相同的 `web` 和 `app` 条目属于同一个账号；取不到时为空字符串。

上传前先读取云端数据并按账号合并，同一账号保留较新的一份。读取结果无法识别或解不开时停止上传，不覆盖云端。

## 多账号

同一账号的网页 Cookie 和签到参数各保留一条，重新登录后更新原条目；网页条目最多 20 个，签到条目最多 10 个，超出时丢弃最久没变化的。

去重依据：

1. 账号 ID：抓到新登录时，用该凭据读取网盘根目录的前 10 个条目，取 `owner_ucid`；条目分属不同用户时视为取不到。
2. 登录账号（`login_account`）：签到条目相同即视为同一账号；它是脱敏值，两边账号 ID 明确不同时不合并，同一个值对应多个账号 ID 时不再按它合并。
3. 两者都取不到时（网盘为空、接口异常、没读到登录历史），网页条目按 `__uid` 区分；签到条目按 `kps` 区分。之后再抓到同一登录时补查，最多每小时一次；点“立即上传”不会补查。
4. 一条有账号 ID、另一条没有时不按 `__uid` 合并，补查到账号 ID 后再合并。

删除账号会同时从本机和云端删除。仍在登录的账号下次访问时会重新出现；另一台设备还保存着该账号时，也需要在那台设备上删除。

CookieCloud 没有并发写保护，两台设备同时上传时后写入的一方生效，缺失的账号可点“立即上传”补回。

## 限制

- 夸克 App 如果做了证书固定，签到参数提取不到，开启 `drive-m.quark.cn` 解密后 App 网盘还可能打不开；遇到时停用插件。
- 账号 ID 和登录账号都取不到时，重新登录 App 后 `kps` 会变化，旧的签到条目需要手动删除。
- `owner_ucid` 和用签到参数读取目录来自推断，没有实机确认。
- 登录历史接口的字段来自抓到的响应样例；`coral2.quark.cn` 解密后能否正常读取没有实机确认。
- 会员接口的地址和字段取自 OpenList 的 `quark_uc` 驱动，没有实机确认。
- 上传发生在被拦截的请求放行之前，该请求通常多等几秒，服务器很慢时最长约 24 秒。
- 浏览器扩展随后做全量上传会覆盖整份云端数据，此时打开配置页点“立即上传”。
- 配置页借用 `drive-pc.quark.cn` 地址。脚本没有下载到或插件被停用时，提交的表单会发到夸克服务器，提交前确认页面标题是“夸克网盘 CookieCloud”。
- CookieCloud 密码和凭据明文存在代理客户端的本机存储里。
- 本插件没有在四个客户端上实机验证，接口和字段来自开源项目与模拟测试。

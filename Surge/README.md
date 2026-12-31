# Surge 订阅

此目录维护 Surge 平台的模块订阅，每个插件一个 `.sgmodule` 文件，引用 [`Scripts`](../Scripts/README.md) 下的公共脚本。

## 订阅

| 插件 | 订阅 |
| --- | --- |
| [G1 ACQ](../Scripts/g1-acq/README.md) | `https://cdn.jsdelivr.net/gh/fansys/scripts@main/Surge/g1-acq.sgmodule` |
| [lingoDuo](../Scripts/lingoDuo/README.md) | `https://cdn.jsdelivr.net/gh/fansys/scripts@main/Surge/lingoDuo.sgmodule` |
| [Emby](../Scripts/emby/README.md) | `https://cdn.jsdelivr.net/gh/fansys/scripts@main/Surge/emby.sgmodule` |
| [Rewrite_lhie1](../Scripts/Rewrite_lhie1/README.md) | `https://cdn.jsdelivr.net/gh/fansys/scripts@main/Surge/Rewrite_lhie1.sgmodule` |
| [hongguo](../Scripts/hongguo/README.md) | `https://cdn.jsdelivr.net/gh/fansys/scripts@main/Surge/hongguo.sgmodule` |
| [阿里云盘](../Scripts/aliyunpan/README.md) | `https://cdn.jsdelivr.net/gh/fansys/scripts@main/Surge/aliyunpan.sgmodule` |
| [夸克网盘](../Scripts/quark/README.md) | `https://cdn.jsdelivr.net/gh/fansys/scripts@main/Surge/quark.sgmodule` |

## 使用

1. 在「模块」中选择从 URL 安装并启用，每个插件独立订阅，可分别启停。
2. 开启 MITM 并安装、信任证书；模块通过 `%APPEND%` 追加所需域名，不覆盖现有 MITM 列表。
3. 更新模块后重新连接，再打开对应应用。

## 说明

- 模块基于 Shadowrocket 版本调整，去掉 Shadowrocket 专用的 `#!system=ios`，语法为 Surge 原生的 `[Rule]`、`[URL Rewrite]`、`[Script]`、`[MITM]`。脚本复用公共脚本，使用 Surge 原生的 `$persistentStore` 和 `$done({ response })`，未做修改。
- G1 ACQ 包含 UDP 443 拒绝规则（`REJECT-NO-DROP`），作用于全部 UDP 443 流量。
- hongguo 保留 13 条原生域名规则，ads 数字子域使用 URL Rewrite 拒绝（需 MITM），2 条广告接口通过请求脚本返回空 JSON。
- lingoDuo 仅提供基础版。增强版脚本通过对象形式读取 `$argument`，Surge 传入的是字符串，因此不提供增强版。
- 阿里云盘模块去掉 Shadowrocket 的 `#!system=ios`，配置请求和 token 响应引用同一公共脚本，MITM 主机通过 `%APPEND%` 追加。
- 订阅按本仓库的 Shadowrocket 版本转换，尚未在 Surge 客户端实机验证。

# 公共脚本

此目录保存各平台共用的插件脚本。

## 目录约定

- 每个插件使用一个独立目录。
- 插件脚本、配置、资源及其他相关文件全部放在对应插件目录中。
- 每个插件目录必须包含 `README.md`，说明插件用途、文件作用、配置方式及使用方法。
- 平台订阅文件直接引用此目录中的插件 JavaScript 文件。
- 订阅及脚本通过 jsDelivr 提供。插件列表包含原始地址，作者署名保留上游作者。

## 插件列表

| 插件 | 说明 | 平台 | 原始地址 |
| --- | --- | --- | --- |
| [G1 ACQ](./g1-acq/README.md) | Google One 原始 SKU 采集、本机 SKU 映射管理、预制模板与 JSON 导出 | Quantumult X、Loon、Shadowrocket、Surge | [crhywun/g1-acq](https://github.com/crhywun/g1-acq) |
| [lingoDuo](./lingoDuo/README.md) | Duolingo iOS 会员字段改写。Loon 另有独立增强版，支持经验倍数、关卡解锁、限时挑战时长和部分关卡直接通关 | Quantumult X、Loon、Shadowrocket、Surge | [TAKAGIVEGETA/MyScripts/lingoDuo](https://github.com/TAKAGIVEGETA/MyScripts/tree/main/lingoDuo) |
| [Emby](./emby/README.md) | Emby 五个注册相关接口的本地 JSON 响应 | Quantumult X、Loon、Shadowrocket、Surge | [qiangxinglin/Emby 原始订阅](https://cdn.jsdelivr.net/gh/qiangxinglin/Emby@main/QuantumultX/emby.conf) |
| [Rewrite_lhie1](./Rewrite_lhie1/README.md) | 451 条历史重写规则，保留上游快照并适配请求头改写 | Quantumult X、Loon、Shadowrocket、Surge | [NobyDa/Script/Rewrite_lhie1.conf](https://github.com/NobyDa/Script/blob/master/QuantumultX/Rewrite_lhie1.conf) |
| [hongguo](./hongguo/README.md) | 红果短剧广告及上报拦截，广告接口返回空 JSON；Quantumult X 使用 HTTP(S) 重写 | Quantumult X、Loon、Shadowrocket、Surge | [hongguo-lite-plus.sgmodule](https://github.com/k6nfmm7dbr-commits/hongguo-lite/blob/main/surge/hongguo-lite-plus.sgmodule) |
| [阿里云盘](./aliyunpan/README.md) | 提取本机登录 refresh_token，合并上传到自建 CookieCloud，支持多账号 | Quantumult X、Loon、Shadowrocket、Surge | 本仓库 |
| [夸克网盘](./quark/README.md) | 提取本机网页 Cookie 和 App 签到参数，合并上传到自建 CookieCloud，支持多账号 | Quantumult X、Loon、Shadowrocket、Surge | 本仓库 |

## 本地工具

| 工具 | 说明 | 运行环境 |
| --- | --- | --- |
| [jsDelivr 缓存清理](./jsdelivr-purge/README.md) | 批量清理订阅、脚本及图标缓存，支持预览和按插件、路径筛选 | Node.js 18+ |
| [Raw 分支生成](./raw-branch/README.md) | 由 `main` 的订阅生成 `raw` 分支 | Node.js 18+、Git |

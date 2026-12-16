# lingoDuo

Duolingo iOS 响应改写插件。基础版处理会员字段。Loon 增强版另有经验倍数、关卡解锁、限时挑战时长和部分关卡直接通关选项。

## 来源

- [TAKAGIVEGETA/MyScripts 的 lingoDuo](https://github.com/TAKAGIVEGETA/MyScripts/tree/main/lingoDuo)
- [上游 Loon 增强版](https://github.com/TAKAGIVEGETA/MyScripts/blob/main/lingoDuo/lingoDuo-enchanced.plugin)
- [上游 Quantumult X 基础版](https://github.com/TAKAGIVEGETA/MyScripts/blob/main/lingoDuo/lingoDuo-xaM.conf)
- [上游模块基础版](https://github.com/TAKAGIVEGETA/MyScripts/blob/main/lingoDuo/lingoDuo-xaM.module)

四份脚本在顶部保留本仓库的更新时间注释，脚本正文与上游一致。

| 文件 | 用途 |
| --- | --- |
| [lingoDuo-xaM.js](./lingoDuo-xaM.js) | 三平台基础版会员字段改写 |
| [lingoDuo-xaM-enhanced.js](./lingoDuo-xaM-enhanced.js) | Loon 增强版会员字段、经验倍数和关卡状态 |
| [lingoDuo-time-modifier.js](./lingoDuo-time-modifier.js) | Loon 增强版的限时挑战时长 |
| [lingoDuo-clear.js](./lingoDuo-clear.js) | Loon 增强版的部分练习与故事 |
| [icon.png](./icon.png) | [上游图标](https://github.com/TAKAGIVEGETA/MyScripts/blob/main/lingoDuo/lingoDuo.png) |

## 订阅

| 平台 | 版本 | 订阅 |
| --- | --- | --- |
| Quantumult X | 基础版 | [远程重写资源](https://cdn.jsdelivr.net/gh/fansys/scripts@main/QuantumultX/lingoDuo.conf) |
| Loon | 基础版 | [插件](https://cdn.jsdelivr.net/gh/fansys/scripts@main/Loon/lingoDuo.plugin) |
| Loon | 增强版 | [插件](https://cdn.jsdelivr.net/gh/fansys/scripts@main/Loon/lingoDuo-enhanced.plugin) |
| Shadowrocket | 基础版 | [模块](https://cdn.jsdelivr.net/gh/fansys/scripts@main/Shadowrocket/lingoDuo.sgmodule) |
| Surge | 基础版 | [模块](https://cdn.jsdelivr.net/gh/fansys/scripts@main/Surge/lingoDuo.sgmodule) |

在对应平台导入并启用订阅，开启脚本和 HTTPS 解密，安装并信任证书。Loon 需 3.5.1（983）或更新版本。增强版脚本以对象形式读取 `$argument`，Surge 传入字符串，因此 Surge 仅提供基础版。基础版和增强版都匹配会员接口，Loon 上启用其中一个即可。原来使用本仓库 Loon 整合版的用户如需继续使用增强功能，请换用增强版地址并重新检查参数。

增强功能默认关闭，在 Loon 增强版的参数界面单独开启。经验倍数可选 2 或 3，挑战时长默认 60 分钟。脚本修改客户端响应，会员权益、经验及进度由服务端校验。

## 验证

```sh
node --test Scripts/lingoDuo/tests/compatibility.test.cjs
```

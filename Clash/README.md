# Clash（FlClash / Mihomo）订阅

Clash 内核（Mihomo）没有 MITM 和 HTTP 脚本能力，本仓库的重写、响应改写和本地响应脚本无法在其上运行。此目录只提供能由内核原生执行的部分：**hongguo 的域名拦截**。

| 插件 | Clash 支持 |
| --- | --- |
| [hongguo](../Scripts/hongguo/README.md) | 支持 15 条域名拦截规则；广告接口返回空 JSON 需要 MITM，不支持 |
| G1 ACQ、lingoDuo、Emby、Rewrite_lhie1 | 不支持，依赖 MITM 脚本 |

## hongguo

| 文件 | 用途 |
| --- | --- |
| [hongguo.yaml](./hongguo.yaml) | `classical` 规则集，15 条域名规则，含 `DOMAIN-REGEX` |
| [hongguo.js](./hongguo.js) | FlClash 覆写脚本，注入规则集并前置 `RULE-SET,hongguo,REJECT` |

规则集地址：

```text
https://cdn.jsdelivr.net/gh/fansys/scripts@main/Clash/hongguo.yaml
```

### FlClash

1. 在 FlClash 的脚本覆写中新建脚本，粘贴 [hongguo.js](./hongguo.js) 的内容，并在当前配置启用。
2. 更新配置并重新连接。规则会前置到现有规则之前，重复启用不会重复添加。

### 其他 Mihomo 客户端

在配置中手动添加：

```yaml
rule-providers:
  hongguo:
    type: http
    behavior: classical
    format: yaml
    interval: 86400
    url: https://cdn.jsdelivr.net/gh/fansys/scripts@main/Clash/hongguo.yaml
    path: ./ruleset/hongguo.yaml
rules:
  - RULE-SET,hongguo,REJECT
```

规则需放在其他规则之前。`pangolin`、`-ad-sign.byteimg.com` 等按域名关键词匹配，同域名的其他应用也可能受影响。规则集尚未在 FlClash 客户端实机验证。

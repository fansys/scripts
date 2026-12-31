# AGENTS.md

This file provides guidance to Claude Code (claude.ai/code) and other coding agents when working with code in this repository.

项目介绍、插件列表与订阅地址见 `README.md`；当前状态与决策见 `docs/PROJECT.md`。

## 命令

无依赖、无构建步骤、无 lint 配置，需 Node.js 18+，均在仓库根目录执行。

```sh
node --test Scripts/*/tests/*.test.cjs                                    # 全部测试
node --test Scripts/aliyunpan/tests/compatibility.test.cjs                # 单个插件
node --test --test-name-pattern="CBC" Scripts/aliyunpan/tests/compatibility.test.cjs  # 单个用例
node Scripts/Rewrite_lhie1/build.cjs                                      # 重新生成 Rewrite_lhie1
node Scripts/jsdelivr-purge/purge.cjs --dry-run                           # 预览 CDN 缓存清理
node Scripts/jsdelivr-purge/purge.cjs --plugin <name>                     # 推送后刷新缓存
node Scripts/raw-branch/build.cjs                                         # 本地生成 raw 分支（CI 在推送 main 后自动执行）
```

## 架构

- `Scripts/<插件>/`：插件脚本、图标、README、`tests/`。
- `QuantumultX/*.conf`、`Loon/*.plugin`、`Shadowrocket/*.sgmodule`、`Surge/*.sgmodule`：每个插件每个平台一份订阅，文件名即插件名（`purge.cjs` 按文件名归组）。
- 订阅经 `https://cdn.jsdelivr.net/gh/fansys/scripts@main/...` 引用脚本与图标；客户端只能拿到已推送到 `main` 的内容。
- 同一份 JavaScript 在多个客户端运行（`$task`/`$prefs` 与 `$httpClient`/`$persistentStore` 等接口不同），脚本须为单文件，不能 `require` 其他模块。
- 测试模拟各客户端的全局对象执行脚本，并断言订阅文件内容（指令、匹配规则、脚本地址、时间戳）。改订阅必须同步改测试。

## 约束

- 脚本与订阅引用一律用 `@main`，禁止使用 commit ID。
- `raw` 分支是生成物（订阅改用 GitHub raw 地址），禁止手动修改；改订阅只改 `main`。
- 改动脚本或订阅时更新时间戳，格式 `yyyy-MM-dd HH:mm`（北京时间）：JS 顶部 `Last updated:`，Loon `#!date`，Surge/Shadowrocket/Quantumult X 写在 `#!desc` 或注释的“更新于”。
- `Rewrite_lhie1` 的订阅与 `request-header.js` 是生成文件：改 `upstream.conf`、`request-header.js.in` 或 `build.cjs`（时间戳在 `UPDATED_AT`）后重新生成。
- `quark.js` 中从常量表到 `decryptCookieCloud` 的加解密代码是 `aliyunpan.js` 的逐字副本，改一处必须同步另一处（测试会校验）。
- `lingoDuo` 脚本正文与上游保持一致，仅顶部时间注释不同。
- 根目录、`Scripts/`、插件目录、平台目录各有 `README.md`；增删插件或平台时一并更新。
- `Scripts/hongguo` 与 `Scripts/Rewrite_lhie1` 带各自的 `LICENSE`，保留作者署名与来源链接。

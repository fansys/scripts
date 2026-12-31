# Raw 分支生成

由 `main` 分支的订阅生成 `raw` 分支，订阅中的脚本和图标地址由 jsDelivr 改为 `raw.githubusercontent.com/fansys/scripts/main/`。

## 文件

| 文件 | 用途 |
| --- | --- |
| [build.cjs](./build.cjs) | 生成、提交并可选推送 `raw` 分支 |
| [tests/build.test.cjs](./tests/build.test.cjs) | 地址改写、分支生成及推送测试 |
| [raw-branch.yml](../../.github/workflows/raw-branch.yml) | 推送 `main` 后自动运行生成脚本的 GitHub Actions 工作流 |

## 使用

日常无需手动执行：推送 `main` 后工作流自动更新 `raw` 分支，也可在 GitHub Actions 页面手动触发。

```sh
node Scripts/raw-branch/build.cjs          # 只更新本地 raw 分支
node Scripts/raw-branch/build.cjs --push   # 更新并推送到 origin/raw
```

## 生成规则

- `--push` 时拉取远端并以 `origin/main` 为源；否则读取本地 `main`。只读取已提交的订阅，不改动工作区和当前分支。
- `raw` 分支只含四个平台的订阅文件和自动生成的链接列表 `README.md`；脚本和图标仍取自 `main`。
- 内容无变化时不新增提交；有变化时在远端 `raw` 之上追加提交，不强制推送。
- `raw` 分支被检出时拒绝执行。手动写入 `raw` 的内容会在下次生成时被覆盖。

## 验证

```sh
node --test Scripts/raw-branch/tests/build.test.cjs
```

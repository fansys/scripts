#!/usr/bin/env node
// Last updated: 2026-12-31 13:10
"use strict";

const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "../..");
const SOURCE = "main";
const BRANCH = "raw";
const CDN = "https://cdn.jsdelivr.net/gh/fansys/scripts@main/";
const RAW = "https://raw.githubusercontent.com/fansys/scripts/";
const PLATFORMS = [
  { dir: "QuantumultX", title: "Quantumult X", extension: ".conf" },
  { dir: "Loon", title: "Loon", extension: ".plugin" },
  { dir: "Shadowrocket", title: "Shadowrocket", extension: ".sgmodule" },
  { dir: "Surge", title: "Surge", extension: ".sgmodule" }
];
const HELP = `由 ${SOURCE} 分支生成 ${BRANCH} 分支（Node.js 18+）

用法：node Scripts/raw-branch/build.cjs [选项]

  --push   拉取远端后以 origin/${SOURCE} 生成，并推送到 origin/${BRANCH}
  --help   显示帮助

不带 --push 时读取本地 ${SOURCE} 分支。只读取已提交的订阅，不改动工作区和当前分支。
`;

function git(root, args, { input, env } = {}) {
  return execFileSync("git", ["-C", root, ...args], {
    encoding: "utf8", input, env: env || process.env, stdio: ["pipe", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024
  });
}

function findCommit(root, ref) {
  try {
    return git(root, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]).trim();
  } catch (error) {
    if (error.status === 1) return "";
    throw error;
  }
}

function isAncestor(root, ancestor, descendant) {
  try {
    git(root, ["merge-base", "--is-ancestor", ancestor, descendant]);
    return true;
  } catch (error) {
    if (error.status === 1) return false;
    throw error;
  }
}

function convert(file) {
  const content = file.content.split(CDN).join(`${RAW}${SOURCE}/`);
  if (content.includes("jsdelivr.net/gh/fansys/scripts")) {
    throw new Error(`${file.path} 含无法转换的 jsDelivr 地址（只支持 @main）`);
  }
  return { path: file.path, content };
}

function renderReadme(paths) {
  const links = new Map();
  for (const file of paths) {
    const [dir, name] = file.split("/");
    const platform = PLATFORMS.find(item => item.dir === dir);
    const plugin = name.slice(0, -platform.extension.length);
    links.set(plugin, { ...links.get(plugin), [dir]: `[订阅](${RAW}${BRANCH}/${file})` });
  }
  const rows = [...links.keys()].sort().map(plugin =>
    `| ${[plugin, ...PLATFORMS.map(platform => links.get(plugin)[platform.dir] || "—")].join(" | ")} |`);
  return [
    "# Raw 订阅",
    "",
    `本分支由 \`${SOURCE}\` 分支的 \`Scripts/raw-branch/build.cjs\` 自动生成，手动修改会被覆盖。`,
    "",
    `订阅、脚本及图标均通过 \`raw.githubusercontent.com\` 提供，网络需能访问 GitHub。插件说明见 [${SOURCE} 分支](https://github.com/fansys/scripts/tree/${SOURCE})。`,
    "",
    "同一插件不要同时启用 jsDelivr 和 Raw 两套订阅。",
    "",
    `| 插件 | ${PLATFORMS.map(platform => platform.title).join(" | ")} |`,
    `| --- |${" --- |".repeat(PLATFORMS.length)}`,
    ...rows,
    ""
  ].join("\n");
}

function readSubscriptions(root, ref) {
  const entries = git(root, ["ls-tree", "-r", "-z", ref, "--", ...PLATFORMS.map(platform => platform.dir)])
    .split("\0").filter(Boolean);
  const files = entries.map(entry => {
    const [meta, file] = entry.split("\t");
    const [mode, , sha] = meta.split(" ");
    return { mode, sha, path: file };
  }).filter(({ mode, path: file }) => mode.startsWith("100") && PLATFORMS.some(({ dir, extension }) =>
    path.posix.dirname(file) === dir && file.endsWith(extension)));
  if (!files.length) throw new Error(`${ref} 中没有订阅文件`);
  return files.map(file => ({ path: file.path, content: git(root, ["cat-file", "blob", file.sha]) }));
}

function buildFiles(subscriptions) {
  const files = subscriptions.map(convert);
  return [...files, { path: "README.md", content: renderReadme(files.map(file => file.path)) }];
}

// A private index keeps the working tree and the real index untouched.
function writeTree(root, files) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "raw-branch-"));
  const env = { ...process.env, GIT_INDEX_FILE: path.join(directory, "index") };
  try {
    git(root, ["read-tree", "--empty"], { env });
    for (const file of files) {
      const sha = git(root, ["hash-object", "-w", "--stdin"], { input: file.content }).trim();
      git(root, ["update-index", "--add", "--cacheinfo", `100644,${sha},${file.path}`], { env });
    }
    return git(root, ["write-tree"], { env }).trim();
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

// Without --push, the remote branch wins unless the local one only adds unpushed commits on top of it.
function findParent(root) {
  const local = findCommit(root, `refs/heads/${BRANCH}`);
  const remote = findCommit(root, `refs/remotes/origin/${BRANCH}`);
  if (local && remote) return isAncestor(root, remote, local) ? local : remote;
  return local || remote;
}

function sync(root = ROOT, { push = false } = {}) {
  if (git(root, ["worktree", "list", "--porcelain"]).split("\n").includes(`branch refs/heads/${BRANCH}`)) {
    throw new Error(`${BRANCH} 分支正被检出，请先切换到其他分支`);
  }
  if (push) {
    git(root, ["fetch", "--quiet", "--prune", "origin", `+refs/heads/${SOURCE}:refs/remotes/origin/${SOURCE}`,
      `+refs/heads/${BRANCH}*:refs/remotes/origin/${BRANCH}*`]);
  }
  // Publishing from the remote tip keeps re-run CI jobs and stale or unpushed local branches out of the result.
  const sourceRef = push ? `refs/remotes/origin/${SOURCE}` : `refs/heads/${SOURCE}`;
  const source = findCommit(root, sourceRef);
  if (!source) throw new Error(`找不到 ${sourceRef}`);
  const tree = writeTree(root, buildFiles(readSubscriptions(root, source)));
  const parent = push ? findCommit(root, `refs/remotes/origin/${BRANCH}`) : findParent(root);
  const changed = !parent || git(root, ["rev-parse", `${parent}^{tree}`]).trim() !== tree;
  const commit = changed
    ? git(root, ["commit-tree", tree, ...(parent ? ["-p", parent] : []),
      "-m", `chore: sync raw subscriptions from ${source.slice(0, 7)}`]).trim()
    : parent;
  git(root, ["update-ref", `refs/heads/${BRANCH}`, commit]);
  if (push) git(root, ["push", "--quiet", "origin", `refs/heads/${BRANCH}:refs/heads/${BRANCH}`]);
  return { changed, commit };
}

function main(args = process.argv.slice(2), { root = ROOT, log = console.log } = {}) {
  if (args.includes("--help") || args.includes("-h")) { log(HELP); return 0; }
  const unknown = args.find(arg => arg !== "--push");
  if (unknown) throw new Error(`未知参数：${unknown}`);
  const push = args.includes("--push");
  const { changed, commit } = sync(root, { push });
  log(`${changed ? "已生成" : "内容无变化，保持"} ${BRANCH} 分支 ${commit.slice(0, 7)}${push ? "，已推送" : ""}`);
  return 0;
}

if (require.main === module) {
  try {
    process.exitCode = main();
  } catch (error) {
    console.error(`错误：${[error.message, error.stderr?.trim()].filter(Boolean).join("\n")}`);
    process.exitCode = 1;
  }
}

module.exports = { convert, renderReadme, buildFiles, readSubscriptions, sync, main };

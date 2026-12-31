"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { convert, buildFiles, sync, main } = require("../build.cjs");

const ROOT = path.resolve(__dirname, "../../..");
const CDN = "https://cdn.jsdelivr.net/gh/fansys/scripts@main/";
const RAW = "https://raw.githubusercontent.com/fansys/scripts/";

Object.assign(process.env, {
  GIT_AUTHOR_NAME: "test", GIT_AUTHOR_EMAIL: "test@example.invalid",
  GIT_COMMITTER_NAME: "test", GIT_COMMITTER_EMAIL: "test@example.invalid",
  GIT_CONFIG_GLOBAL: os.devNull, GIT_CONFIG_NOSYSTEM: "1"
});

function git(root, ...args) {
  return execFileSync("git", ["-C", root, ...args], { encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
}

function write(root, file, content) {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), content);
}

function commit(root, message) {
  git(root, "add", "-A");
  git(root, "commit", "--quiet", "-m", message);
}

function temporary(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "raw-branch-test-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return directory;
}

function repository(t) {
  const root = temporary(t);
  git(root, "init", "--quiet", "--initial-branch=main");
  write(root, "Loon/demo.plugin", `#!icon=${CDN}Scripts/demo/icon.png\nscript("${CDN}Scripts/demo/demo.js")\n`);
  write(root, "Surge/demo.sgmodule", `script-path=${CDN}Scripts/demo/demo.js\n`);
  write(root, "Loon/README.md", "docs\n");
  write(root, "Scripts/demo/demo.js", "$done({});\n");
  commit(root, "init");
  return root;
}

const show = (root, file) => git(root, "show", `raw:${file}`);
const head = root => git(root, "rev-parse", "raw");

test("jsDelivr 地址改写为 main 的 raw 地址，其他内容保持不变", () => {
  const file = convert({ path: "Loon/a.plugin", content: `${CDN}Scripts/a/a.js https://cdn.jsdelivr.net/gh/other/repo@main/x.js` });
  assert.equal(file.content, `${RAW}main/Scripts/a/a.js https://cdn.jsdelivr.net/gh/other/repo@main/x.js`);
});

test("非 @main 的本仓库地址直接报错", () => {
  assert.throws(() => convert({ path: "Loon/a.plugin", content: "https://cdn.jsdelivr.net/gh/fansys/scripts@abc123/a.js" }), /无法转换/);
});

test("仓库现有订阅全部可转换，引用的文件都存在", () => {
  const subscriptions = ["QuantumultX", "Loon", "Shadowrocket", "Surge"].flatMap(dir =>
    fs.readdirSync(path.join(ROOT, dir)).filter(name => name !== "README.md")
      .map(name => ({ path: `${dir}/${name}`, content: fs.readFileSync(path.join(ROOT, dir, name), "utf8") })));
  const files = buildFiles(subscriptions);
  assert.equal(files.length, subscriptions.length + 1);
  for (const file of files.filter(item => item.path !== "README.md")) {
    assert.doesNotMatch(file.content, /jsdelivr\.net\/gh\/fansys/);
    for (const [, asset] of file.content.matchAll(/raw\.githubusercontent\.com\/fansys\/scripts\/main\/([^\s"'<>),#?]+)/g)) {
      assert.ok(fs.existsSync(path.join(ROOT, decodeURIComponent(asset))), `${file.path} 引用了不存在的 ${asset}`);
    }
  }
});

test("生成只含订阅和链接列表的独立分支，不改动工作区", t => {
  const root = repository(t);
  write(root, "Loon/demo.plugin", "uncommitted\n");
  assert.equal(sync(root).changed, true);
  assert.equal(git(root, "ls-tree", "-r", "--name-only", "raw"), "Loon/demo.plugin\nREADME.md\nSurge/demo.sgmodule");
  assert.match(show(root, "Loon/demo.plugin"), new RegExp(`script\\("${RAW}main/Scripts/demo/demo\\.js"\\)`));
  assert.ok(show(root, "README.md").includes(`| demo | — | [订阅](${RAW}raw/Loon/demo.plugin) | — | [订阅](${RAW}raw/Surge/demo.sgmodule) |`));
  assert.equal(git(root, "rev-list", "--count", "raw"), "1");
  assert.equal(git(root, "branch", "--show-current"), "main");
  assert.equal(git(root, "status", "--porcelain"), "M Loon/demo.plugin");
});

test("订阅未变化时不新增提交，变化和删除时追加提交", t => {
  const root = repository(t);
  sync(root);
  const first = head(root);
  write(root, "Scripts/demo/demo.js", "$done();\n");
  commit(root, "script only");
  assert.deepEqual(sync(root), { changed: false, commit: first });
  fs.rmSync(path.join(root, "Surge/demo.sgmodule"));
  commit(root, "drop surge");
  assert.equal(sync(root).changed, true);
  assert.equal(git(root, "rev-parse", "raw^"), first);
  assert.equal(git(root, "ls-tree", "-r", "--name-only", "raw"), "Loon/demo.plugin\nREADME.md");
});

test("只从 main 生成，raw 被检出时拒绝改写", t => {
  const root = repository(t);
  git(root, "checkout", "--quiet", "-b", "feature");
  write(root, "Loon/draft.plugin", "draft\n");
  commit(root, "draft");
  sync(root);
  assert.doesNotMatch(git(root, "ls-tree", "-r", "--name-only", "raw"), /draft/);
  git(root, "checkout", "--quiet", "raw");
  assert.throws(() => sync(root), /正被检出/);
});

test("推送时以远端分支为基础，本地过期分支不会导致推送失败", t => {
  const origin = temporary(t);
  git(origin, "init", "--quiet", "--bare", "--initial-branch=main");
  const local = repository(t);
  git(local, "remote", "add", "origin", origin);
  git(local, "push", "--quiet", "origin", "main");
  sync(local, { push: true });
  const first = head(local);
  assert.equal(git(origin, "rev-parse", "raw"), first);

  const other = temporary(t);
  git(other, "clone", "--quiet", "--depth=1", `file://${origin}`, ".");
  write(other, "Loon/second.plugin", "second\n");
  commit(other, "second");
  git(other, "push", "--quiet", "origin", "main");
  sync(other, { push: true });
  const second = head(other);
  assert.equal(git(origin, "rev-parse", "raw^"), first);

  // local main is still behind here, as in a re-run of an older CI job
  assert.deepEqual(sync(local, { push: true }), { changed: false, commit: second });
  assert.equal(git(origin, "rev-parse", "raw"), second);
});

test("推送时不发布本地未推送的订阅，历史中也不带", t => {
  const origin = temporary(t);
  git(origin, "init", "--quiet", "--bare", "--initial-branch=main");
  const local = repository(t);
  git(local, "remote", "add", "origin", origin);
  git(local, "push", "--quiet", "origin", "main");
  write(local, "Loon/draft.plugin", "draft\n");
  commit(local, "draft");
  sync(local);
  sync(local, { push: true });
  assert.equal(git(origin, "rev-list", "--count", "raw"), "1");
  assert.doesNotMatch(git(origin, "ls-tree", "-r", "--name-only", "raw"), /draft/);
});

test("未知参数报错", () => {
  assert.throws(() => main(["--force"]), /未知参数/);
});

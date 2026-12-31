"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { collectTargets, parseArgs, selectTargets } = require("../../jsdelivr-purge/purge.cjs");
const api = require("../quark.js");

const root = path.resolve(__dirname, "../../..");
const code = fs.readFileSync(path.join(__dirname, "../quark.js"), "utf8");
const platforms = ["QuantumultX", "Loon", "Shadowrocket", "Surge"];
const scriptUrl = "https://cdn.jsdelivr.net/gh/fansys/scripts@main/Scripts/quark/quark.js";
const password = "pw-唯一-9f3a";
const uuid = "abcdef123456";
const host = "https://cookie.example.com/cc";
const webUrl = "https://drive-pc.quark.cn/1/clouddrive/file/sort?pr=ucpro&fr=pc";
const appUrl = "https://drive-m.quark.cn/1/clouddrive/capacity/growth/info?pr=ucpro&kps=AAkps%2B1234%2F%3D%3D&sign=AAsign%2B5678%3D&vcode=1767150000000";
const pageUrl = "https://drive-pc.quark.cn/quark-cookiecloud";
const webCookie = "_UP_A4A_11_=abc; __uid=uid-0001; __pus=pus-secret-value-0001; __puus=puus-value-0001";

const md5 = text => crypto.createHash("md5").update(text).digest("hex");
const configStore = () => ({ "quark.cookiecloud.config": JSON.stringify({ host, uuid, password }) });
const webRequest = (cookie = webCookie, url = webUrl) => ({ method: "GET", url, headers: { Cookie: cookie } });
const accountsOf = store => JSON.parse(store["quark.cookiecloud.accounts"]).accounts;
const form = data => Object.entries(data).map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join("&");
const uploads = calls => calls.filter(call => call.url === `${host}/update`);

function decrypt(body) {
  return JSON.parse(api.decryptCookieCloud(JSON.parse(body).encrypted, uuid, password, JSON.parse(body).crypto_type));
}

function encrypted(payload, cryptoType = "legacy") {
  return api.encryptCookieCloud(JSON.stringify(payload), uuid, password, cryptoType);
}

const cookieMap = payload => Object.fromEntries(payload.cookie_data[".quark.cn"].map(item => [item.name, item.value]));
const cloudList = payload => JSON.parse(payload.local_storage_data["pan.quark.cn"].quark_accounts).accounts;

// 把记录的时间往前拨，模拟经过了一段时间。
function elapse(store, milliseconds) {
  const state = JSON.parse(store["quark.cookiecloud.accounts"]);
  for (const account of Object.values(state.accounts)) {
    for (const times of [account.synced, account.attempted, account.looked]) {
      for (const key of Object.keys(times || {})) times[key] -= milliseconds;
    }
  }
  store["quark.cookiecloud.accounts"] = JSON.stringify(state);
}

async function run(platform, request, options = {}) {
  const store = options.store || {};
  const notes = [];
  const calls = [];
  const timers = [];
  let result;
  const http = options.http || ((opts, callback) => callback(new Error(`unexpected ${opts.url}`)));
  const context = {
    $request: request,
    $response: options.response,
    $argument: options.argument,
    $done(value) { result = JSON.parse(JSON.stringify(value)); },
    setTimeout(handler, delay) { timers.push(delay); return timers.length; },
    clearTimeout() {}
  };
  const read = key => Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null;
  const write = (value, key) => { store[key] = String(value); return true; };
  function send(method, opts, callback) {
    calls.push({ method, url: opts.url, body: opts.body, headers: opts.headers, options: opts });
    http({ ...opts, method }, (error, response) => callback(error, response, response && response.body));
  }
  if (platform === "QuantumultX") {
    context.$notify = (title, subtitle, message) => notes.push(String(message));
    context.$prefs = { valueForKey: read, setValueForKey: write };
    context.$task = {
      fetch(opts) {
        return new Promise((resolve, reject) => send(opts.method, opts, (error, response) => error ? reject(error) : resolve(response)));
      }
    };
  } else {
    context.$notification = { post(title, subtitle, message) { notes.push(String(message)); } };
    context.$persistentStore = { read, write };
    context.$httpClient = {
      get(opts, callback) { send("GET", opts, callback); },
      post(opts, callback) { send("POST", opts, callback); }
    };
  }
  vm.runInNewContext(code, context, { timeout: 3000 });
  for (let i = 0; i < 40; i++) await Promise.resolve();
  return { result, store, notes, calls, timers };
}

function cloud(state = {}) {
  return (opts, callback) => {
    const reply = (status, body) => callback(null, { status, statusCode: status, body });
    if (opts.url.startsWith("https://pan.quark.cn/account/info")) return reply(200, JSON.stringify({ data: { nickname: state.nickname || "小明" }, code: "OK" }));
    if (opts.url.includes("/1/clouddrive/file/sort")) {
      const ucid = state.ucid && state.ucid(opts);
      return reply(200, JSON.stringify({ data: { list: ucid ? [{ fid: "f1", owner_ucid: ucid }] : [] } }));
    }
    if (opts.url.includes("/1/clouddrive/member")) {
      const member = typeof state.member === "function" ? state.member(opts) : state.member;
      return reply(200, JSON.stringify({ data: member || {} }));
    }
    if (opts.url === `${host}/get/${uuid}`) {
      if (state.status) return reply(state.status, state.body == null ? "" : state.body);
      if (!state.encrypted) return reply(404, "Not Found");
      return reply(200, JSON.stringify({ encrypted: state.encrypted, crypto_type: state.cryptoType || "legacy" }));
    }
    if (opts.url === `${host}/update`) {
      state.posted = opts.body;
      if (state.failPost) return reply(500, "Internal Server Error");
      state.encrypted = JSON.parse(opts.body).encrypted;
      return reply(200, JSON.stringify({ action: "done" }));
    }
    callback(new Error(`unexpected ${opts.url}`));
  };
}

test("the crypto block stays identical to the aliyunpan script", () => {
  const block = (file, from, to) => {
    const source = fs.readFileSync(path.join(root, file), "utf8");
    return source.slice(source.indexOf(from), source.indexOf(to));
  };
  for (const [from, to] of [["  var SBOX = hexToBytes(", "  function hexToBytes("], ["  function hexToBytes(", "  function notify("]]) {
    const shared = block("Scripts/quark/quark.js", from, to);
    assert.ok(shared.length > 100);
    assert.equal(shared, block("Scripts/aliyunpan/aliyunpan.js", from, to));
  }
});

test("web cookies require a login and app parameters require all three values", () => {
  assert.equal(api.extractWeb(webCookie).uid, md5("uid-0001"));
  assert.equal(api.extractWeb(webCookie).primary, md5("pus-secret-value-0001"));
  assert.equal(api.extractWeb("__pus=abc").uid, "");
  for (const value of ["", "__uid=1; b=2", "__pus=", "__pus=a\nb", `__pus=${"a".repeat(9000)}`]) assert.equal(api.extractWeb(value), null);
  assert.equal(api.extractApp(appUrl).cookie, "kps=AAkps+1234/==; sign=AAsign+5678=; vcode=1767150000000;");
  assert.equal(api.extractApp("https://drive-m.quark.cn/1/clouddrive/x?kps=abc&sign=def"), null);
  assert.equal(api.extractApp("https://drive-m.quark.cn/1/clouddrive/x?kps=a%20b&sign=def&vcode=1"), null);
});

test("matchers cover the Quark hosts and nothing else", () => {
  const match = (pattern, url) => new RegExp(pattern).test(url);
  for (const url of [webUrl, "https://pan.quark.cn/account/info?fr=pc", "https://drive.quark.cn:443/1/clouddrive/member"]) assert.ok(match(api.WEB_PATTERN, url), url);
  for (const url of ["https://drive-m.quark.cn/1/clouddrive/member", "https://pan.quark.cn/list", "https://pan.quark.cn.example.com/account/info"]) assert.ok(!match(api.WEB_PATTERN, url), url);
  assert.ok(match(api.APP_PATTERN, appUrl));
  assert.ok(match(api.APP_PATTERN, "https://drive-m.quark.cn/1/clouddrive/config?kps=a"));
  assert.ok(!match(api.APP_PATTERN, "https://drive-m.quark.cn/1/clouddrive/config?skps=a"));
  assert.ok(match(api.CONFIG_PATTERN, pageUrl));
  assert.ok(!match(api.WEB_PATTERN, pageUrl));
});

test("CookieCloud host validation rejects Quark and non-HTTP destinations", () => {
  assert.equal(api.normalizeHost(host), host);
  for (const input of ["https://quark.cn", "https://drive.quark.cn/cc", "ftp://cookie.example.com", "https://u:p@cookie.example.com"]) assert.equal(api.normalizeHost(input), null);
});

test("subscriptions share the main script, matchers, hosts and timestamp", () => {
  const read = file => fs.readFileSync(path.join(root, file), "utf8");
  const files = {
    QuantumultX: read("QuantumultX/quark.conf"), Loon: read("Loon/quark.plugin"),
    Shadowrocket: read("Shadowrocket/quark.sgmodule"), Surge: read("Surge/quark.sgmodule")
  };
  const stamp = /Last updated: (\d{4}-\d{2}-\d{2} \d{2}:\d{2})/.exec(code)[1];
  const hosts = "pan.quark.cn, drive.quark.cn, drive-pc.quark.cn, drive-m.quark.cn, coral2.quark.cn";
  for (const [platform, text] of Object.entries(files)) {
    assert.ok(text.includes(stamp), platform);
    assert.ok(text.includes(scriptUrl), platform);
    assert.ok(text.includes(hosts), platform);
    assert.ok(text.includes("Scripts/quark/icon.png"), platform);
  }
  assert.ok(files.Loon.includes("always = switch, false,"));
  assert.equal(files.Loon.split("{${host}, ${uuid}, ${password}, ${always}}").length - 1, 5);
  const literal = pattern => pattern.replace(/\//g, "\\/");
  for (const pattern of [api.WEB_PATTERN, api.APP_PATTERN, api.CONFIG_PATTERN, api.LOGIN_PATTERN]) {
    assert.ok(files.Loon.includes(`/${literal(pattern)}/`));
    for (const platform of ["QuantumultX", "Shadowrocket", "Surge"]) assert.ok(files[platform].includes(pattern), platform);
  }
  assert.ok(files.QuantumultX.includes(`${api.WEB_PATTERN} url script-request-header ${scriptUrl}`));
  assert.ok(files.QuantumultX.includes(`${api.APP_PATTERN} url script-request-header ${scriptUrl}`));
  assert.ok(files.QuantumultX.includes(`${api.CONFIG_PATTERN} url script-analyze-echo-response ${scriptUrl}`));
  for (const platform of ["Shadowrocket", "Surge"]) {
    assert.equal((files[platform].match(/type=http-request/g) || []).length, 3);
    assert.ok(files[platform].includes(`type=http-response, pattern=${api.LOGIN_PATTERN}, script-path=${scriptUrl}, requires-body=1`), platform);
  }
  assert.ok(files.QuantumultX.includes(`${api.LOGIN_PATTERN} url script-response-body ${scriptUrl}`));
  assert.match(files.Loon, /^response if .*getLoginHistoryByUtdid.* with requires_body=true/m);
  const targets = selectTargets(collectTargets(root), parseArgs(["--plugin", "quark"]));
  assert.ok(JSON.stringify(targets).includes("Scripts/quark/quark.js"));
});

for (const platform of platforms) {
  test(`${platform} uploads a web login and keeps other CookieCloud data`, async () => {
    const state = {
      encrypted: encrypted({
        cookie_data: { ".aliyundrive.com": [{ name: "refresh_token", value: "keep" }], ".quark.cn": [{ name: "other", value: "stay" }, { name: "__pus", value: "old" }] },
        local_storage_data: { "pan.quark.cn": { theme: "dark" } }
      })
    };
    const output = await run(platform, webRequest(), { store: configStore(), http: cloud(state) });
    assert.deepEqual(output.result, {});
    const payload = decrypt(state.posted);
    assert.deepEqual(payload.cookie_data[".aliyundrive.com"], [{ name: "refresh_token", value: "keep" }]);
    assert.deepEqual(cookieMap(payload), { other: "stay", _UP_A4A_11_: "abc", __uid: "uid-0001", __pus: "pus-secret-value-0001", __puus: "puus-value-0001" });
    assert.equal(payload.local_storage_data["pan.quark.cn"].theme, "dark");
    assert.equal(cloudList(payload)[0].nickname, "小明");
    assert.equal(cloudList(payload)[0].cookie, webCookie);
    assert.equal(output.calls[0].headers.Cookie, webCookie);
    assert.equal(output.notes.length, 1);
    assert.ok(!output.notes[0].includes("pus-secret"));
    assert.ok(output.timers.reduce((sum, delay) => sum + delay, 0) < 30000);
  });

  test(`${platform} uploads app sign-in parameters without touching web cookies`, async () => {
    const state = { encrypted: encrypted({ cookie_data: { ".quark.cn": [{ name: "__pus", value: "from-elsewhere" }] } }) };
    const output = await run(platform, { method: "GET", url: appUrl, headers: {} }, { store: configStore(), http: cloud(state) });
    assert.deepEqual(output.result, {});
    const payload = decrypt(state.posted);
    assert.deepEqual(cookieMap(payload), { __pus: "from-elsewhere" });
    assert.equal(cloudList(payload)[0].type, "app");
    assert.equal(cloudList(payload)[0].cookie, "kps=AAkps+1234/==; sign=AAsign+5678=; vcode=1767150000000;");
    assert.equal(output.calls.some(call => call.url.includes("account/info")), false);
  });
}

test("uploads are throttled per login and a new login uploads at once", async () => {
  const store = configStore();
  const state = {};
  const http = cloud(state);
  await run("Loon", webRequest(), { store, http });
  assert.equal((await run("Loon", webRequest(), { store, http })).calls.length, 0);
  const rotated = webCookie.replace("puus-value-0001", "puus-value-0002");
  assert.equal((await run("Loon", webRequest(rotated), { store, http })).calls.length, 0);
  elapse(store, 3600001);
  const refreshed = await run("Loon", webRequest(rotated), { store, http });
  assert.equal(uploads(refreshed.calls).length, 1);
  assert.equal(refreshed.notes.length, 0);
  assert.equal(cookieMap(decrypt(state.posted)).__puus, "puus-value-0002");
  const relogin = await run("Loon", webRequest(rotated.replace("pus-secret-value-0001", "pus-secret-value-0002")), { store, http });
  assert.equal(uploads(relogin.calls).length, 1);
  assert.equal(relogin.notes.length, 1);
  assert.equal(Object.keys(accountsOf(store)).length, 1);
});

test("two sessions of one account taking turns do not upload every time", async () => {
  const store = configStore();
  const state = {};
  const http = cloud(state);
  const session = pus => webRequest(`__uid=u1; __pus=${pus}`);
  let count = 0;
  let notes = 0;
  for (const pus of ["s0", "s1", "s0", "s1", "s0", "s1"]) {
    const output = await run("Loon", session(pus), { store, http });
    count += uploads(output.calls).length;
    notes += output.notes.length;
  }
  assert.equal(count, 2);
  assert.equal(notes, 2);
});

test("a cookie rotated during an upload still counts that upload", async () => {
  const store = configStore();
  const state = {};
  const http = cloud(state);
  let release;
  const holding = (opts, callback) => opts.url.endsWith("/update") ? (release = () => http(opts, callback)) : http(opts, callback);
  await run("Loon", webRequest(), { store, http: holding });
  const rotated = webRequest(webCookie.replace("puus-value-0001", "puus-value-0002"));
  await run("Loon", rotated, { store, http });
  release();
  elapse(store, 600001);
  assert.equal((await run("Loon", rotated, { store, http })).calls.length, 0);
  elapse(store, 3600001);
  assert.equal(uploads((await run("Loon", rotated, { store, http })).calls).length, 1);
});

test("changing the CookieCloud target uploads unchanged credentials again", async () => {
  const store = configStore();
  const http = cloud();
  const request = { method: "GET", url: appUrl, headers: {} };
  await run("Loon", request, { store, http });
  assert.equal((await run("Loon", request, { store, http })).calls.length, 0);
  const moved = "abcdef999999";
  const calls = [];
  await run("Loon", request, {
    store, argument: { uuid: moved },
    http: (opts, callback) => { calls.push(opts.url); callback(new Error("offline")); }
  });
  assert.deepEqual(calls.filter(url => url.startsWith(host)), [`${host}/get/${moved}`]);
});

test("an unnamed entry merged into a named one is removed from the cloud", async () => {
  const store = configStore();
  const state = {};
  const http = cloud(state);
  for (const cookie of ["__pus=p1", "__uid=u; __pus=p1", "__uid=u; __pus=p2"]) await run("Loon", webRequest(cookie), { store, http });
  assert.deepEqual(cloudList(decrypt(state.posted)).map(item => item.cookie), ["__uid=u; __pus=p2"]);
});

// 凭据里带 a 的属于账号 A，带 b 的属于账号 B。
const owner = opts => {
  const credential = opts.headers && opts.headers.Cookie ? /__pus=(\w+)/.exec(opts.headers.Cookie)[1] : new URL(opts.url).searchParams.get("kps");
  return credential.startsWith("a") ? "1001" : "1002";
};
const signRequest = kps => ({ method: "GET", url: `https://drive-m.quark.cn/1/clouddrive/config?kps=${kps}&sign=s&vcode=1`, headers: {} });

test("several accounts are kept apart and each credential carries its account id", async () => {
  const store = configStore();
  const state = { ucid: owner };
  const http = cloud(state);
  for (const request of [webRequest("__uid=ua; __pus=a1"), webRequest("__uid=ub; __pus=b1"), signRequest("akps1"), signRequest("bkps1")]) {
    await run("Loon", request, { store, http });
  }
  const list = cloudList(decrypt(state.posted));
  assert.deepEqual(list.map(item => `${item.type}:${item.account_id}`).sort(), ["app:1001", "app:1002", "web:1001", "web:1002"]);
  assert.ok(list.every(item => item.nickname === "小明"));
});

for (const platform of platforms) {
  test(`${platform} keeps one entry per account id across new logins`, async () => {
    const store = configStore();
    const state = { ucid: owner };
    const http = cloud(state);
    for (const request of [webRequest("__uid=x1; __pus=a1"), signRequest("akps1"), webRequest("__uid=x2; __pus=a2"), signRequest("akps2")]) {
      await run(platform, request, { store, http });
    }
    const list = cloudList(decrypt(state.posted));
    assert.equal(list.length, 2);
    assert.deepEqual(list.map(item => item.cookie).sort(), ["__uid=x2; __pus=a2", "kps=akps2; sign=s; vcode=1;"]);
    assert.equal(Object.keys(accountsOf(store)).length, 2);
  });
}

test("accounts with different account ids are not merged by a shared __uid", async () => {
  const store = configStore();
  const state = { ucid: owner };
  const http = cloud(state);
  await run("Surge", webRequest("__uid=same; __pus=a1"), { store, http });
  await run("Surge", webRequest("__uid=same; __pus=b1"), { store, http });
  assert.deepEqual(cloudList(decrypt(state.posted)).map(item => item.account_id).sort(), ["1001", "1002"]);
});

test("another device's entry for the same account id is merged into the newer login", async () => {
  const state = { ucid: owner };
  const http = cloud(state);
  await run("Loon", signRequest("akps1"), { store: configStore(), http });
  await run("Loon", signRequest("akps2"), { store: configStore(), http });
  assert.deepEqual(cloudList(decrypt(state.posted)).map(item => item.cookie), ["kps=akps2; sign=s; vcode=1;"]);
});

test("deleting an account removes its cloud copy and keeps the other one", async () => {
  const store = configStore();
  const state = { ucid: owner };
  const http = cloud(state);
  await run("Loon", webRequest("__uid=ua; __pus=a1"), { store, http });
  await run("Loon", webRequest("__uid=ub; __pus=b1"), { store, http });
  await run("Loon", { method: "GET", url: pageUrl }, { store });
  const id = Object.entries(accountsOf(store)).find(([, account]) => account.ucid === "1001")[0];
  await run("Loon", { method: "POST", url: pageUrl, body: form({ csrf: store["quark.cookiecloud.csrf"], action: "delete", account: id }) }, { store, http });
  const payload = decrypt(state.posted);
  assert.deepEqual(cloudList(payload).map(item => item.account_id), ["1002"]);
  assert.equal(cookieMap(payload).__pus, "b1");
});

test("a request missing some cookies does not shrink the saved set", async () => {
  const store = configStore();
  const http = cloud();
  await run("Loon", webRequest(), { store, http });
  await run("Loon", webRequest("__pus=pus-secret-value-0001; __uid=uid-0001"), { store, http });
  assert.ok(Object.values(accountsOf(store))[0].cookie.includes("__puus=puus-value-0001"));
});

test("the same session with and without __uid stays one account", async () => {
  for (const order of [["__pus=p1", "__uid=u1; __pus=p1"], ["__uid=u1; __pus=p1", "__pus=p1"]]) {
    const store = configStore();
    const state = {};
    for (const cookie of order) await run("Surge", webRequest(cookie), { store, http: cloud(state) });
    // 不带 __uid 的登录凭据与带 __uid 的相同，仍是一个账号。
    assert.equal(Object.keys(accountsOf(store)).length, 1);
    assert.equal(Object.values(accountsOf(store))[0].uid, md5("u1"));
  }
});

test("concurrent requests upload once and a failure waits before retrying", async () => {
  const store = configStore();
  const pending = [];
  const first = await run("Loon", webRequest(), { store, http: (opts, callback) => pending.push(callback) });
  assert.equal(first.result, undefined);
  const second = await run("Loon", webRequest(), { store, http: cloud() });
  assert.deepEqual(second.result, {});
  assert.equal(second.calls.length, 0);

  const failing = configStore();
  const state = { failPost: true };
  const failed = await run("Loon", webRequest(), { store: failing, http: cloud(state) });
  assert.equal(failed.notes.length, 1);
  assert.equal((await run("Loon", webRequest(), { store: failing, http: cloud(state) })).calls.length, 0);
  elapse(failing, 600001);
  state.failPost = false;
  assert.equal(uploads((await run("Loon", webRequest(), { store: failing, http: cloud(state) })).calls).length, 1);
});

test("an unreadable CookieCloud response never leads to an upload", async () => {
  const responses = [
    { status: 500, body: "Internal Server Error" }, { status: 429, body: "Too many requests" },
    { status: 200, body: "error" }, { status: 200, body: "{\"action\":\"error\"}" },
    { encrypted: api.encryptCookieCloud("{}", uuid, "another", "legacy") }
  ];
  for (const state of responses) {
    const output = await run("Shadowrocket", webRequest(), { store: configStore(), http: cloud(state) });
    assert.equal(uploads(output.calls).length, 0, JSON.stringify(state));
    assert.deepEqual(output.result, {});
    assert.match(output.notes[0], /上传失败/);
  }
});

test("without a configuration the account stays local and nothing is sent", async () => {
  const output = await run("QuantumultX", webRequest(), { http: cloud() });
  assert.equal(uploads(output.calls).length, 0);
  assert.equal(output.calls.every(call => /^https:\/\/(pan|drive-pc)\.quark\.cn\//.test(call.url)), true);
  assert.equal(Object.keys(accountsOf(output.store)).length, 1);
  assert.match(output.notes[0], /配置页/);
  assert.equal((await run("QuantumultX", webRequest(), { store: output.store, http: cloud() })).notes.length, 0);
});

for (const platform of platforms) {
  test(`${platform} looks up a missing account id again for uploaded credentials`, async () => {
    const store = configStore();
    const state = {};
    const http = cloud(state);
    await run(platform, signRequest("akps1"), { store, http });
    assert.equal(cloudList(decrypt(state.posted))[0].account_id, "");
    state.ucid = owner;
    assert.equal((await run(platform, signRequest("akps1"), { store, http })).calls.length, 0);
    elapse(store, 3600001);
    state.failPost = true;
    await run(platform, signRequest("akps1"), { store, http });
    state.failPost = false;
    elapse(store, 3600001);
    const retried = await run(platform, signRequest("akps1"), { store, http });
    assert.equal(uploads(retried.calls).length, 1);
    assert.equal(cloudList(decrypt(state.posted))[0].account_id, "1001");
    assert.equal((await run(platform, signRequest("akps1"), { store, http })).calls.length, 0);
  });

  test(`${platform} sends Quark requests without the client's cookie jar`, async () => {
    const output = await run(platform, webRequest("__uid=ua; __pus=a1"), { store: configStore(), http: cloud({ ucid: owner }) });
    const lookups = output.calls.filter(call => /quark\.cn\//.test(call.url));
    assert.equal(lookups.length, 3);
    for (const call of lookups) {
      assert.equal(platform === "QuantumultX" ? call.options.opts["auto-cookie"] : call.options["auto-cookie"], false);
    }
  });
}

test("a new login without an account id does not take over another account by __uid", async () => {
  const store = configStore();
  const state = { ucid: opts => /__pus=a1/.test(opts.headers.Cookie) ? "1001" : "" };
  const http = cloud(state);
  await run("Surge", webRequest("__uid=same; __pus=a1"), { store, http });
  await run("Surge", webRequest("__uid=same; __pus=b1"), { store, http });
  const list = cloudList(decrypt(state.posted));
  assert.deepEqual(list.map(item => `${item.account_id}|${item.cookie}`).sort(), ["1001|__uid=same; __pus=a1", "|__uid=same; __pus=b1"]);
});

test("deleting an account also removes another device's copy when one side lacks the account id", async () => {
  for (const [localId, remoteId] of [["1001", ""], ["", "1001"]]) {
    const local = configStore();
    const state = {};
    const http = cloud(state);
    state.ucid = () => localId;
    await run("Loon", webRequest("__uid=ua; __pus=a1"), { store: local, http });
    state.ucid = () => remoteId;
    await run("Loon", webRequest("__uid=ua; __pus=a2"), { store: configStore(), http });
    await run("Loon", { method: "GET", url: pageUrl }, { store: local });
    const id = Object.keys(accountsOf(local))[0];
    await run("Loon", { method: "POST", url: pageUrl, body: form({ csrf: local["quark.cookiecloud.csrf"], action: "delete", account: id }) }, { store: local, http });
    assert.equal(decrypt(state.posted).local_storage_data["pan.quark.cn"].quark_accounts, undefined, `${localId}/${remoteId}`);
  }
});

test("logging in again at the account limit keeps every account", async () => {
  const store = configStore();
  const state = { ucid: opts => new URL(opts.url).searchParams.get("kps").split("-")[0] };
  const http = cloud(state);
  for (let index = 0; index < 10; index++) await run("Loon", signRequest(`u${index}-1`), { store, http });
  await run("Loon", signRequest("u9-2"), { store, http });
  const ids = Object.values(accountsOf(store)).map(account => account.ucid).sort();
  assert.deepEqual(ids, ["u0", "u1", "u2", "u3", "u4", "u5", "u6", "u7", "u8", "u9"]);
});

test("a root folder that does not name a single owner gives no account id", async () => {
  for (const [owners, expected] of [[["0"], ""], [["1001", "2002"], ""], [["1001", "1001"], "1001"]]) {
    const state = {};
    const inner = cloud(state);
    const http = (opts, callback) => opts.url.includes("/file/sort")
      ? callback(null, { status: 200, statusCode: 200, body: JSON.stringify({ data: { list: owners.map(owner_ucid => ({ owner_ucid })) } }) })
      : inner(opts, callback);
    await run("Loon", signRequest("akps1"), { store: configStore(), http });
    assert.equal(cloudList(decrypt(state.posted))[0].account_id, expected, owners.join());
  }
});

// 打开开关：Loon 走插件参数，其他平台走配置页。
async function switchAlways(platform, store, on) {
  if (platform === "Loon") return { argument: { always: on } };
  await run(platform, { method: "GET", url: pageUrl }, { store });
  await run(platform, { method: "POST", url: pageUrl, body: form({ csrf: store["quark.cookiecloud.csrf"], action: "mode", always: on ? "1" : "0" }) }, { store });
  return {};
}

for (const platform of platforms) {
  test(`${platform} can upload on every capture and go back to the default`, async () => {
    const store = configStore();
    const state = {};
    const http = cloud(state);
    const on = await switchAlways(platform, store, true);
    const counts = [];
    const notes = [];
    for (let index = 0; index < 3; index++) {
      const output = await run(platform, webRequest(), { store, http, ...on });
      counts.push(uploads(output.calls).length);
      notes.push(output.notes.length);
    }
    assert.deepEqual(counts, [1, 1, 1]);
    assert.deepEqual(notes, [1, 0, 0]);
    const off = await switchAlways(platform, store, false);
    assert.equal((await run(platform, webRequest(), { store, http, ...off })).calls.length, 0);
  });
}

test("upload every time reports a persisting failure once and stays quiet without a configuration", async () => {
  const store = configStore();
  const state = { failPost: true };
  const http = cloud(state);
  const argument = { always: true };
  const first = await run("Loon", webRequest(), { store, http, argument });
  const second = await run("Loon", webRequest(), { store, http, argument });
  assert.deepEqual([uploads(first.calls).length, uploads(second.calls).length], [1, 1]);
  assert.deepEqual([first.notes.length, second.notes.length], [1, 0]);

  const bare = {};
  await run("Loon", webRequest(), { store: bare, http: cloud(), argument });
  const again = await run("Loon", webRequest(), { store: bare, http: cloud(), argument });
  assert.equal(again.calls.length + again.notes.length, 0);
});

test("upload every time still announces the first success and looks up a missing nickname once", async () => {
  const store = configStore();
  const state = { failPost: true };
  const inner = cloud(state);
  const http = (opts, callback) => opts.url.startsWith("https://pan.quark.cn/account/info")
    ? callback(null, { status: 200, statusCode: 200, body: "{}" })
    : inner(opts, callback);
  const argument = { always: true };
  await run("Loon", webRequest(), { store, http, argument });
  state.failPost = false;
  const recovered = await run("Loon", webRequest(), { store, http, argument });
  assert.equal(recovered.notes.length, 1);
  assert.match(recovered.notes[0], /已上传/);
  assert.ok(!recovered.calls.some(call => call.url.includes("account/info")));
});

test("the Loon switch overrides the saved page setting", async () => {
  const store = { ...configStore(), "quark.cookiecloud.always": "1" };
  const http = cloud();
  await run("Loon", webRequest(), { store, http, argument: { always: false } });
  assert.equal((await run("Loon", webRequest(), { store, http, argument: { always: false } })).calls.length, 0);
  const page = await run("Loon", { method: "GET", url: pageUrl }, { store, argument: { always: false } });
  assert.ok(page.result.response.body.includes("由 Loon 插件开关控制"));
  assert.ok(!page.result.response.body.includes("改回默认"));
});

test("the config page checks CSRF, masks secrets and deletes only that account's cookies", async () => {
  const store = configStore();
  const state = {};
  await run("Loon", webRequest(), { store, http: cloud({ ...state, nickname: "<b>x</b>" }) });
  const shared = {};
  await run("Loon", { method: "GET", url: appUrl, headers: {} }, { store, http: cloud(shared) });
  const page = await run("Loon", { method: "GET", url: pageUrl }, { store });
  const body = page.result.response.body;
  assert.ok(body.includes("&lt;b&gt;x&lt;/b&gt;"));
  for (const secret of [password, "pus-secret-value-0001", "AAkps+1234/==", "AAsign+5678="]) assert.ok(!body.includes(secret), secret);
  const post = data => ({ method: "POST", url: pageUrl, body: form(data) });
  const forged = await run("Loon", post({ csrf: "0".repeat(32), action: "delete", account: "web:x" }), { store });
  assert.match(forged.result.response.body, /刷新页面/);
  const csrf = store["quark.cookiecloud.csrf"];
  shared.encrypted = encrypted({ cookie_data: { ".quark.cn": [{ name: "__pus", value: "pus-secret-value-0001" }, { name: "keep", value: "1" }] } });
  const id = Object.keys(accountsOf(store)).find(key => key.startsWith("web:"));
  const deleted = await run("Loon", post({ csrf, action: "delete", account: id }), { store, http: cloud(shared) });
  assert.match(deleted.result.response.body, /已删除并同步/);
  const payload = decrypt(shared.posted);
  assert.deepEqual(cloudList(payload).map(item => item.type), ["app"]);
  assert.equal(cookieMap(payload).keep, "1");
  assert.equal(cookieMap(payload).__pus, "pus-secret-value-0001");
});

test("deleting a synced web account removes its cookies from the cloud", async () => {
  const store = configStore();
  const state = {};
  await run("Surge", webRequest(), { store, http: cloud(state) });
  await run("Surge", { method: "GET", url: pageUrl }, { store });
  const id = Object.keys(accountsOf(store))[0];
  await run("Surge", { method: "POST", url: pageUrl, body: form({ csrf: store["quark.cookiecloud.csrf"], action: "delete", account: id }) }, { store, http: cloud(state) });
  const payload = decrypt(state.posted);
  assert.equal(cookieMap(payload).__pus, undefined);
  assert.equal(cookieMap(payload).__puus, undefined);
  assert.equal(payload.local_storage_data["pan.quark.cn"].quark_accounts, undefined);
});

test("Loon arguments configure CookieCloud and accounts from two devices merge", async () => {
  const state = {};
  const argument = { host, uuid, password };
  await run("Loon", webRequest("__uid=a; __pus=pa"), { argument, http: cloud(state) });
  await run("Loon", webRequest("__uid=b; __pus=pb"), { argument, http: cloud(state) });
  const payload = decrypt(state.posted);
  assert.equal(cloudList(payload).length, 2);
  assert.equal(cookieMap(payload).__pus, "pb");
});

for (const platform of platforms) {
  test(`${platform} never forwards the config form when the script fails`, async () => {
    const store = configStore();
    const broken = { method: { toString() { throw new Error("boom"); } }, url: pageUrl, body: "password=secret" };
    const output = await run(platform, broken, { store });
    const response = platform === "QuantumultX" ? output.result : output.result.response;
    assert.match(response.body, /没有发送到夸克/);
  });
}

const vip = { member_type: "SUPER_VIP", total_capacity: 6 * 1024 ** 4, use_capacity: 1.5 * 1024 ** 3 };
const webEntry = payload => cloudList(payload).find(item => item.type === "web");
const appEntry = payload => cloudList(payload).find(item => item.type === "app");

async function submit(platform, store, state, data) {
  await run(platform, { method: "GET", url: pageUrl }, { store });
  const body = form({ csrf: store["quark.cookiecloud.csrf"], ...data });
  return run(platform, { method: "POST", url: pageUrl, body }, { store, http: cloud(state) });
}

const webId = store => Object.keys(accountsOf(store)).find(key => key.startsWith("web:"));

for (const platform of platforms) {
  test(`${platform} uploads the membership of a web account and lends it to the app entry`, async () => {
    const store = configStore();
    const state = { ucid: owner, member: vip };
    const first = await run(platform, webRequest("__uid=ua; __pus=a1"), { store, http: cloud(state) });
    const query = first.calls.find(call => call.url.includes("/member"));
    assert.equal(query.headers.Cookie, "__uid=ua; __pus=a1");
    const app = await run(platform, signRequest("akps1"), { store, http: cloud(state) });
    assert.equal(app.calls.some(call => call.url.includes("/member")), false);
    for (const item of cloudList(decrypt(state.posted))) {
      assert.deepEqual([item.member_type, item.total_capacity, item.used_capacity], ["SUPER_VIP", vip.total_capacity, vip.use_capacity]);
    }
    const page = await run(platform, { method: "GET", url: pageUrl }, { store });
    assert.ok(JSON.stringify(page.result).includes("SUPER_VIP · 已用 1.5 GB / 6 TB"));
  });

  test(`${platform} keeps a remark through new logins and cloud copies until it is cleared`, async () => {
    const store = configStore();
    const state = { ucid: owner };
    await run(platform, webRequest("__uid=ua; __pus=a1"), { store, http: cloud(state) });
    await run(platform, signRequest("akps1"), { store, http: cloud(state) });
    await submit(platform, store, state, { action: "remark", account: webId(store), remark: " 13800000000<x> " });
    let payload = decrypt(state.posted);
    assert.equal(webEntry(payload).remark, "13800000000<x>");
    assert.equal(appEntry(payload).remark, "13800000000<x>");
    assert.ok(webEntry(payload).remark_at);
    assert.equal(appEntry(payload).remark_at, webEntry(payload).remark_at);
    const page = await run(platform, { method: "GET", url: pageUrl }, { store });
    assert.ok(JSON.stringify(page.result).includes("13800000000&lt;x&gt;"));

    const login = await run(platform, webRequest("__uid=ua; __pus=a2"), { store, http: cloud(state) });
    assert.equal(webEntry(decrypt(state.posted)).remark, "13800000000<x>");
    assert.ok(login.notes[0].includes("13800000000"));

    await submit(platform, store, state, { action: "remark", account: webId(store), remark: "" });
    payload = decrypt(state.posted);
    assert.deepEqual(cloudList(payload).map(item => item.remark), ["", ""]);
    assert.ok(webEntry(payload).remark_at);
  });
}

test("a remark and membership from another device survive an upload from this one", async () => {
  const state = { ucid: owner };
  state.encrypted = encrypted({ local_storage_data: { "pan.quark.cn": { quark_accounts: JSON.stringify({ version: 1, accounts: [{
    type: "web", account_id: "1001", cookie: "__uid=ua; __pus=a0", updated_at: "2026-01-01T00:00:00.000Z",
    remark: "主号", remark_at: "2026-01-01T00:00:00.000Z", member_type: "VIP", total_capacity: 100, used_capacity: 10
  }] }) } } });
  await run("Loon", webRequest("__uid=ua; __pus=a1"), { store: configStore(), http: cloud(state) });
  const list = cloudList(decrypt(state.posted));
  assert.deepEqual(list.map(item => [item.cookie, item.remark, item.member_type, item.total_capacity]), [["__uid=ua; __pus=a1", "主号", "VIP", 100]]);
});

test("an uploaded account without membership looks it up once more and uploads it", async () => {
  const store = configStore();
  const state = { ucid: owner };
  const http = cloud(state);
  await run("Loon", webRequest("__uid=ua; __pus=a1"), { store, http });
  assert.equal(webEntry(decrypt(state.posted)).member_type, "");
  elapse(store, 3600001);
  const empty = await run("Loon", webRequest("__uid=ua; __pus=a1"), { store, http });
  assert.deepEqual(empty.calls.map(call => new URL(call.url).pathname), ["/1/clouddrive/member"]);
  state.member = vip;
  elapse(store, 3600001);
  const found = await run("Loon", webRequest("__uid=ua; __pus=a1"), { store, http });
  assert.equal(uploads(found.calls).length, 1);
  assert.equal(webEntry(decrypt(state.posted)).member_type, "SUPER_VIP");
  elapse(store, 3600001);
  assert.equal((await run("Loon", webRequest("__uid=ua; __pus=a1"), { store, http })).calls.length, 0);
});

test("a remark is saved locally without a configuration", async () => {
  const store = {};
  await run("Loon", webRequest(), { store });
  const saved = await submit("Loon", store, {}, { action: "remark", account: webId(store), remark: "字".repeat(60) });
  assert.match(saved.result.response.body, /已在本地保存备注/);
  assert.equal(saved.calls.length, 0);
  assert.equal(accountsOf(store)[webId(store)].remark, "字".repeat(40));
});

const loginItem = (account, extra = {}) => ({ loginType: "UC_SMS", title: account, account, nicknameMask: "麻***果", currentLogin: true, ...extra });
const history = items => ({ status: 200, body: JSON.stringify({ success: true, data: { loginInfoList: items } }) });
const historyRequest = kps => ({ method: "GET", url: `https://coral2.quark.cn/quark/v2/getLoginHistoryByUtdid?uc_param_str=x&kps=${kps}&data_from=ucapi`, headers: {} });
const readHistory = (platform, store, state, kps, items) => run(platform, historyRequest(kps), { store, http: cloud(state), response: history(items) });
const appList = payload => cloudList(payload).filter(item => item.type === "app");

for (const platform of platforms) {
  test(`${platform} uploads the current login of an app account and lends it to the web entry`, async () => {
    const store = configStore();
    const state = { ucid: owner };
    await run(platform, webRequest("__uid=ua; __pus=a1"), { store, http: cloud(state) });
    await run(platform, signRequest("akps1"), { store, http: cloud(state) });
    const others = loginItem("156****9554", { currentLogin: false, nicknameMask: "漂***子" });
    const output = await readHistory(platform, store, state, "akps1", [others, loginItem("188****1111")]);
    assert.deepEqual(output.result, {});
    assert.equal(uploads(output.calls).length, 1);
    for (const item of cloudList(decrypt(state.posted))) {
      assert.deepEqual([item.login_account, item.phone, item.nickname_mask, item.login_type], ["188****1111", "188****1111", "麻***果", "UC_SMS"]);
    }
    assert.ok(!JSON.stringify(decrypt(state.posted)).includes("156****9554"));
    assert.equal((await readHistory(platform, store, state, "akps1", [loginItem("188****1111")])).calls.length, 0);
    const page = await run(platform, { method: "GET", url: pageUrl }, { store });
    assert.ok(JSON.stringify(page.result).includes("188****1111"));
  });

  test(`${platform} attaches a login read before the sign-in parameters and merges by account`, async () => {
    const store = configStore();
    const state = {};
    const first = await readHistory(platform, store, state, "akps1", [loginItem("188****1111")]);
    assert.equal(first.calls.length, 0);
    await run(platform, signRequest("akps1"), { store, http: cloud(state) });
    assert.equal(appList(decrypt(state.posted))[0].phone, "188****1111");
    await readHistory(platform, store, state, "akps2", [loginItem("188****1111")]);
    await run(platform, signRequest("akps2"), { store, http: cloud(state) });
    assert.deepEqual(appList(decrypt(state.posted)).map(item => item.cookie), ["kps=akps2; sign=s; vcode=1;"]);
    assert.equal(Object.keys(accountsOf(store)).length, 1);
  });
}

test("a login read after both sign-ins merges the two entries of one account", async () => {
  const store = configStore();
  const state = {};
  await run("Loon", signRequest("akps1"), { store, http: cloud(state) });
  await readHistory("Loon", store, state, "akps1", [loginItem("188****1111")]);
  await run("Loon", signRequest("bkps1"), { store, http: cloud(state) });
  assert.equal(appList(decrypt(state.posted)).length, 2);
  await readHistory("Loon", store, state, "bkps1", [loginItem("188****1111")]);
  assert.deepEqual(appList(decrypt(state.posted)).map(item => item.cookie), ["kps=bkps1; sign=s; vcode=1;"]);
});

test("accounts with different account ids stay apart even with the same masked login", async () => {
  const store = configStore();
  const state = { ucid: owner };
  for (const kps of ["akps1", "bkps1"]) {
    await run("Loon", signRequest(kps), { store, http: cloud(state) });
    await readHistory("Loon", store, state, kps, [loginItem("188****1111")]);
  }
  assert.deepEqual(appList(decrypt(state.posted)).map(item => item.account_id).sort(), ["1001", "1002"]);
});

test("a login history without a current login or kps changes nothing", async () => {
  const store = configStore();
  const state = {};
  await run("Loon", signRequest("akps1"), { store, http: cloud(state) });
  const before = store["quark.cookiecloud.accounts"];
  for (const items of [[], [loginItem("188****1111", { currentLogin: false })], [loginItem("")]]) {
    assert.equal((await readHistory("Loon", store, state, "akps1", items)).calls.length, 0);
  }
  const broken = await run("Loon", historyRequest("akps1"), { store, response: { status: 200, body: "<html>" } });
  assert.deepEqual(broken.result, {});
  assert.equal(store["quark.cookiecloud.accounts"], before);
});

test("deleting an app account known only by its login removes another device's copy", async () => {
  const state = {};
  const store = configStore();
  await readHistory("Loon", store, state, "akps1", [loginItem("188****1111")]);
  await run("Loon", signRequest("akps1"), { store, http: cloud(state) });
  state.encrypted = encrypted({ local_storage_data: { "pan.quark.cn": { quark_accounts: JSON.stringify({ version: 1, accounts: [{
    type: "app", cookie: "kps=akps0; sign=s; vcode=1;", login_account: "188****1111", updated_at: "2026-01-01T00:00:00.000Z"
  }] }) } } });
  const id = Object.keys(accountsOf(store))[0];
  await submit("Loon", store, state, { action: "delete", account: id });
  assert.equal(decrypt(state.posted).local_storage_data["pan.quark.cn"].quark_accounts, undefined);
});

test("app entries follow later capacity changes of the web account", async () => {
  const store = configStore();
  const state = { ucid: owner, member: { member_type: "VIP", total_capacity: 100, use_capacity: 10 } };
  await run("Loon", webRequest("__uid=ua; __pus=a1"), { store, http: cloud(state) });
  await run("Loon", signRequest("akps1"), { store, http: cloud(state) });
  state.member = { member_type: "VIP", total_capacity: 100, use_capacity: 90 };
  elapse(store, 3600001);
  await run("Loon", webRequest("__uid=ua; __pus=a1; __puus=new"), { store, http: cloud(state) });
  assert.deepEqual(cloudList(decrypt(state.posted)).map(item => item.used_capacity), [90, 90]);
});

test("a remark saved on the app row can be changed from the web row", async () => {
  const store = configStore();
  const state = { ucid: owner };
  await run("Loon", webRequest("__uid=ua; __pus=a1"), { store, http: cloud(state) });
  await run("Loon", signRequest("akps1"), { store, http: cloud(state) });
  const appId = () => Object.keys(accountsOf(store)).find(key => key.startsWith("app:"));
  await submit("Loon", store, state, { action: "remark", account: appId(), remark: "A" });
  await submit("Loon", store, state, { action: "remark", account: webId(store), remark: "B" });
  assert.deepEqual(cloudList(decrypt(state.posted)).map(item => item.remark), ["B", "B"]);
  await submit("Loon", store, state, { action: "remark", account: webId(store), remark: "" });
  assert.deepEqual(cloudList(decrypt(state.posted)).map(item => item.remark), ["", ""]);
});

test("saving an unchanged remark box does not wipe a remark from another device", async () => {
  const state = { ucid: owner };
  const store = configStore();
  await run("Loon", webRequest("__uid=ua; __pus=a1"), { store, http: cloud(state) });
  state.encrypted = encrypted({ local_storage_data: { "pan.quark.cn": { quark_accounts: JSON.stringify({ version: 1, accounts: [{
    type: "web", account_id: "1001", cookie: "__uid=ua; __pus=a1", updated_at: "2026-01-01T00:00:00.000Z", remark: "主号", remark_at: "2026-01-01T00:00:00.000Z"
  }] }) } } });
  const saved = await submit("Loon", store, state, { action: "remark", account: webId(store), remark: "" });
  assert.match(saved.result.response.body, /备注没有变化/);
  assert.equal(saved.calls.length, 0);
});

const cloudWith = accounts => encrypted({ local_storage_data: { "pan.quark.cn": { quark_accounts: JSON.stringify({ version: 1, accounts }) } } });
const cloudApp = (kps, extra) => ({ type: "app", cookie: `kps=${kps}; sign=s; vcode=1;`, login_account: "188****1111", updated_at: "2026-01-01T00:00:00.000Z", ...extra });

test("deleting an account keeps another account id that shares its masked login", async () => {
  const store = configStore();
  const state = { ucid: owner };
  await run("Loon", signRequest("akps1"), { store, http: cloud(state) });
  await readHistory("Loon", store, state, "akps1", [loginItem("188****1111")]);
  const local = appList(decrypt(state.posted));
  state.encrypted = cloudWith([...local, cloudApp("bkps1", { account_id: "1002" })]);
  await submit("Loon", store, state, { action: "delete", account: Object.keys(accountsOf(store))[0] });
  assert.deepEqual(appList(decrypt(state.posted)).map(item => item.account_id), ["1002"]);
});

test("a login shared by two account ids does not absorb a credential without one", async () => {
  const state = {};
  const store = configStore();
  state.encrypted = cloudWith([cloudApp("akps1", { account_id: "1001" }), cloudApp("bkps1", { account_id: "1002" })]);
  await readHistory("Loon", store, state, "bkps2", [loginItem("188****1111")]);
  await run("Loon", signRequest("bkps2"), { store, http: cloud(state) });
  assert.deepEqual(appList(decrypt(state.posted)).map(item => item.cookie).sort(),
    ["kps=akps1; sign=s; vcode=1;", "kps=bkps1; sign=s; vcode=1;", "kps=bkps2; sign=s; vcode=1;"]);
});

test("a remark from another device shows up here and can be cleared", async () => {
  const state = { ucid: owner };
  state.encrypted = cloudWith([{ type: "web", account_id: "1001", cookie: "__uid=ua; __pus=a0", updated_at: "2026-01-01T00:00:00.000Z", remark: "主号", remark_at: "2026-01-01T00:00:00.000Z" }]);
  const store = configStore();
  await run("Loon", webRequest("__uid=ua; __pus=a1"), { store, http: cloud(state) });
  const page = await run("Loon", { method: "GET", url: pageUrl }, { store });
  assert.ok(page.result.response.body.includes('value="主号"'));
  await submit("Loon", store, state, { action: "remark", account: webId(store), remark: "" });
  assert.equal(cloudList(decrypt(state.posted))[0].remark, "");
});

test("a login history sent with an earlier kps does not announce the upload again", async () => {
  const store = configStore();
  const state = {};
  for (const kps of ["akps1", "akps2"]) {
    await readHistory("Loon", store, state, kps, [loginItem("188****1111")]);
    await run("Loon", signRequest(kps), { store, http: cloud(state) });
  }
  const argument = { always: true };
  const old = await run("Loon", historyRequest("akps1"), { store, argument, http: cloud(state), response: history([loginItem("188****1111")]) });
  assert.equal(uploads(old.calls).length, 1);
  assert.equal(old.notes.length, 0);
});

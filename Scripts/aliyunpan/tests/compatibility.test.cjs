"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { collectTargets, parseArgs, selectTargets } = require("../../jsdelivr-purge/purge.cjs");
const api = require("../aliyunpan.js");

const root = path.resolve(__dirname, "../../..");
const code = fs.readFileSync(path.join(__dirname, "../aliyunpan.js"), "utf8");
const platforms = ["QuantumultX", "Loon", "Shadowrocket", "Surge"];
const scriptUrl = "https://cdn.jsdelivr.net/gh/fansys/scripts@main/Scripts/aliyunpan/aliyunpan.js";
const refreshToken = "refresh-token-value-0001";
const accessToken = "access-token-should-not-leak-0001";
const password = "pw-唯一-9f3a";
const uuid = "abcdef123456";
const host = "https://cookie.example.com/cc";

function bytes(hex) {
  return Uint8Array.from(hex.match(/../g).map(item => parseInt(item, 16)));
}

function keyText(id, secret) {
  return crypto.createHash("md5").update(`${id}-${secret}`).digest("hex").slice(0, 16);
}

function derive(secret, salt) {
  let derived = Buffer.alloc(0);
  let block = Buffer.alloc(0);
  const passwordBytes = Buffer.from(secret);
  while (derived.length < 48) {
    block = crypto.createHash("md5").update(Buffer.concat([block, passwordBytes, salt])).digest();
    derived = Buffer.concat([derived, block]);
  }
  return { key: derived.subarray(0, 32), iv: derived.subarray(32, 48) };
}

function nodeLegacyEncrypt(plain, id, secret, salt) {
  const derived = derive(keyText(id, secret), salt);
  const cipher = crypto.createCipheriv("aes-256-cbc", derived.key, derived.iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return Buffer.concat([Buffer.from("Salted__"), salt, encrypted]).toString("base64");
}

function nodeLegacyDecrypt(encrypted, id, secret) {
  const raw = Buffer.from(encrypted, "base64");
  const derived = derive(keyText(id, secret), raw.subarray(8, 16));
  const decipher = crypto.createDecipheriv("aes-256-cbc", derived.key, derived.iv);
  return Buffer.concat([decipher.update(raw.subarray(16)), decipher.final()]).toString("utf8");
}

function nodeFixedDecrypt(encrypted, id, secret) {
  const decipher = crypto.createDecipheriv("aes-128-cbc", Buffer.from(keyText(id, secret)), Buffer.alloc(16));
  return Buffer.concat([decipher.update(Buffer.from(encrypted, "base64")), decipher.final()]).toString("utf8");
}

function tokenBody(extra = {}) {
  return JSON.stringify({
    access_token: accessToken,
    refresh_token: refreshToken,
    user_id: "10001",
    nick_name: "小明",
    user_name: "ming",
    default_drive_id: "drive10001",
    ...extra
  });
}

function form(data) {
  return Object.entries(data).map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join("&");
}

function storedAccounts(store) {
  return JSON.parse(store["aliyunpan.cookiecloud.accounts"]).accounts;
}

async function run(platform, request, options = {}) {
  const store = options.store || {};
  const notes = [];
  const calls = [];
  let result;
  const timers = [];
  const http = options.http || ((opts, callback) => callback(new Error(`unexpected ${opts.url}`)));
  const context = {
    $request: request,
    $response: options.response,
    $argument: options.argument,
    $done(value) { result = JSON.parse(JSON.stringify(value)); },
    setTimeout(handler, delay) { timers.push(delay); return timers.length; },
    clearTimeout() {},
    $persistentStore: {
      read(key) { return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null; },
      write(value, key) { store[key] = String(value); return true; }
    }
  };
  if (platform === "QuantumultX") {
    context.$notify = (title, subtitle, message) => notes.push(String(message));
    context.$prefs = {
      valueForKey(key) { return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : undefined; },
      setValueForKey(value, key) { store[key] = String(value); return true; }
    };
    context.$persistentStore = { read() { throw new Error("QX 不应使用 $persistentStore"); }, write() { throw new Error("QX 不应使用 $persistentStore"); } };
    context.$task = {
      fetch(opts) {
        calls.push({ method: opts.method, url: opts.url, body: opts.body });
        return new Promise((resolve, reject) => http(opts, (error, response) => error ? reject(error) : resolve(response)));
      }
    };
  } else {
    context.$notification = { post(title, subtitle, message) { notes.push(String(message)); } };
    context.$httpClient = {
      get(opts, callback) { send("GET", opts, callback); },
      post(opts, callback) { send("POST", opts, callback); }
    };
  }
  function send(method, opts, callback) {
    calls.push({ method, url: opts.url, body: opts.body });
    http({ ...opts, method }, (error, response) => callback(error, response, response && response.body));
  }
  vm.runInNewContext(code, context, { timeout: 3000 });
  for (let i = 0; i < 12; i++) await Promise.resolve();
  return { result, store, notes, calls, timers };
}

function cloud(state) {
  return (opts, callback) => {
    if (opts.url === `${host}/get/${uuid}`) {
      if (state.status) return callback(null, { status: state.status, statusCode: state.status, body: state.body == null ? "" : state.body });
      if (state.missing) return callback(null, { status: 404, statusCode: 404, body: "Not Found" });
      return callback(null, { status: 200, statusCode: 200, body: JSON.stringify({ encrypted: state.encrypted, crypto_type: state.cryptoType || "legacy" }) });
    }
    if (opts.url === `${host}/update`) {
      state.posted = opts.body;
      if (state.plainDone) return callback(null, { status: 200, statusCode: 200, body: "done" });
      const action = state.reject ? "error" : "done";
      return callback(state.failure || null, { status: state.postStatus || 200, statusCode: state.postStatus || 200, body: JSON.stringify({ action }) });
    }
    callback(new Error(`unexpected ${opts.url}`));
  };
}

test("MD5 and AES match the standard vectors", () => {
  assert.equal(api.md5Hex(""), "d41d8cd98f00b204e9800998ecf8427e");
  assert.equal(api.md5Hex("abc"), "900150983cd24fb0d6963f7d28e17f72");
  for (const value of ["a".repeat(64), "密码"]) {
    assert.equal(api.md5Hex(value), crypto.createHash("md5").update(value).digest("hex"));
  }
  assert.equal(Buffer.from(api.aesEncryptBlock(bytes("000102030405060708090a0b0c0d0e0f"), bytes("00112233445566778899aabbccddeeff"))).toString("hex"), "69c4e0d86a7b0430d8cdb78070b4c55a");
  assert.equal(Buffer.from(api.aesEncryptBlock(bytes("000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f"), bytes("00112233445566778899aabbccddeeff"))).toString("hex"), "8ea2b7ca516745bfeafc49904b496089");
});

test("CookieCloud legacy and fixed encryption match Node's OpenSSL implementation", () => {
  const plain = JSON.stringify({ cookie_data: { ".example.com": [{ name: "a", value: "密码" }] }, update_time: "2026-12-30T07:04:00.000Z" });
  const legacy = api.encryptCookieCloud(plain, uuid, password, "legacy", Buffer.from("01234567"));
  assert.equal(nodeLegacyDecrypt(legacy, uuid, password), plain);
  assert.equal(api.decryptCookieCloud(nodeLegacyEncrypt(plain, uuid, password, Buffer.from("89abcdef")), uuid, password, "legacy"), plain);
  const fixed = api.encryptCookieCloud(plain, uuid, password, "aes-128-cbc-fixed");
  assert.equal(nodeFixedDecrypt(fixed, uuid, password), plain);
  assert.equal(fixed.includes("U2FsdGVk"), false);
});

test("token extraction accepts the login payload and rejects unrelated bodies", () => {
  const extracted = api.extractToken(tokenBody());
  assert.equal(extracted.refreshToken, refreshToken);
  assert.equal(extracted.userId, "10001");
  assert.equal(api.extractToken(JSON.stringify({ data: { refresh_token: refreshToken, userId: "10002" } })).userId, "10002");
  assert.equal(api.extractToken(JSON.stringify({ refresh_token: "short", access_token: accessToken })), null);
  assert.equal(api.extractToken("not-json"), null);
  assert.equal(api.extractToken(JSON.stringify({ access_token: accessToken })), null);
});

test("payload merge keeps foreign cookies and replaces only managed names", () => {
  const payload = api.buildPayload({
    cookie_data: {
      ".aliyundrive.com": [{ name: "SESSIONID", value: "keep-me" }, { name: "refresh_token", value: "old-token-value" }],
      "example.com": [{ name: "other", value: "stay" }]
    },
    local_storage_data: { "www.aliyundrive.com": { theme: "dark" } },
    note: "preserve"
  }, {
    "10001": { userId: "10001", nickName: "小明", userName: "ming", driveId: "drive10001", refreshToken, updatedAt: "2026-12-30T07:04:00.000Z", synced: false },
    "10002": { userId: "10002", nickName: "小红", userName: "hong", driveId: "drive10002", refreshToken: "refresh-token-value-0002", updatedAt: "2026-12-30T07:05:00.000Z", synced: false }
  });
  assert.equal(payload.note, "preserve");
  assert.deepEqual(payload.cookie_data["example.com"], [{ name: "other", value: "stay" }]);
  const names = payload.cookie_data[".aliyundrive.com"].map(item => item.name);
  assert.deepEqual(names, ["SESSIONID", "refresh_token", "aliyundrive_refresh_token", "aliyunpan_accounts", "refresh_token__10002", "refresh_token__10001"]);
  assert.equal(payload.cookie_data[".aliyundrive.com"].find(item => item.name === "refresh_token").value, "refresh-token-value-0002");
  assert.equal(payload.cookie_data[".aliyundrive.com"].find(item => item.name === "SESSIONID").value, "keep-me");
  const accounts = JSON.parse(payload.cookie_data[".alipan.com"].find(item => item.name === "aliyunpan_accounts").value);
  assert.equal(accounts.version, 1);
  assert.equal(accounts.accounts.length, 2);
  assert.equal(JSON.parse(payload.local_storage_data["www.aliyundrive.com"].aliyunpan_accounts).accounts.length, 2);
  assert.equal(payload.local_storage_data["www.aliyundrive.com"].theme, "dark");
  assert.equal(JSON.stringify(payload).includes(accessToken), false);
});

test("CookieCloud host validation rejects Aliyun and non-HTTP destinations", () => {
  assert.equal(api.normalizeHost(host), host);
  assert.equal(api.normalizeHost("http://127.0.0.1:8088/"), "http://127.0.0.1:8088");
  assert.equal(api.normalizeHost("http://[::1]:8088"), "http://[::1]:8088");
  for (const input of ["https://auth.aliyundrive.com", "https://evil.alipan.com/cc", "https://user:secret@cookie.example.com", "javascript:alert(1)", "https://cookie.example.com/a/../b"]) {
    assert.equal(api.normalizeHost(input), null);
  }
  assert.equal(api.normalizeConfig({ host, uuid: "short", password }).error.includes("UUID"), true);
});

test("subscriptions share the main script and the same matchers", () => {
  const files = {
    QuantumultX: fs.readFileSync(path.join(root, "QuantumultX/aliyunpan.conf"), "utf8"),
    Loon: fs.readFileSync(path.join(root, "Loon/aliyunpan.plugin"), "utf8"),
    Shadowrocket: fs.readFileSync(path.join(root, "Shadowrocket/aliyunpan.sgmodule"), "utf8"),
    Surge: fs.readFileSync(path.join(root, "Surge/aliyunpan.sgmodule"), "utf8")
  };
  const patterns = {
    QuantumultX: files.QuantumultX.split("\n").filter(line => line.startsWith("^")).map(line => line.split(" url ")[0]),
    Loon: loonPatterns(files.Loon),
    Shadowrocket: [...files.Shadowrocket.matchAll(/pattern=([^,]+), script-path=/g)].map(match => match[1]),
    Surge: [...files.Surge.matchAll(/pattern=([^,]+), script-path=/g)].map(match => match[1])
  };
  for (const platform of platforms) {
    assert.equal(files[platform].includes(scriptUrl), true);
    assert.equal(files[platform].includes("@main/"), true);
    assert.equal(/@[0-9a-f]{7,}/i.test(files[platform]), false);
    assert.equal(files[platform].includes("!= "), false);
    assert.ok(patterns[platform].includes(api.CONFIG_PATTERN));
    assert.ok(patterns[platform].includes(api.TOKEN_PATTERN));
    for (const pattern of patterns[platform]) assert.equal(new RegExp(pattern).test("https://evil.example/auth.aliyundrive.com/v2/account/token"), false);
  }
  assert.match(files.Loon, /^#!date=2026-12-30 18:16$/m);
  assert.match(files.Loon, /^\[Argument\]$/m);
  for (const name of ["host", "uuid", "password"]) {
    assert.ok(files.Loon.split("\n").some(line => line.startsWith(name + ' = input, "", tag = ')));
  }
  const loonCalls = files.Loon.split("\n").filter(line => line.includes("script("));
  assert.equal(loonCalls.length, 3);
  assert.equal(loonCalls.filter(line => line.includes('== "POST"')).length, 1);
  assert.equal(loonCalls.filter(line => line.includes('== "GET"')).length, 1);
  assert.equal(loonCalls.filter(line => line.startsWith("request") && !line.includes("${request.method}")).length, 0);
  for (const line of loonCalls) assert.match(line, /script\("[^"]+", \{\$\{host\}, \$\{uuid\}, \$\{password\}\}\)/);
  assert.equal(files.Loon.includes("#!system"), false);
  assert.match(files.Shadowrocket, /^#!system=ios$/m);
  assert.equal(files.Surge.includes("#!system"), false);
  assert.match(files.Surge, /%APPEND%/);
  assert.match(files.QuantumultX, / url script-analyze-echo-response /);
  assert.equal(/ url script-echo-response /.test(files.QuantumultX), false);
  for (const platform of ["Shadowrocket", "Surge"]) assert.equal((files[platform].match(/timeout=30/g) || []).length, 2);
  assert.equal((files.Loon.match(/timeout=30/g) || []).length, 3);
  assert.match(files.QuantumultX, /更新于 2026-12-30 18:16/);
  assert.match(files.Shadowrocket, /更新于 2026-12-30 18:16/);
  assert.match(files.Surge, /更新于 2026-12-30 18:16/);
  const icon = fs.readFileSync(path.join(__dirname, "../icon.png"));
  assert.equal(icon.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.equal(icon.readUInt32BE(16), 512);
  assert.equal(icon.readUInt32BE(20), 512);
  assert.ok(icon.length > 2048);
  const selected = selectTargets(collectTargets(root), parseArgs(["--plugin", "aliyunpan"]));
  assert.equal(selected.length, 6);
});

test("token URLs are captured only for the Aliyun token endpoints", () => {
  const token = new RegExp(api.TOKEN_PATTERN);
  const config = new RegExp(api.CONFIG_PATTERN);
  for (const url of [
    "https://auth.aliyundrive.com/v2/account/token",
    "https://auth.alipan.com/v2/account/token/",
    "https://api.aliyundrive.com/token/refresh?from=app",
    "https://api.alipan.com/adrive/v2/oauth/token",
    "https://auth.aliyundrive.com:443/v2/account/token",
    "https://api.aliyundrive.com/token/get",
    "https://api.alipan.com/v2/token/get"
  ]) assert.equal(token.test(url), true, url);
  for (const url of [
    "http://auth.aliyundrive.com/v2/account/token",
    "https://www.aliyundrive.com/v2/account/token",
    "https://auth.aliyundrive.com/v2/account/token/extra",
    "https://evil.example/auth.aliyundrive.com/v2/account/token",
    "https://auth.aliyundrive.com.evil.example/v2/account/token"
  ]) assert.equal(token.test(url), false, url);
  assert.equal(config.test("https://auth.alipan.com/aliyunpan-cookiecloud?from=safari"), true);
  assert.equal(config.test("https://www.aliyundrive.com/aliyunpan-cookiecloud"), false);
});

for (const platform of platforms) {
  test(`${platform} uploads a new account without leaking the access token`, async () => {
    const state = { missing: true, uuid };
    const outcome = await run(platform, { url: "https://auth.aliyundrive.com/v2/account/token", method: "POST" }, {
      response: { body: tokenBody() },
      store: { "aliyunpan.cookiecloud.config": JSON.stringify({ host, uuid, password }) },
      http: cloud(state)
    });
    assert.deepEqual(outcome.result, {});
    assert.equal(outcome.calls.map(call => call.method).join(","), "GET,POST");
    const posted = JSON.parse(state.posted);
    assert.equal(posted.uuid, uuid);
    assert.equal(posted.crypto_type, "legacy");
    const plain = JSON.parse(nodeLegacyDecrypt(posted.encrypted, uuid, password));
    assert.equal(plain.cookie_data[".aliyundrive.com"].find(item => item.name === "aliyunpan_accounts").value.includes(refreshToken), true);
    assert.equal(JSON.stringify(plain).includes(accessToken), false);
    assert.equal(outcome.notes.some(note => note.includes(refreshToken) || note.includes(accessToken) || note.includes(password)), false);
    assert.equal(outcome.notes.some(note => note.includes("小明")), true);
    assert.equal(storedAccounts(outcome.store)["10001"].synced, true);
    const repeat = await run(platform, { url: "https://API.alipan.com/token/refresh", method: "POST" }, {
      response: { body: tokenBody() }, store: outcome.store, http: cloud(state)
    });
    assert.equal(repeat.calls.length, 0);
    assert.deepEqual(repeat.result, {});
  });
}

test("existing fixed-IV data is preserved and a decrypt failure does not upload", async () => {
  const existing = api.encryptCookieCloud(JSON.stringify({
    cookie_data: { "example.com": [{ name: "other", value: "stay" }] }, local_storage_data: {}, update_time: "2026-01-01T00:00:00.000Z"
  }), uuid, password, "aes-128-cbc-fixed");
  const state = { encrypted: existing, cryptoType: "aes-128-cbc-fixed" };
  const outcome = await run("Surge", { url: "https://api.aliyundrive.com/token/refresh" }, {
    response: { body: tokenBody() },
    store: { "aliyunpan.cookiecloud.config": JSON.stringify({ host, uuid, password }) },
    http: cloud(state)
  });
  const posted = JSON.parse(state.posted);
  assert.equal(posted.crypto_type, "aes-128-cbc-fixed");
  const plain = JSON.parse(nodeFixedDecrypt(posted.encrypted, uuid, password));
  assert.equal(plain.cookie_data["example.com"][0].value, "stay");
  assert.equal(plain.cookie_data[".alipan.com"].some(item => item.name === "refresh_token__10001"), true);

  const blocked = { encrypted: "not-valid-ciphertext", cryptoType: "legacy" };
  const failed = await run("Loon", { url: "https://auth.alipan.com/v2/oauth/token" }, {
    response: { body: tokenBody({ refresh_token: "refresh-token-value-0002", user_id: "10002", nick_name: "小红" }) },
    store: outcome.store,
    http: cloud(blocked)
  });
  assert.equal(blocked.posted, undefined);
  assert.equal(failed.calls.length, 1);
  assert.equal(storedAccounts(failed.store)["10002"].synced, false);
  assert.equal(failed.notes.join("").includes("未覆盖"), true);
  assert.equal(failed.notes.join("").includes("refresh-token-value-0002"), false);
});

test("a missing user id updates the only saved account", async () => {
  const store = { "aliyunpan.cookiecloud.config": JSON.stringify({ host, uuid, password }) };
  const state = { missing: true };
  await run("Shadowrocket", { url: "https://auth.aliyundrive.com/v2/account/token" }, {
    response: { body: tokenBody() }, store, http: cloud(state)
  });
  const rotated = "refresh-token-value-0003";
  const second = { missing: true };
  const outcome = await run("Shadowrocket", { url: "https://api.alipan.com/token/refresh" }, {
    response: { body: JSON.stringify({ refresh_token: rotated, access_token: accessToken }) },
    store, http: cloud(second)
  });
  const accounts = storedAccounts(outcome.store);
  assert.deepEqual(Object.keys(accounts), ["10001"]);
  assert.equal(accounts["10001"].refreshToken, rotated);
  assert.equal(accounts["10001"].nickName, "小明");
});

test("configuration page rejects cross-site posts and masks secrets", async () => {
  const first = await run("QuantumultX", { url: "https://auth.aliyundrive.com/aliyunpan-cookiecloud", method: "GET" });
  assert.match(first.result.status, /^HTTP\/1\.1 200/);
  assert.equal(first.result.body.includes(password), false);
  const csrf = first.result.body.match(/name="csrf" value="([a-f0-9]{32})"/)[1];
  const tampered = await run("QuantumultX", {
    url: "https://auth.aliyundrive.com/aliyunpan-cookiecloud?host=https://evil.example&uuid=zzzzzzzz&password=stolen-password",
    method: "GET"
  }, { store: first.store });
  assert.equal(tampered.store["aliyunpan.cookiecloud.config"], undefined);

  const rejected = await run("Surge", {
    url: "https://auth.alipan.com/aliyunpan-cookiecloud", method: "POST", body: form({ action: "save", host, uuid, password })
  });
  assert.equal(rejected.result.response.status, 200);
  assert.match(rejected.result.response.body, /配置未保存/);
  assert.equal(rejected.store["aliyunpan.cookiecloud.config"], undefined);

  const saved = await run("Surge", {
    url: "https://auth.alipan.com/aliyunpan-cookiecloud", method: "POST",
    body: form({ action: "save", csrf, host: "https://evil.alipan.com", uuid, password })
  }, { store: first.store });
  assert.match(saved.result.response.body, /不能是阿里云盘域名/);
  const accepted = await run("Surge", {
    url: "https://auth.alipan.com/aliyunpan-cookiecloud", method: "POST",
    body: form({ action: "save", csrf, host, uuid, password })
  }, { store: saved.store });
  assert.equal(JSON.parse(accepted.store["aliyunpan.cookiecloud.config"]).password, password);
  assert.equal(accepted.result.response.body.includes(password), false);
  const kept = await run("Surge", {
    url: "https://auth.alipan.com/aliyunpan-cookiecloud", method: "POST",
    body: form({ action: "save", csrf, host: "http://127.0.0.1:8088", uuid, password: "" })
  }, { store: accepted.store });
  assert.deepEqual(JSON.parse(kept.store["aliyunpan.cookiecloud.config"]), { host: "http://127.0.0.1:8088", uuid, password });
});

test("configuration escapes account labels and can delete an account", async () => {
  const store = {
    "aliyunpan.cookiecloud.config": JSON.stringify({ host, uuid, password }),
    "aliyunpan.cookiecloud.accounts": JSON.stringify({ accounts: { "10001": {
      userId: "10001", nickName: "<img src=x onerror=alert(1)>", userName: "ming", driveId: "drive10001",
      refreshToken, updatedAt: "2026-12-30T07:04:00.000Z", synced: true
    } } })
  };
  const page = await run("Loon", { url: "https://auth.aliyundrive.com/aliyunpan-cookiecloud", method: "GET" }, { store });
  assert.equal(page.result.response.body.includes("<img src=x"), false);
  assert.match(page.result.response.body, /&lt;img/);
  assert.match(page.result.response.body, /refr…0001/);
  const csrf = page.result.response.body.match(/name="csrf" value="([a-f0-9]{32})"/)[1];
  const state = { missing: true };
  const deleted = await run("Loon", {
    url: "https://auth.aliyundrive.com/aliyunpan-cookiecloud", method: "POST",
    body: form({ action: "delete", csrf, account: "10001" })
  }, { store, http: cloud(state) });
  assert.deepEqual(storedAccounts(deleted.store), {});
  const plain = JSON.parse(nodeLegacyDecrypt(JSON.parse(state.posted).encrypted, uuid, password));
  assert.equal(plain.cookie_data[".aliyundrive.com"].some(item => item.name === "refresh_token"), false);
});

test("Loon plugin arguments are an object and blank fields keep the saved secret", async () => {
  const state = { missing: true };
  const outcome = await run("Loon", { url: "https://auth.aliyundrive.com/v2/account/token" }, {
    argument: { host, uuid, password },
    response: { body: tokenBody() }, http: cloud(state)
  });
  assert.equal(JSON.parse(outcome.store["aliyunpan.cookiecloud.config"]).password, password);
  assert.equal(JSON.stringify(outcome.result).includes(password), false);
  const kept = await run("Loon", { url: "https://api.alipan.com/token/refresh" }, {
    argument: { host: "http://127.0.0.1:8088", uuid: "", password: "" },
    response: { body: tokenBody() }, store: outcome.store, http: cloud({ missing: true })
  });
  assert.deepEqual(JSON.parse(kept.store["aliyunpan.cookiecloud.config"]), { host: "http://127.0.0.1:8088", uuid, password });
  const untouched = await run("Loon", { url: "https://api.alipan.com/token/refresh" }, {
    argument: { host: "", uuid: "", password: "" },
    response: { body: tokenBody() }, store: kept.store, http: cloud({ missing: true })
  });
  assert.deepEqual(JSON.parse(untouched.store["aliyunpan.cookiecloud.config"]), { host: "http://127.0.0.1:8088", uuid, password });
  const quoted = await run("Loon", { url: "https://api.alipan.com/token/refresh" }, {
    argument: { host: '""', uuid: '""', password: '""' },
    response: { body: tokenBody() }, store: untouched.store, http: cloud({ missing: true })
  });
  assert.deepEqual(JSON.parse(quoted.store["aliyunpan.cookiecloud.config"]), { host: "http://127.0.0.1:8088", uuid, password });
  assert.equal(quoted.store["aliyunpan.cookiecloud.status"], untouched.store["aliyunpan.cookiecloud.status"]);
});

test("a local argument configures CookieCloud without putting the secret in the response", async () => {
  const state = { missing: true };
  const outcome = await run("Surge", { url: "https://auth.aliyundrive.com/v2/account/token" }, {
    argument: `host=${encodeURIComponent(host)}&uuid=${uuid}&password=${encodeURIComponent(password)}`,
    response: { body: tokenBody() }, http: cloud(state)
  });
  assert.equal(JSON.parse(outcome.store["aliyunpan.cookiecloud.config"]).password, password);
  assert.equal(outcome.calls.at(-1).method, "POST");
  assert.equal(JSON.stringify(outcome.result).includes(password), false);
});

test("CookieCloud read failures stay distinct and an older done response is accepted", async () => {
  const config = { "aliyunpan.cookiecloud.config": JSON.stringify({ host, uuid, password }) };
  const failed = { status: 500, body: "unavailable" };
  const outcome = await run("Surge", { url: "https://auth.aliyundrive.com/v2/account/token" }, {
    response: { body: tokenBody() }, store: { ...config }, http: cloud(failed)
  });
  assert.equal(failed.posted, undefined);
  assert.match(outcome.notes.join(""), /HTTP 500/);
  assert.equal(outcome.notes.join("").includes("无法解密"), false);
  assert.equal(storedAccounts(outcome.store)["10001"].synced, false);
  const empty = { status: 200, body: "error" };
  const created = await run("QuantumultX", { url: "https://auth.aliyundrive.com/v2/account/token" }, {
    response: { body: tokenBody({ refresh_token: "refresh-token-value-0008" }) }, store: { ...config }, http: cloud(empty)
  });
  assert.equal(JSON.parse(created.store["aliyunpan.cookiecloud.accounts"]).accounts["10001"].synced, true);
  const legacy = { missing: true, plainDone: true };
  const accepted = await run("Loon", { url: "https://api.alipan.com/token/refresh" }, {
    response: { body: tokenBody({ refresh_token: "refresh-token-value-0009" }) }, store: { ...config }, http: cloud(legacy)
  });
  assert.equal(storedAccounts(accepted.store)["10001"].synced, true);
  const rejected = { missing: true, postStatus: 500 };
  const blocked = await run("Shadowrocket", { url: "https://api.aliyundrive.com/token/refresh" }, {
    response: { body: tokenBody({ refresh_token: "refresh-token-value-0010" }) }, store: { ...config }, http: cloud(rejected)
  });
  assert.equal(storedAccounts(blocked.store)["10001"].synced, false);
  assert.match(blocked.notes.join(""), /HTTP 500/);
});

test("unmatched responses pass through unchanged", async () => {
  const outcome = await run("QuantumultX", { url: "https://auth.aliyundrive.com/v2/user/get", method: "GET" }, {
    response: { body: tokenBody() }
  });
  assert.deepEqual(outcome.result, {});
  assert.equal(outcome.store["aliyunpan.cookiecloud.accounts"], undefined);
  assert.equal(outcome.calls.length, 0);
});

const CONFIG_URL = "https://auth.aliyundrive.com/aliyunpan-cookiecloud";

function configStore() {
  return { "aliyunpan.cookiecloud.config": JSON.stringify({ host, uuid, password }) };
}

function account(id, token, updatedAt, extra = {}) {
  return { userId: id, nickName: "账号" + id, userName: "", driveId: "", refreshToken: token, updatedAt, synced: true, ...extra };
}

function withAccounts(accounts) {
  return { ...configStore(), "aliyunpan.cookiecloud.accounts": JSON.stringify({ accounts }) };
}

// 可读可写的假云端：上传的密文会成为下一次读取的内容。
function sharedCloud(initial) {
  const state = { missing: !initial };
  if (initial) state.encrypted = api.encryptCookieCloud(JSON.stringify(initial), uuid, password, "legacy");
  const serve = cloud(state);
  state.http = (opts, callback) => serve(opts, (error, response) => {
    if (opts.url.endsWith("/update") && !error && JSON.parse(response.body).action === "done") {
      state.encrypted = JSON.parse(opts.body).encrypted;
      state.missing = false;
    }
    callback(error, response);
  });
  state.plain = () => JSON.parse(nodeLegacyDecrypt(state.encrypted, uuid, password));
  state.ids = () => {
    const found = state.plain().cookie_data[".aliyundrive.com"].find(item => item.name === "aliyunpan_accounts");
    return found ? JSON.parse(found.value).accounts.map(item => item.user_id).sort() : [];
  };
  return state;
}

function capture(store, server, extra = {}) {
  return run("Surge", { url: "https://auth.aliyundrive.com/v2/account/token" }, {
    response: { body: tokenBody(extra) }, store, http: server.http
  });
}

async function postForm(store, server, data, platform = "Surge") {
  const page = await run(platform, { url: CONFIG_URL, method: "GET" }, { store });
  const csrf = (page.result.body || page.result.response.body).match(/name="csrf" value="([a-f0-9]{32})"/)[1];
  return run(platform, { url: CONFIG_URL, method: "POST", body: form({ csrf, ...data }) }, { store, http: server.http });
}

test("cookies with managed names on other sites are left alone", () => {
  const foreign = [{ name: "refresh_token", value: "other-site" }, { name: "aliyunpan_accounts", value: "x" }, { name: "refresh_token__1", value: "y" }];
  const payload = api.buildPayload({ cookie_data: { "example.com": foreign, ".example.org": foreign } },
    { "10001": account("10001", refreshToken, "2026-12-30T07:00:00.000Z") });
  assert.deepEqual(payload.cookie_data["example.com"], foreign);
  assert.deepEqual(payload.cookie_data[".example.org"], foreign);
});

test("accounts uploaded by another device survive, and the newer token wins", async () => {
  const server = sharedCloud();
  await capture(configStore(), server);
  const deviceB = configStore();
  await capture(deviceB, server, { user_id: "10002", refresh_token: "refresh-token-value-0002" });
  assert.deepEqual(server.ids(), ["10001", "10002"]);

  const rotated = "refresh-token-value-0003";
  await capture(configStore(), server, { refresh_token: rotated, nick_name: "" });
  const stale = withAccounts({ "10001": account("10001", refreshToken, "2020-01-01T00:00:00.000Z") });
  await postForm(stale, server, { action: "sync" });
  const list = JSON.parse(server.plain().local_storage_data["www.alipan.com"].aliyunpan_accounts).accounts;
  assert.equal(list.length, 2);
  assert.equal(list.find(item => item.user_id === "10001").refresh_token, rotated);
});

test("manual upload from a device with no accounts does not touch the cloud", async () => {
  const server = sharedCloud();
  await capture(configStore(), server);
  const before = server.encrypted;
  const outcome = await postForm(configStore(), server, { action: "sync" });
  assert.match(outcome.result.response.body, /本机没有账号，未上传/);
  assert.equal(outcome.calls.length, 0);
  assert.equal(server.encrypted, before);
});

test("a deletion survives a failed upload and is applied by the next one", async () => {
  const server = sharedCloud();
  const store = configStore();
  await capture(store, server);
  await capture(store, server, { user_id: "10002", refresh_token: "refresh-token-value-0002" });
  server.status = 500;
  await postForm(store, server, { action: "delete", account: "10001" });
  assert.deepEqual(server.ids(), ["10001", "10002"]);
  assert.ok(JSON.parse(store["aliyunpan.cookiecloud.accounts"]).removed["10001"]);
  delete server.status;
  await postForm(store, server, { action: "sync" });
  assert.deepEqual(server.ids(), ["10002"]);
  assert.deepEqual(JSON.parse(store["aliyunpan.cookiecloud.accounts"]).removed, {});
});

test("deleting the only account clears it from the cloud, and logging in again restores it", async () => {
  const server = sharedCloud();
  const store = configStore();
  await capture(store, server);
  await postForm(store, server, { action: "delete", account: "10001" });
  assert.deepEqual(server.ids(), []);
  await capture(store, server);
  assert.deepEqual(server.ids(), ["10001"]);
});

test("a token captured while an upload is in flight is not overwritten or marked as uploaded", async () => {
  const accounts = { "10001": account("10001", refreshToken, "2026-12-30T07:00:00.000Z") };
  for (const action of ["sync", "auto"]) {
    const store = withAccounts(accounts);
    const server = sharedCloud();
    const serve = server.http;
    server.http = (opts, callback) => {
      if (opts.url.endsWith("/update")) {
        const current = JSON.parse(store["aliyunpan.cookiecloud.accounts"]);
        current.accounts["10009"] = account("10009", "refresh-token-value-0009", "2026-12-30T08:00:00.000Z", { synced: false });
        store["aliyunpan.cookiecloud.accounts"] = JSON.stringify(current);
      }
      serve(opts, callback);
    };
    if (action === "sync") await postForm(store, server, { action: "sync" });
    else await capture(store, server, { refresh_token: "refresh-token-value-0004" });
    assert.equal(storedAccounts(store)["10009"].synced, false, action);
    assert.equal(storedAccounts(store)["10001"].synced, true, action);
  }
});

for (const platform of platforms) {
  test(platform + " never forwards the config form when the script fails", async () => {
    const request = { url: CONFIG_URL, body: form({ action: "save", password }), get method() { throw new Error("boom"); } };
    const outcome = await run(platform, request);
    const response = platform === "QuantumultX" ? outcome.result : outcome.result.response;
    assert.match(response.body, /本次提交没有发送到阿里云盘/);
  });
}

test("each CookieCloud request times out well inside the script timeout", async () => {
  const outcome = await capture(configStore(), sharedCloud());
  assert.deepEqual(outcome.timers, [8000, 8000]);
});

test("CBC round trips every padding length against OpenSSL", () => {
  for (let length = 0; length <= 48; length++) {
    const plain = "a".repeat(length);
    assert.equal(nodeLegacyDecrypt(api.encryptCookieCloud(plain, uuid, password, "legacy"), uuid, password), plain);
    const fixed = api.encryptCookieCloud(plain, uuid, password, "aes-128-cbc-fixed");
    assert.equal(nodeFixedDecrypt(fixed, uuid, password), plain);
    assert.equal(api.decryptCookieCloud(fixed, uuid, password, "aes-128-cbc-fixed"), plain);
  }
});

test("string arguments keep plus and stray percent signs in the password", async () => {
  for (const [written, expected] of [["abc+def123", "abc+def123"], ["abc%zz123", "abc%zz123"], ["abc%26def%25", "abc&def%"]]) {
    const outcome = await run("Surge", { url: "https://auth.aliyundrive.com/v2/account/token" }, {
      argument: "host=" + encodeURIComponent(host) + "&uuid=" + uuid + "&password=" + written,
      response: { body: tokenBody() }, http: cloud({ missing: true })
    });
    assert.equal(JSON.parse(outcome.store["aliyunpan.cookiecloud.config"]).password, expected);
  }
});

test("naming a local unnamed account does not delete another device's unnamed account", async () => {
  const server = sharedCloud();
  const other = { refresh_token: "refresh-token-value-000b", user_id: "" };
  await capture(configStore(), server, other);
  const store = withAccounts({ default: account("", refreshToken, "2020-01-01T00:00:00.000Z", { synced: false }) });
  await capture(store, server);
  const list = JSON.parse(server.plain().local_storage_data["www.aliyundrive.com"].aliyunpan_accounts).accounts;
  assert.deepEqual(list.map(item => item.refresh_token).sort(), [refreshToken, other.refresh_token].sort());
});

function loonPatterns(content) {
  const patterns = [];
  const marker = "~= /";
  let from = 0;
  while (content.indexOf(marker, from) >= 0) {
    const start = content.indexOf(marker, from);
    let index = start + marker.length;
    let raw = "";
    while (index < content.length && content[index] !== "/") {
      if (content[index] === "\\") { raw += content.slice(index, index + 2); index += 2; continue; }
      raw += content[index++];
    }
    patterns.push(raw.replace(/\\\//g, "/"));
    from = index + 1;
  }
  return patterns;
}

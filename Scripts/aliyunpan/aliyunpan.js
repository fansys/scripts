/*
 * Last updated: 2026-12-30 18:16
 * Capture Aliyun Drive refresh tokens from the signed-in device and merge them
 * into the user's own CookieCloud. Quantumult X, Loon, Shadowrocket and Surge.
 */
"use strict";
(function () {
  var CONFIG_KEY = "aliyunpan.cookiecloud.config";
  var ACCOUNT_KEY = "aliyunpan.cookiecloud.accounts";
  var STATUS_KEY = "aliyunpan.cookiecloud.status";
  var CSRF_KEY = "aliyunpan.cookiecloud.csrf";
  var ACCOUNT_LIMIT = 20;
  var BODY_LIMIT = 1500000;
  // 单次请求上限；读和写两次合计须小于订阅里的脚本超时（30 秒）。
  var REQUEST_TIMEOUT = 8000;
  var DOMAINS = [".aliyundrive.com", ".alipan.com"];
  var STORAGE_DOMAINS = ["www.aliyundrive.com", "www.alipan.com"];
  var TOKEN_PATTERN = "^https://(?:auth|api)\\.(?:aliyundrive|alipan)\\.com(?::443)?/(?:adrive/)?(?:v[0-9.]+/)?(?:account/token|oauth/token|token/refresh|token/get)/?(?:\\?.*)?$";
  var CONFIG_PATTERN = "^https://auth\\.(?:aliyundrive|alipan)\\.com(?::443)?/aliyunpan-cookiecloud/?(?:\\?.*)?$";
  var TOKEN_RE = new RegExp(TOKEN_PATTERN);
  var CONFIG_RE = new RegExp(CONFIG_PATTERN);
  var SBOX = hexToBytes(
    "637c777bf26b6fc53001672bfed7ab76ca82c97dfa5947f0add4a2af9ca472c0" +
    "b7fd9326363ff7cc34a5e5f171d8311504c723c31896059a071280e2eb27b275" +
    "09832c1a1b6e5aa0523bd6b329e32f8453d100ed20fcb15b6acbbe394a4c58cf" +
    "d0efaafb434d338545f9027f503c9fa851a3408f929d38f5bcb6da2110fff3d2" +
    "cd0c13ec5f974417c4a77e3d645d197360814fdc222a908846eeb814de5e0bdb" +
    "e0323a0a4906245cc2d3ac629195e479e7c8376d8dd54ea96c56f4ea657aae08" +
    "ba78252e1ca6b4c6e8dd741f4bbd8b8a703eb5664803f60e613557b986c11d9e" +
    "e1f8981169d98e949b1e87e9ce5528df8ca1890dbfe6426841992d0fb054bb16"
  );
  var INV_SBOX = new Uint8Array(256);
  for (var sboxIndex = 0; sboxIndex < 256; sboxIndex++) INV_SBOX[SBOX[sboxIndex]] = sboxIndex;
  var RCON = [0x00, 0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1b, 0x36];
  var MD5_S = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
  ];
  var MD5_K = [
    0xd76aa478, 0xe8c7b756, 0x242070db, 0xc1bdceee, 0xf57c0faf, 0x4787c62a, 0xa8304613, 0xfd469501,
    0x698098d8, 0x8b44f7af, 0xffff5bb1, 0x895cd7be, 0x6b901122, 0xfd987193, 0xa679438e, 0x49b40821,
    0xf61e2562, 0xc040b340, 0x265e5a51, 0xe9b6c7aa, 0xd62f105d, 0x02441453, 0xd8a1e681, 0xe7d3fbc8,
    0x21e1cde6, 0xc33707d6, 0xf4d50d87, 0x455a14ed, 0xa9e3e905, 0xfcefa3f8, 0x676f02d9, 0x8d2a4c8a,
    0xfffa3942, 0x8771f681, 0x6d9d6122, 0xfde5380c, 0xa4beea44, 0x4bdecfa9, 0xf6bb4b60, 0xbebfbc70,
    0x289b7ec6, 0xeaa127fa, 0xd4ef3085, 0x04881d05, 0xd9d4d039, 0xe6db99e5, 0x1fa27cf8, 0xc4ac5665,
    0xf4292244, 0x432aff97, 0xab9423a7, 0xfc93a039, 0x655b59c3, 0x8f0ccc92, 0xffeff47d, 0x85845dd1,
    0x6fa87e4f, 0xfe2ce6e0, 0xa3014314, 0x4e0811a1, 0xf7537e82, 0xbd3af235, 0x2ad7d2bb, 0xeb86d391
  ];

  function hexToBytes(hex) {
    var out = new Uint8Array(hex.length / 2);
    for (var i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
    return out;
  }

  function bytesToHex(bytes) {
    var out = "";
    for (var i = 0; i < bytes.length; i++) out += (bytes[i] < 16 ? "0" : "") + bytes[i].toString(16);
    return out;
  }

  function utf8Encode(text) {
    var bytes = [];
    var value = String(text);
    for (var i = 0; i < value.length; i++) {
      var code = value.charCodeAt(i);
      if (code >= 0xd800 && code <= 0xdbff && i + 1 < value.length) {
        var next = value.charCodeAt(i + 1);
        if (next >= 0xdc00 && next <= 0xdfff) {
          code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
          i++;
        }
      }
      if (code < 0x80) bytes.push(code);
      else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
      else if (code < 0x10000) bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
      else bytes.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
    return Uint8Array.from(bytes);
  }

  function utf8Decode(bytes) {
    var out = "";
    for (var i = 0; i < bytes.length; i++) {
      var b0 = bytes[i];
      if (b0 < 0x80) out += String.fromCharCode(b0);
      else if ((b0 & 0xe0) === 0xc0 && i + 1 < bytes.length) {
        out += String.fromCharCode(((b0 & 0x1f) << 6) | (bytes[++i] & 0x3f));
      } else if ((b0 & 0xf0) === 0xe0 && i + 2 < bytes.length) {
        out += String.fromCharCode(((b0 & 0x0f) << 12) | ((bytes[++i] & 0x3f) << 6) | (bytes[++i] & 0x3f));
      } else if ((b0 & 0xf8) === 0xf0 && i + 3 < bytes.length) {
        var point = ((b0 & 0x07) << 18) | ((bytes[++i] & 0x3f) << 12) | ((bytes[++i] & 0x3f) << 6) | (bytes[++i] & 0x3f);
        point -= 0x10000;
        out += String.fromCharCode(0xd800 + (point >> 10), 0xdc00 + (point & 0x3ff));
      } else throw new Error("无效的 UTF-8");
    }
    return out;
  }

  function md5(bytes) {
    var total = bytes.length + 1;
    while (total % 64 !== 56) total++;
    total += 8;
    var padded = new Uint8Array(total);
    padded.set(bytes);
    padded[bytes.length] = 0x80;
    var view = new DataView(padded.buffer);
    var bits = bytes.length * 8;
    view.setUint32(total - 8, bits >>> 0, true);
    view.setUint32(total - 4, Math.floor(bits / 0x100000000), true);
    var a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    for (var offset = 0; offset < total; offset += 64) {
      var words = new Uint32Array(16);
      for (var word = 0; word < 16; word++) words[word] = view.getUint32(offset + word * 4, true);
      var a = a0, b = b0, c = c0, d = d0;
      for (var step = 0; step < 64; step++) {
        var mixed, index;
        if (step < 16) { mixed = (b & c) | (~b & d); index = step; }
        else if (step < 32) { mixed = (d & b) | (~d & c); index = (5 * step + 1) % 16; }
        else if (step < 48) { mixed = b ^ c ^ d; index = (3 * step + 5) % 16; }
        else { mixed = c ^ (b | ~d); index = (7 * step) % 16; }
        mixed = (mixed + a + MD5_K[step] + words[index]) >>> 0;
        a = d; d = c; c = b;
        b = (b + (((mixed << MD5_S[step]) | (mixed >>> (32 - MD5_S[step]))) >>> 0)) >>> 0;
      }
      a0 = (a0 + a) >>> 0; b0 = (b0 + b) >>> 0; c0 = (c0 + c) >>> 0; d0 = (d0 + d) >>> 0;
    }
    var out = new Uint8Array(16);
    var outView = new DataView(out.buffer);
    outView.setUint32(0, a0, true); outView.setUint32(4, b0, true);
    outView.setUint32(8, c0, true); outView.setUint32(12, d0, true);
    return out;
  }

  function md5Hex(text) { return bytesToHex(md5(utf8Encode(text))); }

  function gmul(a, b) {
    var product = 0;
    for (var i = 0; i < 8; i++) {
      if (b & 1) product ^= a;
      var high = a & 0x80;
      a = (a << 1) & 255;
      if (high) a ^= 0x1b;
      b >>= 1;
    }
    return product;
  }

  function subWord(word) {
    return ((SBOX[(word >>> 24) & 255] << 24) | (SBOX[(word >>> 16) & 255] << 16) |
      (SBOX[(word >>> 8) & 255] << 8) | SBOX[word & 255]) >>> 0;
  }

  function expandKey(key) {
    if (key.length !== 16 && key.length !== 32) throw new Error("无效的 AES 密钥长度");
    var nk = key.length / 4;
    var nr = nk + 6;
    var words = new Uint32Array(4 * (nr + 1));
    for (var i = 0; i < nk; i++) {
      words[i] = ((key[i * 4] << 24) | (key[i * 4 + 1] << 16) | (key[i * 4 + 2] << 8) | key[i * 4 + 3]) >>> 0;
    }
    for (var j = nk; j < words.length; j++) {
      var temp = words[j - 1];
      if (j % nk === 0) temp = (subWord(((temp << 8) | (temp >>> 24)) >>> 0) ^ (RCON[j / nk] << 24)) >>> 0;
      else if (nk > 6 && j % nk === 4) temp = subWord(temp);
      words[j] = (words[j - nk] ^ temp) >>> 0;
    }
    return { words: words, rounds: nr };
  }

  function mulTable(factor) {
    var table = new Uint8Array(256);
    for (var i = 0; i < 256; i++) table[i] = gmul(i, factor);
    return table;
  }

  var MUL2 = mulTable(2), MUL3 = mulTable(3);
  var MUL9 = mulTable(9), MUL11 = mulTable(11), MUL13 = mulTable(13), MUL14 = mulTable(14);

  function addRoundKey(state, words, round) {
    for (var column = 0; column < 4; column++) {
      var word = words[round * 4 + column];
      state[column * 4] ^= word >>> 24;
      state[column * 4 + 1] ^= (word >>> 16) & 255;
      state[column * 4 + 2] ^= (word >>> 8) & 255;
      state[column * 4 + 3] ^= word & 255;
    }
  }

  function substitute(state, box) {
    for (var i = 0; i < 16; i++) state[i] = box[state[i]];
  }

  function shiftRows(s) {
    var t = s[1]; s[1] = s[5]; s[5] = s[9]; s[9] = s[13]; s[13] = t;
    t = s[2]; s[2] = s[10]; s[10] = t; t = s[6]; s[6] = s[14]; s[14] = t;
    t = s[15]; s[15] = s[11]; s[11] = s[7]; s[7] = s[3]; s[3] = t;
  }

  function invShiftRows(s) {
    var t = s[13]; s[13] = s[9]; s[9] = s[5]; s[5] = s[1]; s[1] = t;
    t = s[2]; s[2] = s[10]; s[10] = t; t = s[6]; s[6] = s[14]; s[14] = t;
    t = s[3]; s[3] = s[7]; s[7] = s[11]; s[11] = s[15]; s[15] = t;
  }

  function mixColumns(state) {
    for (var i = 0; i < 16; i += 4) {
      var a0 = state[i], a1 = state[i + 1], a2 = state[i + 2], a3 = state[i + 3];
      state[i] = MUL2[a0] ^ MUL3[a1] ^ a2 ^ a3;
      state[i + 1] = a0 ^ MUL2[a1] ^ MUL3[a2] ^ a3;
      state[i + 2] = a0 ^ a1 ^ MUL2[a2] ^ MUL3[a3];
      state[i + 3] = MUL3[a0] ^ a1 ^ a2 ^ MUL2[a3];
    }
  }

  function invMixColumns(state) {
    for (var i = 0; i < 16; i += 4) {
      var a0 = state[i], a1 = state[i + 1], a2 = state[i + 2], a3 = state[i + 3];
      state[i] = MUL14[a0] ^ MUL11[a1] ^ MUL13[a2] ^ MUL9[a3];
      state[i + 1] = MUL9[a0] ^ MUL14[a1] ^ MUL11[a2] ^ MUL13[a3];
      state[i + 2] = MUL13[a0] ^ MUL9[a1] ^ MUL14[a2] ^ MUL11[a3];
      state[i + 3] = MUL11[a0] ^ MUL13[a1] ^ MUL9[a2] ^ MUL14[a3];
    }
  }

  function encryptState(state, schedule) {
    addRoundKey(state, schedule.words, 0);
    for (var round = 1; round < schedule.rounds; round++) {
      substitute(state, SBOX); shiftRows(state); mixColumns(state); addRoundKey(state, schedule.words, round);
    }
    substitute(state, SBOX); shiftRows(state); addRoundKey(state, schedule.words, schedule.rounds);
  }

  function decryptState(state, schedule) {
    addRoundKey(state, schedule.words, schedule.rounds);
    for (var round = schedule.rounds - 1; round > 0; round--) {
      invShiftRows(state); substitute(state, INV_SBOX); addRoundKey(state, schedule.words, round); invMixColumns(state);
    }
    invShiftRows(state); substitute(state, INV_SBOX); addRoundKey(state, schedule.words, 0);
  }

  function aesEncryptBlock(key, block) {
    var state = new Uint8Array(block);
    encryptState(state, expandKey(key));
    return state;
  }

  function pkcs7Pad(bytes) {
    var count = 16 - (bytes.length % 16);
    var out = new Uint8Array(bytes.length + count);
    out.set(bytes);
    for (var i = bytes.length; i < out.length; i++) out[i] = count;
    return out;
  }

  function pkcs7Unpad(bytes) {
    if (!bytes.length || bytes.length % 16 !== 0) throw new Error("无效的密文长度");
    var count = bytes[bytes.length - 1];
    if (count < 1 || count > 16) throw new Error("无效的 PKCS7 填充");
    for (var i = bytes.length - count; i < bytes.length; i++) if (bytes[i] !== count) throw new Error("无效的 PKCS7 填充");
    return bytes.slice(0, bytes.length - count);
  }

  function aesCbc(key, iv, input, decrypt) {
    if (iv.length !== 16 || (decrypt && (input.length === 0 || input.length % 16 !== 0))) throw new Error("无效的 AES-CBC 数据");
    var source = decrypt ? input : pkcs7Pad(input);
    var out = new Uint8Array(source.length);
    var schedule = expandKey(key);
    var state = new Uint8Array(16);
    var previous = iv;
    for (var offset = 0; offset < source.length; offset += 16) {
      for (var i = 0; i < 16; i++) state[i] = decrypt ? source[offset + i] : source[offset + i] ^ previous[i];
      if (decrypt) {
        decryptState(state, schedule);
        for (var j = 0; j < 16; j++) out[offset + j] = state[j] ^ previous[j];
        previous = source.subarray(offset, offset + 16);
      } else {
        encryptState(state, schedule);
        out.set(state, offset);
        previous = out.subarray(offset, offset + 16);
      }
    }
    return decrypt ? pkcs7Unpad(out) : out;
  }

  function randomBytes(length) {
    var bytes = new Uint8Array(length);
    var webCrypto = typeof globalThis !== "undefined" && globalThis.crypto && globalThis.crypto.getRandomValues ? globalThis.crypto : null;
    if (webCrypto) webCrypto.getRandomValues(bytes);
    else for (var i = 0; i < length; i++) bytes[i] = Math.floor(Math.random() * 256);
    return bytes;
  }

  function base64Encode(bytes) {
    var alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    var out = "";
    for (var i = 0; i < bytes.length; i += 3) {
      var b0 = bytes[i], b1 = i + 1 < bytes.length ? bytes[i + 1] : 0, b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
      out += alphabet[b0 >> 2] + alphabet[((b0 & 3) << 4) | (b1 >> 4)];
      out += i + 1 < bytes.length ? alphabet[((b1 & 15) << 2) | (b2 >> 6)] : "=";
      out += i + 2 < bytes.length ? alphabet[b2 & 63] : "=";
    }
    return out;
  }

  function base64Decode(text) {
    var alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    var clean = String(text).replace(/[\r\n\s]/g, "").replace(/=+$/, "");
    if (!clean || clean.length % 4 === 1 || /[^A-Za-z0-9+/]/.test(clean)) throw new Error("无效的 Base64");
    var out = [];
    for (var i = 0; i < clean.length; i += 4) {
      var c0 = alphabet.indexOf(clean[i]);
      var c1 = alphabet.indexOf(clean[i + 1]);
      var c2 = i + 2 < clean.length ? alphabet.indexOf(clean[i + 2]) : -1;
      var c3 = i + 3 < clean.length ? alphabet.indexOf(clean[i + 3]) : -1;
      if (c0 < 0 || c1 < 0 || (i + 2 < clean.length && c2 < 0) || (i + 3 < clean.length && c3 < 0)) throw new Error("无效的 Base64");
      out.push((c0 << 2) | (c1 >> 4));
      if (c2 >= 0) out.push(((c1 & 15) << 4) | (c2 >> 2));
      if (c3 >= 0) out.push(((c2 & 3) << 6) | c3);
    }
    return Uint8Array.from(out);
  }

  function evpBytesToKey(password, salt) {
    var derived = new Uint8Array(0);
    var block = new Uint8Array(0);
    while (derived.length < 48) {
      var material = new Uint8Array(block.length + password.length + salt.length);
      material.set(block); material.set(password, block.length); material.set(salt, block.length + password.length);
      block = md5(material);
      var next = new Uint8Array(derived.length + block.length);
      next.set(derived); next.set(block, derived.length);
      derived = next;
    }
    return { key: derived.slice(0, 32), iv: derived.slice(32, 48) };
  }

  function cookieKey(uuid, password) { return md5Hex(uuid + "-" + password).slice(0, 16); }

  function encryptCookieCloud(plain, uuid, password, cryptoType, salt) {
    var keyText = cookieKey(uuid, password);
    var data = utf8Encode(plain);
    if (cryptoType === "aes-128-cbc-fixed") return base64Encode(aesCbc(utf8Encode(keyText), new Uint8Array(16), data, false));
    var usedSalt = salt || randomBytes(8);
    if (usedSalt.length !== 8) throw new Error("无效的盐值");
    var derived = evpBytesToKey(utf8Encode(keyText), usedSalt);
    var encrypted = aesCbc(derived.key, derived.iv, data, false);
    var out = new Uint8Array(16 + encrypted.length);
    out.set(utf8Encode("Salted__")); out.set(usedSalt, 8); out.set(encrypted, 16);
    return base64Encode(out);
  }

  function decryptCookieCloud(encrypted, uuid, password, cryptoType) {
    var keyText = cookieKey(uuid, password);
    var raw = base64Decode(encrypted);
    var plain;
    if (cryptoType === "aes-128-cbc-fixed") plain = aesCbc(utf8Encode(keyText), new Uint8Array(16), raw, true);
    else {
      if (raw.length < 32 || utf8Decode(raw.slice(0, 8)) !== "Salted__") throw new Error("不是 CookieCloud legacy 密文");
      var derived = evpBytesToKey(utf8Encode(keyText), raw.slice(8, 16));
      plain = aesCbc(derived.key, derived.iv, raw.slice(16), true);
    }
    return utf8Decode(plain);
  }

  function storageRead(key) {
    try {
      if (typeof $prefs !== "undefined" && $prefs && typeof $prefs.valueForKey === "function") return $prefs.valueForKey(key);
      if (typeof $persistentStore !== "undefined" && $persistentStore && typeof $persistentStore.read === "function") return $persistentStore.read(key);
    } catch (error) { return null; }
    return null;
  }

  function storageWrite(key, value) {
    try {
      var result;
      if (typeof $prefs !== "undefined" && $prefs && typeof $prefs.setValueForKey === "function") result = $prefs.setValueForKey(value, key);
      else if (typeof $persistentStore !== "undefined" && $persistentStore && typeof $persistentStore.write === "function") result = $persistentStore.write(value, key);
      else return false;
      return result !== false;
    } catch (error) { return false; }
  }

  function readJson(key) {
    var raw = storageRead(key);
    if (typeof raw !== "string" || !raw) return null;
    try {
      var value = JSON.parse(raw);
      return value && typeof value === "object" ? value : null;
    } catch (error) { return null; }
  }

  function notify(message) {
    try {
      if (typeof $notify === "function") $notify("阿里云盘", "", message);
      else if (typeof $notification !== "undefined" && $notification && typeof $notification.post === "function") $notification.post("阿里云盘", "", message);
    } catch (error) {}
  }

  function writeStatus(ok, message) {
    storageWrite(STATUS_KEY, JSON.stringify({ ok: ok, message: message, at: new Date().toISOString() }));
  }

  function normalizeHost(input) {
    var value = String(input || "").trim().replace(/\/+$/, "");
    var match = /^(https?):\/\/([A-Za-z0-9.-]+|\[[0-9a-fA-F:]+\])(?::([0-9]{1,5}))?((?:\/[A-Za-z0-9._~-]+)*)$/.exec(value);
    if (!match) return null;
    var port = match[3] ? Number(match[3]) : (match[1] === "https" ? 443 : 80);
    if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
    var host = match[2].toLowerCase().replace(/^\[|\]$/g, "");
    var blocked = host === "aliyundrive.com" || host.endsWith(".aliyundrive.com") || host === "alipan.com" || host.endsWith(".alipan.com");
    if (!host || blocked || host.charAt(0) === "." || host.charAt(host.length - 1) === "." || host.indexOf("..") >= 0 || match[4].indexOf("..") >= 0) return null;
    return match[1].toLowerCase() + "://" + match[2].toLowerCase() + (match[3] ? ":" + String(port) : "") + match[4];
  }

  function normalizeConfig(input) {
    var host = normalizeHost(input && input.host);
    var uuid = String(input && input.uuid || "").trim();
    var password = String(input && input.password || "");
    if (!host) return { error: "CookieCloud 地址必须是 http 或 https，且不能是阿里云盘域名" };
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(uuid)) return { error: "UUID 需为 8 至 64 位字母、数字、下划线或连字符" };
    if (!password || password.length > 128 || /[\u0000-\u001f\u007f]/.test(password)) return { error: "密码不能为空、不能包含控制字符，且最长 128 位" };
    return { config: { host: host, uuid: uuid, password: password } };
  }

  function readConfig() {
    var stored = readJson(CONFIG_KEY);
    var normalized = normalizeConfig(stored || {});
    return normalized.config || null;
  }

  function accountMap() {
    var stored = readJson(ACCOUNT_KEY);
    var accounts = stored && stored.accounts && typeof stored.accounts === "object" && !Array.isArray(stored.accounts) ? stored.accounts : {};
    var clean = {};
    Object.keys(accounts).forEach(function (key) {
      var item = accounts[key];
      if (!item || typeof item.refreshToken !== "string") return;
      clean[key] = item;
    });
    return clean;
  }

  function removedMap() {
    var stored = readJson(ACCOUNT_KEY);
    var removed = stored && stored.removed && typeof stored.removed === "object" && !Array.isArray(stored.removed) ? stored.removed : {};
    return Object.assign({}, removed);
  }

  function readState() { return { accounts: accountMap(), removed: removedMap() }; }

  function writeAccounts(accounts, removed) {
    return storageWrite(ACCOUNT_KEY, JSON.stringify({ accounts: accounts, removed: removed || removedMap() }));
  }

  function cleanLabel(value, max) {
    var text = typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, "").trim() : "";
    return text.length > max ? text.slice(0, max) : text;
  }

  function validToken(value) {
    return typeof value === "string" && /^[A-Za-z0-9._~+/=-]{16,4096}$/.test(value);
  }

  function cleanId(value) {
    var text = cleanLabel(value, 64);
    return /^[A-Za-z0-9_-]{1,64}$/.test(text) ? text : "";
  }

  function extractToken(body) {
    var parsed;
    try { parsed = JSON.parse(String(body || "").replace(/^\uFEFF/, "").trim()); }
    catch (error) { return null; }
    var source = parsed && typeof parsed === "object" && typeof parsed.refresh_token === "string" ? parsed : null;
    if (!source && parsed && parsed.data && typeof parsed.data === "object" && typeof parsed.data.refresh_token === "string") source = parsed.data;
    if (!source || !validToken(source.refresh_token)) return null;
    return {
      refreshToken: source.refresh_token,
      userId: cleanId(source.user_id || source.userId || source.userid),
      nickName: cleanLabel(source.nick_name || source.nickName || source.nickname, 64),
      userName: cleanLabel(source.user_name || source.userName, 64),
      driveId: cleanId(source.default_drive_id || source.defaultDriveId)
    };
  }

  function upsertAccount(accounts, token, removed) {
    var keys = Object.keys(accounts);
    if (!token.userId && keys.length === 1) token.userId = accounts[keys[0]].userId || "";
    // 不记删除记录：云端的 default 可能属于另一台设备，同一 token 的重复项由合并时去重。
    if (token.userId && accounts["default"] && accounts["default"].refreshToken === token.refreshToken) delete accounts["default"];
    var key = token.userId || "default";
    if (!accounts[key] && Object.keys(accounts).length >= ACCOUNT_LIMIT) return { error: "最多保存 " + ACCOUNT_LIMIT + " 个账号" };
    delete removed[key];
    var previous = accounts[key] || {};
    var changed = previous.refreshToken !== token.refreshToken;
    accounts[key] = {
      userId: token.userId || previous.userId || "",
      nickName: token.nickName || previous.nickName || "",
      userName: token.userName || previous.userName || "",
      driveId: token.driveId || previous.driveId || "",
      refreshToken: token.refreshToken,
      updatedAt: changed ? new Date().toISOString() : (previous.updatedAt || new Date().toISOString()),
      synced: changed ? false : previous.synced === true
    };
    return { key: key, upload: changed || accounts[key].synced !== true };
  }

  function accountLabel(account) {
    var candidates = [account.nickName, account.userName, account.userId];
    for (var i = 0; i < candidates.length; i++) {
      if (candidates[i] && candidates[i] !== account.refreshToken) return candidates[i];
    }
    return "未识别账号";
  }

  function orderedAccounts(accounts) {
    return Object.keys(accounts).map(function (key) {
      return Object.assign({ key: key }, accounts[key]);
    }).sort(function (a, b) {
      if (a.updatedAt === b.updatedAt) return a.key < b.key ? -1 : 1;
      return a.updatedAt < b.updatedAt ? 1 : -1;
    });
  }

  function accountPayload(accounts) {
    return {
      version: 1,
      accounts: orderedAccounts(accounts).map(function (account) {
        return {
          user_id: account.userId || "",
          nick_name: account.nickName || "",
          user_name: account.userName || "",
          default_drive_id: account.driveId || "",
          refresh_token: account.refreshToken,
          updated_at: account.updatedAt || ""
        };
      })
    };
  }

  function managedCookie(name) {
    return name === "refresh_token" || name === "aliyundrive_refresh_token" || name === "aliyunpan_accounts" || name.indexOf("refresh_token__") === 0;
  }

  function cookie(domain, name, value) {
    return {
      domain: domain, name: name, value: value, path: "/", secure: true, httpOnly: false,
      sameSite: "unspecified", session: false, hostOnly: false,
      expirationDate: Math.floor(Date.now() / 1000) + 400 * 24 * 3600
    };
  }

  function cloudAccounts(payload) {
    var texts = [];
    DOMAINS.forEach(function (domain) {
      var list = payload.cookie_data && payload.cookie_data[domain];
      if (!Array.isArray(list)) return;
      list.forEach(function (item) { if (item && item.name === "aliyunpan_accounts") texts.push(item.value); });
    });
    STORAGE_DOMAINS.forEach(function (domain) {
      var bucket = payload.local_storage_data && payload.local_storage_data[domain];
      if (bucket && bucket.aliyunpan_accounts) texts.push(bucket.aliyunpan_accounts);
    });
    var found = [];
    texts.forEach(function (text) {
      var parsed;
      try { parsed = JSON.parse(text); } catch (error) { return; }
      var list = parsed && Array.isArray(parsed.accounts) ? parsed.accounts : [];
      list.forEach(function (item) {
        if (!item || !validToken(item.refresh_token)) return;
        found.push({
          userId: cleanId(item.user_id), nickName: cleanLabel(item.nick_name, 64), userName: cleanLabel(item.user_name, 64),
          driveId: cleanId(item.default_drive_id), refreshToken: item.refresh_token, updatedAt: cleanLabel(item.updated_at, 32)
        });
      });
    });
    return found;
  }

  function newerAccount(current, candidate) {
    if (!current) return candidate;
    var newer = String(candidate.updatedAt || "") >= String(current.updatedAt || "") ? candidate : current;
    var older = newer === candidate ? current : candidate;
    return Object.assign({}, newer, {
      nickName: newer.nickName || older.nickName,
      userName: newer.userName || older.userName,
      driveId: newer.driveId || older.driveId
    });
  }

  // 云端账号与本机账号按用户合并，取较新的一份；本机删除过且云端未更新的账号丢弃。
  function mergeAccounts(payload, accounts, removed) {
    var merged = {};
    cloudAccounts(payload).forEach(function (item) {
      var key = item.userId || "default";
      if (removed[key] && item.updatedAt <= removed[key]) return;
      merged[key] = newerAccount(merged[key], item);
    });
    Object.keys(accounts).forEach(function (key) { merged[key] = newerAccount(merged[key], accounts[key]); });
    var unnamed = merged["default"];
    if (unnamed && Object.keys(merged).some(function (key) { return key !== "default" && merged[key].refreshToken === unnamed.refreshToken; })) {
      delete merged["default"];
    }
    return merged;
  }

  function buildPayload(existing, accounts) {
    var payload = existing && typeof existing === "object" && !Array.isArray(existing) ? Object.assign({}, existing) : {};
    var cookies = {};
    var current = payload.cookie_data && typeof payload.cookie_data === "object" ? payload.cookie_data : {};
    Object.keys(current).forEach(function (domain) {
      var owned = DOMAINS.indexOf(domain) >= 0;
      cookies[domain] = Array.isArray(current[domain]) ? current[domain].filter(function (item) {
        return item && typeof item === "object" && !(owned && managedCookie(String(item.name || "")));
      }).map(function (item) { return Object.assign({}, item); }) : [];
    });
    var payloadText = JSON.stringify(accountPayload(accounts));
    var ordered = orderedAccounts(accounts);
    DOMAINS.forEach(function (domain) {
      var list = cookies[domain] || [];
      if (ordered.length) {
        list.push(cookie(domain, "refresh_token", ordered[0].refreshToken));
        list.push(cookie(domain, "aliyundrive_refresh_token", ordered[0].refreshToken));
        list.push(cookie(domain, "aliyunpan_accounts", payloadText));
        ordered.forEach(function (account) {
          list.push(cookie(domain, "refresh_token__" + (account.userId || "default"), account.refreshToken));
        });
      }
      cookies[domain] = list;
    });
    var storage = {};
    var currentStorage = payload.local_storage_data && typeof payload.local_storage_data === "object" ? payload.local_storage_data : {};
    Object.keys(currentStorage).forEach(function (domain) {
      var value = currentStorage[domain];
      storage[domain] = value && typeof value === "object" && !Array.isArray(value) ? Object.assign({}, value) : value;
    });
    STORAGE_DOMAINS.forEach(function (domain) {
      var bucket = storage[domain] && typeof storage[domain] === "object" && !Array.isArray(storage[domain]) ? storage[domain] : {};
      if (ordered.length) bucket.aliyunpan_accounts = payloadText;
      else delete bucket.aliyunpan_accounts;
      storage[domain] = bucket;
    });
    payload.cookie_data = cookies;
    payload.local_storage_data = storage;
    payload.update_time = new Date().toISOString();
    return payload;
  }

  function httpRequest(method, url, body, callback) {
    var done = false;
    var timer = typeof setTimeout === "function" ? setTimeout(function () { finish(new Error("CookieCloud 请求超时")); }, REQUEST_TIMEOUT) : null;
    function finish(error, status, text) {
      if (done) return;
      done = true;
      if (timer && typeof clearTimeout === "function") clearTimeout(timer);
      callback(error, status, text);
    }
    try {
      var headers = { "Content-Type": "application/json", Accept: "application/json" };
      if (typeof $task !== "undefined" && $task && typeof $task.fetch === "function") {
        var request = { url: url, method: method, headers: headers };
        if (body != null) request.body = body;
        $task.fetch(request).then(function (response) {
          finish(null, response && (response.statusCode || response.status), response && response.body);
        }, function (error) { finish(error || new Error("网络请求失败")); });
        return;
      }
      if (typeof $httpClient !== "undefined" && $httpClient) {
        var client = method === "GET" ? $httpClient.get : $httpClient.post;
        var options = { url: url, headers: headers };
        if (body != null) options.body = body;
        client.call($httpClient, options, function (error, response, data) {
          finish(error, response && (response.status || response.statusCode), data);
        });
        return;
      }
      finish(new Error("当前客户端不能发起 HTTP 请求"));
    } catch (error) { finish(error); }
  }

  function parseCloud(config, status, text) {
    var code = Number(status);
    var body = typeof text === "string" ? text.trim() : "";
    if (code === 404) return { payload: {}, cryptoType: "legacy" };
    if (!code || code < 200 || code >= 300) throw new Error("读取 CookieCloud 失败（HTTP " + code + "），未覆盖");
    if (body === "error" || body === "Error") return { payload: {}, cryptoType: "legacy" };
    var parsed;
    try { parsed = JSON.parse(body); }
    catch (error) { throw new Error("CookieCloud 响应不是 JSON（HTTP " + code + "），未覆盖"); }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("CookieCloud 响应无效");
    if (typeof parsed.encrypted !== "string") {
      if (!parsed.cookie_data || typeof parsed.cookie_data !== "object") throw new Error("CookieCloud 响应无法识别，已停止上传");
      return { payload: parsed, cryptoType: parsed.crypto_type === "aes-128-cbc-fixed" ? "aes-128-cbc-fixed" : "legacy" };
    }
    var cryptoType = parsed.crypto_type === "aes-128-cbc-fixed" ? "aes-128-cbc-fixed" : "legacy";
    var plain = decryptCookieCloud(parsed.encrypted, config.uuid, config.password, cryptoType);
    var payload = JSON.parse(plain);
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("CookieCloud 数据格式无效");
    return { payload: payload, cryptoType: cryptoType };
  }

  function asError(error) {
    if (error instanceof Error) return error;
    return new Error(typeof error === "string" && error ? error : "请求失败");
  }

  function uploadAccounts(config, callback) {
    var snapshot = readState();
    function fail(error) { callback(error, 0, snapshot); }
    var getUrl = config.host + "/get/" + encodeURIComponent(config.uuid);
    httpRequest("GET", getUrl, null, function (error, status, text) {
      if (error) { fail(asError(error)); return; }
      var cloud;
      try { cloud = parseCloud(config, status, typeof text === "string" ? text : ""); }
      catch (readError) {
        var readMessage = readError && readError.message ? String(readError.message) : "";
        fail(new Error(/未覆盖|已停止上传|格式无效/.test(readMessage) ? readMessage : "已有数据无法解密，未覆盖 CookieCloud"));
        return;
      }
      var body, count;
      try {
        snapshot = readState();
        var merged = mergeAccounts(cloud.payload, snapshot.accounts, snapshot.removed);
        count = Object.keys(merged).length;
        var plain = JSON.stringify(buildPayload(cloud.payload, merged));
        if (plain.length > BODY_LIMIT) { fail(new Error("合并后的 CookieCloud 数据过大，已停止上传")); return; }
        body = JSON.stringify({
          uuid: config.uuid,
          encrypted: encryptCookieCloud(plain, config.uuid, config.password, cloud.cryptoType),
          crypto_type: cloud.cryptoType
        });
      } catch (buildError) { fail(new Error("上传数据生成失败")); return; }
      httpRequest("POST", config.host + "/update", body, function (postError, postStatus, postText) {
        if (postError) { fail(asError(postError)); return; }
        var code = Number(postStatus);
        var result = null;
        try { result = JSON.parse(postText); } catch (parseError) { result = null; }
        var plainDone = String(postText || "").trim() === "done";
        if (code >= 200 && code < 300 && ((result && result.action === "done") || plainDone)) callback(null, count, snapshot);
        else if (result || plainDone) fail(new Error("上传被拒绝（HTTP " + code + "）"));
        else fail(new Error("上传响应无效（HTTP " + code + "）"));
      });
    });
  }

  // 只改本次上传过且之后没有变化的条目，上传期间新抓到的 token 保持原样。
  function settleUpload(snapshot, ok) {
    var accounts = accountMap();
    var removed = removedMap();
    Object.keys(snapshot.accounts).forEach(function (key) {
      if (accounts[key] && accounts[key].refreshToken === snapshot.accounts[key].refreshToken) accounts[key].synced = ok;
    });
    if (ok) {
      Object.keys(snapshot.removed).forEach(function (key) {
        if (removed[key] === snapshot.removed[key]) delete removed[key];
      });
    }
    writeAccounts(accounts, removed);
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[char];
    });
  }

  function mask(value) {
    var text = String(value || "");
    if (text.length <= 8) return "已隐藏";
    return text.slice(0, 4) + "…" + text.slice(-4);
  }

  function csrfToken() {
    var current = storageRead(CSRF_KEY);
    if (typeof current === "string" && /^[a-f0-9]{32}$/.test(current)) return current;
    var created = bytesToHex(randomBytes(16));
    storageWrite(CSRF_KEY, created);
    return created;
  }

  function renderPage(options) {
    var config = options.config;
    var rows = orderedAccounts(options.accounts).map(function (account) {
      return "<tr><td>" + escapeHtml(accountLabel(account)) + "</td><td>" + escapeHtml(account.userId || "—") +
        "</td><td>" + escapeHtml(mask(account.refreshToken)) + "</td><td>" + escapeHtml(account.synced ? "已上传" : "未上传") +
        "</td><td><form method=\"post\"><input type=\"hidden\" name=\"csrf\" value=\"" + options.csrf +
        "\"><input type=\"hidden\" name=\"action\" value=\"delete\"><input type=\"hidden\" name=\"account\" value=\"" +
        escapeHtml(account.key) + "\"><button type=\"submit\">删除</button></form></td></tr>";
    }).join("");
    var status = options.status && options.status.message ? "<p class=\"" + (options.status.ok ? "ok" : "err") + "\">" +
      escapeHtml(options.status.message) + "</p>" : "";
    var banner = options.error ? "<p class=\"err\">" + escapeHtml(options.error) + "</p>" : "";
    return "<!DOCTYPE html><html lang=\"zh-CN\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">" +
      "<title>阿里云盘 CookieCloud</title><style>body{font:16px -apple-system,sans-serif;margin:0;background:#f6f7f9;color:#172033}" +
      "main{max-width:42rem;margin:auto;padding:1.25rem}form,table{width:100%;background:#fff;border-radius:12px;padding:1rem;margin:.75rem 0}" +
      "label{display:block;margin:.7rem 0 .25rem}input{width:100%;box-sizing:border-box;padding:.6rem;border:1px solid #ccc;border-radius:8px}" +
      "button{margin-right:.5rem;padding:.55rem .8rem;border:0;border-radius:8px;background:#1677ff;color:#fff}table{border-collapse:collapse}" +
      "td,th{padding:.45rem;border-bottom:1px solid #eee;text-align:left;font-size:.9rem}.ok{color:#067647}.err{color:#b42318}</style></head>" +
      "<body><main><h1>阿里云盘 CookieCloud</h1><p>只提取本机登录响应中的 refresh token，并合并进你自己的 CookieCloud。密码只保存在本机。Loon 插件参数里已填写的项会优先使用。</p>" +
      banner + status +
      "<form method=\"post\"><input type=\"hidden\" name=\"csrf\" value=\"" + options.csrf + "\"><input type=\"hidden\" name=\"action\" value=\"save\">" +
      "<label>服务器地址</label><input name=\"host\" autocomplete=\"off\" value=\"" + escapeHtml(config ? config.host : "") + "\" placeholder=\"https://cookie.example.com\">" +
      "<label>UUID</label><input name=\"uuid\" autocomplete=\"off\" value=\"" + escapeHtml(config ? config.uuid : "") + "\">" +
      "<label>密码" + (config ? "（已保存，留空则不修改）" : "") + "</label><input name=\"password\" type=\"password\" autocomplete=\"new-password\">" +
      "<p><button type=\"submit\">保存配置</button></p></form>" +
      "<form method=\"post\"><input type=\"hidden\" name=\"csrf\" value=\"" + options.csrf + "\"><input type=\"hidden\" name=\"action\" value=\"sync\"><button type=\"submit\">立即上传</button></form>" +
      (rows ? "<table><tr><th>账号</th><th>用户 ID</th><th>Token</th><th>状态</th><th></th></tr>" + rows + "</table>" : "<p>尚未提取到账号。配置完成后，用 Safari 登录阿里云盘。</p>") +
      "<p>签到脚本读取 <code>.aliyundrive.com</code> 或 <code>.alipan.com</code> 下的 <code>aliyunpan_accounts</code>。最新账号同时写入 <code>refresh_token</code>。</p></main></body></html>";
  }

  function finishResponse(body) {
    var headers = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" };
    if (typeof $task !== "undefined" || typeof $prefs !== "undefined") complete({ status: "HTTP/1.1 200 OK", headers: headers, body: body });
    else complete({ response: { status: 200, headers: headers, body: body } });
  }

  function showFailure() {
    finishResponse("<!DOCTYPE html><html lang=\"zh-CN\"><head><meta charset=\"utf-8\"></head><body>" +
      "<p>配置页执行出错，本次提交没有发送到阿里云盘。请刷新页面后重试。</p></body></html>");
  }

  function showPage(error) {
    try {
      finishResponse(renderPage({
        config: readConfig(), accounts: accountMap(), status: readJson(STATUS_KEY), error: error || "", csrf: csrfToken()
      }));
    } catch (renderError) { showFailure(); }
  }

  function parseForm(body) {
    var out = {};
    String(body || "").split("&").forEach(function (part) {
      if (!part) return;
      var index = part.indexOf("=");
      var rawKey = index < 0 ? part : part.slice(0, index);
      var rawValue = index < 0 ? "" : part.slice(index + 1);
      out[decodeURIComponent(rawKey.replace(/\+/g, " "))] = decodeURIComponent(rawValue.replace(/\+/g, " "));
    });
    return out;
  }

  function deleteAccount(key) {
    var accounts = accountMap();
    if (!Object.prototype.hasOwnProperty.call(accounts, key)) { showPage("账号不存在"); return; }
    var removed = removedMap();
    removed[key] = new Date().toISOString();
    delete accounts[key];
    if (!writeAccounts(accounts, removed)) { showPage("本地账号删除失败"); return; }
    var config = readConfig();
    if (!config) { writeStatus(true, "已在本地删除账号"); showPage(""); return; }
    uploadAccounts(config, function (error, count, snapshot) {
      try {
        if (error) { writeStatus(false, error.message); notify(error.message); }
        else { settleUpload(snapshot, true); writeStatus(true, "已删除并同步到 CookieCloud"); notify("已删除并同步到 CookieCloud"); }
        showPage("");
      } catch (callbackError) { showFailure(); }
    });
  }

  function syncAccounts() {
    var config = readConfig();
    if (!config) { showPage("请先保存 CookieCloud 配置"); return; }
    var state = readState();
    if (!Object.keys(state.accounts).length && !Object.keys(state.removed).length) { showPage("本机没有账号，未上传"); return; }
    uploadAccounts(config, function (error, count, snapshot) {
      try {
        settleUpload(snapshot, !error);
        var message = error ? error.message : "已上传，云端共 " + count + " 个账号";
        writeStatus(!error, message); notify(message);
        showPage("");
      } catch (callbackError) { showFailure(); }
    });
  }

  function handleConfig(request) {
    var method = String(request.method || "GET").toUpperCase();
    if (method !== "POST") { showPage(""); return; }
    var form;
    try { form = parseForm(typeof request.body === "string" ? request.body : ""); }
    catch (error) { showPage("表单无法解析"); return; }
    if (String(request.body || "").length > 4096) { showPage("表单过大"); return; }
    if (!form.csrf || form.csrf !== csrfToken()) { showPage("配置未保存：请刷新页面后重新提交"); return; }
    if (form.action === "delete") { deleteAccount(form.account || ""); return; }
    if (form.action === "sync") { syncAccounts(); return; }
    var current = readConfig();
    var normalized = normalizeConfig({
      host: form.host,
      uuid: form.uuid,
      password: form.password || (current ? current.password : "")
    });
    if (normalized.error) { showPage(normalized.error); return; }
    if (!storageWrite(CONFIG_KEY, JSON.stringify(normalized.config))) { showPage("配置保存失败"); return; }
    writeStatus(true, "CookieCloud 配置已保存");
    showPage("");
  }

  function handleToken(body) {
    var token = extractToken(body);
    if (!token) { complete({}); return; }
    var accounts = accountMap();
    var removed = removedMap();
    var result = upsertAccount(accounts, token, removed);
    if (result.error) { notify(result.error); writeStatus(false, result.error); complete({}); return; }
    if (!writeAccounts(accounts, removed)) { notify("账号已提取，但本地保存失败"); complete({}); return; }
    var saved = accounts[result.key];
    if (!result.upload) { complete({}); return; }
    var config = readConfig();
    if (!config) {
      writeStatus(false, "已在本地保存账号，尚未配置 CookieCloud");
      notify("已保存「" + accountLabel(saved) + "」，请先打开配置页填写 CookieCloud");
      complete({});
      return;
    }
    uploadAccounts(config, function (error, count, snapshot) {
      try {
        if (error) { writeStatus(false, error.message); notify("「" + accountLabel(saved) + "」上传失败：" + error.message); }
        else {
          settleUpload(snapshot, true);
          writeStatus(true, "已上传，云端共 " + count + " 个账号");
          notify("已上传「" + accountLabel(saved) + "」，云端共 " + count + " 个账号");
        }
      } finally { complete({}); }
    });
  }

  function argumentText(value, trim) {
    if (value == null) return "";
    var text = String(value);
    if (trim) text = text.trim();
    return text === "\"\"" ? "" : text;
  }

  // 订阅参数不是表单编码：加号保持原样，解不开的百分号按原文使用。
  function parseArgumentText(text) {
    var out = {};
    String(text).split("&").forEach(function (part) {
      var index = part.indexOf("=");
      if (index < 0) return;
      var value = part.slice(index + 1);
      try { value = decodeURIComponent(value); } catch (error) {}
      out[part.slice(0, index).trim()] = value;
    });
    return out;
  }

  function readArgument() {
    if (typeof $argument === "undefined" || $argument == null || $argument === "") return {};
    var raw = typeof $argument === "object" ? $argument : parseArgumentText($argument);
    return { host: argumentText(raw.host, true), uuid: argumentText(raw.uuid, true), password: argumentText(raw.password, false) };
  }

  function applyArgument() {
    var argument = readArgument();
    if (!argument.host && !argument.uuid && !argument.password) return;
    var current = readConfig();
    var normalized = normalizeConfig({
      host: argument.host || (current ? current.host : ""),
      uuid: argument.uuid || (current ? current.uuid : ""),
      password: argument.password || (current ? current.password : "")
    });
    if (normalized.error) { writeStatus(false, normalized.error); return; }
    storageWrite(CONFIG_KEY, JSON.stringify(normalized.config));
  }

  var settled = false;
  function complete(value) {
    if (settled) return;
    settled = true;
    $done(value);
  }

  function main() {
    var request = typeof $request === "object" && $request ? $request : {};
    var url = typeof request.url === "string" ? request.url.toLowerCase() : "";
    var isConfig = CONFIG_RE.test(url);
    try {
      applyArgument();
      if (isConfig) { handleConfig(request); return; }
      if (TOKEN_RE.test(url)) {
        var response = typeof $response === "object" && $response ? $response.body : "";
        handleToken(typeof response === "string" ? response : "");
        return;
      }
      complete({});
    } catch (error) {
      if (isConfig) showFailure();
      else complete({});
    }
  }

  var api = {
    TOKEN_PATTERN: TOKEN_PATTERN, CONFIG_PATTERN: CONFIG_PATTERN, md5Hex: md5Hex, aesEncryptBlock: aesEncryptBlock,
    encryptCookieCloud: encryptCookieCloud, decryptCookieCloud: decryptCookieCloud, extractToken: extractToken,
    buildPayload: buildPayload, normalizeHost: normalizeHost, normalizeConfig: normalizeConfig
  };
  if (typeof module !== "undefined" && module.exports && typeof process !== "undefined" && process.versions && process.versions.node) {
    module.exports = api;
    return;
  }
  main();
})();

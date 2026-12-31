/*
 * Last updated: 2026-12-31 12:36
 * Capture Quark Drive web cookies and app sign-in parameters from the signed-in
 * device and merge them into the user's own CookieCloud.
 * Quantumult X, Loon, Shadowrocket and Surge.
 */
"use strict";
(function () {
  var CONFIG_KEY = "quark.cookiecloud.config";
  var ACCOUNT_KEY = "quark.cookiecloud.accounts";
  var STATUS_KEY = "quark.cookiecloud.status";
  var CSRF_KEY = "quark.cookiecloud.csrf";
  var ALWAYS_KEY = "quark.cookiecloud.always";
  var ALERT_KEY = "quark.cookiecloud.alerted";
  var LIMITS = { web: 20, app: 10 };
  var BODY_LIMIT = 1500000;
  var COOKIE_LIMIT = 8192;
  // 账号 ID、昵称、读、写四次请求合计须小于订阅里的脚本超时（30 秒）。
  var REQUEST_TIMEOUT = 8000;
  var NICKNAME_TIMEOUT = 4000;
  // 每个网页请求都带 Cookie：同一登录状态最多每小时上传一次，失败后 10 分钟内不重试。
  var REFRESH_INTERVAL = 3600000;
  var RETRY_INTERVAL = 600000;
  var SESSION_LIMIT = 5;
  var REMARK_LIMIT = 40;
  // 夸克 App 的登录历史按请求里的 kps 归属，只缓存最近几个。
  var LOGIN_KEY = "quark.cookiecloud.logins";
  var LOGIN_LIMIT = 10;
  var DOMAIN = ".quark.cn";
  var STORAGE_DOMAIN = "pan.quark.cn";
  var AUTH_COOKIES = ["__pus", "__puus", "__uid", "__kp", "__kps", "__ktd"];
  var NICKNAME_URL = "https://pan.quark.cn/account/info?fr=pc&platform=pc";
  var MEMBER_URL = "https://drive-pc.quark.cn/1/clouddrive/member?pr=ucpro&fr=pc&fetch_subscribe=false&_ch=home&fetch_identity=false";
  // 根目录列表项的 owner_ucid 即账号 ID；两个地址分别配网页 Cookie 和 App 签到参数。
  var LIST_QUERY = "pdir_fid=0&_page=1&_size=10";
  var WEB_LIST_URL = "https://drive-pc.quark.cn/1/clouddrive/file/sort?pr=ucpro&fr=pc&" + LIST_QUERY;
  var APP_LIST_URL = "https://drive-m.quark.cn/1/clouddrive/file/sort?pr=ucpro&fr=android&" + LIST_QUERY;
  var UCID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
  var WEB_PATTERN = "^https://(?:pan|drive|drive-pc)\\.quark\\.cn(?::443)?/(?:account/info|1/clouddrive/)";
  var APP_PATTERN = "^https://drive-m\\.quark\\.cn(?::443)?/1/clouddrive/[^?]*\\?(?:.*&)?kps=";
  var CONFIG_PATTERN = "^https://drive-pc\\.quark\\.cn(?::443)?/quark-cookiecloud/?(?:\\?.*)?$";
  var LOGIN_PATTERN = "^https://coral2\\.quark\\.cn(?::443)?/quark/v2/getLoginHistoryByUtdid";
  var LOGIN_RE = new RegExp(LOGIN_PATTERN, "i");
  var WEB_RE = new RegExp(WEB_PATTERN);
  var APP_RE = new RegExp(APP_PATTERN);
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
      if (typeof $notify === "function") $notify("夸克网盘", "", message);
      else if (typeof $notification !== "undefined" && $notification && typeof $notification.post === "function") $notification.post("夸克网盘", "", message);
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
    var blocked = host === "quark.cn" || host.endsWith(".quark.cn");
    if (!host || blocked || host.charAt(0) === "." || host.charAt(host.length - 1) === "." || host.indexOf("..") >= 0 || match[4].indexOf("..") >= 0) return null;
    return match[1].toLowerCase() + "://" + match[2].toLowerCase() + (match[3] ? ":" + String(port) : "") + match[4];
  }

  function normalizeConfig(input) {
    var host = normalizeHost(input && input.host);
    var uuid = String(input && input.uuid || "").trim();
    var password = String(input && input.password || "");
    if (!host) return { error: "CookieCloud 地址必须是 http 或 https，且不能是夸克域名" };
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(uuid)) return { error: "UUID 需为 8 至 64 位字母、数字、下划线或连字符" };
    if (!password || password.length > 128 || /[\u0000-\u001f\u007f]/.test(password)) return { error: "密码不能为空、不能包含控制字符，且最长 128 位" };
    return { config: { host: host, uuid: uuid, password: password } };
  }

  function readConfig() {
    var stored = readJson(CONFIG_KEY);
    var normalized = normalizeConfig(stored || {});
    return normalized.config || null;
  }

  // Loon 插件开关优先；其他平台用配置页保存的设置。
  function alwaysUpload() {
    var fromArgument = readArgument().always;
    return fromArgument ? fromArgument === "true" : storageRead(ALWAYS_KEY) === "1";
  }

  function cleanLabel(value, max) {
    var text = typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, "").trim() : "";
    return text.length > max ? text.slice(0, max) : text;
  }

  function validCredential(value) {
    return typeof value === "string" && value.length > 0 && value.length <= COOKIE_LIMIT && !/[\u0000-\u001f\u007f]/.test(value);
  }

  function cookiePairs(text) {
    var out = {};
    String(text).split(";").forEach(function (part) {
      var index = part.indexOf("=");
      var name = index < 0 ? "" : part.slice(0, index).trim();
      if (name) out[name] = part.slice(index + 1).trim();
    });
    return out;
  }

  // 同一登录状态下各子域带的 Cookie 可能不全，按名称合并，避免用少的覆盖多的。
  function mergeCookie(previous, next) {
    var pairs = Object.assign(cookiePairs(previous), cookiePairs(next));
    return Object.keys(pairs).map(function (name) { return name + "=" + pairs[name]; }).join("; ");
  }

  function unique(values) {
    return values.filter(function (value, index) { return value && values.indexOf(value) === index; }).slice(0, SESSION_LIMIT);
  }

  // primary 是当前登录凭据的摘要，sessions 记录该账号用过的几个登录。
  function hydrate(account) {
    var pairs = cookiePairs(account.cookie);
    var primary = md5Hex(String((account.type === "app" ? pairs.kps : pairs.__pus) || ""));
    return Object.assign({}, account, {
      primary: primary,
      uid: account.type === "web" && pairs.__uid ? md5Hex(pairs.__uid) : "",
      ucid: account.ucid || "",
      sessions: unique([primary].concat(account.sessions || []))
    });
  }

  function idFrom(type, key) { return type + ":" + md5Hex(key).slice(0, 16); }

  function sessionId(type, primary) { return idFrom(type, "session:" + primary); }

  function loginKey(account) { return idFrom(account.type, "account:" + account.login.account); }

  // weak 删除标记只匹配缺 ucid 的云端记录，避免脱敏号相同的另一个账号被删掉。
  function weakLoginKey(account) { return idFrom(account.type, "removed-account:" + account.login.account); }

  // 账号 ID 优先用 ucid，取不到时依次退回登录账号、__uid、登录凭据。
  function accountId(account) {
    if (account.ucid) return idFrom(account.type, "ucid:" + account.ucid);
    if (account.login) return loginKey(account);
    if (account.uid) return idFrom(account.type, "uid:" + account.uid);
    return sessionId(account.type, account.primary);
  }

  // 两个不同的 ucid 一定不是同一账号（登录账号是脱敏值，可能撞上）；否则按登录账号合并。
  // 任一边有 ucid 时不按 __uid；两边都缺时才按 __uid，避免把另一个账号并进来。
  function sameAccount(a, b, ambiguous) {
    if (a.type !== b.type) return false;
    if (a.sessions.some(function (session) { return b.sessions.indexOf(session) >= 0; })) return true;
    if (a.ucid && b.ucid) return a.ucid === b.ucid;
    if (a.login && b.login && a.login.account === b.login.account && !ambiguous[loginKey(a)]) return true;
    if (a.ucid || b.ucid) return false;
    return !!a.uid && a.uid === b.uid;
  }

  // __uid 形式的删除标记；weak 只用来匹配缺 ucid 的云端记录。
  function uidKey(account) { return idFrom(account.type, "uid:" + account.uid); }

  function weakUidKey(account) { return idFrom(account.type, "removed-uid:" + account.uid); }

  // 会员和登录信息按各自的查询时间取较新的一份。
  function newest(first, second) {
    if (!first || !second) return first || second || null;
    return String(first.at || "") >= String(second.at || "") ? first : second;
  }

  function joinAccounts(newer, older) {
    // 备注按自己的修改时间取舍，清空也算一次修改。
    var noted = String(newer.remarkAt || "") >= String(older.remarkAt || "") ? newer : older;
    return Object.assign({}, older, newer, {
      remark: noted.remark || "",
      remarkAt: noted.remarkAt || "",
      member: newest(newer.member, older.member),
      login: newest(newer.login, older.login),
      ucid: newer.ucid || older.ucid,
      uid: newer.uid || older.uid,
      nickname: newer.nickname || older.nickname || "",
      sessions: unique(newer.sessions.concat(older.sessions)),
      synced: Object.assign({}, older.synced, newer.synced),
      attempted: Object.assign({}, older.attempted, newer.attempted),
      looked: Object.assign({}, older.looked, newer.looked)
    });
  }

  // 同一个脱敏登录账号对应了多个 ucid 时，无法判断缺 ucid 的记录属于谁。
  function ambiguousLogins(list) {
    var owners = {}, out = {};
    list.forEach(function (account) {
      if (!account.login || !account.ucid) return;
      var key = loginKey(account);
      if (owners[key] && owners[key] !== account.ucid) out[key] = true;
      owners[key] = account.ucid;
    });
    return out;
  }

  // 同一账号的多条记录合并为一条，凭据取最新的；时间相同时以列表靠后的为准。
  function collapse(list) {
    var groups = [];
    var ambiguous = ambiguousLogins(list);
    list.slice().sort(function (a, b) {
      var left = String(a.updatedAt || ""), right = String(b.updatedAt || "");
      return left === right ? 0 : (left < right ? -1 : 1);
    }).forEach(function (account) {
      var merged = account;
      groups = groups.filter(function (group) {
        if (!sameAccount(merged, group, ambiguous)) return true;
        merged = joinAccounts(merged, group);
        return false;
      }).concat([merged]);
    });
    var out = {};
    groups.forEach(function (account) {
      var id = accountId(account);
      out[id] = Object.assign({}, account, { id: id });
    });
    return limitAccounts(out);
  }

  function findSession(accounts, type, primary) {
    return Object.keys(accounts).filter(function (id) {
      return accounts[id].type === type && accounts[id].sessions.indexOf(primary) >= 0;
    })[0] || "";
  }

  // 只认已登录的网页请求（带 __pus）。账号按 __uid 区分。
  function extractWeb(header) {
    var cookie = typeof header === "string" ? header.trim() : "";
    if (!validCredential(cookie)) return null;
    var pairs = cookiePairs(cookie);
    if (!pairs.__pus) return null;
    return hydrate({ type: "web", cookie: mergeCookie("", cookie) });
  }

  function queryParams(url) {
    var text = String(url || "");
    var start = text.indexOf("?");
    var params = {};
    if (start < 0) return params;
    text.slice(start + 1).split("#")[0].split("&").forEach(function (part) {
      var index = part.indexOf("=");
      if (index < 0) return;
      var value = part.slice(index + 1);
      try { value = decodeURIComponent(value); } catch (error) {}
      params[part.slice(0, index)] = value;
    });
    return params;
  }

  function loginInfo(account, phone, nickname, type, at) {
    var id = cleanLabel(account, 64);
    if (!id) return null;
    return { account: id, phone: cleanLabel(phone, 32), nickname: cleanLabel(nickname, 64), type: cleanLabel(type, 32), at: cleanLabel(at, 32) };
  }

  function sameLoginInfo(first, second) {
    return !!first && !!second && ["account", "phone", "nickname", "type"].every(function (name) { return first[name] === second[name]; });
  }

  // 登录历史里只取当前登录的那一项；请求 URL 里的 kps 说明它属于哪个 App 账号。
  function extractLogin(url, body) {
    var kps = queryParams(url).kps;
    if (!kps) return null;
    var current;
    try {
      current = JSON.parse(body).data.loginInfoList.filter(function (item) { return item && item.currentLogin === true; })[0];
    } catch (error) { return null; }
    var info = current ? loginInfo(current.account, current.title, current.nicknameMask, current.loginType, new Date().toISOString()) : null;
    return info ? { session: md5Hex(kps), info: info } : null;
  }

  function readLogins() { return Object.assign({}, plainObject(readJson(LOGIN_KEY))); }

  function saveLogin(session, info) {
    var logins = readLogins();
    logins[session] = info;
    var kept = {};
    Object.keys(logins).sort(function (a, b) { return String(logins[b].at).localeCompare(String(logins[a].at)); })
      .slice(0, LOGIN_LIMIT).forEach(function (key) { kept[key] = logins[key]; });
    storageWrite(LOGIN_KEY, JSON.stringify(kept));
  }

  // 签到参数在 App 请求的 URL 里，解码一次后保存，使用方按普通参数编码即可。
  function extractApp(url) {
    var params = queryParams(url);
    var valid = ["kps", "sign", "vcode"].every(function (name) {
      return /^[A-Za-z0-9+\/=%._~-]{1,4096}$/.test(params[name] || "");
    });
    if (!valid) return null;
    var cookie = "kps=" + params.kps + "; sign=" + params.sign + "; vcode=" + params.vcode + ";";
    if (!validCredential(cookie)) return null;
    return hydrate({ type: "app", cookie: cookie });
  }

  function plainObject(value) {
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  }

  function readState() {
    var stored = plainObject(readJson(ACCOUNT_KEY));
    var accounts = {};
    Object.keys(plainObject(stored.accounts)).forEach(function (id) {
      var item = stored.accounts[id];
      if (item && validCredential(item.cookie)) accounts[id] = hydrate(item);
    });
    return { accounts: accounts, removed: Object.assign({}, plainObject(stored.removed)) };
  }

  function writeState(state) {
    return storageWrite(ACCOUNT_KEY, JSON.stringify(state));
  }

  function orderedAccounts(accounts) {
    return Object.keys(accounts).map(function (id) {
      return Object.assign({}, accounts[id], { id: id });
    }).sort(function (a, b) {
      if (a.updatedAt === b.updatedAt) return a.id < b.id ? -1 : 1;
      return a.updatedAt < b.updatedAt ? 1 : -1;
    });
  }

  // 同一类型超过上限时，丢弃最久没有变化的条目。
  function limitAccounts(accounts) {
    var counts = { web: 0, app: 0 };
    var out = {};
    orderedAccounts(accounts).forEach(function (account) {
      if (++counts[account.type] <= LIMITS[account.type]) out[account.id] = accounts[account.id];
    });
    return out;
  }

  // 没见过的登录先单独记一条，查到账号 ID 后再与已有账号合并。
  function upsertAccount(state, captured) {
    var accounts = Object.assign({}, state.accounts);
    var removed = Object.assign({}, state.removed);
    var id = findSession(accounts, captured.type, captured.primary) || sessionId(captured.type, captured.primary);
    var previous = accounts[id];
    var sameLogin = captured.type === "web" && previous && previous.primary === captured.primary;
    var text = sameLogin ? mergeCookie(previous.cookie, captured.cookie) : captured.cookie;
    if (!validCredential(text)) text = captured.cookie;
    var changed = !previous || previous.cookie !== text || removed[sessionId(captured.type, captured.primary)] !== undefined;
    var login = captured.type === "app" ? newest(readLogins()[captured.primary], previous && previous.login) : null;
    var account = Object.assign({}, previous, captured, {
      login: login,
      id: id, cookie: text,
      uid: captured.uid || (previous ? previous.uid : ""),
      ucid: previous ? previous.ucid : "",
      nickname: previous ? previous.nickname || "" : "",
      member: previous ? previous.member || null : null,
      sessions: unique([captured.primary].concat(previous ? previous.sessions : [])),
      updatedAt: changed ? new Date().toISOString() : previous.updatedAt
    });
    delete removed[sessionId(captured.type, captured.primary)];
    delete removed[accountId(account)];
    if (account.login) {
      delete removed[loginKey(account)];
      delete removed[weakLoginKey(account)];
    }
    if (account.uid) {
      delete removed[uidKey(account)];
      delete removed[weakUidKey(account)];
    }
    accounts[id] = account;
    // 数量上限在合并后由 collapse 处理，否则重新登录的临时条目会挤掉别的账号。
    return { id: id, state: { accounts: accounts, removed: removed }, changed: changed };
  }

  // 写回查到的账号 ID、昵称和会员信息，并合并同一账号的记录；返回合并后的键。
  function applyProfile(account, profile) {
    var state = readState();
    var id = findSession(state.accounts, account.type, account.primary);
    if (!id) return "";
    var current = state.accounts[id];
    var found = (!!profile.ucid && profile.ucid !== current.ucid) || (!!profile.member && !current.member);
    state.accounts[id] = Object.assign({}, current, {
      ucid: profile.ucid || current.ucid,
      nickname: profile.nickname || current.nickname || "",
      member: profile.member || current.member || null
    });
    // 时间相同时刚抓到的这条排在最后，以它的凭据为准。
    var others = Object.keys(state.accounts).filter(function (key) { return key !== id; });
    var accounts = collapse(others.concat(id).map(function (key) { return state.accounts[key]; }));
    var merged = findSession(accounts, account.type, account.primary);
    delete state.removed[merged];
    // 新查到的账号 ID 和会员信息要补到云端；清掉已传标记，这次上传失败时之后还会重试。
    if (found && merged) delete accounts[merged].syncedHash;
    writeState({ accounts: accounts, removed: state.removed });
    return merged;
  }

  // 上传记录带上目标配置：换了 CookieCloud 配置后，之前的记录自然失效。
  function uploadMark(config, value) {
    var target = config ? [config.host, config.uuid, config.password] : [];
    return md5Hex(JSON.stringify(target.concat(value)));
  }

  // 同一账号可能有多个登录会话交替发请求，保留最近几个会话的时间。
  function remember(times, key, now) {
    var next = Object.assign({}, plainObject(times));
    next[key] = now;
    var out = {};
    Object.keys(next).sort(function (a, b) { return next[b] - next[a]; }).slice(0, SESSION_LIMIT)
      .forEach(function (name) { out[name] = next[name]; });
    return out;
  }

  function within(times, key, now, interval) {
    var at = plainObject(times)[key];
    return typeof at === "number" && now - at < interval;
  }

  function uploadDue(account, config, now) {
    if (account.syncedHash === uploadMark(config, account.cookie)) return false;
    var session = uploadMark(config, account.primary);
    return !within(account.synced, session, now, REFRESH_INTERVAL) && !within(account.attempted, session, now, RETRY_INTERVAL);
  }

  function nicknameOf(account, accounts) {
    if (account.nickname || !account.ucid) return account.nickname || "";
    var named = Object.keys(accounts).filter(function (id) { return accounts[id].ucid === account.ucid && accounts[id].nickname; })[0];
    return named ? accounts[named].nickname : "";
  }

  // 本条加上同一账号 ID 的其他凭据。
  function relatives(account, accounts) {
    return [account].concat(Object.keys(accounts).map(function (id) { return accounts[id]; })
      .filter(function (other) { return account.ucid && other.ucid === account.ucid; }));
  }

  // 备注取最后一次修改的那条，清空也算修改。
  function noteOf(account, accounts) {
    var note = relatives(account, accounts).reduce(function (latest, other) {
      return String(other.remarkAt || "") > String(latest.remarkAt || "") ? other : latest;
    }, account);
    return { remark: note.remark || "", remarkAt: note.remarkAt || "" };
  }

  // 会员信息只能用网页 Cookie 查，登录信息只能从 App 读到，两种条目互相沿用。
  function sharedOf(account, accounts, type, field) {
    return relatives(account, accounts).reduce(function (found, other) {
      return other.type === type ? newest(found, other[field]) : found;
    }, null);
  }

  function memberOf(account, accounts) { return sharedOf(account, accounts, "web", "member"); }

  function loginOf(account, accounts) { return sharedOf(account, accounts, "app", "login"); }

  function capacity(value) {
    return typeof value === "number" && isFinite(value) && value >= 0 ? value : null;
  }

  function memberInfo(type, total, used, at) {
    var info = { type: cleanLabel(type, 32), total: capacity(total), used: capacity(used), at: cleanLabel(at, 32) };
    return info.type || info.total !== null || info.used !== null ? info : null;
  }

  function formatSize(bytes) {
    var units = ["B", "KB", "MB", "GB", "TB", "PB"];
    var value = bytes, index = 0;
    while (value >= 1024 && index < units.length - 1) { value /= 1024; index++; }
    return Math.round(value * 10) / 10 + " " + units[index];
  }

  function memberText(member) {
    if (!member) return "";
    var parts = member.type ? [member.type] : [];
    if (member.used !== null && member.total !== null) parts.push("已用 " + formatSize(member.used) + " / " + formatSize(member.total));
    return parts.join(" · ");
  }

  function accountLabel(account, accounts) {
    var login = loginOf(account, accounts) || {};
    return noteOf(account, accounts).remark || nicknameOf(account, accounts) || login.phone || login.nickname ||
      (account.type === "app" ? "App 账号" : "网页账号");
  }

  function typeLabel(type) { return type === "app" ? "签到参数" : "网页 Cookie"; }

  function accountPayload(accounts) {
    return {
      version: 1,
      accounts: orderedAccounts(accounts).map(function (account) {
        var member = memberOf(account, accounts) || {};
        var login = loginOf(account, accounts) || {};
        var note = noteOf(account, accounts);
        return {
          id: account.id, type: account.type, account_id: account.ucid || "", nickname: nicknameOf(account, accounts),
          remark: note.remark, remark_at: note.remarkAt,
          login_account: login.account || "", phone: login.phone || "", nickname_mask: login.nickname || "",
          login_type: login.type || "", login_updated_at: login.at || "",
          member_type: member.type || "", total_capacity: capacity(member.total), used_capacity: capacity(member.used),
          member_updated_at: member.at || "",
          cookie: account.cookie, updated_at: account.updatedAt || ""
        };
      })
    };
  }

  function cookie(name, value) {
    return {
      domain: DOMAIN, name: name, value: value, path: "/", secure: true, httpOnly: false,
      sameSite: "unspecified", session: false, hostOnly: false,
      expirationDate: Math.floor(Date.now() / 1000) + 400 * 24 * 3600
    };
  }

  function cloudAccounts(payload) {
    var texts = [];
    var bucket = plainObject(payload.local_storage_data)[STORAGE_DOMAIN];
    if (bucket && bucket.quark_accounts) texts.push(bucket.quark_accounts);
    var found = [];
    texts.forEach(function (text) {
      var parsed;
      try { parsed = JSON.parse(text); } catch (error) { return; }
      var accounts = parsed && Array.isArray(parsed.accounts) ? parsed.accounts : [];
      accounts.forEach(function (item) {
        if (!item || (item.type !== "web" && item.type !== "app") || !validCredential(item.cookie)) return;
        var account = hydrate({
          type: item.type, cookie: item.cookie, nickname: cleanLabel(item.nickname, 64),
          ucid: UCID_PATTERN.test(item.account_id || "") ? item.account_id : "", updatedAt: cleanLabel(item.updated_at, 32),
          remark: cleanLabel(item.remark, REMARK_LIMIT), remarkAt: cleanLabel(item.remark_at, 32),
          member: item.type === "web" ? memberInfo(item.member_type, item.total_capacity, item.used_capacity, item.member_updated_at) : null,
          login: item.type === "app" ? loginInfo(item.login_account, item.phone, item.nickname_mask, item.login_type, item.login_updated_at) : null
        });
        found.push(Object.assign(account, { id: accountId(account) }));
      });
    });
    return found;
  }

  // 云端与本机按账号合并，取较新的一份；本机删除过且云端未更新的账号丢弃。
  function mergeAccounts(payload, accounts, removed) {
    var kept = cloudAccounts(payload).filter(function (item) {
      var keys = [item.id, sessionId(item.type, item.primary)];
      if (item.uid) keys.push(item.ucid ? uidKey(item) : weakUidKey(item));
      if (item.login) keys.push(item.ucid ? loginKey(item) : weakLoginKey(item));
      return !keys.some(function (key) { return removed[key] && item.updatedAt <= removed[key]; });
    });
    return collapse(kept.concat(Object.keys(accounts).map(function (id) { return accounts[id]; })));
  }

  // .quark.cn 下只放最新网页账号的真实 Cookie，整域拼接即可直接使用。
  function quarkCookies(current, previous, accounts) {
    var latest = orderedAccounts(accounts).filter(function (account) { return account.type === "web"; })[0];
    var pairs = latest ? cookiePairs(latest.cookie) : {};
    var dropped = previous.filter(function (item) { return item.type === "web" && !accounts[item.id]; })
      .map(function (item) { return cookiePairs(item.cookie); });
    var list = current.filter(function (item) {
      if (!item || typeof item !== "object") return false;
      var name = String(item.name || "");
      var auth = AUTH_COOKIES.indexOf(name) >= 0;
      if (latest) return !auth && !Object.prototype.hasOwnProperty.call(pairs, name);
      return !(auth && dropped.some(function (old) { return old[name] === item.value; }));
    });
    return list.concat(Object.keys(pairs).map(function (name) { return cookie(name, pairs[name]); }));
  }

  function buildPayload(existing, accounts) {
    var payload = Object.assign({}, plainObject(existing));
    var cookies = Object.assign({}, plainObject(payload.cookie_data));
    cookies[DOMAIN] = quarkCookies(Array.isArray(cookies[DOMAIN]) ? cookies[DOMAIN] : [], cloudAccounts(payload), accounts);
    var storage = Object.assign({}, plainObject(payload.local_storage_data));
    var bucket = Object.assign({}, plainObject(storage[STORAGE_DOMAIN]));
    if (Object.keys(accounts).length) bucket.quark_accounts = JSON.stringify(accountPayload(accounts));
    else delete bucket.quark_accounts;
    storage[STORAGE_DOMAIN] = bucket;
    payload.cookie_data = cookies;
    payload.local_storage_data = storage;
    payload.update_time = new Date().toISOString();
    return payload;
  }

  function httpRequest(options, callback) {
    var done = false;
    var timer = typeof setTimeout === "function" ? setTimeout(function () { finish(new Error("请求超时")); }, options.timeout || REQUEST_TIMEOUT) : null;
    function finish(error, status, text) {
      if (done) return;
      done = true;
      if (timer && typeof clearTimeout === "function") clearTimeout(timer);
      callback(error, status, text);
    }
    try {
      var headers = Object.assign({ Accept: "application/json" }, options.headers);
      // 不用客户端的 Cookie 缓存：查另一个账号时不能带上一个账号的 Cookie。
      var request = { url: options.url, headers: headers, "auto-cookie": false, opts: { "auto-cookie": false } };
      if (options.body != null) { request.body = options.body; headers["Content-Type"] = "application/json"; }
      if (typeof $task !== "undefined" && $task && typeof $task.fetch === "function") {
        request.method = options.method;
        $task.fetch(request).then(function (response) {
          finish(null, response && (response.statusCode || response.status), response && response.body);
        }, function (error) { finish(error || new Error("网络请求失败")); });
        return;
      }
      if (typeof $httpClient !== "undefined" && $httpClient) {
        var client = options.method === "GET" ? $httpClient.get : $httpClient.post;
        client.call($httpClient, request, function (error, response, data) {
          finish(error, response && (response.status || response.statusCode), data);
        });
        return;
      }
      finish(new Error("当前客户端不能发起 HTTP 请求"));
    } catch (error) { finish(error); }
  }

  // 取不到账号 ID（空网盘、接口异常）时按 __uid 或登录凭据区分。
  function fetchUcid(account, wanted, callback) {
    if (!wanted) { callback(""); return; }
    var options = { method: "GET", url: WEB_LIST_URL, headers: { Cookie: account.cookie, Referer: "https://pan.quark.cn/" }, timeout: NICKNAME_TIMEOUT };
    if (account.type === "app") {
      var pairs = cookiePairs(account.cookie);
      var query = ["kps", "sign", "vcode"].map(function (name) { return name + "=" + encodeURIComponent(pairs[name]); }).join("&");
      options = { method: "GET", url: APP_LIST_URL + "&" + query, timeout: NICKNAME_TIMEOUT };
    }
    httpRequest(options, function (error, status, text) {
      var owners = [];
      try {
        owners = JSON.parse(text).data.list.map(function (item) { return String(item.owner_ucid || ""); })
          .filter(function (owner) { return owner && owner !== "0"; });
      } catch (parseError) {}
      // 根目录里混有他人的条目时无法判断，按取不到处理。
      var agreed = owners.every(function (owner) { return owner === owners[0]; });
      var ucid = agreed ? owners[0] || "" : "";
      callback(!error && UCID_PATTERN.test(ucid) ? ucid : "");
    });
  }

  // 昵称只用于区分账号，取不到时照常上传。
  function fetchNickname(account, wanted, callback) {
    if (!wanted || account.type !== "web" || account.nickname) { callback(""); return; }
    httpRequest({ method: "GET", url: NICKNAME_URL, headers: { Cookie: account.cookie }, timeout: NICKNAME_TIMEOUT }, function (error, status, text) {
      var nickname = "";
      try { nickname = cleanLabel(JSON.parse(text).data.nickname, 64); } catch (parseError) {}
      callback(error ? "" : nickname);
    });
  }

  // 会员类型和容量仅供辨认账号，取不到时照常上传。
  function fetchMember(account, wanted, callback) {
    if (!wanted || account.type !== "web") { callback(null); return; }
    var options = { method: "GET", url: MEMBER_URL, headers: { Cookie: account.cookie, Referer: "https://pan.quark.cn/" }, timeout: NICKNAME_TIMEOUT };
    httpRequest(options, function (error, status, text) {
      var member = null;
      try {
        var data = JSON.parse(text).data;
        member = memberInfo(data.member_type, data.total_capacity, data.use_capacity, new Date().toISOString());
      } catch (parseError) {}
      callback(error ? null : member);
    });
  }

  // 昵称和会员信息并行查询，不增加脚本总耗时。
  function fetchProfile(account, wantNickname, wantMember, callback) {
    var profile = {};
    var pending = 2;
    function done() { if (--pending === 0) callback(profile); }
    fetchNickname(account, wantNickname, function (nickname) { profile.nickname = nickname; done(); });
    fetchMember(account, wantMember, function (member) { profile.member = member; done(); });
  }

  // 只有 404 表示云端还没有数据；其他无法识别的响应一律停止，避免整份覆盖。
  function parseCloud(config, status, text) {
    var code = Number(status);
    var body = typeof text === "string" ? text.trim() : "";
    if (code === 404) return { payload: {}, cryptoType: "legacy" };
    if (!code || code < 200 || code >= 300) throw new Error("读取 CookieCloud 失败（HTTP " + code + "），未覆盖");
    var parsed;
    try { parsed = JSON.parse(body); }
    catch (error) { throw new Error("CookieCloud 响应不是 JSON（HTTP " + code + "），未覆盖"); }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("CookieCloud 响应无法识别，已停止上传");
    var cryptoType = parsed.crypto_type === "aes-128-cbc-fixed" ? "aes-128-cbc-fixed" : "legacy";
    if (typeof parsed.encrypted !== "string") {
      if (!parsed.cookie_data || typeof parsed.cookie_data !== "object") throw new Error("CookieCloud 响应无法识别，已停止上传");
      return { payload: parsed, cryptoType: cryptoType };
    }
    var payload = JSON.parse(decryptCookieCloud(parsed.encrypted, config.uuid, config.password, cryptoType));
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("CookieCloud 数据格式无效");
    return { payload: payload, cryptoType: cryptoType };
  }

  function asError(error) {
    if (error instanceof Error) return error;
    return new Error(typeof error === "string" && error ? error : "请求失败");
  }

  function uploadAccounts(config, callback) {
    var snapshot = readState();
    function fail(error) { callback(error, 0, snapshot, {}); }
    httpRequest({ method: "GET", url: config.host + "/get/" + encodeURIComponent(config.uuid) }, function (error, status, text) {
      if (error) { fail(asError(error)); return; }
      var cloud;
      try { cloud = parseCloud(config, status, text); }
      catch (readError) {
        var readMessage = readError && readError.message ? String(readError.message) : "";
        fail(new Error(/未覆盖|已停止上传|格式无效/.test(readMessage) ? readMessage : "已有数据无法解密，未覆盖 CookieCloud"));
        return;
      }
      var body, count, merged;
      try {
        snapshot = readState();
        merged = mergeAccounts(cloud.payload, snapshot.accounts, snapshot.removed);
        count = Object.keys(merged).length;
        var plain = JSON.stringify(buildPayload(cloud.payload, merged));
        if (plain.length > BODY_LIMIT) { fail(new Error("合并后的 CookieCloud 数据过大，已停止上传")); return; }
        body = JSON.stringify({
          uuid: config.uuid,
          encrypted: encryptCookieCloud(plain, config.uuid, config.password, cloud.cryptoType),
          crypto_type: cloud.cryptoType
        });
      } catch (buildError) { fail(new Error("上传数据生成失败")); return; }
      httpRequest({ method: "POST", url: config.host + "/update", body: body }, function (postError, postStatus, postText) {
        if (postError) { fail(asError(postError)); return; }
        var code = Number(postStatus);
        var result = null;
        try { result = JSON.parse(postText); } catch (parseError) { result = null; }
        var plainDone = String(postText || "").trim() === "done";
        if (code >= 200 && code < 300 && ((result && result.action === "done") || plainDone)) callback(null, count, snapshot, merged);
        else if (result || plainDone) fail(new Error("上传被拒绝（HTTP " + code + "）"));
        else fail(new Error("上传响应无效（HTTP " + code + "）"));
      });
    });
  }

  // 记下实际传上去的那份；上传期间 Cookie 有变化时哈希不同，按节流规则再传。
  // 另一台设备上改过的备注随这次上传写回本机，之后能在配置页看到和清空。
  function settleUpload(config, snapshot, uploaded) {
    var state = readState();
    var now = Date.now();
    Object.keys(snapshot.accounts).forEach(function (key) {
      var sent = snapshot.accounts[key];
      var id = findSession(state.accounts, sent.type, sent.primary);
      if (!id) return;
      var account = state.accounts[id];
      var match = uploaded[findSession(uploaded, sent.type, sent.primary)];
      var note = match ? noteOf(match, uploaded) : null;
      state.accounts[id] = Object.assign({}, account, note && note.remarkAt > String(account.remarkAt || "") ? note : null, {
        syncedHash: uploadMark(config, sent.cookie),
        synced: remember(account.synced, uploadMark(config, sent.primary), now)
      });
    });
    Object.keys(snapshot.removed).forEach(function (id) {
      if (state.removed[id] === snapshot.removed[id]) delete state.removed[id];
    });
    writeState(state);
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[char];
    });
  }

  function mask(account) {
    var pairs = cookiePairs(account.cookie);
    var text = String((account.type === "app" ? pairs.kps : pairs.__pus) || "");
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

  function hiddenForm(csrf, action, button, extra) {
    return "<form method=\"post\"><input type=\"hidden\" name=\"csrf\" value=\"" + csrf + "\"><input type=\"hidden\" name=\"action\" value=\"" +
      action + "\">" + (extra || "") + "<button type=\"submit\">" + button + "</button></form>";
  }

  function modeSection(options) {
    var label = "<p>上传方式：" + (options.always ? "每次抓到请求都上传" : "默认（同一登录最多每小时一次）");
    if (options.fromArgument) return label + "，由 Loon 插件开关控制。</p>";
    return label + "</p>" + hiddenForm(options.csrf, "mode", options.always ? "改回默认" : "改为每次都上传",
      "<input type=\"hidden\" name=\"always\" value=\"" + (options.always ? "0" : "1") + "\">");
  }

  function renderPage(options) {
    var config = options.config;
    var rows = orderedAccounts(options.accounts).map(function (account) {
      var idField = "<input type=\"hidden\" name=\"account\" value=\"" + escapeHtml(account.id) + "\">";
      var login = loginOf(account, options.accounts) || {};
      var details = [login.phone, memberText(memberOf(account, options.accounts))].filter(Boolean).join(" · ");
      var name = nicknameOf(account, options.accounts) || login.nickname || (account.type === "app" ? "App 账号" : "网页账号");
      var remark = idField + "<input name=\"remark\" maxlength=\"" + REMARK_LIMIT + "\" placeholder=\"备注：手机号或账号名\" value=\"" +
        escapeHtml(noteOf(account, options.accounts).remark) + "\">";
      return "<tr><td>" + escapeHtml(name) + (details ? "<br><small>" + escapeHtml(details) + "</small>" : "") +
        hiddenForm(options.csrf, "remark", "保存备注", remark) + "</td><td>" + typeLabel(account.type) +
        "</td><td>" + escapeHtml(mask(account)) + "</td><td>" + (account.syncedHash === uploadMark(config, account.cookie) ? "已上传" : "未上传") +
        "</td><td>" + hiddenForm(options.csrf, "delete", "删除", idField) + "</td></tr>";
    }).join("");
    var status = options.status && options.status.message ? "<p class=\"" + (options.status.ok ? "ok" : "err") + "\">" +
      escapeHtml(options.status.message) + "</p>" : "";
    var banner = options.error ? "<p class=\"err\">" + escapeHtml(options.error) + "</p>" : "";
    return "<!DOCTYPE html><html lang=\"zh-CN\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">" +
      "<title>夸克网盘 CookieCloud</title><style>body{font:16px -apple-system,sans-serif;margin:0;background:#f6f7f9;color:#172033}" +
      "main{max-width:42rem;margin:auto;padding:1.25rem}form,table{width:100%;background:#fff;border-radius:12px;padding:1rem;margin:.75rem 0;box-sizing:border-box}" +
      "label{display:block;margin:.7rem 0 .25rem}input{width:100%;box-sizing:border-box;padding:.6rem;border:1px solid #ccc;border-radius:8px}" +
      "button{padding:.55rem .8rem;border:0;border-radius:8px;background:#1677ff;color:#fff;white-space:nowrap}table{border-collapse:collapse}td form{padding:0;margin:0}" +
      "td,th{padding:.45rem;border-bottom:1px solid #eee;text-align:left;font-size:.9rem}.ok{color:#067647}.err{color:#b42318}</style></head>" +
      "<body><main><h1>夸克网盘 CookieCloud</h1><p>提取本机的网页 Cookie 和 App 签到参数，合并进你自己的 CookieCloud。密码只保存在本机。Loon 插件参数里已填写的项会优先使用。</p>" +
      banner + status +
      "<form method=\"post\"><input type=\"hidden\" name=\"csrf\" value=\"" + options.csrf + "\"><input type=\"hidden\" name=\"action\" value=\"save\">" +
      "<label>服务器地址</label><input name=\"host\" autocomplete=\"off\" value=\"" + escapeHtml(config ? config.host : "") + "\" placeholder=\"https://cookie.example.com\">" +
      "<label>UUID</label><input name=\"uuid\" autocomplete=\"off\" value=\"" + escapeHtml(config ? config.uuid : "") + "\">" +
      "<label>密码" + (config ? "（已保存，留空则不修改）" : "") + "</label><input name=\"password\" type=\"password\" autocomplete=\"new-password\">" +
      "<p><button type=\"submit\">保存配置</button></p></form>" +
      hiddenForm(options.csrf, "sync", "立即上传") +
      modeSection(options) +
      (rows ? "<table><tr><th>账号</th><th>类型</th><th>凭据</th><th>状态</th><th></th></tr>" + rows + "</table>" : "<p>尚未提取到账号。网页 Cookie：用 Safari 登录 pan.quark.cn。签到参数：打开夸克 App 的网盘签到页。</p>") +
      "<p>全部账号在 <code>local_storage_data</code> 的 <code>pan.quark.cn</code> → <code>quark_accounts</code>；最新网页账号的 Cookie 另写在 <code>.quark.cn</code>。</p></main></body></html>";
  }

  function finishResponse(body) {
    var headers = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" };
    if (typeof $task !== "undefined" || typeof $prefs !== "undefined") complete({ status: "HTTP/1.1 200 OK", headers: headers, body: body });
    else complete({ response: { status: 200, headers: headers, body: body } });
  }

  function showFailure() {
    finishResponse("<!DOCTYPE html><html lang=\"zh-CN\"><head><meta charset=\"utf-8\"></head><body>" +
      "<p>配置页执行出错，本次提交没有发送到夸克。请刷新页面后重试。</p></body></html>");
  }

  function showPage(error) {
    try {
      finishResponse(renderPage({
        config: readConfig(), accounts: readState().accounts, status: readJson(STATUS_KEY), error: error || "", csrf: csrfToken(),
        always: alwaysUpload(), fromArgument: !!readArgument().always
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

  function syncAndShow(config, success) {
    uploadAccounts(config, function (error, count, snapshot, uploaded) {
      try {
        if (!error) settleUpload(config, snapshot, uploaded);
        var message = error ? error.message : success(count);
        writeStatus(!error, message); notify(message);
        showPage("");
      } catch (callbackError) { showFailure(); }
    });
  }

  function deleteAccount(id) {
    var state = readState();
    if (!Object.prototype.hasOwnProperty.call(state.accounts, id)) { showPage("账号不存在"); return; }
    var account = state.accounts[id];
    var deletedAt = new Date().toISOString();
    var keys = [id, accountId(account)].concat(account.sessions.map(function (session) { return sessionId(account.type, session); }));
    if (account.ucid && account.uid) keys.push(weakUidKey(account));
    if (account.login && account.ucid) keys.push(weakLoginKey(account));
    keys.forEach(function (key) { state.removed[key] = deletedAt; });
    delete state.accounts[id];
    if (!writeState(state)) { showPage("本地账号删除失败"); return; }
    var config = readConfig();
    if (!config) { writeStatus(true, "已在本地删除账号"); showPage(""); return; }
    syncAndShow(config, function () { return "已删除并同步到 CookieCloud"; });
  }

  function setRemark(id, text) {
    var state = readState();
    if (!Object.prototype.hasOwnProperty.call(state.accounts, id)) { showPage("账号不存在"); return; }
    var remark = cleanLabel(text, REMARK_LIMIT);
    // 没改内容就保存时不记时间，避免空输入框盖掉另一台设备填的备注。
    if (remark === noteOf(state.accounts[id], state.accounts).remark) { showPage("备注没有变化"); return; }
    var next = Object.assign({}, state.accounts[id], { remark: remark, remarkAt: new Date().toISOString() });
    delete next.syncedHash;
    state.accounts[id] = next;
    if (!writeState(state)) { showPage("备注保存失败"); return; }
    var config = readConfig();
    if (!config) { writeStatus(true, "已在本地保存备注"); showPage(""); return; }
    syncAndShow(config, function () { return "备注已保存并上传"; });
  }

  function syncAccounts() {
    var config = readConfig();
    if (!config) { showPage("请先保存 CookieCloud 配置"); return; }
    var state = readState();
    if (!Object.keys(state.accounts).length && !Object.keys(state.removed).length) { showPage("本机没有账号，未上传"); return; }
    syncAndShow(config, function (count) { return "已上传，云端共 " + count + " 项"; });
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
    if (form.action === "remark") { setRemark(form.account || "", form.remark || ""); return; }
    if (form.action === "mode") {
      showPage(storageWrite(ALWAYS_KEY, form.always === "1" ? "1" : "0") ? "" : "上传方式保存失败");
      return;
    }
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

  // 每次都上传时服务器故障会让请求连续失败，失败提醒 10 分钟内只弹一次。
  function mayAlert() {
    if (!alwaysUpload()) return true;
    var now = Date.now();
    if (now - Number(storageRead(ALERT_KEY)) < RETRY_INTERVAL) return false;
    storageWrite(ALERT_KEY, String(now));
    return true;
  }

  // 该登录第一次上传成功才弹通知；以回调时的记录为准，失败后恢复也能提醒到。
  function firstSuccess(config, login) {
    var accounts = readState().accounts;
    var account = accounts[findSession(accounts, login.type, login.primary)];
    return !!account && plainObject(account.synced)[uploadMark(config, login.primary)] === undefined;
  }

  function uploadCaptured(config, id, login) {
    var accounts = readState().accounts;
    var account = accounts[id];
    if (!account) { complete({}); return; }
    var label = "「" + accountLabel(account, accounts) + "」" + typeLabel(account.type);
    uploadAccounts(config, function (error, count, snapshot, uploaded) {
      try {
        if (error) {
          writeStatus(false, error.message);
          if (mayAlert()) notify(label + "上传失败：" + error.message);
        }
        else {
          var announce = firstSuccess(config, login);
          settleUpload(config, snapshot, uploaded);
          writeStatus(true, "已上传，云端共 " + count + " 项");
          if (announce) notify("已上传" + label + "，云端共 " + count + " 项");
        }
      } finally { complete({}); }
    });
  }

  function handleCapture(captured) {
    if (!captured) { complete({}); return; }
    var result = upsertAccount(readState(), captured);
    var id = result.id;
    var account = result.state.accounts[id];
    var now = Date.now();
    var config = readConfig();
    var session = uploadMark(config, account.primary);
    // 开关打开时跳过节流和内容比较；没有配置时没有可上传的目标，仍按默认处理。
    var always = !!config && alwaysUpload();
    var routine = uploadDue(account, config, now);
    var due = always || routine;
    // 缺账号 ID 或会员信息时单独按节流补查，已上传过的凭据也能补上。
    var missing = !account.ucid || (account.type === "web" && !account.member);
    var lookup = missing && !within(account.looked, session, now, REFRESH_INTERVAL);
    if (!due && !result.changed && !lookup) { complete({}); return; }
    // 发请求前先记下尝试时间，同一页面的并发请求不会重复查询和上传。
    var times = {};
    if (due) times.attempted = remember(account.attempted, session, now);
    if (lookup) times.looked = remember(account.looked, session, now);
    result.state.accounts[id] = Object.assign({}, account, times);
    if (!writeState(result.state)) { notify("凭据已提取，但本地保存失败"); complete({}); return; }
    if (!due && !lookup) { complete({}); return; }
    fetchUcid(account, lookup && !account.ucid, function (ucid) {
      // 昵称和会员信息仍按默认节流，取不到时不会每个请求都查。
      fetchProfile(account, routine || !!ucid, routine || (lookup && !account.member), function (profile) {
        if (!due && !ucid && !(profile.member && !account.member)) { complete({}); return; }
        try {
          var merged = applyProfile(account, { ucid: ucid, nickname: profile.nickname, member: profile.member });
          if (config) { uploadCaptured(config, merged, captured); return; }
          writeStatus(false, "已在本地保存账号，尚未配置 CookieCloud");
          notify("已保存" + typeLabel(captured.type) + "，请先打开配置页填写 CookieCloud");
          complete({});
        } catch (error) { complete({}); }
      });
    });
  }

  // 登录信息写到对应的 App 账号上；账号还没抓到时先缓存，抓到签到参数时带上。
  function handleLogin(captured) {
    if (!captured) { complete({}); return; }
    var cached = readLogins()[captured.session];
    var info = sameLoginInfo(cached, captured.info) ? cached : captured.info;
    if (info !== cached) saveLogin(captured.session, info);
    var state = readState();
    var id = findSession(state.accounts, "app", captured.session);
    if (!id) { complete({}); return; }
    var account = state.accounts[id];
    var changed = !sameLoginInfo(account.login, info);
    var config = readConfig();
    var now = Date.now();
    var due = !!config && (alwaysUpload() || changed || uploadDue(account, config, now));
    if (!changed && !due) { complete({}); return; }
    var next = Object.assign({}, account, { login: info });
    if (due) next.attempted = remember(account.attempted, uploadMark(config, account.primary), now);
    var others = Object.keys(state.accounts).filter(function (key) { return key !== id; }).map(function (key) { return state.accounts[key]; });
    var accounts = collapse(others.concat(next));
    var merged = findSession(accounts, "app", captured.session);
    if (!merged) { complete({}); return; }
    if (changed) delete accounts[merged].syncedHash;
    delete state.removed[merged];
    delete state.removed[loginKey(next)];
    delete state.removed[weakLoginKey(next)];
    if (!writeState({ accounts: accounts, removed: state.removed })) { notify("登录信息已读取，但本地保存失败"); complete({}); return; }
    // App 重新登录后可能仍用旧 kps 请求登录历史，按合并后账号的当前登录判断是否提醒过。
    if (due) uploadCaptured(config, merged, accounts[merged]);
    else complete({});
  }

  function headerValue(headers, name) {
    var keys = Object.keys(plainObject(headers));
    for (var i = 0; i < keys.length; i++) if (keys[i].toLowerCase() === name) return headers[keys[i]];
    return "";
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
    var always = argumentText(raw.always, true);
    return {
      host: argumentText(raw.host, true), uuid: argumentText(raw.uuid, true), password: argumentText(raw.password, false),
      always: always === "true" || always === "false" ? always : ""
    };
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
    var url = typeof request.url === "string" ? request.url : "";
    var target = url.toLowerCase();
    var isConfig = CONFIG_RE.test(target);
    try {
      applyArgument();
      if (isConfig) handleConfig(request);
      else if (LOGIN_RE.test(target)) handleLogin(extractLogin(url, typeof $response === "object" && $response ? $response.body : ""));
      else if (WEB_RE.test(target)) handleCapture(extractWeb(headerValue(request.headers, "cookie")));
      else if (APP_RE.test(target)) handleCapture(extractApp(url));
      else complete({});
    } catch (error) {
      if (isConfig) showFailure();
      else complete({});
    }
  }

  var api = {
    WEB_PATTERN: WEB_PATTERN, APP_PATTERN: APP_PATTERN, CONFIG_PATTERN: CONFIG_PATTERN, LOGIN_PATTERN: LOGIN_PATTERN,
    encryptCookieCloud: encryptCookieCloud, decryptCookieCloud: decryptCookieCloud,
    extractWeb: extractWeb, extractApp: extractApp, buildPayload: buildPayload, normalizeHost: normalizeHost
  };
  if (typeof module !== "undefined" && module.exports && typeof process !== "undefined" && process.versions && process.versions.node) {
    module.exports = api;
    return;
  }
  main();
})();

// Last updated: 2026-12-16 10:40
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const root = path.resolve(__dirname, "../../..");
const cdn = "https://cdn.jsdelivr.net/gh/fansys/scripts@main/Scripts/lingoDuo/";
const basics = [
  "QuantumultX/lingoDuo.conf",
  "Shadowrocket/lingoDuo.sgmodule",
  "Surge/lingoDuo.sgmodule",
  "Loon/lingoDuo.plugin"
];
const enhanced = "Loon/lingoDuo-enhanced.plugin";
const basicScript = "lingoDuo-xaM.js";
const enhancedScripts = ["lingoDuo-xaM-enhanced.js", "lingoDuo-time-modifier.js", "lingoDuo-clear.js"];

for (const config of [...basics, enhanced]) {
  test(`${config}: subscription references its own version's scripts`, () => {
    const text = fs.readFileSync(path.join(root, config), "utf8");
    const urls = text.match(/https:\/\/[^\s",]+\.js\b/g) || [];
    const expected = config === enhanced ? enhancedScripts : [basicScript];
    assert.deepEqual(urls, expected.map(name => cdn + name));
    assert.match(text, /^hostname = .*ios-api-\*\.duolingo\.com/m);
    assert.equal(text.includes("stories.duolingo.com"), config === enhanced);
    if (config === enhanced) {
      assert.match(text, /^\[Argument\]$/m);
      assert.match(text, /enable=\$\{timer_switch\}/);
      assert.match(text, /enable=\$\{instant_clear\}/);
    } else {
      assert.doesNotMatch(text, /^\[Argument\]$|live-ops-challenges|api2\\\/stories/m);
    }
  });
}

function execute(name, body, args) {
  const filename = path.join(root, "Scripts", "lingoDuo", name);
  const source = fs.readFileSync(filename, "utf8");
  const output = [];
  vm.runInNewContext(source, {
    $response: { body: JSON.stringify(body) },
    $argument: args,
    $done: result => output.push(result.body === undefined ? null : JSON.parse(result.body))
  }, { filename, timeout: 1000 });
  assert.equal(output.length, 1);
  return output[0];
}

test("basic and enhanced profile scripts follow upstream batch handling", () => {
  const profile = { id: 42, shopItems: [], trackingProperties: {} };
  for (const name of [basicScript, enhancedScripts[0]]) {
    const result = execute(name, { responses: [{ body: JSON.stringify(profile) }, { body: profile }] });
    assert.equal(JSON.parse(result.responses[0].body).subscriberLevel, "GOLD");
    assert.deepEqual(result.responses[1].body, profile);
    assert.equal(execute(name, { responses: [{ body: profile, headers: { etag: "cached" } }, { body: profile }] }), null);
  }
});

test("enhanced timer and clear scripts preserve upstream edge behavior", () => {
  const timer = execute(enhancedScripts[1], { liveOpsChallenges: [{ initialTime: 90 }] }, { timer_mins: "2.5" });
  assert.equal(timer.liveOpsChallenges[0].initialTime, 120);
  const session = execute(enhancedScripts[2], { type: "MATCH_PRACTICE", challenges: [1], elements: [2] });
  assert.deepEqual(session, { type: "MATCH_PRACTICE", challenges: [1], elements: [] });
});

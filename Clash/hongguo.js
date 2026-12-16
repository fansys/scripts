// Last updated: 2026-12-16 10:40
// FlClash 覆写脚本：在现有配置前置红果短剧去广告规则集（REJECT）。
// 规则集：https://cdn.jsdelivr.net/gh/fansys/scripts@main/Clash/hongguo.yaml
const main = (config) => {
  const ruleProviders = Object.assign({}, config["rule-providers"], {
    hongguo: {
      type: "http",
      behavior: "classical",
      format: "yaml",
      interval: 86400,
      url: "https://cdn.jsdelivr.net/gh/fansys/scripts@main/Clash/hongguo.yaml",
      path: "./ruleset/hongguo.yaml"
    }
  });
  const rules = (config.rules || []).filter((rule) => rule !== "RULE-SET,hongguo,REJECT");
  return Object.assign({}, config, {
    "rule-providers": ruleProviders,
    rules: ["RULE-SET,hongguo,REJECT"].concat(rules)
  });
};

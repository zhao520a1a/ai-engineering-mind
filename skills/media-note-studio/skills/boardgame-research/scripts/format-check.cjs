#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const TIERS = ['夯', '顶级', '人上人', 'NPC', '拉完了'];

const AGE_RE = /^\d+\+$/;
const DURATION_RE = /^(约)?\d+(-\d+)?分钟$/;

// 只拦金额、币种、平台/店铺名和显式价格词。
// 不拦「便宜／贵」这类定性说法，也不拦裸「块／元」——已入库文案里有
// “26块数字牌”“布块和纽扣”，按字符命中会误杀。
const MONEY_RE = /[零一二三四五六七八九十百千两\d][零一二三四五六七八九十百千两\d.]*\s*多?\s*(?:元|块钱|圆)/;
const CURRENCY_TOKENS = [
  '¥', '￥', '$', '€', '£',
  'RMB', 'CNY', 'USD', 'EUR', 'JPY', 'GBP', 'HKD',
  '人民币', '日元', '美元', '欧元', '英镑', '美金', '港币',
];
const PRICE_WORDS = [
  '价格', '价位', '售价', '原价', '现价', '报价', '定价', '单价',
  '含税', '运费', '包邮', '折扣', '打折', '优惠', '促销', '特价', '秒杀',
];
const PLATFORM_WORDS = [
  '淘宝', '天猫', '京东', '拼多多', '闲鱼', '当当', '亚马逊', 'Amazon', 'amazon',
  '集石', '摩点', '旗舰店', '专卖店', '官方店', '代购', '海淘',
];

function parseArgs(argv) {
  const out = {};
  for (const a of argv) {
    const m = a.match(/^--(input|output)=(.+)$/);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

function checkValuePrice(game, value, failures) {
  const hit = [];
  const money = value.match(MONEY_RE);
  if (money) hit.push(money[0]);
  for (const t of [...CURRENCY_TOKENS, ...PRICE_WORDS, ...PLATFORM_WORDS]) {
    if (value.includes(t)) hit.push(t);
  }
  if (hit.length) {
    failures.push({ 游戏: game, 字段: '性价比', 值: value, 原因: `含金额/币种/平台词：${[...new Set(hit)].join('、')}` });
  }
}

function checkTierEnding(game, value, failures) {
  const m = value.match(/「([^」]*)」\s*$/);
  if (!m) {
    failures.push({ 游戏: game, 字段: '性价比', 值: value, 原因: '未以「评级」收尾' });
    return null;
  }
  if (!TIERS.includes(m[1])) {
    failures.push({ 游戏: game, 字段: '性价比', 值: value, 原因: `收尾「${m[1]}」不在五档内（${TIERS.join('＞')}）` });
    return null;
  }
  return m[1];
}

function run(config) {
  const failures = [];
  const warnings = [];
  const tiers = {};
  const rows = Array.isArray(config.rows) ? config.rows : [];

  for (const row of rows) {
    const game = row['游戏'] || row.name || '(未命名)';

    if (row['官方年龄'] != null) {
      const v = String(row['官方年龄']);
      if (!AGE_RE.test(v)) {
        failures.push({ 游戏: game, 字段: '官方年龄', 值: v, 原因: '须为裸数字加加号，如 8+；不带“岁以上”或版本括注' });
      }
    }

    if (row['时长明细'] != null) {
      const v = String(row['时长明细']);
      if (!DURATION_RE.test(v)) {
        failures.push({ 游戏: game, 字段: '时长明细', 值: v, 原因: '须为短区间，如 20-45分钟 / 约15分钟；不带解说' });
      }
    }

    if (row['性价比'] != null) {
      const v = String(row['性价比']);
      checkValuePrice(game, v, failures);
      const tier = checkTierEnding(game, v, failures);
      if (tier) tiers[tier] = (tiers[tier] || 0) + 1;
      if (!v.includes('我')) {
        warnings.push({ 游戏: game, 字段: '性价比', 原因: '缺第一人称取舍句' });
      }
    }
  }

  return {
    success: failures.length === 0,
    checked: rows.length,
    failedCount: failures.length,
    failures,
    warnings,
    tierDistribution: tiers,
    tierLadder: TIERS,
  };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.input || !args.output) {
    console.error('用法：node format-check.cjs --input=<CONFIG_JSON> --output=<NEW_REPORT_JSON>');
    process.exit(2);
  }
  if (fs.existsSync(args.output)) {
    console.error(`输出已存在，拒绝覆盖：${args.output}`);
    process.exit(2);
  }

  let config;
  try {
    config = JSON.parse(fs.readFileSync(path.resolve(args.input), 'utf8'));
  } catch (e) {
    console.error(`输入配置读取失败：${e.message}`);
    process.exit(2);
  }

  const result = run(config);
  const outDir = path.dirname(path.resolve(args.output));
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.resolve(args.output), JSON.stringify(result, null, 2) + '\n', 'utf8');

  console.log(`checked=${result.checked} failed=${result.failedCount} tiers=${JSON.stringify(result.tierDistribution)}`);
  for (const f of result.failures) console.log(`FAIL ${f.游戏} / ${f.字段}：${f.原因}`);
  for (const w of result.warnings) console.log(`WARN ${w.游戏} / ${w.字段}：${w.原因}`);
  process.exit(result.success ? 0 : 1);
}

if (require.main === module) main();

module.exports = { run, TIERS, AGE_RE, DURATION_RE, MONEY_RE, CURRENCY_TOKENS, PRICE_WORDS, PLATFORM_WORDS };

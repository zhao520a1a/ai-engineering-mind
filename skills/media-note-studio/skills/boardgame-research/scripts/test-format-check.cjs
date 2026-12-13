'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { run, TIERS } = require('./format-check.cjs');

test('官方年龄接受裸 N+，拒绝岁数解说与括注', () => {
  const good = run({ rows: [{ 游戏: '卡卡颂', 官方年龄: '7+' }, { 游戏: '展翅翱翔', 官方年龄: '14+' }] });
  assert.equal(good.success, true);

  const bad = run({ rows: [
    { 游戏: 'A', 官方年龄: '8岁以上' },
    { 游戏: 'B', 官方年龄: '7岁及以上（基础版）' },
    { 游戏: 'C', 官方年龄: '10' },
  ] });
  assert.equal(bad.success, false);
  assert.equal(bad.failedCount, 3);
  assert.ok(bad.failures.every((f) => f.字段 === '官方年龄'));
});

test('时长明细接受短区间，拒绝教学解说', () => {
  const good = run({ rows: [
    { 游戏: 'A', 时长明细: '20-45分钟' },
    { 游戏: 'B', 时长明细: '约15分钟' },
    { 游戏: 'C', 时长明细: '45分钟' },
  ] });
  assert.equal(good.success, true);

  const bad = run({ rows: [
    { 游戏: 'A', 时长明细: '每人约10分钟，整局20-45分钟' },
    { 游戏: 'B', 时长明细: '官方标注30-45分钟，通常打满10轮' },
    { 游戏: 'C', 时长明细: '30-45 min' },
  ] });
  assert.equal(bad.success, false);
  assert.equal(bad.failedCount, 3);
});

test('性价比拒绝金额、币种与平台名', () => {
  const bad = run({ rows: [
    { 游戏: 'A', 性价比: '淘宝上八十多元，我给「顶级」' },
    { 游戏: 'B', 性价比: '定价¥199，配件扎实，我给「夯」' },
    { 游戏: 'C', 性价比: '这个价位里算便宜的，我给「人上人」' },
    { 游戏: 'D', 性价比: '旗舰店经常打折，配件扎实，我给「顶级」' },
    { 游戏: 'E', 性价比: '售价三十美元，我给「夯」' },
  ] });
  assert.equal(bad.success, false);
  assert.equal(bad.failedCount, 5);
  assert.ok(bad.failures.every((f) => f.原因.includes('金额/币种/平台词')), JSON.stringify(bad.failures));
});

test('定性说法与量词不误杀', () => {
  const ok = run({ rows: [
    { 游戏: '达芬奇密码', 性价比: '26块数字牌就是全部内容，试错成本极低；我不太会主动点它，我给「NPC」' },
    { 游戏: '拼布艺术', 性价比: '配件朴素到只有布块和纽扣，耐玩程度却远超这个体积，我给「人上人」' },
    { 游戏: '翻转7', 性价比: '纯卡牌小盒，二十分钟一局；便宜、便携、停不下来，三条全占，我给「夯」' },
    { 游戏: '自然和弦', 性价比: '玩法多元，木质指示物扎实，我给「顶级」' },
    { 游戏: '瞎掰王', 性价比: '纯卡牌，便宜到可以随便带出门，笑点全靠现场的人编，我给「顶级」' },
  ] });
  assert.equal(ok.success, true, JSON.stringify(ok.failures));
});

test('性价比必须以五档之一收尾', () => {
  const noTier = run({ rows: [{ 游戏: 'A', 性价比: '配件朴素但耐玩，我愿意长期留着' }] });
  assert.equal(noTier.success, false);
  assert.match(noTier.failures[0].原因, /未以「评级」收尾/);

  const wrongTier = run({ rows: [{ 游戏: 'A', 性价比: '配件朴素但耐玩，我给「神作」' }] });
  assert.equal(wrongTier.success, false);
  assert.match(wrongTier.failures[0].原因, /不在五档内/);

  const ok = run({ rows: TIERS.map((t, i) => ({ 游戏: 'G' + i, 性价比: `配件朴素但耐玩，我给「${t}」` })) });
  assert.equal(ok.success, true);
  assert.deepEqual(ok.tierDistribution, { 夯: 1, 顶级: 1, 人上人: 1, NPC: 1, 拉完了: 1 });
});

test('缺第一人称只告警不失败', () => {
  const r = run({ rows: [{ 游戏: 'A', 性价比: '配件朴素但耐玩，桌面占用小，「顶级」' }] });
  assert.equal(r.success, true);
  assert.equal(r.warnings.length, 1);
  assert.match(r.warnings[0].原因, /第一人称/);
});

test('未提供的字段跳过，不当作失败', () => {
  const r = run({ rows: [{ 游戏: 'A', 官方年龄: '8+' }] });
  assert.equal(r.success, true);
  assert.equal(r.checked, 1);
  assert.deepEqual(r.tierDistribution, {});
});

test('真实库样本整体过闸', () => {
  const rows = [
    { 游戏: '卡波', 官方年龄: '8+', 时长明细: '20-45分钟', 性价比: '一叠卡塞进口袋就能出门，教学三分钟，随时能开；我愿意长期在包里给它留个位置。可惜最多只坐得下四个人，我给「人上人」' },
    { 游戏: '优诺', 官方年龄: '7+', 时长明细: '15-30分钟', 性价比: '一叠卡，零教学成本，四个人到十个人都能开，而且真的谁都会玩——这是我唯一敢闭眼推荐、又不担心冷场的牌，我给「夯」' },
    { 游戏: '现代艺术', 官方年龄: '10+', 时长明细: '45分钟', 性价比: '卡牌加一把筹码，配件朴素到有点寒酸，可换一桌人整个市场行情就跟着变——这种“人就是内容”的设计我最服气；经典不是白叫的，我给「顶级」' },
    { 游戏: '串好了', 官方年龄: '6+', 时长明细: '约15分钟', 性价比: '食材配件做得讨喜，小孩玩得进去；但单局短、长期变化有限，大人陪几轮就开始摸手机。当亲子道具我认可，当全家主力我犹豫，我给「NPC」' },
    { 游戏: '阿纳克遗迹', 官方年龄: '12+', 时长明细: '60-120分钟', 性价比: '双面版图加一堆模型和卡牌，摊开一整桌的分量对得起这个大盒；代价是首局教学要下功夫，我给「顶级」' },
  ];
  const r = run({ rows });
  assert.equal(r.success, true, JSON.stringify(r.failures));
  assert.equal(r.warnings.length, 0);
});

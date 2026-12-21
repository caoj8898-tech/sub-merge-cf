import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseInstructions, applyCleanupRules, validateRegexOptions } from '../src/rules.js';

const nodes = (names) => names.map((name) => ({ name }));
const names = (list) => list.map((n) => n.name);

test('plain language: remove start/end/all + exclude', () => {
  const input = nodes(['[机场A] 🇭🇰香港01', '[机场A] 🇯🇵日本-东京02', '剩余流量：100GB', '官网 example.com', '美国-洛杉矶']);
  const out = applyCleanupRules(input, '去掉开头的[机场A]，去掉结尾的数字，去掉所有emoji，排除剩余流量和官网');
  assert.deepEqual(names(out), ['香港', '日本-东京', '美国-洛杉矶']);
});

test('plain language: replace then include cleaned name', () => {
  const input = nodes(['香港01', '日本02', '美国03']);
  const out = applyCleanupRules(input, '把香港换成HK，只保留HK和日本');
  assert.deepEqual(names(out), ['HK01', '日本02']);
});

test('plain language: middle literal, brackets, symbols, spaces', () => {
  assert.deepEqual(names(applyCleanupRules(nodes(['日本-东京']), '去掉中间的-')), ['日本东京']);
  assert.deepEqual(names(applyCleanupRules(nodes(['[test] 香港 (IEPL) 01']), '去掉括号里的内容，去掉结尾的数字')), ['香港']);
  assert.deepEqual(names(applyCleanupRules(nodes(['香 港 | 01']), '去掉所有空格，去掉所有符号')), ['香港01']);
});

test('plain language: unknown sentence reported', () => {
  const { rules, errors } = parseInstructions('随便写一句听不懂的话');
  assert.equal(rules.length, 0);
  assert.equal(errors.length, 1);
});

test('advanced regex: exclude/include/rename + validation', () => {
  const input = nodes(['香港01', '过期提醒', '日本02']);
  const out = applyCleanupRules(input, '', {
    excludeRegex: '过期',
    renameRules: '香港 => HK\n\\d+$ => ',
  });
  assert.deepEqual(names(out), ['HK', '日本']);
  assert.equal(validateRegexOptions({ excludeRegex: '[' }).errors.length, 1);
  assert.equal(validateRegexOptions({ renameRules: 'no arrow here' }).errors.length, 1);
  assert.equal(validateRegexOptions({ excludeRegex: '过期' }).errors.length, 0);
});

import { isSubscriptionUrl, splitMixedContent } from '../src/parse/detect.js';

test('mixed paste classification', () => {
  assert.equal(isSubscriptionUrl('https://example.com/sub?token=abc'), true);
  assert.equal(isSubscriptionUrl('https://example.com/api/v1/client/subscribe'), true);
  assert.equal(isSubscriptionUrl('http://user:pass@example.com:8080'), false);
  assert.equal(isSubscriptionUrl('http://example.com:8080'), false);
  assert.equal(isSubscriptionUrl('trojan://pw@example.com:443#name'), false);
  const { subscriptionUrls, restText } = splitMixedContent(
    'trojan://pw@example.com:443#a\nhttps://example.com/sub?token=abc\nss://abc@example.com:8388#b',
  );
  assert.deepEqual(subscriptionUrls, ['https://example.com/sub?token=abc']);
  assert.ok(restText.includes('trojan://'));
  assert.ok(restText.includes('ss://'));
});

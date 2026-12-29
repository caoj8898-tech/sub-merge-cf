// Node-name cleanup rules for sub-merge-cf.
//
// Two layers, both optional per source:
// 1. Plain-language instructions, e.g.
//    "去掉开头的[机场A]，去掉结尾的数字，去掉所有emoji，排除剩余流量和官网"
//    "把香港换成HK，只保留香港和日本"
// 2. Advanced regex: exclude / include patterns and rename rules
//    ("pattern => replacement", one per line).
//
// Order: plain-language removals/replacements in the order written, then
// regex renames, then filters on the cleaned name. Prefix is applied by
// the caller after.

const MAX_INSTRUCTIONS_CHARS = 2000;
const MAX_REGEX_CHARS = 500;
const MAX_RULES = 50;

const CLASS_PATTERNS = {
  digits: '[0-9０-９]+',
  letters: '[A-Za-z]+',
  spaces: '\\s+',
  // Symbols/punctuation but keep CJK, letters, digits and spaces.
  symbols: '[^\\p{L}\\p{N}\\s]+',
  emoji: '[\\p{Extended_Pictographic}\\u{1F1E6}-\\u{1F1FF}\\uFE0F\\u200D]+',
  brackets: '[\\[\\(（【][^\\]\\)）】]*[\\]\\)）】]',
};

const CLASS_KEYWORDS = [
  [/^(emoji|表情|国旗)$/i, 'emoji'],
  [/^(数字|号码)$/, 'digits'],
  [/^(英文字母|字母|英文)$/, 'letters'],
  [/^(空格|空白)$/, 'spaces'],
  [/^(符号|特殊符号|标点|标点符号)$/, 'symbols'],
  [/^(括号里的内容|括号内容|括号)$/, 'brackets'],
];

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripQuotes(s) {
  return s.replace(/^[「『""''“”‘’《【\[]/, '').replace(/[」』""''“”‘’》】\]]$/, '').trim();
}

function cleanTarget(raw) {
  let t = String(raw || '').trim();
  t = t.replace(/^(的|所有|全部)/, '').trim();
  // Class keywords like 数字 end with 字; do not strip those.
  if (!CLASS_KEYWORDS.some(([pattern]) => pattern.test(t))) {
    t = t.replace(/(节点|文字)$/, '').trim();
  }
  // Quoted literal: keep inner text as-is (brackets included in the name).
  const quoted = t.match(/^[「『""''“”‘’](.+)[」』""''“”‘’]$/);
  if (quoted) return quoted[1];
  return t;
}

function parseTarget(raw) {
  const t = cleanTarget(raw);
  if (!t) return null;
  for (const [pattern, kind] of CLASS_KEYWORDS) {
    if (pattern.test(t)) return { kind: 'class', value: kind };
  }
  return { kind: 'literal', value: t };
}

function splitKeywords(raw) {
  return String(raw || '')
    .split(/和|或|、|\/|\|/)
    .map((s) => stripQuotes(s.replace(/^(包含|含有)/, '').replace(/(的节点|节点)$/, '').trim()))
    .filter(Boolean);
}

const INFO_KEYWORDS = ['剩余流量', '流量', '官网', '到期', '过期', '续费', '重置', '套餐', '距离下次', '信息'];
function expandInfoKeywords(keywords) {
  const out = [];
  for (const k of keywords) {
    if (k === '信息' || k === '信息文字') out.push(...INFO_KEYWORDS);
    else out.push(k);
  }
  return [...new Set(out)];
}

function splitSentences(text) {
  return String(text || '')
    .split(/[\n；;。]+/)
    .flatMap((part) => part.split(/，|,/))
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Parse plain-language instructions.
 * Returns { rules, errors } where errors lists sentences not understood.
 */
export function parseInstructions(text) {
  const rules = [];
  const errors = [];
  const input = String(text || '').trim();
  if (!input) return { rules, errors };
  if (input.length > MAX_INSTRUCTIONS_CHARS) {
    return { rules, errors: ['清理要求太长了，请精简一下'] };
  }
  for (const sentence of splitSentences(input)) {
    if (rules.length >= MAX_RULES) {
      errors.push('规则太多了，最多 ' + MAX_RULES + ' 条');
      break;
    }
    const s = sentence.replace(/\s+/g, ' ').trim();
    let m;
    if ((m = s.match(/^把(.+?)(?:换成|改成|替换成|改为|换为)(.+)$/))) {
      const from = cleanTarget(m[1]);
      const to = cleanTarget(m[2]);
      if (from) { rules.push({ type: 'replace', from, to }); continue; }
    }
    if ((m = s.match(/^(?:只保留|只留|仅保留|保留|只要|只分享|只给|分享含|含)(.+)$/))) {
      const keywords = splitKeywords(m[1]);
      if (keywords.length) { rules.push({ type: 'include', keywords }); continue; }
    }
    if ((m = s.match(/^(?:排除|不要|去掉包含|删除包含|移除包含)(.+)$/))) {
      const keywords = expandInfoKeywords(splitKeywords(m[1]));
      if (keywords.length) { rules.push({ type: 'exclude', keywords }); continue; }
    }
    // “去掉官网节点 / 去掉含信息文字的节点” means drop whole nodes, not text.
    if ((m = s.match(/^(?:去掉|删除|移除|去除|排除)(?:含|包含|含有)?(.+?)(?:的)?节点$/))) {
      const keywords = expandInfoKeywords(splitKeywords(m[1].replace(/文字$/, '')));
      if (keywords.length) { rules.push({ type: 'exclude', keywords }); continue; }
    }
    if ((m = s.match(/^(?:去掉|删除|移除|去除)(开头|前面|前缀|结尾|后面|后缀|中间|所有|全部)?(?:的)?(.+)$/))) {
      const where = m[1] || '';
      const target = parseTarget(m[2]);
      if (target) {
        let position = 'all';
        if (/开头|前面|前缀/.test(where)) position = 'start';
        else if (/结尾|后面|后缀/.test(where)) position = 'end';
        rules.push({ type: 'remove', position, target });
        continue;
      }
    }
    errors.push(sentence);
  }
  return { rules, errors };
}

function targetPattern(target) {
  if (target.kind === 'class') return CLASS_PATTERNS[target.value];
  return escapeRegExp(target.value);
}

function applyRemove(name, rule) {
  const pattern = targetPattern(rule.target);
  let re;
  if (rule.position === 'start') re = new RegExp('^\\s*(?:' + pattern + ')\\s*', 'u');
  else if (rule.position === 'end') re = new RegExp('\\s*(?:' + pattern + ')\\s*$', 'u');
  else re = new RegExp(pattern, 'gu');
  return name.replace(re, '');
}

function tidyName(name) {
  return name
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-_|·:：]+/, '')
    .replace(/[\s\-_|·:：]+$/, '')
    .trim();
}

/**
 * Validate advanced regex options. Returns { errors }.
 */
export function validateRegexOptions(opts) {
  const errors = [];
  const o = opts || {};
  for (const [label, value] of [['排除正则', o.excludeRegex], ['只保留正则', o.includeRegex]]) {
    const v = String(value || '').trim();
    if (!v) continue;
    if (v.length > MAX_REGEX_CHARS) { errors.push(label + '太长了'); continue; }
    try { new RegExp(v, 'u'); } catch { errors.push(label + '写错了，检查一下'); }
  }
  const lines = String(o.renameRules || '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length > MAX_RULES) errors.push('重命名规则太多了，最多 ' + MAX_RULES + ' 条');
  for (const line of lines) {
    const idx = line.indexOf('=>');
    if (idx < 0) { errors.push('重命名规则格式不对：' + line + '（要写成 查找 => 替换）'); continue; }
    const pattern = line.slice(0, idx).trim();
    if (!pattern || pattern.length > MAX_REGEX_CHARS) {
      errors.push('重命名规则写错了：' + line);
      continue;
    }
    try { new RegExp(pattern, 'gu'); } catch { errors.push('重命名规则正则写错了：' + line); }
  }
  return { errors };
}

function compileRegex(value) {
  const v = String(value || '').trim();
  if (!v) return null;
  try { return new RegExp(v, 'u'); } catch { return null; }
}

/**
 * Apply cleanup rules to a node list. Returns a new list; nodes whose name
 * is filtered out are dropped, names are rewritten in place on copies.
 */
export function applyCleanupRules(nodes, instructionsText, regexOpts) {
  const { rules } = parseInstructions(instructionsText);
  const o = regexOpts || {};
  const excludeRe = compileRegex(o.excludeRegex);
  const includeRe = compileRegex(o.includeRegex);
  const renameLines = String(o.renameRules || '')
    .split('\n').map((l) => l.trim()).filter(Boolean)
    .map((line) => {
      const idx = line.indexOf('=>');
      if (idx < 0) return null;
      const pattern = line.slice(0, idx).trim();
      const replacement = line.slice(idx + 2).trim();
      try { return { re: new RegExp(pattern, 'gu'), replacement }; } catch { return null; }
    })
    .filter(Boolean);

  const out = [];
  for (const node of nodes || []) {
    const original = String(node.name || '');
    let name = original;
    // Renames first so 只保留/排除 can match the cleaned name
    // (e.g. 把香港换成HK，只保留HK和日本).
    for (const rule of rules) {
      if (rule.type === 'remove') name = applyRemove(name, rule);
      else if (rule.type === 'replace') name = name.split(rule.from).join(rule.to);
    }
    for (const { re, replacement } of renameLines) {
      name = name.replace(re, replacement);
    }
    name = tidyName(name);
    let dropped = false;
    for (const rule of rules) {
      if (rule.type === 'exclude' && rule.keywords.some((k) => name.includes(k))) dropped = true;
      if (rule.type === 'include' && !rule.keywords.some((k) => name.includes(k))) dropped = true;
    }
    if (excludeRe && excludeRe.test(name)) dropped = true;
    if (includeRe && !includeRe.test(name)) dropped = true;
    if (dropped) continue;
    out.push({ ...node, name: name || original });
  }
  return out;
}

export function hasCleanupRules(instructionsText, regexOpts) {
  const o = regexOpts || {};
  return !!(String(instructionsText || '').trim()
    || String(o.excludeRegex || '').trim()
    || String(o.includeRegex || '').trim()
    || String(o.renameRules || '').trim());
}

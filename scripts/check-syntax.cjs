/**
 * ArkTS / TypeScript 语法校验。
 * 只用 TypeScript 的 parser，不做类型检查 —— 不需要 OpenHarmony SDK。
 * ArkUI 的 struct/@Component 语法 TS parser 不认识，单独列为例外并用
 * 花括号/圆括号平衡检查兜底。
 */
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
// ArkUI 页面（struct + 装饰器）无法被 TS parser 解析，走结构与括号平衡检查
const ARKUI_PAGES = new Set(['src/main/ets/pages/Index.ets']);
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'oh_modules']);

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, out);
    else if (/\.(ets|ts)$/.test(entry.name)) out.push(p);
  }
  return out;
}

function balanced(text) {
  const pairs = { ')': '(', ']': '[', '}': '{' };
  const stack = [];
  // 简单剔除字符串与注释，避免括号统计误判
  const clean = text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
    .replace(/'(?:\\.|[^'\\])*'/g, "''")
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
    .replace(/`(?:\\.|[^`\\])*`/g, '``');
  for (const ch of clean) {
    if (ch === '(' || ch === '[' || ch === '{') stack.push(ch);
    else if (pairs[ch]) {
      if (stack.pop() !== pairs[ch]) return false;
    }
  }
  return stack.length === 0;
}

const files = [
  ...walk(path.join(root, 'src')),
  ...walk(path.join(root, 'examples')),
  path.join(root, 'hvigorfile.ts'),
].filter((f) => fs.existsSync(f));

let failed = 0;
let skipped = 0;
for (const file of files) {
  const rel = path.relative(root, file).replace(/\\/g, '/');
  const text = fs.readFileSync(file, 'utf8');
  if (ARKUI_PAGES.has(rel)) {
    if (!balanced(text)) {
      console.error(`FAIL ${rel}: unbalanced brackets`);
      failed++;
    } else {
      console.log(`SKIP ${rel}: ArkUI struct syntax, brackets balanced`);
      skipped++;
    }
    continue;
  }
  const sf = ts.createSourceFile(
    file, text, ts.ScriptTarget.ES2020, true, ts.ScriptKind.TS
  );
  const errs = sf.parseDiagnostics || [];
  if (errs.length) {
    failed++;
    console.error(`FAIL ${rel}`);
    for (const d of errs.slice(0, 5)) {
      const pos = d.start != null ? sf.getLineAndCharacterOfPosition(d.start) : null;
      const where = pos ? `${pos.line + 1}:${pos.character + 1}` : '?';
      console.error(
        `  ${where} ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`
      );
    }
  }
}

console.log(`Parsed ${files.length} files (${skipped} ArkUI page skipped), failures: ${failed}`);
process.exit(failed ? 1 : 0);

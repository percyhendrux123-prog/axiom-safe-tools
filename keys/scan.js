const RULES = [
  ['Anthropic-style key', /(?<![\w-])sk-ant-[\w-]{20,}/g],
  ['OpenRouter-style key', /(?<![\w-])sk-or-v1-[a-f0-9]{64}\b/g],
  ['OpenAI-style key', /(?<![\w-])sk-(?!ant-|or-)[\w-]{20,}/g],
  ['Google API-style key', /(?<![\w-])AIza[\w-]{35}(?![\w-])/g],
  ['xAI-style key', /(?<![\w-])xai-[\w-]{20,}/g],
  ['GitHub-style token', /(?<![\w-])(?:gh[pousr]_|github_pat_)[\w]{25,}/g],
  ['Private key marker', /-----BEGIN (?:[A-Z0-9]+ )?PRIVATE KEY(?: BLOCK)?-----/g],
  ['Possible credential setting', /\b[\w.-]{0,120}(?:api[_-]?key|secret(?:[_-]?key)?|access[_-]?token|auth[_-]?token|password)["']?[ \t]*[:=][ \t]*["']?(?!(?:process\.env|import\.meta\.env|os\.environ)\b)([A-Za-z0-9][A-Za-z0-9+_/.@!%=-]{11,})/gi],
];
const MASK = '[value hidden]';
const SKIP_DIRS = new Set(['.git', 'node_modules']);
const PATH_LIMIT = 256;
const OVERLAP = 6; // A path sharing this many characters in a row with a found value is hidden.
export const LIMITS = Object.freeze({ files: 1000, fileBytes: 512 * 1024, bytes: 32 * 1024 * 1024, findings: 100 });

function pathOf(file) {
  return file.webkitRelativePath || file.name;
}

function maskedPath(path, pathContainsMatch) {
  if (pathContainsMatch || path.length > PATH_LIMIT) return '[file name hidden]';
  return path.split('/').map((part) => {
    if (/[\p{C}]/u.test(part) || /[\w+%-]{24,}/.test(part) || RULES.some(([, rule]) => part.search(rule) >= 0)) {
      return '[name hidden]';
    }
    return part;
  }).join('/');
}

// Index short windows of each path (case-insensitive), not raw matching values, so any
// selected path sharing part of a found value can be hidden.
function pathIndex(files, count) {
  const windows = new Map();
  for (let i = 0; i < count; i++) {
    const path = pathOf(files[i]);
    if (path.length > PATH_LIMIT) continue;
    const lower = path.toLowerCase();
    for (let start = 0; start <= lower.length - OVERLAP; start++) {
      const part = lower.slice(start, start + OVERLAP);
      if (!windows.has(part)) windows.set(part, new Set());
      windows.get(part).add(path);
    }
  }
  return windows;
}

export async function scanSelection(files, { signal, limits = LIMITS } = {}) {
  const report = { checked: 0, skipped: 0, limited: false, findings: [] };
  const count = Math.min(files.length, limits.files);
  const windows = pathIndex(files, count);
  const sensitivePaths = new Set();
  const rows = [];
  let bytes = 0;
  const decoder = new TextDecoder('utf-8', { fatal: true });
  signal?.throwIfAborted();
  for (let index = 0; index < files.length; index++) {
    signal?.throwIfAborted();
    if (index >= count) {
      report.limited = true;
      break;
    }
    const file = files[index];
    const path = pathOf(file);
    if (path.split('/').slice(0, -1).some((part) => SKIP_DIRS.has(part.toLowerCase())) || file.size > limits.fileBytes) {
      report.skipped++;
      continue;
    }
    if (bytes + file.size > limits.bytes) {
      report.limited = true;
      break;
    }
    bytes += file.size;
    let text;
    try { text = decoder.decode(await file.arrayBuffer()); }
    catch {
      signal?.throwIfAborted();
      report.skipped++;
      continue;
    }
    signal?.throwIfAborted();
    if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)) {
      report.skipped++;
      continue;
    }
    report.checked++;
    const lines = text.split(/\r\n|\n|\r/);
    for (let n = 0; n < lines.length; n++) {
      const line = lines[n];
      if (!/sk-|AIza|xai-|gh[pousr]_|github_pat_|PRIVATE KEY|[:=]/.test(line)) continue;
      let kind;
      for (const [label, rule] of RULES) {
        for (const match of line.matchAll(rule)) {
          kind ??= label;
          const value = (match[1] ?? match[0]).toLowerCase();
          for (let start = 0; start <= value.length - OVERLAP; start++) {
            const candidates = windows.get(value.slice(start, start + OVERLAP));
            if (candidates) for (const candidate of candidates) sensitivePaths.add(candidate);
          }
        }
      }
      if (!kind) continue;
      if (rows.length < limits.findings) rows.push({ path, index, line: n + 1, kind });
      else report.limited = true;
    }
  }
  for (const { path, index, line, kind } of rows) {
    const safePath = maskedPath(path, sensitivePaths.has(path));
    const displayPath = safePath === path ? path : `${safePath} (selected file ${index + 1})`;
    report.findings.push({ path: displayPath, line, kind, masked: MASK });
  }
  return report;
}

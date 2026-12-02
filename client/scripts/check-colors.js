const fs = require('fs');
const path = require('path');

const SRC_DIR = path.resolve(__dirname, '..', 'src');

const FORBIDDEN_PATTERNS = [
  {
    name: 'Disallowed Tailwind color class (blue/indigo/violet/purple/sky/cyan)',
    regex: /\b(?:blue|indigo|violet|purple|sky|cyan)-\d+\b/,
  },
  {
    name: 'Legacy numeric brand shade (brand-50..900)',
    regex: /\bbrand-(?:50|100|200|300|400|500|600|700|800|900)\b/,
  },
  {
    name: 'Replaced legacy hex/rgb value',
    regex:
      /#(?:eef4ff|dce7ff|c0d4ff|95b6ff|638eff|3b66f5|2548e8|1d37cc|1e2fa5|1b2b7a|f8fafc|0f172a|f1f5f9|cbd5e1|94a3b8)\b|rgba\(\s*59\s*,\s*102\s*,\s*245/i,
  },
];

function walkFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (/\.(js|jsx|css)$/i.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

const files = walkFiles(SRC_DIR);
const violations = [];

for (const file of files) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  lines.forEach((line, idx) => {
    for (const rule of FORBIDDEN_PATTERNS) {
      if (rule.regex.test(line)) {
        violations.push({
          file: path.relative(path.resolve(__dirname, '..'), file),
          line: idx + 1,
          rule: rule.name,
          snippet: line.trim(),
        });
      }
    }
  });
}

if (violations.length > 0) {
  // eslint-disable-next-line no-console
  console.error(`Color check failed with ${violations.length} violation(s):`);
  for (const v of violations) {
    // eslint-disable-next-line no-console
    console.error(`  ${v.file}:${v.line} [${v.rule}] -> ${v.snippet}`);
  }
  process.exit(1);
}

// eslint-disable-next-line no-console
console.log(`Color check passed across ${files.length} source file(s).`);

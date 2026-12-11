import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const agentsPath = join(rootDir, 'AGENTS.md');

if (!existsSync(agentsPath)) {
  console.error('Error: AGENTS.md not found at repository root.');
  process.exit(1);
}

const source = readFileSync(agentsPath, 'utf8').replace(/\r\n/g, '\n');
const byteSize = Buffer.byteLength(source, 'utf8');

if (byteSize > 24000) {
  console.warn(`Warning: AGENTS.md is ${byteSize} bytes (> 24,000 bytes Antigravity limit).`);
} else if (byteSize > 15360) {
  console.warn(`Warning: AGENTS.md is ${byteSize} bytes (> 15 KB safety cap for Devin's 16 KiB limit).`);
}

const syncHeader =
  '<!-- AUTO-SYNCED FROM AGENTS.md — Do not edit directly. Update AGENTS.md and run `npm run sync:rules`. -->';

const frontmatter = [
  '---',
  'description: Enforce all project rules and user-defined system requirements from AGENTS.md',
  'alwaysApply: true',
  '---',
].join('\n');

const markdownTargets = [
  { relPath: 'CLAUDE.md', content: `${syncHeader}\n\n${source}` },
  { relPath: 'GEMINI.md', content: `${syncHeader}\n\n${source}` },
  { relPath: '.github/copilot-instructions.md', content: `${syncHeader}\n\n${source}` },
  { relPath: '.cursor/rules/project-rules.mdc', content: `${frontmatter}\n\n${syncHeader}\n\n${source}` },
  { relPath: '.trae/rules/project_rules.md', content: `${frontmatter}\n\n${syncHeader}\n\n${source}` },
];

for (const target of markdownTargets) {
  const fullPath = join(rootDir, target.relPath);
  mkdirSync(dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, target.content.endsWith('\n') ? target.content : `${target.content}\n`, 'utf8');
}

// Sync opencode.json while preserving any custom user keys
const opencodePath = join(rootDir, 'opencode.json');
let opencodeConfig = {};
if (existsSync(opencodePath)) {
  try {
    const parsed = JSON.parse(readFileSync(opencodePath, 'utf8'));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      opencodeConfig = parsed;
    }
  } catch (err) {
    console.error(`Error: Failed to parse existing opencode.json: ${err.message}`);
    process.exit(1);
  }
}

const docsRulesDir = join(rootDir, 'docs', 'rules');
const extraRuleFiles = existsSync(docsRulesDir)
  ? readdirSync(docsRulesDir)
      .filter((name) => name.endsWith('.md'))
      .sort()
      .map((name) => `docs/rules/${name}`)
  : [];

opencodeConfig.$schema = 'https://opencode.ai/config.json';
opencodeConfig.instructions = ['AGENTS.md', ...extraRuleFiles];

writeFileSync(opencodePath, `${JSON.stringify(opencodeConfig, null, 2)}\n`, 'utf8');

const syncedPaths = [...markdownTargets.map((t) => t.relPath), 'opencode.json'];
console.log(`Synced ${syncedPaths.length} AI rule targets from AGENTS.md (${byteSize} bytes):`);
for (const p of syncedPaths) {
  console.log(`- ${p}`);
}

#!/usr/bin/env node
/**
 * The `## Network` section is copied into every skill that calls a business tool,
 * so a skill stays self-contained (the portable build ships one folder per skill).
 * This is the one source for its wording: a skill whose copy differs fails here.
 *
 * Usage: node scripts/check-network-block.mjs
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export const NETWORK_BLOCK = `## Network

Every MCP business tool requires \`network_id\`. There is no active network, and \`auth_status\` does not tell you which one to use.

- **Take it from the conversation.** Use the network the user named, or the one already used earlier in this conversation. Map a name to its ID with \`network_list\`.
- **None in the conversation yet:** show \`network_list\` and ask. Never guess, and never default to the first one.
- **Keep it** until the user explicitly asks to switch to another network. Never switch on your own, not even after an error.
- **Name it in the answer** (\`network <network_id>\`), so a wrong network is visible.
`;

// Skills that must carry the section. Any other skill that adds one is checked too.
const REQUIRED = [
  'lincx-advertising/skills/ad-editor',
  'lincx-advertising/skills/ad-group-editor',
  'lincx-advertising/skills/advertiser-editor',
  'lincx-advertising/skills/campaign-editor',
  'lincx-advertising/skills/creative-editor',
  'lincx-analysis/skills/lincx-zone-tiering',
  'lincx-analysis/skills/zone-tier-review',
  'lincx-inventory/skills/zone-editor',
  'lincx-inventory/skills/zone-serving-check',
  'lincx-inventory/skills/zone-targeted',
];

// The whole section: from its heading up to the next `## ` heading or the end of the file.
const section = (src) => {
  const start = src.search(/^## Network$/m);
  if (start < 0) return null;
  const end = src.indexOf('\n## ', start);
  return `${src.slice(start, end < 0 ? undefined : end).trimEnd()}\n`;
};

const pluginsDir = join(repoRoot, 'plugins');
const drifted = [];
let seen = 0;
for (const plugin of readdirSync(pluginsDir)) {
  const skillsDir = join(pluginsDir, plugin, 'skills');
  if (!existsSync(skillsDir)) continue;
  for (const skill of readdirSync(skillsDir)) {
    const file = join(skillsDir, skill, 'SKILL.md');
    if (!existsSync(file)) continue;
    const block = section(readFileSync(file, 'utf8'));
    const required = REQUIRED.includes(`${plugin}/skills/${skill}`);
    if (block === null) {
      if (required) drifted.push(`${relative(repoRoot, file)} (no "## Network" section)`);
      continue;
    }
    seen++;
    if (block !== NETWORK_BLOCK) drifted.push(relative(repoRoot, file));
  }
}
for (const dir of REQUIRED) {
  if (!existsSync(join(pluginsDir, dir, 'SKILL.md'))) drifted.push(`plugins/${dir}/SKILL.md (missing)`);
}

if (drifted.length) {
  console.error(`✘ the Network section differs from scripts/check-network-block.mjs in:\n${drifted.map((f) => `  ${f}`).join('\n')}`);
  process.exit(1);
}
console.log(`✔ ${seen} skills carry the same Network section`);

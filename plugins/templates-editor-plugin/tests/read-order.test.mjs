import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('references/README defers to the skill and does not ask for full reads', () => {
  const readme = read('references/README.md');
  assert.match(readme, /`editing-lincx-templates` skill decides how much/);
  assert.doesNotMatch(readme, /every session|once per session/i);
});

test('the playbook points at the skill\'s list, not a full read', () => {
  const playbook = read('skills/lincx-template-playbook/SKILL.md');
  assert.doesNotMatch(playbook, /full read/);
  assert.match(playbook, /"Anything else" list/);
  assert.match(read('skills/editing-lincx-templates/SKILL.md'), /\*\*Anything else\*\*/);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { forbiddenMarkdown } from './check-markdown.mjs';

test('allows only the two exact root specifications and rejects Markdown variants', () => {
  const forbidden = [
    'README.md', 'nested/AGENTS.md', 'agents.MD', 'notes.markdown',
    'notes.MDOWN', 'notes.mkD', 'app/page.mdx', 'nested dir/notes.md',
  ];
  assert.deepEqual(forbiddenMarkdown([
    'AGENTS.md', 'IMPLEMENTATION.md', 'src/agents/request.ts',
    'package.json', ...forbidden,
  ]), forbidden);
});

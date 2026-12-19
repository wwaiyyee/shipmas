import assert from 'node:assert/strict';
import test from 'node:test';
import { forbiddenMarkdown } from './check-markdown.mjs';

test('allows only the exact root specifications and README and rejects Markdown variants', () => {
  const forbidden = [
    'nested/README.md', 'readme.md', 'README.MD', 'README.mdx', 'nested/AGENTS.md', 'agents.MD', 'notes.markdown',
    'notes.MDOWN', 'notes.mkD', 'app/page.mdx', 'nested dir/notes.md',
  ];
  assert.deepEqual(forbiddenMarkdown([
    'AGENTS.md', 'IMPLEMENTATION.md', 'README.md', 'src/agents/request.ts',
    'package.json', ...forbidden,
  ]), forbidden);
});

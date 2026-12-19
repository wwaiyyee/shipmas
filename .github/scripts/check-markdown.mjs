import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const allowed = new Set(['AGENTS.md', 'IMPLEMENTATION.md', 'README.md']);

export function forbiddenMarkdown(paths) {
  return paths.filter((path) =>
    /\.(md|markdown|mdown|mkd|mdx)$/i.test(path) && !allowed.has(path)
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const paths = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
    .split('\0').filter(Boolean);
  const violations = forbiddenMarkdown(paths);
  if (violations.length) {
    console.error('Only root AGENTS.md, IMPLEMENTATION.md and README.md are permitted.');
    for (const path of violations) console.error(JSON.stringify(path));
    process.exitCode = 1;
  }
}

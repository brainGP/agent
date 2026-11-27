import { readFile, access, readdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

// Read only authored Markdown, not source/model/cache directories.
async function markdown(folder) {
  const entries = await readdir(folder, { withFileTypes: true });
  const files = await Promise.all(
    entries.map((entry) => {
      const path = `${folder}/${entry.name}`;
      return entry.isDirectory() ? markdown(path) : entry.name.endsWith('.md') ? [path] : [];
    }),
  );
  return files.flat();
}
const files = [
  'README.md',
  'AGENTS.md',
  'frontend/README.md',
  'backend/README.md',
  'shared/README.md',
  ...(await markdown('docs')),
  ...(await markdown('deploy')),
];
let links = 0;
const errors = [];
for (const file of files) {
  const text = await readFile(file, 'utf8');
  for (const match of text.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
    const target = match[1].replace(/^<|>$/g, '').split('#')[0];
    if (!target || /^[a-z]+:/i.test(target)) continue;
    try {
      await access(resolve(dirname(file), decodeURIComponent(target)));
      links++;
    } catch {
      errors.push(`${file}: missing link ${target}`);
    }
  }
}
if (errors.length) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
} else console.log(`${files.length} authored Markdown files; ${links} local links verified.`);

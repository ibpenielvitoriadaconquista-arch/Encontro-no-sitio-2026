import { readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const roots = ['api', 'lib'];
const files = ['public/app.js','public/config.js'];
for (const root of roots) {
  for (const file of await readdir(root, { withFileTypes: true })) {
    if (file.isFile() && file.name.endsWith('.mjs')) files.push(join(root, file.name));
  }
}
let failed = false;
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (result.status !== 0) {
    failed = true;
    process.stderr.write(result.stderr || result.stdout);
  } else {
    process.stdout.write(`OK ${file}\n`);
  }
}
if (failed) process.exit(1);
import { copyFile } from 'node:fs/promises';
if (process.env.npm_lifecycle_event === 'build') {
  await copyFile('node_modules/@supabase/supabase-js/dist/umd/supabase.js','public/supabase.js');
}

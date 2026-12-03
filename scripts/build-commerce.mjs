import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { commerceRoute } from '../server/commerce/entry.js';

export async function addCommerceFunction(output, config) {
  const directory = join(output, 'functions/api/commerce.func');
  const handler = 'index.cjs';
  await mkdir(directory, { recursive:true });
  await build({
    stdin: {
      contents: "module.exports = require('./server/commerce/entry.js').default;",
      resolveDir: fileURLToPath(new URL('../', import.meta.url))
    },
    outfile: join(directory, handler), bundle: true, platform: 'node', format: 'cjs', target: 'node24'
  });
  await writeFile(join(directory, '.vc-config.json'), JSON.stringify({
    handler, runtime: 'nodejs24.x', launcherType: 'Nodejs', maxDuration: 60
  }));
  config.routes.splice(1, 0, commerceRoute);
}

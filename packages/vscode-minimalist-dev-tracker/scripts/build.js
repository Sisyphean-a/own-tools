const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');

const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist');

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });

buildSync({
  entryPoints: [path.join(root, 'src', 'extension.js')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  external: ['vscode'],
  outfile: path.join(dist, 'extension.js'),
  logLevel: 'info'
});

fs.copyFileSync(
  require.resolve('sql.js/dist/sql-wasm.wasm'),
  path.join(dist, 'sql-wasm.wasm')
);

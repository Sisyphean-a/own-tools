const path = require('node:path');
const { buildSync, context } = require('esbuild');

const root = path.resolve(__dirname, '..');
const options = {
  entryPoints: [path.join(root, 'src', 'extension.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  external: ['vscode'],
  outfile: path.join(root, 'dist', 'extension.js'),
  sourcemap: true,
  tsconfig: path.join(root, 'tsconfig.json'),
  logLevel: 'info'
};

if (process.argv.includes('--watch')) {
  context(options)
    .then((ctx) => ctx.watch())
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
} else {
  buildSync(options);
}

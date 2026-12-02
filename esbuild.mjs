import { build, context } from 'esbuild'

const watch = process.argv.includes('--watch')
const production = process.argv.includes('--production')

const common = { bundle: true, minify: production }

const extension = {
  ...common,
  entryPoints: ['src/extension.ts'],
  outfile: 'dist/extension.js',
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  external: ['vscode'],
  sourcemap: !production,
}

// Se incrusta inline en la página del webview: sin sourcemap externo.
const graphPage = {
  ...common,
  entryPoints: ['src/page/graphPage.ts'],
  outfile: 'dist/graphPage.js',
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
}

if (watch) {
  for (const options of [extension, graphPage]) await (await context(options)).watch()
} else {
  await Promise.all([build(extension), build(graphPage)])
}

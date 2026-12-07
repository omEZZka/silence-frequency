import { build, context } from 'esbuild';
import fs from 'node:fs';

const options = {
  entryPoints: ['src/main.js'],
  bundle: true,
  minify: !process.argv.includes('--dev'),
  sourcemap: process.argv.includes('--dev') ? 'inline' : false,
  format: 'iife',
  target: ['es2019'],
  outfile: 'www/game.js',
  logLevel: 'info',
};

if (process.argv.includes('--watch')) {
  const ctx = await context(options);
  await ctx.watch();
} else {
  await build(options);
}

const models = {};
for (const [key, file] of [['xbot', 'assets/models/xbot.glb'], ['soldier', 'assets/models/soldier.glb']]) {
  if (fs.existsSync(file)) models[key] = fs.readFileSync(file).toString('base64');
}
fs.writeFileSync('www/models.js', 'window.__MODELS=' + JSON.stringify(models) + ';');

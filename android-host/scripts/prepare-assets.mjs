import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const androidHostDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(androidHostDir, '..');

const clientDistDir = path.join(repoRoot, 'client', 'dist');
const clientIndexHtml = path.join(clientDistDir, 'index.html');
const serverEntry = path.join(repoRoot, 'server', 'src', 'index.ts');
const sharedEntry = path.join(repoRoot, 'shared', 'src', 'index.ts');

const nodeProjectDir = path.join(androidHostDir, 'nodejs-assets', 'nodejs-project');
const bundledServerPath = path.join(nodeProjectDir, 'main.js');
const embeddedPublicDir = path.join(nodeProjectDir, 'public');

if (!fs.existsSync(clientIndexHtml)) {
  console.error(
    `Erro: ${clientIndexHtml} não encontrado. Execute "npm run build" na raiz antes de preparar os assets.`,
  );
  process.exit(1);
}

fs.mkdirSync(nodeProjectDir, { recursive: true });

await esbuild.build({
  entryPoints: [serverEntry],
  outfile: bundledServerPath,
  bundle: true,
  minify: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  alias: {
    '@local-games/shared': sharedEntry,
  },
  logLevel: 'info',
});

fs.rmSync(embeddedPublicDir, { recursive: true, force: true });
fs.cpSync(clientDistDir, embeddedPublicDir, { recursive: true });

console.log(`Server bundle generated: ${bundledServerPath}`);
console.log(`Client static assets copied to: ${embeddedPublicDir}`);

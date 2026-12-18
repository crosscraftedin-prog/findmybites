import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const mode = process.argv[2] || 'clean';
const targets = [
  path.join(rootDir, 'public', 'assets', 'aistudio'),
  path.join(rootDir, 'dist', 'assets', 'aistudio'),
];

for (const dir of targets) {
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
    console.log(`[strip-aistudio-assets] Removed ${path.relative(rootDir, dir)}`);
  }
}

if (mode === 'verify') {
  const distTarget = path.join(rootDir, 'dist', 'assets', 'aistudio');
  if (fs.existsSync(distTarget)) {
    console.error('[strip-aistudio-assets] Build failed: dist/assets/aistudio must not exist.');
    process.exit(1);
  }
}

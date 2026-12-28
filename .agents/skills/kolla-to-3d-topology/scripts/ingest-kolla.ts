import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const args = process.argv.slice(2);
const idx = args.indexOf('--input');
const inputPath = idx >= 0 ? args[idx + 1] : './kolla';
const resolvedInput = path.resolve(ROOT, inputPath);

if (!fs.existsSync(resolvedInput)) {
  console.error(`[ingest-kolla] Directory not found: ${resolvedInput}`);
  console.error('Usage: npx tsx .agents/skills/kolla-to-3d-topology/scripts/ingest-kolla.ts --input <kolla-dir>');
  process.exit(1);
}

const tsxBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const syncScript = path.join(ROOT, 'scripts', 'sync-kolla-configs.ts');
const verifyScript = path.join(ROOT, 'scripts', 'verify-topology.ts');

console.log(`[ingest-kolla] 1/3 Syncing & sanitizing configs from ${resolvedInput}...`);
execFileSync(tsxBin, ['tsx', syncScript, '--input', resolvedInput], {
  cwd: ROOT,
  stdio: 'inherit',
});

console.log('[ingest-kolla] 2/3 Auditing src/data/configs/ for unredacted secrets...');
const cfgDir = path.join(ROOT, 'src', 'data', 'configs');
const forbiddenFiles = ['passwords.yml', 'haproxy.pem'];
for (const file of fs.readdirSync(cfgDir)) {
  if (forbiddenFiles.includes(file) || /\.(keyring|pem|key|crt)$/i.test(file)) {
    throw new Error(`SECURITY FAIL: Forbidden secret file found in src/data/configs/: ${file}`);
  }
  const content = fs.readFileSync(path.join(cfgDir, file), 'utf8');
  const lines = content.split(/\r?\n/);
  for (const line of lines) {
    if (/^\s*#/.test(line)) continue;
    if (/(ansible_ssh_pass|ansible_become_pass|san_password|fc_fabric_password)\s*=\s*\S+/i.test(line)) {
      if (!line.includes('***')) {
        throw new Error(`SECURITY FAIL: Unredacted password in ${file}: ${line.slice(0, 48)}`);
      }
    }
    if (/transport_url\s*=\s*rabbit:\/\/[^*:@\s]+:[^*@\s]+@/i.test(line)) {
      throw new Error(`SECURITY FAIL: Unredacted RabbitMQ credential in ${file}`);
    }
  }
}
console.log('[ingest-kolla] Secret audit passed (0 unredacted credentials).');

console.log('[ingest-kolla] 3/3 Running topology & camera frame verification...');
execFileSync(tsxBin, ['tsx', verifyScript], {
  cwd: ROOT,
  stdio: 'inherit',
});

console.log('[ingest-kolla] Done! Remember to remove the raw kolla backup folder before git push.');

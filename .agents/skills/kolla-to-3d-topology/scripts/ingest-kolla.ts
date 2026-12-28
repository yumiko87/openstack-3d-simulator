import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const args = process.argv.slice(2);

if (args.includes('--help') || args.includes('-h')) {
  console.log(
    'Usage: npx tsx .agents/skills/kolla-to-3d-topology/scripts/ingest-kolla.ts [--input <kolla-dir>] [--info-only] [--clean-info]'
  );
  console.log('  --input <dir>   Path to Kolla backup or folder containing Info.txt (default: ./kolla)');
  console.log('  --info-only     Only parse Info.txt into src/data/configs/runtime-containers.json');
  console.log('  --clean-info    Delete raw Info.txt from input folder after extraction (before verify)');
  process.exit(0);
}

const infoOnly = args.includes('--info-only');
const cleanInfo = args.includes('--clean-info');
const idx = args.indexOf('--input');
const inputPath = idx >= 0 && args[idx + 1] ? args[idx + 1] : './kolla';
const resolvedInput = path.resolve(ROOT, inputPath);

if (!fs.existsSync(resolvedInput)) {
  console.error(`[ingest-kolla] Directory not found: ${resolvedInput}`);
  console.error(
    'Usage: npx tsx .agents/skills/kolla-to-3d-topology/scripts/ingest-kolla.ts [--input <kolla-dir>] [--info-only] [--clean-info]'
  );
  process.exit(1);
}

const tsxBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const syncScript = path.join(ROOT, 'scripts', 'sync-kolla-configs.ts');
const verifyScript = path.join(ROOT, 'scripts', 'verify-topology.ts');

const syncArgs = ['tsx', syncScript, '--input', resolvedInput];
if (infoOnly) syncArgs.push('--info-only');

console.log(
  `[ingest-kolla] 1/3 Syncing & sanitizing configs (${infoOnly ? 'info-only' : 'full'}) from ${resolvedInput}...`
);
execFileSync(tsxBin, syncArgs, {
  cwd: ROOT,
  stdio: 'inherit',
});

if (cleanInfo) {
  const infoCandidates = [
    path.join(resolvedInput, 'Info.txt'),
    path.join(resolvedInput, 'localhost', 'Info.txt'),
    path.join(resolvedInput, 'info.txt'),
    path.join(resolvedInput, 'localhost', 'info.txt'),
  ];
  for (const candidate of infoCandidates) {
    if (fs.existsSync(candidate)) {
      fs.rmSync(candidate, { force: true });
      console.log(`[ingest-kolla] Cleaned raw runtime file: ${candidate}`);
    }
  }
}

console.log('[ingest-kolla] 2/3 Auditing src/data/configs/ for unredacted secrets & registry leaks...');
const cfgDir = path.join(ROOT, 'src', 'data', 'configs');
const forbiddenFiles = ['passwords.yml', 'haproxy.pem'];
const privateRegistryRe = /\b\d{1,3}(?:\.\d{1,3}){3}:\d+\//;
for (const file of fs.readdirSync(cfgDir)) {
  if (forbiddenFiles.includes(file) || /\.(keyring|pem|key|crt)$/i.test(file)) {
    throw new Error(`SECURITY FAIL: Forbidden secret file found in src/data/configs/: ${file}`);
  }
  const content = fs.readFileSync(path.join(cfgDir, file), 'utf8');
  if (file === 'runtime-containers.json' && privateRegistryRe.test(content)) {
    throw new Error(`SECURITY FAIL: Private Docker registry host:port/ leaked in ${file}`);
  }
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
console.log('[ingest-kolla] Secret & registry audit passed (0 unredacted credentials, 0 private registry prefixes).');

console.log('[ingest-kolla] 3/3 Running topology & camera frame verification...');
execFileSync(tsxBin, ['tsx', verifyScript], {
  cwd: ROOT,
  stdio: 'inherit',
});

console.log('[ingest-kolla] Done! Remember to remove any raw kolla backup / Info.txt before git push.');

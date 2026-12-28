import fs from 'node:fs';
import path from 'node:path';
import { parseRuntimeInfo } from '../src/parsers/runtimeInfoParser';

const ROOT = process.cwd();
const args = process.argv.slice(2);
const infoOnly = args.includes('--info-only');
const inputFlagIdx = args.indexOf('--input');
const inputArg = inputFlagIdx >= 0 ? args[inputFlagIdx + 1] : undefined;
const KOLLA_ROOT = inputArg ? path.resolve(ROOT, inputArg) : path.join(ROOT, 'kolla');
const KOLLA_BASE = fs.existsSync(path.join(KOLLA_ROOT, 'localhost'))
  ? path.join(KOLLA_ROOT, 'localhost')
  : KOLLA_ROOT;
const OUT_DIR = path.join(ROOT, 'src', 'data', 'configs');

fs.mkdirSync(OUT_DIR, { recursive: true });

function findFirstExisting(candidates: string[]): string | null {
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function syncRuntimeInfo(): boolean {
  const infoSrc = findFirstExisting([
    path.join(KOLLA_ROOT, 'Info.txt'),
    path.join(KOLLA_BASE, 'Info.txt'),
    path.join(KOLLA_ROOT, 'info.txt'),
    path.join(KOLLA_BASE, 'info.txt'),
  ]);
  if (!infoSrc) return false;
  const raw = fs.readFileSync(infoSrc, 'utf8');
  const parsed = parseRuntimeInfo(raw);
  fs.writeFileSync(
    path.join(OUT_DIR, 'runtime-containers.json'),
    JSON.stringify(parsed, null, 2),
    'utf8'
  );
  const hostCount = Object.keys(parsed.hosts).length;
  const containerCount = Object.values(parsed.hosts).reduce(
    (sum, h) => sum + h.containers.length,
    0
  );
  console.log(
    `Synced runtime-containers.json: ${hostCount} hosts, ${containerCount} containers, ${parsed.cephPools.length} Ceph pools.`
  );
  return true;
}

if (infoOnly) {
  if (!syncRuntimeInfo()) {
    console.error(`[sync-kolla] Info.txt not found under ${KOLLA_ROOT}`);
    process.exit(1);
  }
  process.exit(0);
}

if (!fs.existsSync(KOLLA_BASE)) {
  console.error(`[sync-kolla] Input directory not found: ${KOLLA_ROOT}`);
  console.error('Usage: npm run sync-kolla -- --input <path-to-kolla-backup>');
  console.error('   or: npm run sync-kolla -- --info-only [--input <path-containing-Info.txt>]');
  console.error('Expected files inside <path>/ (or <path>/localhost/):');
  console.error('  - root/inventory/multinode* (or inventory_openstack.txt)');
  console.error('  - etc/kolla/globals.yml');
  console.error('  - etc/kolla/config/cinder/<host-ip>/cinder.conf');
  console.error('  - etc/kolla/config/cinder/cinder-volume/ceph.conf');
  console.error('  - etc/kolla/config/nova/nova-compute.conf');
  console.error('  - Info.txt (optional: docker ps -a & ceph osd pool ls per host)');
  console.error('NOTE: passwords.yml, *.keyring, and *.pem are NEVER read.');
  process.exit(1);
}

function redactIniPasswords(raw: string): string {
  return raw
    .replace(/(ansible_ssh_pass\s*=\s*)'[^']*'/g, "$1'***'")
    .replace(/(ansible_become_pass\s*=\s*)'[^']*'/g, "$1'***'")
    .replace(/(ansible_ssh_pass\s*=\s*)"[^"]*"/g, '$1"***"')
    .replace(/(ansible_become_pass\s*=\s*)"[^"]*"/g, '$1"***"')
    .replace(
      /^(\s*(?:san_password|fc_fabric_password|admin_password|password)\s*=\s*).*$/gim,
      '$1***'
    )
    .replace(/(transport_url\s*=\s*rabbit:\/\/)[^@]+@/gi, '$1***:***@');
}

function redactYamlPasswords(raw: string): string {
  return raw
    .replace(
      /^(\s*[a-zA-Z0-9_]*(?:password|secret|token)[a-zA-Z0-9_]*\s*:\s*)"[^"]*"/gim,
      '$1"***"'
    )
    .replace(
      /^(\s*[a-zA-Z0-9_]*(?:password|secret|token)[a-zA-Z0-9_]*\s*:\s*)'[^']*'/gim,
      "$1'***'"
    )
    .replace(/^(\s*(?:fluentd_elasticsearch_password)\s*:\s*).+$/gim, '$1"***"');
}

// 1. Locate & sanitize OpenStack inventory
let invSrc = findFirstExisting([
  path.join(KOLLA_BASE, 'root', 'inventory', 'multinode_yoga'),
  path.join(KOLLA_BASE, 'root', 'inventory', 'multinode'),
  path.join(KOLLA_BASE, 'inventory_openstack.txt'),
]);
if (!invSrc) {
  const invDir = path.join(KOLLA_BASE, 'root', 'inventory');
  if (fs.existsSync(invDir)) {
    const first = fs
      .readdirSync(invDir)
      .find((f) => fs.statSync(path.join(invDir, f)).isFile());
    if (first) invSrc = path.join(invDir, first);
  }
}
if (!invSrc) {
  console.error(`[sync-kolla] Could not find inventory file under ${KOLLA_BASE}`);
  process.exit(1);
}
const invSanitized = redactIniPasswords(fs.readFileSync(invSrc, 'utf8'));
fs.writeFileSync(path.join(OUT_DIR, 'inventory_openstack.txt'), invSanitized, 'utf8');

// 2. Locate & sanitize globals.yml
const globalsSrc = findFirstExisting([
  path.join(KOLLA_BASE, 'etc', 'kolla', 'globals.yml'),
  path.join(KOLLA_BASE, 'globals.yml'),
  path.join(KOLLA_BASE, 'globals.txt'),
]);
if (!globalsSrc) {
  console.error(`[sync-kolla] Could not find globals.yml under ${KOLLA_BASE}`);
  process.exit(1);
}
const globalsSanitized = redactYamlPasswords(fs.readFileSync(globalsSrc, 'utf8'));
fs.writeFileSync(path.join(OUT_DIR, 'globals.txt'), globalsSanitized, 'utf8');

// 3. Parse ceph.conf (non-secret global settings only)
const cephConfSrc = findFirstExisting([
  path.join(KOLLA_BASE, 'etc', 'kolla', 'config', 'cinder', 'cinder-volume', 'ceph.conf'),
  path.join(KOLLA_BASE, 'etc', 'kolla', 'config', 'nova', 'ceph.conf'),
  path.join(KOLLA_BASE, 'etc', 'kolla', 'config', 'glance', 'ceph.conf'),
]);
const cephConfRaw = cephConfSrc ? fs.readFileSync(cephConfSrc, 'utf8') : '';
const fsidMatch = cephConfRaw.match(/fsid\s*=\s*(.+)/i);
const pubNetMatch = cephConfRaw.match(/public network\s*=\s*(.+)/i);
const cluNetMatch = cephConfRaw.match(/cluster network\s*=\s*(.+)/i);
const monHostLine = cephConfRaw.match(/mon_host\s*=\s*(.+)/i)?.[1] ?? '';
const monIps = Array.from(new Set(monHostLine.match(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g) ?? []));
const monNamesMatch = cephConfRaw.match(/mon initial members\s*=\s*(.+)/i)?.[1] ?? '';
const monNames = monNamesMatch
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

// 4. Parse nova-compute.conf (non-secret tuning only)
const novaCompSrc = findFirstExisting([
  path.join(KOLLA_BASE, 'etc', 'kolla', 'config', 'nova', 'nova-compute.conf'),
]);
const novaCompRaw = novaCompSrc ? fs.readFileSync(novaCompSrc, 'utf8') : '';
const getIniVal = (raw: string, key: string) =>
  raw.match(new RegExp(`^\\s*${key}\\s*=\\s*(.+)$`, 'im'))?.[1]?.trim() ?? '';

const novaComputeConf = {
  reservedHostMemoryMb: Number(getIniVal(novaCompRaw, 'reserved_host_memory_mb')) || 16384,
  cpuAllocationRatio: Number(getIniVal(novaCompRaw, 'initial_cpu_allocation_ratio')) || 4.0,
  ramAllocationRatio: Number(getIniVal(novaCompRaw, 'initial_ram_allocation_ratio')) || 1.0,
  imagesRbdPool: getIniVal(novaCompRaw, 'images_rbd_pool') || 'vms',
  liveMigrationAutoConverge:
    getIniVal(novaCompRaw, 'live_migration_permit_auto_converge').toLowerCase() === 'true',
  liveMigrationTimeout: Number(getIniVal(novaCompRaw, 'live_migration_completion_timeout')) || 300,
};

// 5. Extract all per-host cinder configs (redacted) — NEVER read keyrings or passwords.yml
const cinderDir = path.join(KOLLA_BASE, 'etc', 'kolla', 'config', 'cinder');
const cinderHosts: Record<string, { cinderConf: string; cinderBackupConf?: string }> = {};

if (fs.existsSync(cinderDir)) {
  const entries = fs.readdirSync(cinderDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(entry.name)) continue;

    const hostDir = path.join(cinderDir, entry.name);
    const cinderConfPath = path.join(hostDir, 'cinder.conf');
    if (!fs.existsSync(cinderConfPath)) continue;

    const cinderConf = redactIniPasswords(fs.readFileSync(cinderConfPath, 'utf8'));
    const backupPath = path.join(hostDir, 'cinder-backup.conf');
    const cinderBackupConf = fs.existsSync(backupPath)
      ? redactIniPasswords(fs.readFileSync(backupPath, 'utf8'))
      : undefined;

    cinderHosts[entry.name] = cinderBackupConf
      ? { cinderConf, cinderBackupConf }
      : { cinderConf };
  }
}

const bundle = {
  cephConf: {
    fsid: fsidMatch?.[1]?.trim() ?? '',
    monIps,
    monNames,
    publicNetwork: pubNetMatch?.[1]?.trim() ?? '10.211.116.0/23',
    clusterNetwork: cluNetMatch?.[1]?.trim() ?? '10.211.197.0/24',
  },
  novaComputeConf,
  cinderHosts,
};

fs.writeFileSync(
  path.join(OUT_DIR, 'kolla-cinder-hosts.json'),
  JSON.stringify(bundle, null, 2),
  'utf8'
);

console.log(
  `Synced kolla configs: inventory (${invSanitized.split(/\r?\n/).length} lines), globals (${globalsSanitized.split(/\r?\n/).length} lines), ${Object.keys(cinderHosts).length} cinder hosts, ${monIps.length} ceph mons.`
);

// 6. Optional runtime Info.txt extraction
syncRuntimeInfo();

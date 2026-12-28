import type {
  ParsedCinderSanConfig,
  ParsedHostCinderBackend,
  ParsedSanDirector,
} from '../domain/types';

function toBool(val: string | undefined): boolean {
  return (val ?? '').trim().toLowerCase() === 'true';
}

function parseIniSections(raw: string): Record<string, Record<string, string>> {
  const sections: Record<string, Record<string, string>> = {};
  let current = '';

  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.split('#')[0].trim();
    if (!line) continue;

    const match = line.match(/^\[([^\]]+)\]$/);
    if (match) {
      current = match[1].trim();
      if (!sections[current]) sections[current] = {};
      continue;
    }

    if (!current) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx > 0) {
      const key = line.slice(0, eqIdx).trim();
      let val = line.slice(eqIdx + 1).trim();
      if (/pass|secret|token/i.test(key)) val = '***';
      sections[current][key] = val;
    }
  }

  return sections;
}

export function parseCinderConfig(raw: string): ParsedCinderSanConfig {
  const sections = parseIniSections(raw);
  const zm = sections['fc-zone-manager'] ?? {};
  const fabricNames = (zm['fc_fabric_names'] ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const hitachiSectionName =
    Object.keys(sections).find(
      (name) =>
        sections[name]['hitachi_storage_id'] ||
        (sections[name]['volume_driver'] ?? '').toLowerCase().includes('hitachi')
    ) ?? 'HLC9406C08.E590H.CLOUD.SAN01';
  const h = sections[hitachiSectionName] ?? {};

  const directors: ParsedSanDirector[] = fabricNames.map((name) => {
    const d = sections[name] ?? {};
    return {
      sectionName: name,
      address: d['fc_fabric_address'] ?? '',
      port: d['fc_fabric_port'] ?? '22',
      protocol: d['fc_southbound_protocol'] ?? 'SSH',
      zoneNamePrefix: d['zone_name_prefix'] ?? '',
      zoneActivate: toBool(d['zone_activate']),
      zoningPolicy: d['zoning_policy'] ?? zm['zoning_policy'] ?? 'initiator-target',
    };
  });

  return {
    hitachi: {
      sectionName: hitachiSectionName,
      volumeDriver: h['volume_driver'] ?? '',
      volumeBackendName: h['volume_backend_name'] ?? hitachiSectionName,
      sanIp: h['san_ip'] ?? '',
      sanApiPort: h['san_api_port'] ?? '23451',
      storageId: h['hitachi_storage_id'] ?? '',
      pool: h['hitachi_pool'] ?? '1',
      snapPool: h['hitachi_snap_pool'] ?? '0',
      targetPorts: (h['hitachi_target_ports'] ?? '')
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean),
      groupCreate: toBool(h['hitachi_group_create']),
      restDisableIoWait: toBool(h['hitachi_rest_disable_io_wait']),
      useMultipathForImageXfer: toBool(h['use_multipath_for_image_xfer']),
      zoningRequest: toBool(h['hitachi_zoning_request']),
      imageVolumeCacheEnabled: toBool(h['image_volume_cache_enabled']),
    },
    zoneDriver: zm['zone_driver'] ?? '',
    lookupService: zm['fc_san_lookup_service'] ?? '',
    zoningPolicy: zm['zoning_policy'] ?? 'initiator-target',
    connector: zm['brcd_sb_connector'] ?? 'HTTP',
    directors,
  };
}

export function parseHostCinderConfig(
  hostIp: string,
  rawCinderConf: string,
  rawBackupConf?: string
): ParsedHostCinderBackend {
  const sections = parseIniSections(rawCinderConf);
  const def = sections['DEFAULT'] ?? {};
  const enabledBackends = (def['enabled_backends'] ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const hitachiSectionName = Object.keys(sections).find(
    (name) =>
      sections[name]['hitachi_storage_id'] ||
      (sections[name]['volume_driver'] ?? '').toLowerCase().includes('hitachi')
  );

  const rbdPools: string[] = [];
  for (const [secName, kv] of Object.entries(sections)) {
    if (secName === 'DEFAULT') continue;
    if (kv['rbd_pool'] && !rbdPools.includes(kv['rbd_pool'])) {
      rbdPools.push(kv['rbd_pool']);
    }
  }

  const backupPools: string[] = [];
  if (rawBackupConf) {
    const bkpSections = parseIniSections(rawBackupConf);
    for (const [secName, kv] of Object.entries(bkpSections)) {
      if (secName === 'DEFAULT') continue;
      if (kv['rbd_pool'] && !backupPools.includes(kv['rbd_pool'])) {
        backupPools.push(kv['rbd_pool']);
      }
    }
  }

  if (hitachiSectionName) {
    const parsedSan = parseCinderConfig(rawCinderConf);
    return {
      hostIp,
      kind: 'hitachi-san',
      enabledBackends,
      rbdPools,
      backupPools,
      hasBackup: Boolean(rawBackupConf),
      hitachi: parsedSan.hitachi,
      directors: parsedSan.directors,
    };
  }

  return {
    hostIp,
    kind: 'ceph',
    enabledBackends,
    rbdPools,
    backupPools,
    hasBackup: Boolean(rawBackupConf),
    directors: [],
  };
}

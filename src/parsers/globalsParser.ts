import type { ParsedGlobalsSummary } from '../domain/types';

function unquote(val: string): string {
  return val.trim().replace(/^['"]|['"]$/g, '');
}

function toBool(val: string | undefined, fallback = false): boolean {
  if (!val) return fallback;
  const norm = unquote(val).toLowerCase();
  return norm === 'yes' || norm === 'true' || norm === '1';
}

export function parseGlobals(raw: string): ParsedGlobalsSummary {
  const kv: Record<string, string> = {};
  const lines = raw.split(/\r?\n/);

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('-')) continue;
    // Skip indented nested YAML items
    if (/^\s+/.test(rawLine)) continue;

    const colonIdx = trimmed.indexOf(':');
    if (colonIdx <= 0) continue;

    const key = trimmed.slice(0, colonIdx).trim();
    let val = trimmed.slice(colonIdx + 1).trim();

    if (/pass|secret|token/i.test(key)) {
      val = '***';
    }
    if (val) {
      kv[key] = unquote(val);
    }
  }

  const featureKeys = [
    'enable_openstack_core',
    'enable_cinder',
    'enable_cinder_backup',
    'enable_heat',
    'enable_mistral',
    'enable_fluentd',
    'enable_prometheus',
    'enable_prometheus_server',
    'enable_prometheus_alertmanager',
    'enable_prometheus_openstack_exporter',
    'enable_prometheus_elasticsearch_exporter',
    'enable_prometheus_process_exporter',
    'enable_prometheus_container_status_exporter',
    'enable_elasticsearch',
    'enable_grafana',
    'enable_kibana',
    'enable_etcd',
    'enable_mariabackup',
    'enable_neutron_provider_networks',
    'enable_host_cron',
  ];

  const featureFlags: Record<string, boolean> = {};
  for (const fk of featureKeys) {
    if (fk in kv) {
      featureFlags[fk] = toBool(kv[fk]);
    }
  }

  const ports: Record<string, string> = {};
  for (const pk of [
    'haproxy_stats_port',
    'nova_novncproxy_port',
    'prometheus_port',
    'grafana_server_port',
    'kibana_server_port',
  ]) {
    if (kv[pk]) ports[pk] = kv[pk];
  }

  return {
    openstackRelease: kv['openstack_release'] ?? 'yoga',
    kollaBaseDistro: kv['kolla_base_distro'] ?? 'ubuntu',
    kollaInstallType: kv['kolla_install_type'] ?? 'source',
    internalVip: kv['kolla_internal_vip_address'] ?? '',
    externalVip: kv['kolla_external_vip_address'] ?? '',
    externalVipInterface: kv['kolla_external_vip_interface'] ?? 'bond0.2021',
    neutronExternalInterface: kv['neutron_external_interface'] ?? 'bond0',
    vlanRanges: kv['vlan_ranges'] ?? '2000:3000',
    tlsExternal: toBool(kv['kolla_enable_tls_external']),
    dockerRegistry: kv['docker_registry'] ?? '',
    elasticsearchAddress: kv['elasticsearch_address'] ?? '',
    cephxEnabled: toBool(kv['external_ceph_cephx_enabled']),
    glanceBackendCeph: toBool(kv['glance_backend_ceph']),
    cinderBackendCeph: toBool(kv['cinder_backend_ceph']),
    novaBackendCeph: toBool(kv['nova_backend_ceph']),
    ports,
    featureFlags,
  };
}

import type { KollaBundle } from '../data/rawConfigs';
import { LAYOUT_ANCHORS, compactClusterPositions } from '../domain/layoutEngine';
import {
  ZONE_COLORS,
  type ClusterFamily,
  type ClusterGroup,
  type HaClusterSummary,
  type NodeServiceStatus,
  type ParsedHostCinderBackend,
  type TopologyEdge,
  type TopologyGraph,
  type TopologyNode,
  type Vec3,
  type ZoneHullSpec,
  type ZoneId,
} from '../domain/types';
import { parseCephInventory } from './cephParser';
import { parseCinderConfig, parseHostCinderConfig } from './cinderParser';
import { parseGlobals } from './globalsParser';
import { parseOpenStackInventory } from './inventoryParser';
import type { ParsedHostRuntime, ParsedRuntimeInfo } from './runtimeInfoParser';

function ipToNum(ip: string): number {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some(Number.isNaN)) return 0;
  return parts[0] * 16777216 + parts[1] * 65536 + parts[2] * 256 + parts[3];
}

function ipRangeLabel(ips: string[]): string {
  if (ips.length === 0) return '';
  const sorted = [...ips].sort((a, b) => ipToNum(a) - ipToNum(b));
  if (sorted.length === 1) return sorted[0];
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const fp = first.split('.');
  const lp = last.split('.');
  if (fp[0] === lp[0] && fp[1] === lp[1] && fp[2] === lp[2]) {
    return `${first} – .${lp[3]}`;
  }
  return `${first} – ${last}`;
}

function shortIp(ip: string): string {
  const parts = ip.split('.');
  return parts.length === 4 ? `.${parts[2]}.${parts[3]}` : ip;
}

function shortClusterName(zoneName: string): string {
  return zoneName.replace(/^HLC-YOGA02-/, '');
}

function extractSanShortName(backendName: string): string {
  const m = backendName.match(/(SAN\d+)$/i);
  return m ? m[1].toUpperCase() : backendName;
}

export interface RawConfigBundle {
  inventoryOpenStack: string;
  globals: string;
  inventoryCeph: string;
  cinder: string;
  kollaBundle: KollaBundle;
  runtimeInfo?: ParsedRuntimeInfo;
}

export function buildTopology(bundle: RawConfigBundle): TopologyGraph {
  const inv = parseOpenStackInventory(bundle.inventoryOpenStack);
  const globals = parseGlobals(bundle.globals);
  const ceph = parseCephInventory(bundle.inventoryCeph);
  const cinderSan = parseCinderConfig(bundle.cinder);
  const { cephConf, novaComputeConf, cinderHosts } = bundle.kollaBundle;
  const runtimeHosts = bundle.runtimeInfo?.hosts ?? {};
  const cephPools = bundle.runtimeInfo?.cephPools ?? [];

  const getRuntime = (ip: string): ParsedHostRuntime | undefined => runtimeHosts[ip];

  const runtimeServices = (ip: string, fallback: NodeServiceStatus[]): NodeServiceStatus[] => {
    const rt = getRuntime(ip);
    if (!rt || rt.containers.length === 0) return fallback;
    return rt.containers.map((c) => ({
      name: c.unhealthy ? `${c.name} (unhealthy)` : c.name,
      group: c.image,
      enabled: c.running,
      reason: c.unhealthy
        ? `Docker status: ${c.status}`
        : !c.running
        ? `Container not running (${c.status})`
        : undefined,
    }));
  };

  const runtimeSpecs = (ip: string, baseSpecs: { label: string; value: string }[]) => {
    const rt = getRuntime(ip);
    if (!rt) return baseSpecs;
    const upCount = rt.containers.filter((c) => c.running).length;
    const unhealthyNames = rt.containers.filter((c) => c.unhealthy).map((c) => c.name);
    return [
      ...(rt.hostname ? [{ label: 'Hostname', value: rt.hostname }] : []),
      {
        label: 'Containers (docker ps)',
        value:
          unhealthyNames.length > 0
            ? `${upCount}/${rt.containers.length} Up · ⚠ unhealthy: ${unhealthyNames.join(', ')}`
            : `${upCount}/${rt.containers.length} Up (healthy)`,
      },
      ...baseSpecs,
    ];
  };

  const mgmtIface = inv.allVars['network_interface'] ?? 'bond0.2601';
  const extIface = inv.allVars['external_interface'] ?? globals.externalVipInterface ?? 'bond0.2021';
  const providerIface = globals.neutronExternalInterface || 'bond0';

  const clusterHosts = inv.groups['cluster'] ?? [];
  const controlHosts = inv.groups['control'] ?? [];
  const networkHosts = inv.groups['network'] ?? [];
  const monitoringHosts = inv.groups['monitoring'] ?? [];
  const storageHosts = inv.groups['storage'] ?? [];
  const storageSet = new Set(storageHosts);
  const backupSet = new Set(inv.groups['cinder-backup'] ?? []);

  // Parse all 14 per-host cinder configs from kolla/
  const cinderBackends: Record<string, ParsedHostCinderBackend> = {};
  for (const [hostIp, entry] of Object.entries(cinderHosts)) {
    cinderBackends[hostIp] = parseHostCinderConfig(
      hostIp,
      entry.cinderConf,
      entry.cinderBackupConf
    );
  }

  // Fallback ceph mon IPs from cephConf or inventory_ceph
  const cephMonIps = ceph.mons.length > 0 ? ceph.mons : cephConf.monIps;

  const computeZoneNames = (inv.children['compute'] ?? []).filter(
    (z) => (inv.groups[z] ?? []).length > 0
  );

  const nodes: TopologyNode[] = [];
  const groups: ClusterGroup[] = [];
  const edges: TopologyEdge[] = [];
  const haClusters: HaClusterSummary[] = [];
  let edgeSeq = 1;

  const addEdge = (
    from: string,
    to: string,
    plane: TopologyEdge['plane'],
    opts?: Omit<TopologyEdge, 'id' | 'from' | 'to' | 'plane'>
  ) => {
    edges.push({
      id: `edge-${edgeSeq++}`,
      from,
      to,
      plane,
      ...opts,
    });
  };

  const flag = (key: string, fallback = true) =>
    key in globals.featureFlags ? globals.featureFlags[key] : fallback;

  const buildCoreServices = (zone: ZoneId): NodeServiceStatus[] => {
    if (zone === 'cluster') {
      return [
        { name: 'HAProxy / Keepalived', group: 'loadbalancer', enabled: true },
        { name: 'MariaDB Galera (wsrep :4567)', group: 'mariadb', enabled: flag('enable_mariadb') },
        { name: 'MariaDB Backup', group: 'mariadb', enabled: flag('enable_mariabackup') },
        { name: 'RabbitMQ (:5672)', group: 'rabbitmq', enabled: true },
        { name: 'HA Cluster (Corosync/Pacemaker)', group: 'hacluster', enabled: true },
        { name: 'Fluentd', group: 'fluentd', enabled: flag('enable_fluentd') },
        { name: 'mysqld / haproxy exporter', group: 'prometheus', enabled: flag('enable_prometheus') },
      ];
    }
    if (zone === 'control') {
      return [
        { name: 'Keystone (Identity)', group: 'keystone', enabled: flag('enable_openstack_core') },
        { name: 'Glance API (Ceph RBD)', group: 'glance-api', enabled: flag('enable_openstack_core') },
        { name: 'Nova API / Conductor / Scheduler', group: 'nova', enabled: flag('enable_openstack_core') },
        {
          name: `Nova NoVNC Proxy (:${globals.ports['nova_novncproxy_port'] ?? '8060'})`,
          group: 'nova-novncproxy',
          enabled: flag('enable_openstack_core'),
        },
        { name: 'Placement API', group: 'placement', enabled: flag('enable_openstack_core') },
        { name: 'Neutron Server', group: 'neutron-server', enabled: flag('enable_openstack_core') },
        { name: 'Cinder API / Scheduler', group: 'cinder', enabled: flag('enable_cinder') },
        { name: 'Horizon Dashboard', group: 'horizon', enabled: flag('enable_openstack_core') },
        { name: 'Heat Engine / API', group: 'heat', enabled: flag('enable_heat') },
        { name: 'Mistral Workflow', group: 'mistral', enabled: flag('enable_mistral') },
        { name: 'Memcached', group: 'memcached', enabled: true },
        {
          name: 'OpenStack Exporter',
          group: 'prometheus-openstack-exporter',
          enabled: flag('enable_prometheus_openstack_exporter'),
        },
        { name: 'Fluentd', group: 'fluentd', enabled: flag('enable_fluentd') },
        {
          name: 'etcd',
          group: 'etcd',
          enabled: flag('enable_etcd', false),
          reason: 'enable_etcd: "no" trong globals.yml',
        },
        {
          name: 'Kibana',
          group: 'kibana',
          enabled: flag('enable_kibana', false),
          reason: 'enable_kibana: "no" trong globals.yml',
        },
      ];
    }
    if (zone === 'network') {
      return [
        { name: 'Open vSwitch (OVS)', group: 'openvswitch', enabled: true },
        { name: 'Neutron L3 Agent (HA VRRP)', group: 'neutron-l3-agent', enabled: true },
        { name: 'Neutron DHCP Agent', group: 'neutron-dhcp-agent', enabled: true },
        { name: 'Neutron Metadata Agent', group: 'neutron-metadata-agent', enabled: true },
        {
          name: `Provider Network (VLAN ${globals.vlanRanges})`,
          group: 'neutron',
          enabled: flag('enable_neutron_provider_networks'),
        },
        { name: 'Fluentd', group: 'fluentd', enabled: flag('enable_fluentd') },
        { name: 'node / cAdvisor exporter', group: 'prometheus', enabled: flag('enable_prometheus') },
      ];
    }
    return [
      { name: 'node-exporter', group: 'prometheus-node-exporter', enabled: flag('enable_prometheus') },
      {
        name: 'cAdvisor / container-status',
        group: 'prometheus-cadvisor',
        enabled: flag('enable_prometheus_container_status_exporter'),
      },
      { name: 'Fluentd', group: 'fluentd', enabled: flag('enable_fluentd') },
      {
        name: 'Elasticsearch',
        group: 'elasticsearch',
        enabled: flag('enable_elasticsearch', false),
        reason: 'enable_elasticsearch: "no" trong globals.yml (đẩy tới 10.211.115.252)',
      },
      {
        name: 'Prometheus Server',
        group: 'prometheus_server',
        enabled: flag('enable_prometheus_server', false),
        reason: 'enable_prometheus_server: "no" trong globals.yml',
      },
      {
        name: 'Alertmanager',
        group: 'prometheus-alertmanager',
        enabled: flag('enable_prometheus_alertmanager', false),
        reason: 'enable_prometheus_alertmanager: "no" trong globals.yml',
      },
      {
        name: 'Grafana',
        group: 'grafana',
        enabled: flag('enable_grafana', false),
        reason: 'enable_grafana: "no" trong globals.yml',
      },
    ];
  };

  // --- 1. Entry & Core Nodes ---
  nodes.push({
    id: 'client',
    ip: 'External Client',
    label: 'Client / Horizon / CLI',
    shortLabel: 'Client',
    zone: 'entry',
    clusterFamily: 'core',
    roleBadges: ['CLI', 'Horizon', 'API'],
    color: '#38bdf8',
    radius: 0.92,
    isHero: true,
    isHybrid: false,
    inventoryGroups: [],
    interfaces: ['Internet / Corporate LAN'],
    services: [
      { name: 'OpenStack CLI / SDK', group: 'client', enabled: true },
      { name: 'Horizon Web UI', group: 'client', enabled: true },
    ],
    specs: [
      { label: 'Điểm truy cập', value: `https://${globals.externalVip}` },
      { label: 'TLS External', value: globals.tlsExternal ? 'Enabled' : 'Disabled' },
    ],
    position: LAYOUT_ANCHORS.client,
  });

  nodes.push({
    id: 'vip-external',
    ip: globals.externalVip,
    label: `External VIP (${globals.externalVip})`,
    shortLabel: 'Ext VIP',
    zone: 'entry',
    clusterFamily: 'core',
    roleBadges: ['VIP', 'TLS', extIface],
    color: '#22d3ee',
    radius: 0.88,
    isHero: true,
    isHybrid: false,
    inventoryGroups: ['loadbalancer'],
    interfaces: [extIface],
    services: [
      { name: 'HAProxy External HTTPS', group: 'loadbalancer', enabled: true },
      { name: 'Keepalived VRRP', group: 'loadbalancer', enabled: true },
      { name: 'Ceph Dashboard Proxy (:8443)', group: 'haproxy', enabled: true },
    ],
    specs: [
      { label: 'Interface', value: extIface },
      { label: 'HAProxy Stats', value: `:${globals.ports['haproxy_stats_port'] ?? '8040'}` },
      { label: 'Ceph Dashboard', value: `https://${globals.externalVip}:8443` },
    ],
    position: LAYOUT_ANCHORS.vipExternal,
  });

  nodes.push({
    id: 'vip-internal',
    ip: globals.internalVip,
    label: `Internal VIP (${globals.internalVip})`,
    shortLabel: 'Int VIP',
    zone: 'entry',
    clusterFamily: 'core',
    roleBadges: ['VIP', 'Internal', mgmtIface],
    color: '#60a5fa',
    radius: 0.86,
    isHero: true,
    isHybrid: false,
    inventoryGroups: ['loadbalancer'],
    interfaces: [mgmtIface],
    services: [
      { name: 'HAProxy Internal API', group: 'loadbalancer', enabled: true },
      { name: 'Keepalived VRRP', group: 'loadbalancer', enabled: true },
    ],
    specs: [
      { label: 'Interface', value: mgmtIface },
      { label: 'Mục đích', value: 'API & RPC nội bộ giữa Controller, Cinder và Compute HA' },
    ],
    position: LAYOUT_ANCHORS.vipInternal,
  });

  clusterHosts.forEach((ip, i) => {
    const hasUnhealthyMq = Boolean(
      getRuntime(ip)?.containers.some((c) => c.name === 'rabbitmq' && c.unhealthy)
    );
    nodes.push({
      id: `cluster-${ip}`,
      ip,
      label: `Cluster ${ip}`,
      shortLabel: shortIp(ip),
      zone: 'cluster',
      clusterFamily: 'core',
      roleBadges: hasUnhealthyMq
        ? ['HAProxy', 'MariaDB', 'RMQ ⚠']
        : ['HAProxy', 'MariaDB', 'RabbitMQ'],
      color: ZONE_COLORS.cluster,
      radius: 0.84,
      isHero: true,
      isHybrid: false,
      inventoryGroups: inv.hostToGroups[ip] ?? [],
      interfaces: [mgmtIface, extIface],
      services: runtimeServices(ip, buildCoreServices('cluster')),
      specs: runtimeSpecs(ip, [
        { label: 'Vai trò', value: 'Loadbalancer, DB Galera, RabbitMQ, Keepalived' },
        { label: 'Galera gcache', value: '4G (wsrep :4567)' },
      ]),
      position: LAYOUT_ANCHORS.clusterArc[i] ?? { x: (i - 1) * 4.2, y: 12.2, z: 4.2 },
    });
  });

  controlHosts.forEach((ip, i) => {
    nodes.push({
      id: `control-${ip}`,
      ip,
      label: `Controller ${ip}`,
      shortLabel: shortIp(ip),
      zone: 'control',
      clusterFamily: 'core',
      roleBadges: ['Keystone', 'Nova/Cinder', 'Octavia/DNS'],
      color: ZONE_COLORS.control,
      radius: 0.9,
      isHero: true,
      isHybrid: false,
      inventoryGroups: inv.hostToGroups[ip] ?? [],
      interfaces: [mgmtIface, extIface],
      services: runtimeServices(ip, buildCoreServices('control')),
      specs: runtimeSpecs(ip, [
        { label: 'Release', value: `OpenStack ${globals.openstackRelease.toUpperCase()} (${globals.kollaBaseDistro}/${globals.kollaInstallType})` },
        { label: 'Active Suites', value: 'Keystone, Nova, Cinder, Glance, Neutron, Octavia, Barbican, Manila, Senlin, Designate, Heat, Mistral' },
        { label: 'Cinder RPC Timeout', value: '180s (cinder-api.conf)' },
        { label: 'Compute Zones', value: `${computeZoneNames.length} HA clusters` },
      ]),
      position: LAYOUT_ANCHORS.controlArc[i] ?? { x: (i - 1) * 4.5, y: 10.4, z: -2.2 },
    });
  });

  networkHosts.forEach((ip, i) => {
    const hasManila = Boolean(
      getRuntime(ip)?.containers.some((c) => c.name === 'manila_share' || c.name === 'manila_data')
    );
    nodes.push({
      id: `network-${ip}`,
      ip,
      label: `Network ${ip}${hasManila ? ' (+Manila)' : ''}`,
      shortLabel: shortIp(ip),
      zone: 'network',
      clusterFamily: 'core',
      roleBadges: hasManila ? ['OVS', 'L3/DHCP', 'Manila'] : ['OVS', 'L3', 'DHCP'],
      color: ZONE_COLORS.network,
      radius: 0.72,
      isHero: true,
      isHybrid: false,
      inventoryGroups: inv.hostToGroups[ip] ?? [],
      interfaces: [mgmtIface, providerIface, extIface],
      services: runtimeServices(ip, buildCoreServices('network')),
      specs: runtimeSpecs(ip, [
        { label: 'Provider Interface', value: providerIface },
        { label: 'VLAN Ranges', value: globals.vlanRanges },
        ...(hasManila ? [{ label: 'Unique Service', value: 'manila_share, manila_data' }] : []),
      ]),
      position: LAYOUT_ANCHORS.networkWing[i] ?? { x: -16.2, y: 11.2, z: -i * 3 },
    });
  });

  monitoringHosts.forEach((ip, i) => {
    const hasLiveStack = Boolean(
      getRuntime(ip)?.containers.some(
        (c) => c.running && (c.name === 'elasticsearch' || c.name === 'prometheus_server')
      )
    );
    const monFallback: NodeServiceStatus[] = hasLiveStack
      ? [
          { name: 'elasticsearch', group: 'elasticsearch:7.14.2', enabled: true },
          { name: 'kibana', group: 'kibana:7.14.2', enabled: true },
          { name: 'prometheus_server', group: 'prometheus:v2.53.5', enabled: true },
          { name: 'elastalert', group: 'elastalert', enabled: true },
          { name: 'elastalert_praeco', group: 'elastalert_praeco', enabled: true },
          { name: 'prometheus_elasticsearch_exporter', group: 'elasticsearch-exporter', enabled: true },
          { name: 'prometheus_blackbox_exporter', group: 'blackbox-exporter', enabled: true },
          { name: 'fluentd', group: 'fluentd', enabled: true },
        ]
      : buildCoreServices('monitoring');

    nodes.push({
      id: `monitoring-${ip}`,
      ip,
      label: `Monitoring ${ip}`,
      shortLabel: shortIp(ip),
      zone: 'monitoring',
      clusterFamily: 'core',
      roleBadges: hasLiveStack
        ? ['Prometheus', 'ES 7.14', 'Kibana', 'ElastAlert']
        : ['Exporters', 'Fluentd'],
      color: ZONE_COLORS.monitoring,
      radius: 0.72,
      isHero: true,
      isHybrid: false,
      inventoryGroups: inv.hostToGroups[ip] ?? [],
      interfaces: [mgmtIface],
      services: runtimeServices(ip, monFallback),
      specs: runtimeSpecs(ip, [
        {
          label: 'Runtime vs globals.yml',
          value: hasLiveStack
            ? 'ES 7.14.2, Kibana, Prometheus v2.53.5, ElastAlert ĐANG CHẠY (khác cờ "no" trong globals.yml)'
            : 'Fluentd, Exporters (node, cAdvisor)',
        },
      ]),
      position: LAYOUT_ANCHORS.monitoringWing[i] ?? { x: 16.2, y: 11.2, z: -i * 3 },
    });
  });

  // --- 2. External Ceph MON (3) & OSD (18) ---
  cephMonIps.forEach((ip, i) => {
    const monRt = getRuntime(ip);
    const monFallback: NodeServiceStatus[] = [
      { name: 'ceph-mon (v1:6789 / v2:3300)', group: 'ceph:v17', enabled: true },
      { name: 'ceph-mgr (Dashboard :8080)', group: 'ceph:v17', enabled: true },
      { name: 'ceph-crash', group: 'ceph:v17', enabled: true },
      { name: 'CephX Auth', group: 'cephmon', enabled: globals.cephxEnabled },
    ];
    nodes.push({
      id: `ceph-mon-${ip}`,
      ip,
      label: `Ceph MON ${ip}`,
      shortLabel: shortIp(ip),
      zone: 'ceph-mon',
      clusterFamily: 'storage-ceph',
      roleBadges: ['Ceph MON', 'v17 MGR', 'CephX'],
      color: ZONE_COLORS['ceph-mon'],
      radius: 0.82,
      isHero: true,
      isHybrid: false,
      inventoryGroups: ['cephmon'],
      interfaces: [cephConf.publicNetwork, cephConf.clusterNetwork],
      services: monRt ? runtimeServices(ip, monFallback) : monFallback,
      specs: runtimeSpecs(ip, [
        { label: 'Member', value: cephConf.monNames[i] ?? `cephmon-0${i + 1}` },
        { label: 'FSID', value: cephConf.fsid },
        { label: 'Public Net', value: cephConf.publicNetwork },
        { label: 'Cluster Net', value: cephConf.clusterNetwork },
        ...(cephPools.length > 0
          ? [{ label: `Ceph Pools (${cephPools.length})`, value: cephPools.join(', ') }]
          : []),
      ]),
      position: LAYOUT_ANCHORS.cephMonArc[i] ?? { x: -13 + (i - 1) * 4, y: -9.8, z: 3.5 },
    });
  });

  const osdMemberIds: string[] = [];
  const osdPositions = compactClusterPositions(ceph.osds.length, LAYOUT_ANCHORS.groupCephOsd, 2.8);
  ceph.osds.forEach((ip, idx) => {
    const id = `ceph-osd-${ip}`;
    osdMemberIds.push(id);
    nodes.push({
      id,
      ip,
      label: `Ceph OSD ${ip}`,
      shortLabel: shortIp(ip),
      zone: 'ceph-osd',
      clusterFamily: 'storage-ceph',
      roleBadges: ['Ceph OSD', 'RBD'],
      color: ZONE_COLORS['ceph-osd'],
      radius: 0.44,
      isHero: false,
      isHybrid: false,
      groupId: 'group-ceph-osd',
      inventoryGroups: ['cephosd'],
      interfaces: [cephConf.publicNetwork, cephConf.clusterNetwork],
      services: [{ name: 'ceph-osd (BlueStore / RBD)', group: 'cephosd', enabled: true }],
      specs: [
        { label: 'Public Net', value: cephConf.publicNetwork },
        { label: 'Cluster Net', value: cephConf.clusterNetwork },
        { label: 'Nova RBD Pool', value: novaComputeConf.imagesRbdPool },
      ],
      position: osdPositions[idx] ?? LAYOUT_ANCHORS.groupCephOsd,
    });
  });

  groups.push({
    id: 'group-ceph-osd',
    label: `${ceph.osds.length}× Ceph OSD`,
    shortLabel: 'Ceph OSD',
    ipRange: ipRangeLabel(ceph.osds),
    zone: 'ceph-osd',
    clusterFamily: 'storage-ceph',
    color: ZONE_COLORS['ceph-osd'],
    radius: 2.05,
    memberIds: osdMemberIds,
    position: LAYOUT_ANCHORS.groupCephOsd,
    description: `Cụm External Ceph OSD (${cephConf.publicNetwork} / cluster ${cephConf.clusterNetwork}).`,
    sharedBadges: ['ceph-osd', 'RBD Pools'],
  });

  // --- 3. 2 Brocade SAN Switches (10.205.14.46 / .49) ---
  cinderSan.directors.forEach((dir, i) => {
    nodes.push({
      id: `san-director-0${i + 1}`,
      ip: dir.address,
      label: dir.sectionName,
      shortLabel: `SAN SW 0${i + 1}`,
      zone: 'san-director',
      clusterFamily: 'storage-san',
      roleBadges: ['SAN Switch', `SSH:${dir.port}`, 'Zoning'],
      color: ZONE_COLORS['san-director'],
      radius: 1.05,
      isHero: true,
      isHybrid: false,
      inventoryGroups: ['fc-zone-manager', dir.sectionName],
      interfaces: ['FC Fabric (All 12 SAN Arrays)', `SSH :${dir.port}`],
      services: [
        { name: 'Brocade FC Director Fabric', group: dir.sectionName, enabled: true },
        { name: `Auto Zone (${dir.zoneNamePrefix}*)`, group: 'fc-zone-manager', enabled: dir.zoneActivate },
      ],
      specs: [
        { label: 'Management IP', value: `${dir.address}:${dir.port} (${dir.protocol})` },
        { label: 'Zone Prefix', value: dir.zoneNamePrefix },
        { label: 'Zoning Policy', value: dir.zoningPolicy },
        { label: 'Kết nối', value: 'Toàn bộ 12 Cụm Compute HA SAN ↔ 12 Tủ Hitachi' },
      ],
      position: LAYOUT_ANCHORS.sanDirectors[i] ?? { x: 12 + i * 11, y: -9.6, z: 5.2 },
    });
  });

  // --- 4. Partition & Layout All 15 Compute HA Zones ---
  const cephZones = computeZoneNames.filter((z) => z.includes('CEPH'));
  const sanVttZones = computeZoneNames.filter((z) => z.includes('SAN') && z.includes('VTT'));
  const sanVtnZones = computeZoneNames.filter((z) => z.includes('SAN') && z.includes('VTN'));

  // Position maps for clean 6-tier spacing
  const cephZonePos: Record<string, { cinder?: Vec3; group: Vec3 }> = {
    'HLC-YOGA02-CEPH01-VTT': {
      cinder: { x: -16.8, y: 4.5, z: 5.2 },
      group: { x: -21.2, y: -2.2, z: -0.6 },
    },
    'HLC-YOGA02-CEPH02-VTT': {
      group: { x: -14.2, y: -2.2, z: -2.6 },
    },
    'HLC-YOGA02-CEPH03-VTCC': {
      cinder: { x: -7.8, y: 4.5, z: 5.6 },
      group: { x: -7.8, y: -2.2, z: 1.6 },
    },
  };

  // SAN VTT (5 zones — front row right side, SAN01 prominently left-most)
  const sanVttPositions = sanVttZones.map((_, i) => ({
    x: 6.8 + i * 6.4,
    yCinder: 4.5,
    yGroup: -2.2,
    yArray: -16.2,
    zCinder: 6.0 - Math.abs(i - 1.5) * 0.4,
    zGroup: 2.2 - Math.abs(i - 1.5) * 0.5,
    zArray: 3.8 - Math.abs(i - 1.5) * 0.4,
  }));

  // SAN VTN (7 zones — slightly elevated rear row right side)
  const sanVtnPositions = sanVtnZones.map((_, i) => ({
    x: 3.8 + i * 5.8,
    yCinder: 6.2,
    yGroup: -0.6,
    yArray: -17.6,
    zCinder: -4.2 - (i % 2) * 1.4,
    zGroup: -7.6 - (i % 2) * 1.6,
    zArray: -5.4 - (i % 2) * 1.4,
  }));

  // Helper to build a Ceph HA Cluster
  cephZones.forEach((zoneName, idx) => {
    const hosts = inv.groups[zoneName] ?? [];
    const tenant: 'VTT' | 'VTCC' = zoneName.includes('VTCC') ? 'VTCC' : 'VTT';
    const slot = cephZonePos[zoneName] ?? {
      group: { x: -20 + idx * 6.2, y: -2.2, z: 0 },
    };
    const hybridIps = hosts.filter((ip) => storageSet.has(ip) || Boolean(cinderBackends[ip]));
    const bulkIps = hosts.filter((ip) => !hybridIps.includes(ip));
    const groupId = `group-${zoneName}`;

    let cinderIp = hybridIps[0] ?? '10.211.113.229';
    if (hybridIps.length === 0 && tenant === 'VTT') {
      cinderIp = '10.211.113.229';
    }
    const cinderNodeId = `node-${cinderIp}`;

    // Build hybrid Cinder+Compute nodes in this Ceph zone
    hybridIps.forEach((ip) => {
      const be = cinderBackends[ip];
      const isBkp = backupSet.has(ip) || Boolean(be?.hasBackup);
      const allPools = [...(be?.rbdPools ?? []), ...(be?.backupPools ?? [])];
      const tags = [zoneName];
      if (ip === '10.211.113.229') tags.push('HLC-YOGA02-CEPH02-VTT');

      nodes.push({
        id: `node-${ip}`,
        ip,
        label: `Cinder Ceph ${ip}${isBkp ? ' (+Backup)' : ''}`,
        shortLabel: ip,
        zone: 'compute-ceph',
        clusterTag: zoneName,
        clusterTags: tags,
        clusterFamily: 'ceph',
        roleBadges: isBkp
          ? ['Cinder-Vol', 'Backup', 'Compute', 'Ceph']
          : ['Cinder-Vol', 'Compute', 'Ceph'],
        color: ZONE_COLORS['compute-ceph'],
        secondaryColor: isBkp ? '#f97316' : '#fb7185',
        radius: 1.15,
        isHero: true,
        isHybrid: true,
        hybridDescription: isBkp
          ? `Node lai đa vai trò: vừa Compute (${shortClusterName(zoneName)}), vừa Cinder-Volume VTT (${be?.enabledBackends.join(', ')}), vừa Cinder-Backup (pool ${be?.backupPools.join(', ')}).`
          : `Node lai thuộc [${zoneName}] (nova-compute) + [storage] (cinder-volume Ceph: ${be?.enabledBackends.join(', ')} → pool ${be?.rbdPools.join(', ')}).`,
        inventoryGroups: inv.hostToGroups[ip] ?? [],
        interfaces: [mgmtIface, providerIface, cephConf.publicNetwork],
        services: runtimeServices(ip, [
          { name: 'nova-compute (Ceph RBD)', group: zoneName, enabled: true },
          {
            name: `cinder-volume (${be?.enabledBackends.join(', ') || 'ceph'})`,
            group: 'storage',
            enabled: globals.cinderBackendCeph,
          },
          ...(isBkp
            ? [{ name: `cinder-backup (${be?.backupPools.join(', ') || 'backups'})`, group: 'cinder-backup', enabled: flag('enable_cinder_backup') }]
            : []),
          { name: 'Open vSwitch (OVS)', group: 'openvswitch', enabled: true },
          { name: 'libvirt-exporter / Fluentd', group: 'prometheus', enabled: flag('enable_prometheus') },
        ]),
        specs: runtimeSpecs(ip, [
          { label: 'HA Cluster', value: zoneName },
          { label: 'Backends', value: be?.enabledBackends.join(', ') || 'rbd' },
          { label: 'RBD Pools', value: allPools.join(', ') || 'volumes' },
          { label: 'Nova RBD Pool', value: novaComputeConf.imagesRbdPool },
          { label: 'CPU / RAM Ratio', value: `${novaComputeConf.cpuAllocationRatio}x / ${novaComputeConf.ramAllocationRatio}x` },
        ]),
        position: slot.cinder ?? { x: slot.group.x, y: 4.5, z: 5.0 },
      });
    });

    // Build worker nodes for this Ceph zone
    const memberIds: string[] = [];
    const memberPositions = compactClusterPositions(bulkIps.length, slot.group, 2.3);
    bulkIps.forEach((ip, i) => {
      const id = `node-${ip}`;
      memberIds.push(id);
      nodes.push({
        id,
        ip,
        label: `Compute ${shortClusterName(zoneName)} ${ip}`,
        shortLabel: shortIp(ip),
        zone: 'compute-ceph',
        clusterTag: zoneName,
        clusterTags: [zoneName],
        clusterFamily: 'ceph',
        roleBadges: ['Compute', 'Ceph RBD', 'OVS'],
        color: ZONE_COLORS['compute-ceph'],
        radius: 0.34,
        isHero: false,
        isHybrid: false,
        groupId,
        inventoryGroups: inv.hostToGroups[ip] ?? [],
        interfaces: [mgmtIface, providerIface, cephConf.publicNetwork],
        services: [
          { name: 'nova-compute (Ceph RBD)', group: zoneName, enabled: true },
          { name: 'Open vSwitch (OVS)', group: 'openvswitch', enabled: true },
          { name: 'libvirt-exporter / Fluentd', group: 'prometheus', enabled: flag('enable_prometheus') },
        ],
        specs: [
          { label: 'HA Cluster', value: zoneName },
          { label: 'Cinder Host', value: cinderIp },
          { label: 'Multipath', value: 'Disabled (Ceph RBD)' },
        ],
        position: memberPositions[i] ?? slot.group,
      });
    });

    groups.push({
      id: groupId,
      label: `${bulkIps.length}× Compute ${shortClusterName(zoneName)}`,
      shortLabel: shortClusterName(zoneName),
      ipRange: ipRangeLabel(bulkIps),
      zone: 'compute-ceph',
      clusterTag: zoneName,
      clusterFamily: 'ceph',
      color: ZONE_COLORS['compute-ceph'],
      radius: 1.85,
      memberIds,
      position: slot.group,
      description: `Cụm Compute HA ${zoneName} (${hosts.length} nodes, kết nối Cinder ${cinderIp} & External Ceph).`,
      sharedBadges: ['nova-compute', 'Ceph RBD', 'OVS'],
    });

    const be = cinderBackends[cinderIp];
    haClusters.push({
      name: zoneName,
      shortName: shortClusterName(zoneName),
      kind: 'ceph',
      tenant,
      nodeCount: hosts.length,
      workerCount: bulkIps.length,
      cinderNodeId,
      cinderIp,
      groupId,
      backendId: `ceph-mon-${cephMonIps[0]}`,
      backendLabel: 'External Ceph Cluster',
      backendIp: cephConf.publicNetwork,
      pools: [...(be?.rbdPools ?? []), ...(be?.backupPools ?? [])],
    });

    // EXACT USER CONNECTIONS FOR CEPH CLUSTER:
    // 1. OpenStack Controller -> Cinder <ip>
    addEdge('vip-internal', cinderNodeId, 'management', {
      protocol: 'API / AMQP',
      priority: 'core',
      clusterTag: zoneName,
    });
    addEdge(`control-${controlHosts[idx % controlHosts.length]}`, cinderNodeId, 'management', {
      protocol: 'Cinder RPC',
      priority: 'core',
      clusterTag: zoneName,
    });
    addEdge(cinderNodeId, `cluster-${clusterHosts[idx % clusterHosts.length]}`, 'messaging-db', {
      protocol: 'AMQP 5672',
      priority: 'core',
      clusterTag: zoneName,
    });

    // 2. Cinder <ip> -> Cụm Compute HA Ceph
    addEdge(cinderNodeId, groupId, 'management', {
      protocol: 'Volume Attach',
      priority: 'core',
      clusterTag: zoneName,
    });

    // 3. Cinder <ip> -> Ceph (MON + OSD)
    cephMonIps.forEach((mon) => {
      addEdge(cinderNodeId, `ceph-mon-${mon}`, 'ceph', {
        protocol: 'RADOS / CephX',
        priority: 'core',
        clusterTag: zoneName,
      });
    });
    addEdge(cinderNodeId, 'group-ceph-osd', 'ceph', {
      protocol: 'RBD I/O',
      priority: 'core',
      clusterTag: zoneName,
    });

    // 4. Cụm Compute HA Ceph -> Ceph (MON + OSD)
    addEdge(groupId, `ceph-mon-${cephMonIps[idx % cephMonIps.length]}`, 'ceph', {
      protocol: 'CephX Map',
      priority: 'core',
      clusterTag: zoneName,
    });
    addEdge(groupId, 'group-ceph-osd', 'ceph', {
      protocol: 'VM RBD I/O',
      priority: 'core',
      clusterTag: zoneName,
    });
  });

  // Helper to build a Hitachi SAN HA Cluster
  const registerSanCluster = (
    zoneName: string,
    tenant: 'VTT' | 'VTN',
    slot: {
      x: number;
      yCinder: number;
      yGroup: number;
      yArray: number;
      zCinder: number;
      zGroup: number;
      zArray: number;
    },
    idxGlobal: number
  ) => {
    const hosts = inv.groups[zoneName] ?? [];
    const family: ClusterFamily = tenant === 'VTT' ? 'san-vtt' : 'san-vtn';
    const cinderIp = hosts.find((ip) => storageSet.has(ip) || Boolean(cinderBackends[ip])) ?? hosts[0];
    const bulkIps = hosts.filter((ip) => ip !== cinderIp);
    const be = cinderBackends[cinderIp];
    const h = be?.hitachi;
    const sanShort = h ? extractSanShortName(h.volumeBackendName) : shortClusterName(zoneName);
    const sanArrayId = `san-array-${sanShort}`;
    const cinderNodeId = `node-${cinderIp}`;
    const groupId = `group-${zoneName}`;
    const isSample = zoneName === 'HLC-YOGA02-SAN01-VTT';
    const nodeColor = tenant === 'VTT' ? '#14b8a6' : '#06b6d4';

    // Hybrid Cinder SAN node
    nodes.push({
      id: cinderNodeId,
      ip: cinderIp,
      label: `Cinder ${sanShort} (${cinderIp})`,
      shortLabel: cinderIp,
      zone: 'compute-san',
      clusterTag: zoneName,
      clusterTags: [zoneName],
      clusterFamily: family,
      roleBadges: ['Cinder-Vol', sanShort, 'Compute'],
      color: nodeColor,
      secondaryColor: '#e879f9',
      radius: isSample ? 1.15 : 0.88,
      isHero: true,
      isHybrid: true,
      hybridDescription: `Node lai thuộc [${zoneName}] (nova-compute + multipathd) và [storage] (cinder-volume Hitachi HBSDFCDriver kết nối ${sanShort} ${h?.sanIp ?? ''}).`,
      inventoryGroups: inv.hostToGroups[cinderIp] ?? [],
      interfaces: [mgmtIface, providerIface, 'FC HBA (Dual Fabric)'],
      services: runtimeServices(cinderIp, [
        { name: 'nova-compute', group: zoneName, enabled: true },
        { name: `cinder-volume (${sanShort} HBSDFCDriver)`, group: 'storage', enabled: flag('enable_cinder') },
        { name: 'Brocade FC Zone Manager', group: 'fc-zone-manager', enabled: Boolean(h?.zoningRequest) },
        { name: 'multipathd', group: 'multipathd', enabled: true },
        { name: 'Open vSwitch (OVS)', group: 'openvswitch', enabled: true },
      ]),
      specs: runtimeSpecs(cinderIp, [
        { label: 'HA Cluster', value: zoneName },
        { label: 'SAN Backend', value: h?.volumeBackendName ?? 'Hitachi' },
        { label: 'Hitachi REST IP', value: `${h?.sanIp ?? ''}:${h?.sanApiPort ?? '23451'}` },
        { label: 'Storage ID', value: h?.storageId ?? '' },
        { label: 'Brocade Directors', value: '10.205.14.46 & 10.205.14.49' },
      ]),
      position: { x: slot.x, y: slot.yCinder, z: slot.zCinder },
    });

    // Compute HA Worker nodes
    const memberIds: string[] = [];
    const memberPositions = compactClusterPositions(
      bulkIps.length,
      { x: slot.x, y: slot.yGroup, z: slot.zGroup },
      2.2
    );
    bulkIps.forEach((ip, i) => {
      const id = `node-${ip}`;
      memberIds.push(id);
      nodes.push({
        id,
        ip,
        label: `Compute ${shortClusterName(zoneName)} ${ip}`,
        shortLabel: shortIp(ip),
        zone: 'compute-san',
        clusterTag: zoneName,
        clusterTags: [zoneName],
        clusterFamily: family,
        roleBadges: ['Compute', 'Multipath', sanShort],
        color: nodeColor,
        radius: 0.31,
        isHero: false,
        isHybrid: false,
        groupId,
        inventoryGroups: inv.hostToGroups[ip] ?? [],
        interfaces: [mgmtIface, providerIface, 'FC HBA (Dual Fabric)'],
        services: [
          { name: 'nova-compute', group: zoneName, enabled: true },
          { name: 'multipathd (enable_multipathd=yes)', group: 'multipathd', enabled: true },
          { name: 'Open vSwitch (OVS)', group: 'openvswitch', enabled: true },
          { name: 'libvirt-exporter / Fluentd', group: 'prometheus', enabled: flag('enable_prometheus') },
        ],
        specs: [
          { label: 'HA Cluster', value: zoneName },
          { label: 'Cinder Host', value: cinderIp },
          { label: 'SAN Target', value: `${sanShort} (${h?.sanIp ?? ''})` },
        ],
        position: memberPositions[i] ?? { x: slot.x, y: slot.yGroup, z: slot.zGroup },
      });
    });

    groups.push({
      id: groupId,
      label: `${bulkIps.length}× ${shortClusterName(zoneName)}`,
      shortLabel: shortClusterName(zoneName),
      ipRange: ipRangeLabel(bulkIps),
      zone: 'compute-san',
      clusterTag: zoneName,
      clusterFamily: family,
      color: nodeColor,
      radius: isSample ? 1.85 : 1.5,
      memberIds,
      position: { x: slot.x, y: slot.yGroup, z: slot.zGroup },
      description: `Cụm Compute HA ${zoneName} (${hosts.length} nodes, multipathd enabled) kết nối SAN Switch .46/.49 và HBA trực tiếp tới ${sanShort} (${h?.sanIp ?? ''}).`,
      sharedBadges: ['nova-compute', 'multipathd', sanShort],
    });

    // Dedicated Hitachi VSP E590H Array Bubble
    if (h) {
      nodes.push({
        id: sanArrayId,
        ip: h.sanIp,
        label: h.volumeBackendName,
        shortLabel: `${sanShort} (${h.sanIp.split('.').slice(2).join('.')})`,
        zone: 'san-array',
        clusterTag: zoneName,
        clusterTags: [zoneName],
        clusterFamily: family,
        roleBadges: ['Hitachi E590H', sanShort, `Pool ${h.pool}`],
        color: ZONE_COLORS['san-array'],
        secondaryColor: '#e879f9',
        radius: isSample ? 1.45 : 1.05,
        isHero: true,
        isHybrid: true,
        hybridDescription: `Tủ đĩa Hitachi VSP E590H (${h.storageId}) phục vụ riêng cụm ${zoneName}: REST API ${h.sanIp}:${h.sanApiPort}, 8 cổng FC ${h.targetPorts[0]}..${h.targetPorts[h.targetPorts.length - 1]}.`,
        inventoryGroups: [h.sectionName],
        interfaces: [`REST :${h.sanApiPort}`, ...h.targetPorts],
        services: [
          { name: 'HBSDFCDriver REST Management', group: h.sectionName, enabled: true },
          { name: `Data Pool (hitachi_pool=${h.pool})`, group: h.sectionName, enabled: true },
          { name: `Snap Pool (hitachi_snap_pool=${h.snapPool})`, group: h.sectionName, enabled: true },
          { name: 'Image Volume Cache', group: h.sectionName, enabled: h.imageVolumeCacheEnabled },
          { name: 'Multipath Image Transfer', group: h.sectionName, enabled: h.useMultipathForImageXfer },
        ],
        specs: [
          { label: 'Backend Name', value: h.volumeBackendName },
          { label: 'Storage ID', value: h.storageId },
          { label: 'REST API', value: `${h.sanIp}:${h.sanApiPort}` },
          { label: 'Target Ports (8)', value: h.targetPorts.join(', ') },
          { label: 'Cinder Node', value: cinderIp },
          { label: 'Compute HA', value: zoneName },
        ],
        position: { x: slot.x, y: slot.yArray, z: slot.zArray },
      });

      haClusters.push({
        name: zoneName,
        shortName: shortClusterName(zoneName),
        kind: 'san',
        tenant,
        nodeCount: hosts.length,
        workerCount: bulkIps.length,
        cinderNodeId,
        cinderIp,
        groupId,
        backendId: sanArrayId,
        backendLabel: `${sanShort} · ${h.volumeBackendName}`,
        backendIp: h.sanIp,
        pools: [`pool-${h.pool}`, `snap-${h.snapPool}`],
      });

      // EXACT USER CONNECTIONS FOR SAN CLUSTER:
      // 1. OpenStack Controller -> Cinder <ip>
      addEdge('vip-internal', cinderNodeId, 'management', {
        protocol: 'API / AMQP',
        priority: 'core',
        clusterTag: zoneName,
      });
      addEdge(`control-${controlHosts[idxGlobal % controlHosts.length]}`, cinderNodeId, 'management', {
        protocol: 'Cinder RPC',
        priority: 'core',
        clusterTag: zoneName,
      });
      addEdge(cinderNodeId, `cluster-${clusterHosts[idxGlobal % clusterHosts.length]}`, 'messaging-db', {
        protocol: 'AMQP 5672',
        priority: 'core',
        clusterTag: zoneName,
      });

      // 2. Cinder <ip> -> Cụm Compute HA SANxx
      addEdge(cinderNodeId, groupId, 'management', {
        protocol: 'initialize_conn',
        priority: 'core',
        clusterTag: zoneName,
      });

      // 3. Cinder <ip> -> SAN Switch 10.205.14.46 / .49
      addEdge(cinderNodeId, 'san-director-01', 'san-mgmt', {
        protocol: 'SSH :22 Zoning',
        priority: 'core',
        dashed: true,
        clusterTag: zoneName,
      });
      addEdge(cinderNodeId, 'san-director-02', 'san-mgmt', {
        protocol: 'SSH :22 Zoning',
        priority: 'core',
        dashed: true,
        clusterTag: zoneName,
      });

      // 4. Cinder <ip> -> Hitachi SAN Array (REST API)
      addEdge(cinderNodeId, sanArrayId, 'san-mgmt', {
        protocol: `REST :${h.sanApiPort}`,
        priority: 'core',
        clusterTag: zoneName,
      });

      // 5. SAN Switch 10.205.14.46 / .49 -> Hitachi SAN Array
      addEdge('san-director-01', sanArrayId, 'san-fc', {
        protocol: 'FC CL1/3/5/7-A',
        priority: 'core',
        clusterTag: zoneName,
      });
      addEdge('san-director-02', sanArrayId, 'san-fc', {
        protocol: 'FC CL2/4/6/8-A',
        priority: 'core',
        clusterTag: zoneName,
      });

      // 6. Cụm Compute HA SANxx -> SAN Switch 10.205.14.46 / .49
      addEdge(groupId, 'san-director-01', 'san-fc', {
        protocol: 'FC Fabric A',
        priority: 'core',
        clusterTag: zoneName,
      });
      addEdge(groupId, 'san-director-02', 'san-fc', {
        protocol: 'FC Fabric B',
        priority: 'core',
        clusterTag: zoneName,
      });

      // 7. Cụm Compute HA SANxx -> HBA -> Hitachi SAN Array
      addEdge(groupId, sanArrayId, 'san-hba', {
        protocol: 'HBA / Multipath',
        priority: 'core',
        dashed: true,
        clusterTag: zoneName,
      });
    }
  };

  sanVttZones.forEach((zoneName, i) => registerSanCluster(zoneName, 'VTT', sanVttPositions[i], i));
  sanVtnZones.forEach((zoneName, i) =>
    registerSanCluster(zoneName, 'VTN', sanVtnPositions[i], i + sanVttZones.length)
  );

  // --- Core Infrastructure Edges ---
  addEdge('client', 'vip-external', 'external', { protocol: 'HTTPS :443', priority: 'core' });
  clusterHosts.forEach((ip) => {
    addEdge('vip-external', `cluster-${ip}`, 'external', { protocol: 'TLS / VRRP', priority: 'core' });
    addEdge(`cluster-${ip}`, 'vip-internal', 'management', { priority: 'core' });
  });
  networkHosts.forEach((ip) => {
    addEdge('vip-external', `network-${ip}`, 'external', {
      protocol: `VLAN ${globals.vlanRanges}`,
      dashed: true,
      priority: 'core',
    });
    addEdge('vip-internal', `network-${ip}`, 'management', { priority: 'core' });
  });
  clusterHosts.forEach((cIp, i) => {
    const ctrlIp = controlHosts[i] ?? controlHosts[0];
    if (ctrlIp) {
      addEdge(`cluster-${cIp}`, `control-${ctrlIp}`, 'management', { protocol: 'HTTP/REST', priority: 'core' });
      addEdge(`control-${ctrlIp}`, `cluster-${cIp}`, 'messaging-db', {
        protocol: 'AMQP 5672 / wsrep',
        priority: 'core',
      });
    }
  });
  controlHosts.forEach((ip, i) => {
    addEdge(`control-${ip}`, 'vip-internal', 'management', { priority: 'core' });
    const mon = cephMonIps[i] ?? cephMonIps[0];
    if (mon) {
      addEdge(`control-${ip}`, `ceph-mon-${mon}`, 'ceph', { protocol: 'Glance RBD', priority: 'core' });
    }
  });
  cephMonIps.forEach((mon) => {
    addEdge(`ceph-mon-${mon}`, 'group-ceph-osd', 'ceph', { protocol: 'CRUSH Map', priority: 'core' });
  });

  // Monitoring edges (toggleable, hidden by default)
  monitoringHosts.forEach((mIp, i) => {
    if (controlHosts[i])
      addEdge(`control-${controlHosts[i]}`, `monitoring-${mIp}`, 'monitoring', {
        dashed: true,
        priority: 'core',
      });
    if (clusterHosts[i])
      addEdge(`cluster-${clusterHosts[i]}`, `monitoring-${mIp}`, 'monitoring', {
        dashed: true,
        priority: 'core',
      });
    if (networkHosts[i])
      addEdge(`network-${networkHosts[i]}`, `monitoring-${mIp}`, 'monitoring', {
        dashed: true,
        priority: 'core',
      });
    addEdge(`monitoring-${mIp}`, 'vip-external', 'monitoring', {
      dashed: true,
      protocol: 'ES :443',
      priority: 'core',
    });
  });

  // Floating zone title labels (rendered as pills only — NO rectangular planes!)
  const zoneHulls: ZoneHullSpec[] = [
    {
      id: 'hull-control-cluster',
      label: 'CONTROL & CLUSTER PLANE',
      subtitle: 'HAProxy · MariaDB Galera · RabbitMQ · Keystone · Nova · Cinder-API',
      color: '#3b82f6',
      center: { x: 0, y: 11.4, z: 1.0 },
      size: [12, 3.6, 8],
      clusterFamily: 'core',
    },
    {
      id: 'hull-network',
      label: 'NETWORK',
      subtitle: `OVS · VLAN ${globals.vlanRanges}`,
      color: '#a855f7',
      center: { x: -16.8, y: 11.2, z: -1.0 },
      size: [4, 2.8, 6],
      clusterFamily: 'core',
    },
    {
      id: 'hull-monitoring',
      label: 'MONITORING & LOGGING',
      subtitle: 'Prometheus v2.53 · ES 7.14 · Kibana · ElastAlert',
      color: '#64748b',
      center: { x: 16.8, y: 11.2, z: -1.0 },
      size: [4, 2.8, 6],
      clusterFamily: 'core',
    },
    {
      id: 'hull-ceph-zone',
      label: 'CỤM CEPH (3 HA CLUSTERS)',
      subtitle: 'Cinder 113.229 & 114.40 · CEPH01/02-VTT · CEPH03-VTCC',
      color: '#10b981',
      center: { x: -14.2, y: -2.6, z: 0.4 },
      size: [12, 4.0, 7],
      clusterFamily: 'ceph',
    },
    {
      id: 'hull-ceph-backend',
      label: 'EXTERNAL CEPH BACKEND',
      subtitle: `3 MON · 18 OSD (${cephConf.publicNetwork})`,
      color: '#f43f5e',
      center: { x: -13.2, y: -16.8, z: 0.4 },
      size: [10, 4.0, 6],
      clusterFamily: 'storage-ceph',
    },
    {
      id: 'hull-san-switches',
      label: 'BROCADE SAN SWITCHES',
      subtitle: 'HLC_SANDirector01 (10.205.14.46) · Director02 (10.205.14.49)',
      color: '#d946ef',
      center: { x: 17.7, y: -9.8, z: 5.2 },
      size: [12, 3.0, 4],
      clusterFamily: 'storage-san',
    },
    {
      id: 'hull-hitachi-arrays',
      label: '12 HITACHI VSP E590H SAN ARRAYS',
      subtitle: 'SAN01..SAN05 (VTT) · SAN08..SAN20 (VTN) · REST :23451',
      color: '#eab308',
      center: { x: 19.8, y: -16.8, z: 0.2 },
      size: [28, 4.0, 8],
      clusterFamily: 'storage-san',
    },
  ];

  // Build maps & stats
  const nodeMap: Record<string, TopologyNode> = {};
  const byZone = {} as Record<ZoneId, number>;
  let hybridCount = 0;
  let sanArrayCount = 0;
  let computeNodeCount = 0;

  for (const n of nodes) {
    nodeMap[n.id] = n;
    byZone[n.zone] = (byZone[n.zone] ?? 0) + 1;
    if (n.isHybrid && (n.zone === 'compute-ceph' || n.zone === 'compute-san')) hybridCount++;
    if (n.zone === 'san-array') sanArrayCount++;
    if (n.zone === 'compute-ceph' || n.zone === 'compute-san') computeNodeCount++;
  }

  const groupMap: Record<string, ClusterGroup> = {};
  for (const g of groups) {
    groupMap[g.id] = g;
  }

  return {
    nodes,
    nodeMap,
    groups,
    groupMap,
    edges,
    zoneHulls,
    haClusters,
    cinderBackends,
    globals,
    cinderSan,
    stats: {
      totalNodes: nodes.length,
      byZone,
      hybridCount,
      haClusterCount: haClusters.length,
      sanArrayCount,
      computeNodeCount,
    },
  };
}

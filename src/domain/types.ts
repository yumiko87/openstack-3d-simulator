export type ZoneId =
  | 'entry'
  | 'cluster'
  | 'control'
  | 'network'
  | 'monitoring'
  | 'cinder-backup'
  | 'compute-ceph'
  | 'compute-san'
  | 'ceph-mon'
  | 'ceph-osd'
  | 'san-director'
  | 'san-array';

export type ClusterFamily =
  | 'core'
  | 'ceph'
  | 'san-vtt'
  | 'san-vtn'
  | 'storage-ceph'
  | 'storage-san';

export type ClusterScopeFilter =
  | 'all'
  | 'sample-2'
  | 'ceph-all'
  | 'san-vtt'
  | 'san-vtn'
  | string;

export type NetworkPlane =
  | 'external'
  | 'management'
  | 'messaging-db'
  | 'ceph'
  | 'san-mgmt'
  | 'san-fc'
  | 'san-hba'
  | 'monitoring';

export type CameraPresetKey =
  | 'overview'
  | 'sample-2'
  | 'control-cluster'
  | 'ceph-stack'
  | 'hitachi-san'
  | 'hybrid-nodes';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface NodeServiceStatus {
  name: string;
  group: string;
  enabled: boolean;
  reason?: string;
}

export interface NodeSpecItem {
  label: string;
  value: string;
}

export interface TopologyNode {
  id: string;
  ip: string;
  label: string;
  shortLabel: string;
  zone: ZoneId;
  clusterTag?: string;
  clusterTags?: string[];
  clusterFamily?: ClusterFamily;
  roleBadges: string[];
  color: string;
  secondaryColor?: string;
  radius: number;
  isHero: boolean;
  isHybrid: boolean;
  hybridDescription?: string;
  groupId?: string;
  inventoryGroups: string[];
  interfaces: string[];
  services: NodeServiceStatus[];
  specs: NodeSpecItem[];
  position: Vec3;
}

export interface ClusterGroup {
  id: string;
  label: string;
  shortLabel: string;
  ipRange: string;
  zone: ZoneId;
  clusterTag?: string;
  clusterFamily?: ClusterFamily;
  color: string;
  radius: number;
  memberIds: string[];
  position: Vec3;
  description: string;
  sharedBadges: string[];
}

export interface TopologyEdge {
  id: string;
  from: string;
  to: string;
  plane: NetworkPlane;
  label?: string;
  protocol?: string;
  dashed?: boolean;
  priority?: 'core' | 'bulk';
  clusterTag?: string;
}

export interface ZoneHullSpec {
  id: string;
  label: string;
  subtitle?: string;
  color: string;
  center: Vec3;
  size: [number, number, number];
  clusterTag?: string;
  clusterFamily?: ClusterFamily;
}

export interface HaClusterSummary {
  name: string;
  shortName: string;
  kind: 'ceph' | 'san';
  tenant: 'VTT' | 'VTCC' | 'VTN';
  nodeCount: number;
  workerCount: number;
  cinderNodeId: string;
  cinderIp: string;
  groupId: string;
  backendId: string;
  backendLabel: string;
  backendIp: string;
  pools: string[];
}

export interface ParsedGlobalsSummary {
  openstackRelease: string;
  kollaBaseDistro: string;
  kollaInstallType: string;
  internalVip: string;
  externalVip: string;
  externalVipInterface: string;
  neutronExternalInterface: string;
  vlanRanges: string;
  tlsExternal: boolean;
  dockerRegistry: string;
  elasticsearchAddress: string;
  cephxEnabled: boolean;
  glanceBackendCeph: boolean;
  cinderBackendCeph: boolean;
  novaBackendCeph: boolean;
  ports: Record<string, string>;
  featureFlags: Record<string, boolean>;
}

export interface ParsedHitachiBackend {
  sectionName: string;
  volumeDriver: string;
  volumeBackendName: string;
  sanIp: string;
  sanApiPort: string;
  storageId: string;
  pool: string;
  snapPool: string;
  targetPorts: string[];
  groupCreate: boolean;
  restDisableIoWait: boolean;
  useMultipathForImageXfer: boolean;
  zoningRequest: boolean;
  imageVolumeCacheEnabled: boolean;
}

export interface ParsedSanDirector {
  sectionName: string;
  address: string;
  port: string;
  protocol: string;
  zoneNamePrefix: string;
  zoneActivate: boolean;
  zoningPolicy: string;
}

export interface ParsedHostCinderBackend {
  hostIp: string;
  kind: 'ceph' | 'hitachi-san';
  enabledBackends: string[];
  rbdPools: string[];
  backupPools: string[];
  hasBackup: boolean;
  hitachi?: ParsedHitachiBackend;
  directors: ParsedSanDirector[];
}

export interface ParsedCinderSanConfig {
  hitachi: ParsedHitachiBackend;
  zoneDriver: string;
  lookupService: string;
  zoningPolicy: string;
  connector: string;
  directors: ParsedSanDirector[];
}

export interface TopologyGraph {
  nodes: TopologyNode[];
  nodeMap: Record<string, TopologyNode>;
  groups: ClusterGroup[];
  groupMap: Record<string, ClusterGroup>;
  edges: TopologyEdge[];
  zoneHulls: ZoneHullSpec[];
  haClusters: HaClusterSummary[];
  cinderBackends: Record<string, ParsedHostCinderBackend>;
  globals: ParsedGlobalsSummary;
  cinderSan: ParsedCinderSanConfig;
  stats: {
    totalNodes: number;
    byZone: Record<ZoneId, number>;
    hybridCount: number;
    haClusterCount: number;
    sanArrayCount: number;
    computeNodeCount: number;
  };
}

export interface FlowHop {
  from: string;
  to: string;
  plane: NetworkPlane;
  protocol: string;
  label?: string;
}

export type FlowPhase = 'control' | 'sync' | 'storage' | 'zoning' | 'data' | 'cleanup';

export const PHASE_META: Record<FlowPhase, { label: string; color: string }> = {
  control: { label: 'Control', color: '#38bdf8' },
  sync: { label: 'Sync / Replication', color: '#f59e0b' },
  storage: { label: 'Storage API', color: '#fb7185' },
  zoning: { label: 'FC Zoning', color: '#e879f9' },
  data: { label: 'Data Path', color: '#10b981' },
  cleanup: { label: 'Cleanup', color: '#94a3b8' },
};

export interface FlowStep {
  id: string;
  title: string;
  shortTitle: string;
  description: string;
  detail: string;
  protocol: string;
  plane: NetworkPlane;
  phase?: FlowPhase;
  actors: string[];
  hops: FlowHop[];
  isParallel?: boolean;
  cameraFocus?: {
    position: [number, number, number];
    target: [number, number, number];
  };
  durationSec?: number;
}

export interface FlowDefinition {
  id: string;
  title: string;
  tag: string;
  accentColor: string;
  summary: string;
  vendorRefs?: string[];
  steps: FlowStep[];
}

export const PLANE_META: Record<
  NetworkPlane,
  { label: string; shortLabel: string; color: string; description: string }
> = {
  external: {
    label: 'External / Public VIP',
    shortLabel: 'External',
    color: '#22d3ee',
    description: 'Client HTTPS, Horizon & Provider VLAN bond0.2021',
  },
  management: {
    label: 'Management & API (bond0.2601)',
    shortLabel: 'Mgmt/API',
    color: '#3b82f6',
    description: 'Controller ↔ Cinder ↔ Compute HA (Internal VIP 10.13.3.252)',
  },
  'messaging-db': {
    label: 'RabbitMQ & MariaDB Galera',
    shortLabel: 'MQ/DB',
    color: '#f59e0b',
    description: 'AMQP 5672 RPC & Galera wsrep 4567 / SQL 3306',
  },
  ceph: {
    label: 'External Ceph RBD (CephX)',
    shortLabel: 'Ceph RBD',
    color: '#fb7185',
    description: 'RADOS 10.211.116.0/23 cho Cinder & Compute Ceph',
  },
  'san-mgmt': {
    label: 'SAN Control (REST / SSH)',
    shortLabel: 'SAN Mgmt',
    color: '#e879f9',
    description: 'Cinder → Brocade SSH :22 & Hitachi REST :23451',
  },
  'san-fc': {
    label: 'FC Switch Fabric (46/49 ↔ SAN)',
    shortLabel: 'FC Switch',
    color: '#fbbf24',
    description: 'Compute/Switch 10.205.14.46/49 ↔ Hitachi CL1-A..CL8-A',
  },
  'san-hba': {
    label: 'Compute HBA → SAN Array',
    shortLabel: 'HBA → SAN',
    color: '#fb923c',
    description: 'Đường dữ liệu trực tiếp HBA / Multipath từ Compute HA đến tủ Hitachi',
  },
  monitoring: {
    label: 'Telemetry & Logging',
    shortLabel: 'Monitor',
    color: '#94a3b8',
    description: 'Fluentd & Prometheus Exporters',
  },
};

export const ZONE_COLORS: Record<ZoneId, string> = {
  entry: '#e0f2fe',
  cluster: '#f59e0b',
  control: '#3b82f6',
  network: '#a855f7',
  monitoring: '#64748b',
  'cinder-backup': '#f97316',
  'compute-ceph': '#10b981',
  'compute-san': '#14b8a6',
  'ceph-mon': '#f43f5e',
  'ceph-osd': '#fb7185',
  'san-director': '#d946ef',
  'san-array': '#eab308',
};

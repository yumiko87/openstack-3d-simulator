/**
 * Sanitized configuration catalog extracted from kolla/globals.yml and kolla/config/.
 * STRICTLY NO passwords, tokens, keys, or credentials are stored here.
 */

export interface KollaSanHostEntry {
  hostIp: string;
  shortCode: string;
  hostAggregate: string;
  arrayId: string;
  backendName: string;
  sanIp: string;
  storageId: string;
  pool: string;
  snapPool: string;
  sanApiPort: string;
  isHero: boolean;
}

export interface KollaCephCinderHostEntry {
  hostIp: string;
  shortLabel: string;
  hostAggregate: string;
  backends: string[];
  pools: string[];
  backendHost: string;
  backupBackend?: string;
  backupPool?: string;
  threads: number;
}

export const KOLLA_CINDER_SAN_HOSTS: KollaSanHostEntry[] = [
  {
    hostIp: '10.211.112.173',
    shortCode: 'SAN01',
    hostAggregate: 'HLC-YOGA02-SAN01-VTT',
    arrayId: 'hitachi-e590h',
    backendName: 'HLC9406C08.E590H.CLOUD.SAN01',
    sanIp: '10.207.162.52',
    storageId: '934000642538',
    pool: '1',
    snapPool: '0',
    sanApiPort: '23451',
    isHero: true,
  },
  {
    hostIp: '10.211.112.212',
    shortCode: 'SAN02',
    hostAggregate: 'HLC-YOGA02-SAN02-VTT',
    arrayId: 'hitachi-e590h-san02',
    backendName: 'HLC9406C12B.E590H.CLOUD.SAN02',
    sanIp: '10.207.162.53',
    storageId: '934000642434',
    pool: '1',
    snapPool: '0',
    sanApiPort: '23451',
    isHero: true,
  },
  {
    hostIp: '10.211.113.3',
    shortCode: 'SAN03',
    hostAggregate: 'HLC-YOGA02-SAN03-VTT',
    arrayId: 'hitachi-e590h-san03',
    backendName: 'HLC9406C18.E590H.CLOUD.SAN03',
    sanIp: '10.207.162.54',
    storageId: '934000642520',
    pool: '1',
    snapPool: '0',
    sanApiPort: '23451',
    isHero: false,
  },
  {
    hostIp: '10.211.113.110',
    shortCode: 'SAN04',
    hostAggregate: 'HLC-YOGA02-SAN04-VTT',
    arrayId: 'hitachi-e590h-san04',
    backendName: 'HLC9406D18.E590H.CLOUD.SAN04',
    sanIp: '10.207.162.55',
    storageId: '934000642361',
    pool: '1',
    snapPool: '0',
    sanApiPort: '23451',
    isHero: false,
  },
  {
    hostIp: '10.211.113.77',
    shortCode: 'SAN05',
    hostAggregate: 'HLC-YOGA02-SAN05-VTT',
    arrayId: 'hitachi-e590h-san05',
    backendName: 'HLC9406D12A.E590H.CLOUD.SAN05',
    sanIp: '10.207.162.56',
    storageId: '934000642401',
    pool: '1',
    snapPool: '0',
    sanApiPort: '23451',
    isHero: false,
  },
  {
    hostIp: '10.211.113.41',
    shortCode: 'SAN08',
    hostAggregate: 'HLC-YOGA02-SAN08-VTT',
    arrayId: 'hitachi-e590h-san08',
    backendName: 'HLC9406D05.E590H.CLOUD.SAN08',
    sanIp: '10.207.162.59',
    storageId: '934000642387',
    pool: '1',
    snapPool: '0',
    sanApiPort: '23451',
    isHero: false,
  },
  {
    hostIp: '10.211.113.190',
    shortCode: 'SAN09',
    hostAggregate: 'HLC-YOGA02-SAN09-VTT',
    arrayId: 'hitachi-e590h-san09',
    backendName: 'HLC9406F16.E590H.CLOUD.SAN09',
    sanIp: '10.207.162.60',
    storageId: '934000642557',
    pool: '1',
    snapPool: '0',
    sanApiPort: '23451',
    isHero: false,
  },
  {
    hostIp: '10.211.113.151',
    shortCode: 'SAN11',
    hostAggregate: 'HLC-YOGA02-SAN11-VTT',
    arrayId: 'hitachi-e590h-san11',
    backendName: 'HLC9406E08.E590H.CLOUD.SAN11',
    sanIp: '10.207.162.62',
    storageId: '934000642357',
    pool: '1',
    snapPool: '0',
    sanApiPort: '23451',
    isHero: false,
  },
  {
    hostIp: '10.211.112.13',
    shortCode: 'SAN17',
    hostAggregate: 'HLC-YOGA02-SAN17-VTT',
    arrayId: 'hitachi-e590h-san17',
    backendName: 'HLC9406A14.E590H.CLOUD.SAN17',
    sanIp: '10.207.162.71',
    storageId: '934000642381',
    pool: '1',
    snapPool: '0',
    sanApiPort: '23451',
    isHero: false,
  },
  {
    hostIp: '10.211.112.53',
    shortCode: 'SAN18',
    hostAggregate: 'HLC-YOGA02-SAN18-VTT',
    arrayId: 'hitachi-e590h-san18',
    backendName: 'HLC9406B12A.E590H.CLOUD.SAN18',
    sanIp: '10.207.162.72',
    storageId: '934000613041',
    pool: '1',
    snapPool: '0',
    sanApiPort: '23451',
    isHero: false,
  },
  {
    hostIp: '10.211.112.134',
    shortCode: 'SAN19',
    hostAggregate: 'HLC-YOGA02-SAN19-VTT',
    arrayId: 'hitachi-e590h-san19',
    backendName: 'HLC9406B12B.E590H.CLOUD.SAN19',
    sanIp: '10.207.162.73',
    storageId: '934000642399',
    pool: '1',
    snapPool: '0',
    sanApiPort: '23451',
    isHero: false,
  },
  {
    hostIp: '10.211.112.93',
    shortCode: 'SAN20',
    hostAggregate: 'HLC-YOGA02-SAN20-VTT',
    arrayId: 'hitachi-e590h-san20',
    backendName: 'HLC9406B18.E590H.CLOUD.SAN20',
    sanIp: '10.207.162.74',
    storageId: '934000642470',
    pool: '1',
    snapPool: '0',
    sanApiPort: '23451',
    isHero: false,
  },
];

export const KOLLA_CINDER_CEPH_HOSTS: KollaCephCinderHostEntry[] = [
  {
    hostIp: '10.211.114.40',
    shortLabel: 'VTCC Ceph',
    hostAggregate: 'HLC-YOGA02-CEPH03-VTCC',
    backends: ['vtcc-hdd-01', 'vtcc-ssd-01'],
    pools: ['volumes_hdd_vtcc_01', 'volumes_ssd_vtcc_01'],
    backendHost: 'ceph-volumes',
    threads: 200,
  },
  {
    hostIp: '10.211.113.229',
    shortLabel: 'VTT Ceph & Backup',
    hostAggregate: 'HLC-YOGA02-CEPH-VTT',
    backends: ['vtt-hdd-01', 'vtt-ssd-01', 'vtt-hdd-02', 'vtt-ssd-02'],
    pools: ['volumes_hdd_01', 'volumes_ssd_01', 'volumes_hdd_02', 'volumes_ssd_02'],
    backendHost: 'ceph-volumes',
    backupBackend: 'vtt-hdd-bak',
    backupPool: 'backups',
    threads: 200,
  },
];

export const KOLLA_TUNING = {
  novaScheduler: {
    driver: 'filter_scheduler',
    enabledFilters: [
      'AvailabilityZoneFilter',
      'ComputeFilter',
      'AggregateInstanceExtraSpecsFilter',
      'ImagePropertiesFilter',
      'ServerGroupAntiAffinityFilter',
      'ServerGroupAffinityFilter',
      'AggregateIoOpsFilter',
      'AggregateImagePropertiesIsolation',
    ],
    hostSubsetSize: 6,
    diskWeightMultiplier: 0,
    discoverHostsInterval: 300,
  },
  novaCompute: {
    reservedHostMemoryMb: 16384,
    cpuRatio: 4.0,
    ramRatio: 1.0,
    blockDeviceRetries: 100,
    liveMigrationAutoConverge: true,
    liveMigrationTimeout: 300,
    imagesType: 'rbd',
    imagesRbdPool: 'vms',
  },
  ceph: {
    fsid: 'c7040a9b-ab98-11ef-bfdf-192390cf6f31',
    publicNet: '10.211.116.0/23',
    clusterNet: '10.211.197.0/24',
    monMembers: ['hlc-yoga02-cephmon-01', 'hlc-yoga02-cephmon-02', 'hlc-yoga02-cephmon-03'],
    allRbdPools: [
      'vms',
      'volumes_hdd_vtcc_01',
      'volumes_ssd_vtcc_01',
      'volumes_hdd_01',
      'volumes_ssd_01',
      'volumes_hdd_02',
      'volumes_ssd_02',
      'backups',
    ],
  },
  galera: {
    gcache: '4G',
    innodbLog: '256M',
    maxPacket: '64M',
    waitTimeout: 900,
    openFilesLimit: 1000000,
    serverAudit: 'QUERY_DDL,QUERY_DCL',
  },
  neutron: {
    dhcpAgentsPerNetwork: 2,
    maxL3AgentsPerRouter: 2,
    rpcTimeout: 180,
    dbMaxPoolSize: 20,
    strongswanVpnaas: true,
  },
  haproxyExtraFrontends: [
    'Ceph Dashboard :8443 -> :8080',
    'Prometheus :9090',
    'Elasticsearch :9200',
    'Kibana TLS :8601',
    'ElastAlert :8295',
    'OpenStack Exporter :9198',
    'RabbitMQ Mgmt :15672',
  ],
  extNotificationMq: {
    ips: ['10.254.139.1', '10.254.139.2', '10.254.139.3'],
    port: 5672,
    driver: 'messagingv2',
  },
  horizon: {
    dropdownMaxItems: 1000,
    disallowIframe: true,
    cookieSecure: true,
  },
  mistral: {
    maxMissedHeartbeats: 20,
    checkInterval: 6,
    firstHeartbeatTimeout: 180,
  },
  cinderApi: {
    rpcTimeout: 180,
    rpcExpiration: 180,
    httpdTimeout: 180,
  },
  hostCronCollectors: [
    'dmesg_textfile_collector.sh',
    'hba_port_collector.sh',
    'multipath_failed_faulty.sh',
    'vm_swap_on_compute_collector.sh',
  ],
};

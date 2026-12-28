import type { FlowDefinition } from './types';

export const FLOW_DEFINITIONS: FlowDefinition[] = [
  {
    id: 'create-volume-ceph',
    title: 'Tạo Volume trên Ceph RBD',
    tag: 'Ceph RBD',
    accentColor: '#fb7185',
    summary:
      'Luồng đầy đủ chuẩn OpenStack Yoga + Ceph.io: VIP → HAProxy → Keystone → Cinder-API → MariaDB Galera wsrep sync → RabbitMQ → Scheduler → Node lai 10.211.114.40 → Ceph MON/CRUSH Map → Primary OSD đồng bộ MOSDPGSubOp sang Secondary/Tertiary OSD.',
    vendorRefs: ['OpenStack Yoga Cinder', 'Ceph.io RADOS/RBD', 'MariaDB Galera wsrep'],
    steps: [
      {
        id: 'ceph-vol-1',
        title: 'Client gửi request tạo Volume',
        shortTitle: 'Client → Ext VIP',
        description:
          'Client/Horizon gửi API POST tới External VIP 10.211.115.252 (TLS trên interface bond0.2021).',
        detail: `POST https://10.211.115.252:8776/v3/{project_id}/volumes
Headers: X-Auth-Token: <fernet-token>
Body:
  { "volume": { "size": 100, "name": "vol-app-01", "volume_type": "ceph-rbd" } }`,
        protocol: 'HTTPS :443',
        plane: 'external',
        phase: 'control',
        actors: ['client', 'vip-external'],
        hops: [{ from: 'client', to: 'vip-external', plane: 'external', protocol: 'HTTPS :443' }],
        cameraFocus: { position: [0, 14.5, 22], target: [0, 12.2, 3.0] },
        durationSec: 2.2,
      },
      {
        id: 'ceph-vol-2',
        title: 'Keepalived VIP & HAProxy giải mã TLS',
        shortTitle: 'Ext VIP → HAProxy',
        description:
          'Node giữ VIP VRRP trong cụm [cluster] (10.211.112.2/5/10) tiếp nhận TLS termination trên HAProxy và cân bằng tải tới backend Control.',
        detail: `HAProxy frontend cinder_api_external
  bind 10.211.115.252:8776 ssl crt /etc/haproxy/haproxy.pem
  timeout client 3m | timeout server 3m
  -> backend cinder_api_back (10.211.112.1 / .4 / .7)`,
        protocol: 'TLS / VRRP',
        plane: 'external',
        phase: 'control',
        actors: ['vip-external', 'cluster-10.211.112.2', 'cluster-10.211.112.5', 'cluster-10.211.112.10'],
        hops: [
          { from: 'vip-external', to: 'cluster-10.211.112.2', plane: 'external', protocol: 'TLS' },
          { from: 'vip-external', to: 'cluster-10.211.112.5', plane: 'external', protocol: 'TLS' },
        ],
        isParallel: true,
        cameraFocus: { position: [0, 12.5, 22], target: [0, 9.8, 3.2] },
        durationSec: 2.1,
      },
      {
        id: 'ceph-vol-3',
        title: 'Keystone xác thực Fernet Token & Cache',
        shortTitle: 'HAProxy → Keystone',
        description:
          'Middleware keystonemiddleware gọi Keystone trên Control (10.211.112.1) xác minh token & RBAC project; kết quả được cache tại Memcached.',
        detail: `GET http://10.13.3.252:5000/v3/auth/tokens
X-Subject-Token: gAAAAAB...
Containers: keystone + keystone_fernet + memcached (10.211.112.1/4/7:11211)
-> 200 OK (project_id, user_id, roles validated)`,
        protocol: 'HTTP :5000',
        plane: 'management',
        phase: 'control',
        actors: ['cluster-10.211.112.5', 'control-10.211.112.1'],
        hops: [
          { from: 'cluster-10.211.112.5', to: 'control-10.211.112.1', plane: 'management', protocol: 'Auth :5000' },
        ],
        cameraFocus: { position: [-4, 10.5, 19], target: [0, 7.2, 0.5] },
        durationSec: 2.1,
      },
      {
        id: 'ceph-vol-4',
        title: 'Cinder-API kiểm tra quota & cấp UUID',
        shortTitle: 'HAProxy → Cinder-API',
        description:
          'Cinder-API (10.211.112.4) kiểm tra quota dung lượng/số lượng volume, phân giải extra_specs của volume_type="ceph-rbd" và tạo UUID volume.',
        detail: `cinder-api (10.211.112.4:8776)
1. Validate policy & quota_reserve(volumes=1, gigabytes=100)
2. Resolve volume_type extra_specs: volume_backend_name=rbd-1
3. Return HTTP 202 Accepted (async creation)`,
        protocol: 'REST :8776',
        plane: 'management',
        phase: 'control',
        actors: ['cluster-10.211.112.5', 'control-10.211.112.4'],
        hops: [
          { from: 'cluster-10.211.112.5', to: 'control-10.211.112.4', plane: 'management', protocol: 'REST :8776' },
        ],
        cameraFocus: { position: [2, 10.2, 19], target: [0, 7.2, 0.5] },
        durationSec: 2.1,
      },
      {
        id: 'ceph-vol-5',
        title: 'Ghi MariaDB & đồng bộ Galera (wsrep)',
        shortTitle: 'Cinder-API → Galera 3x Sync',
        description:
          'Cinder-API ghi record volumes (status="creating") vào MariaDB (10.211.112.2); Galera đồng bộ write-set tức thời (synchronous wsrep :4567, gcache=4G) sang .5 & .10.',
        detail: `MariaDB (10.211.112.2:3306, mariadb_clustercheck healthy):
  INSERT INTO volumes (id, size, status) VALUES ('<uuid>', 100, 'creating');
Galera wsrep_replicate (TCP :4567, gcache.size=4G):
  10.211.112.2 ==SYNC==> 10.211.112.5 & 10.211.112.10 (certification ACK)`,
        protocol: 'SQL 3306 / wsrep 4567',
        plane: 'messaging-db',
        phase: 'sync',
        actors: ['control-10.211.112.4', 'cluster-10.211.112.2', 'cluster-10.211.112.5', 'cluster-10.211.112.10'],
        hops: [
          { from: 'control-10.211.112.4', to: 'cluster-10.211.112.2', plane: 'messaging-db', protocol: 'SQL :3306' },
          { from: 'cluster-10.211.112.2', to: 'cluster-10.211.112.5', plane: 'messaging-db', protocol: 'wsrep :4567' },
          { from: 'cluster-10.211.112.2', to: 'cluster-10.211.112.10', plane: 'messaging-db', protocol: 'wsrep :4567' },
        ],
        isParallel: true,
        cameraFocus: { position: [-2, 11.2, 20], target: [0, 7.6, 1.0] },
        durationSec: 2.6,
      },
      {
        id: 'ceph-vol-6',
        title: 'RabbitMQ RPC → Cinder-Scheduler lọc host',
        shortTitle: 'MQ → Scheduler',
        description:
          'Cinder-API đẩy RPC create_volume vào RabbitMQ (10.211.112.5:5672). Cinder-Scheduler (10.211.112.7) chạy Filter/Weigher chọn host 10.211.114.40@rbd-1.',
        detail: `RabbitMQ exchange=cinder, routing_key=cinder-scheduler
Filters: AvailabilityZoneFilter -> CapacityFilter -> CapabilitiesFilter
Weigher: CapacityWeigher (cinder_backend_ceph=yes)
Selected: 10.211.114.40@rbd-1#rbd-1`,
        protocol: 'AMQP :5672',
        plane: 'messaging-db',
        phase: 'control',
        actors: ['control-10.211.112.4', 'cluster-10.211.112.5', 'control-10.211.112.7'],
        hops: [
          { from: 'control-10.211.112.4', to: 'cluster-10.211.112.5', plane: 'messaging-db', protocol: 'AMQP Cast' },
          { from: 'cluster-10.211.112.5', to: 'control-10.211.112.7', plane: 'messaging-db', protocol: 'Consume RPC' },
        ],
        cameraFocus: { position: [5, 10.0, 20], target: [1, 7.0, 0.5] },
        durationSec: 2.3,
      },
      {
        id: 'ceph-vol-7',
        title: 'Giao lệnh tới Hybrid Node 10.211.114.40',
        shortTitle: 'MQ → 114.40 (Cinder-Vol)',
        description:
          'Dịch vụ cinder-volume (chạy chung trên compute lai 10.211.114.40) nhận RPC create_volume từ RabbitMQ qua bond0.2601.',
        detail: `Host: 10.211.114.40 (Compute + [storage] cinder-volume)
Driver: cinder.volume.drivers.rbd.RBDDriver
Task: create_volume() -> librbd connect to External Ceph`,
        protocol: 'AMQP :5672',
        plane: 'messaging-db',
        phase: 'control',
        actors: ['control-10.211.112.7', 'cluster-10.211.112.2', 'node-10.211.114.40'],
        hops: [
          { from: 'cluster-10.211.112.2', to: 'node-10.211.114.40', plane: 'messaging-db', protocol: 'RPC create_volume' },
        ],
        cameraFocus: { position: [-9, 4.5, 22], target: [-4.5, 2.5, 3.0] },
        durationSec: 2.3,
      },
      {
        id: 'ceph-vol-8',
        title: 'Ceph MON (CephX) cấp Cluster/CRUSH Map',
        shortTitle: '114.40 → 3 Ceph MON',
        description:
          '10.211.114.40 xác thực CephX với Ceph MON quorum (10.211.116.112–114) và tải Cluster Map / CRUSH Map để client tự tính PG → Acting Set mà không qua proxy trung tâm.',
        detail: `1. CephX mutual auth (external_ceph_cephx_enabled=yes)
2. Paxos quorum trên 3 MON (ceph-mon v17 + ceph-mgr): .112 / .113 / .114
3. Active pools (16): volumes_hdd_01/02, volumes_ssd_01/02, volumes_hdd_vtcc_01, volumes_ssd_vtcc_01, vms, backups, images, images_hla, images_02
4. Client chạy CRUSH tại local -> PG 3.a4 -> [osd.1 (.1), osd.2 (.2), osd.3 (.3)]`,
        protocol: 'CephX / CRUSH Map',
        plane: 'ceph',
        phase: 'sync',
        actors: [
          'node-10.211.114.40',
          'ceph-mon-10.211.116.112',
          'ceph-mon-10.211.116.113',
          'ceph-mon-10.211.116.114',
        ],
        hops: [
          { from: 'node-10.211.114.40', to: 'ceph-mon-10.211.116.112', plane: 'ceph', protocol: 'CephX Auth' },
          { from: 'node-10.211.114.40', to: 'ceph-mon-10.211.116.113', plane: 'ceph', protocol: 'CRUSH Map' },
          { from: 'ceph-mon-10.211.116.112', to: 'ceph-mon-10.211.116.114', plane: 'ceph', protocol: 'Paxos Quorum' },
        ],
        isParallel: true,
        cameraFocus: { position: [-13, -1.5, 22], target: [-8.5, -5.2, 1.8] },
        durationSec: 2.7,
      },
      {
        id: 'ceph-vol-9',
        title: 'Primary OSD ghi BlueStore & sync MOSDPGSubOp 3x',
        shortTitle: '114.40 → Primary → Sec OSD',
        description:
          'Chuẩn Ceph.io: 10.211.114.40 CHỈ ghi trực tiếp tới Primary OSD (.1). Primary ghi PG log/BlueStore rồi gửi song song MOSDPGSubOp tới Secondary/Tertiary OSD (.2, .3). Đủ subop ACK mới trả Final ACK về client! (Click bung cụm OSD để thấy đường truyền nội bộ từng node)',
        detail: `rbd create volumes_ssd_vtcc_01/volume-<uuid> --size 102400 --image-feature layering
1. Client -> Primary OSD (10.211.116.1): MOSDOp (write rbd_header)
2. Primary -> Secondary (.2) & Tertiary (.3): MOSDPGSubOp (cluster net 10.211.197.0/24)
3. Secondary & Tertiary -> Primary: SubOp ACK (BlueStore commit)
4. Primary -> Client (10.211.114.40): Final Commit ACK`,
        protocol: 'RADOS / MOSDPGSubOp',
        plane: 'ceph',
        phase: 'sync',
        actors: [
          'node-10.211.114.40',
          'ceph-osd-10.211.116.1',
          'ceph-osd-10.211.116.2',
          'ceph-osd-10.211.116.3',
        ],
        hops: [
          { from: 'node-10.211.114.40', to: 'ceph-osd-10.211.116.1', plane: 'ceph', protocol: 'MOSDOp (Primary)' },
          { from: 'ceph-osd-10.211.116.1', to: 'ceph-osd-10.211.116.2', plane: 'ceph', protocol: 'MOSDPGSubOp 3x Sync' },
          { from: 'ceph-osd-10.211.116.1', to: 'ceph-osd-10.211.116.3', plane: 'ceph', protocol: 'MOSDPGSubOp 3x Sync' },
        ],
        isParallel: true,
        cameraFocus: { position: [-14, -4.5, 22], target: [-9.5, -8.5, 0.5] },
        durationSec: 3.1,
      },
      {
        id: 'ceph-vol-10',
        title: 'Commit status="available" & Notification',
        shortTitle: '114.40 → Galera Sync',
        description:
          'Sau khi nhận Final ACK từ Primary OSD, 10.211.114.40 cập nhật status="available" lên MariaDB Galera (sync 3 node) và phát event cinder_notification_topics.',
        detail: `UPDATE volumes SET status='available', launched_at=NOW() WHERE id='<uuid>';
Galera wsrep sync: 10.211.112.2 -> .5 & .10
RabbitMQ topic: notifications (volume.create.end)`,
        protocol: 'SQL / wsrep / Notify',
        plane: 'messaging-db',
        phase: 'sync',
        actors: ['node-10.211.114.40', 'cluster-10.211.112.2', 'cluster-10.211.112.5', 'cluster-10.211.112.10'],
        hops: [
          { from: 'node-10.211.114.40', to: 'cluster-10.211.112.2', plane: 'messaging-db', protocol: 'status=available' },
          { from: 'cluster-10.211.112.2', to: 'cluster-10.211.112.5', plane: 'messaging-db', protocol: 'wsrep ACK' },
        ],
        isParallel: true,
        cameraFocus: { position: [-6, 5.5, 26], target: [-2, 4.0, 2.0] },
        durationSec: 2.3,
      },
    ],
  },

  {
    id: 'create-attach-volume-hitachi',
    title: 'Tạo LDEV & Gắn LUN Hitachi FC SAN',
    tag: 'Hitachi FC',
    accentColor: '#e879f9',
    summary:
      'Chuẩn vendor Hitachi HBSDFCDriver (hbsd_rest_api.py) + Brocade FC Zone Manager: tạo session & LDEV trên VSP E590H, thu thập Initiator WWPN, tra cứu nsallshow song song 2 Brocade Directors, tạo Host Group/LUN mapping, auto-zoning SSH và multipathd active/active.',
    vendorRefs: ['OpenStack Yoga Cinder', 'Hitachi VSP HBSD REST', 'Brocade FOS ZoneMgr'],
    steps: [
      {
        id: 'san-1',
        title: 'Client gửi request tạo Volume Hitachi SAN',
        shortTitle: 'Client → Ext VIP',
        description: 'Client yêu cầu volume_type HLC9406C08.E590H.CLOUD.SAN01 qua External VIP 10.211.115.252.',
        detail: `POST https://10.211.115.252:8776/v3/{project}/volumes
volume_type: "HLC9406C08.E590H.CLOUD.SAN01"
size: 200 GiB`,
        protocol: 'HTTPS :443',
        plane: 'external',
        phase: 'control',
        actors: ['client', 'vip-external'],
        hops: [{ from: 'client', to: 'vip-external', plane: 'external', protocol: 'HTTPS :443' }],
        cameraFocus: { position: [0, 14.5, 22], target: [0, 12.2, 3.0] },
        durationSec: 1.9,
      },
      {
        id: 'san-2',
        title: 'HAProxy → Keystone Auth → Cinder-API',
        shortTitle: 'VIP → Cluster → Control',
        description: 'Cluster HAProxy (10.211.112.10) giải mã TLS, xác thực Fernet token qua Keystone và chuyển lệnh tới Cinder-API (10.211.112.7).',
        detail: `HAProxy (10.211.112.10) -> Keystone :5000 (token OK)
-> Cinder-API (10.211.112.7:8776): quota OK, backend=SAN01`,
        protocol: 'REST :5000 / :8776',
        plane: 'management',
        phase: 'control',
        actors: ['vip-external', 'cluster-10.211.112.10', 'control-10.211.112.7'],
        hops: [
          { from: 'vip-external', to: 'cluster-10.211.112.10', plane: 'external', protocol: 'TLS' },
          { from: 'cluster-10.211.112.10', to: 'control-10.211.112.7', plane: 'management', protocol: 'Keystone/Cinder' },
        ],
        cameraFocus: { position: [4, 11.2, 20], target: [1, 8.2, 1.0] },
        durationSec: 2.1,
      },
      {
        id: 'san-3',
        title: 'Galera wsrep sync & Scheduler → 10.211.112.173',
        shortTitle: 'DB Sync → 112.173',
        description: 'Cinder ghi creating vào MariaDB Galera (sync 3 node), Scheduler chọn host cinder-volume duy nhất cho Hitachi là node lai 10.211.112.173.',
        detail: `MariaDB Galera (10.211.112.10 ==wsrep==> .2 & .5)
RabbitMQ RPC -> 10.211.112.173@HLC9406C08.E590H.CLOUD.SAN01
Driver: cinder.volume.drivers.hitachi.hbsd_fc.HBSDFCDriver`,
        protocol: 'wsrep / AMQP :5672',
        plane: 'messaging-db',
        phase: 'sync',
        actors: ['control-10.211.112.7', 'cluster-10.211.112.10', 'cluster-10.211.112.2', 'node-10.211.112.173'],
        hops: [
          { from: 'control-10.211.112.7', to: 'cluster-10.211.112.10', plane: 'messaging-db', protocol: 'SQL + AMQP' },
          { from: 'cluster-10.211.112.10', to: 'cluster-10.211.112.2', plane: 'messaging-db', protocol: 'wsrep :4567' },
          { from: 'cluster-10.211.112.10', to: 'node-10.211.112.173', plane: 'messaging-db', protocol: 'RPC create' },
        ],
        isParallel: true,
        cameraFocus: { position: [9, 6.2, 22], target: [4.0, 4.0, 2.5] },
        durationSec: 2.5,
      },
      {
        id: 'san-4',
        title: 'Hitachi REST: tạo Session & LDEV (Pool 1)',
        shortTitle: '112.173 → E590H REST',
        description:
          'hbsd_rest_api.py mở session xác thực trên Hitachi Configuration Manager REST (10.207.162.52:23451), gọi tạo DP-VOL (LDEV) trong hitachi_pool=1 và poll jobId bất đồng bộ.',
        detail: `1. POST https://10.207.162.52:23451/ConfigurationManager/v1/objects/sessions
2. POST /v1/objects/ldevs
   { "poolId": 1, "byteFormatCapacity": "200G", "storageId": "934000642538" }
   (hitachi_rest_disable_io_wait=True)
3. Poll GET /v1/objects/jobs/{jobId} -> state: "Succeeded"
4. Lưu provider_location=<ldevId> vào MariaDB`,
        protocol: 'REST :23451',
        plane: 'san-mgmt',
        phase: 'storage',
        actors: ['node-10.211.112.173', 'san-array-SAN01'],
        hops: [{ from: 'node-10.211.112.173', to: 'san-array-SAN01', plane: 'san-mgmt', protocol: 'POST /objects/ldevs' }],
        cameraFocus: { position: [16, -2.5, 22], target: [8.5, -5.8, 2.0] },
        durationSec: 2.8,
      },
      {
        id: 'san-5',
        title: 'Attach Init: Compute SAN gửi FC HBA WWPN',
        shortTitle: 'Compute → Cinder (WWPN)',
        description:
          'Khi gắn volume vào VM, os-brick trên Compute SAN đọc danh sách initiator WWPN từ FC HBA rồi gửi qua Nova/Cinder initialize_connection tới 10.211.112.173.',
        detail: `Compute SAN (os-brick):
  cat /sys/class/fc_host/host*/port_name -> [wwpn_A, wwpn_B]
Cinder RPC initialize_connection(volume_id, connector={wwpns: [...]})
-> Target: 10.211.112.173 (cinder-volume)`,
        protocol: 'API / AMQP',
        plane: 'management',
        phase: 'control',
        actors: ['group-HLC-YOGA02-SAN01-VTT', 'vip-internal', 'node-10.211.112.173'],
        hops: [
          { from: 'group-HLC-YOGA02-SAN01-VTT', to: 'vip-internal', plane: 'management', protocol: 'connector.wwpns' },
          { from: 'vip-internal', to: 'node-10.211.112.173', plane: 'management', protocol: 'initialize_conn' },
        ],
        cameraFocus: { position: [13, 3.2, 23], target: [8.0, 2.5, 1.5] },
        durationSec: 2.3,
      },
      {
        id: 'san-6',
        title: 'Brocade Lookup: truy vấn Name Server (nsallshow)',
        shortTitle: '112.173 ↔ Dir01/02 Lookup',
        description:
          'BrcdFCSanLookupService gọi get_device_mapping_from_network(init_wwpns, target_wwpns) đọc bảng Name Server trên 2 Brocade Directors để tìm chính xác cặp Initiator WWPN ↔ Target Port CL1-A..CL8-A đang login trên từng fabric!',
        detail: `BrcdFCSanLookupService.get_device_mapping_from_network():
- Fabric 1 (10.205.14.46): SSH/HTTP -> nsallshow -> khớp CL1-A/CL3-A/CL5-A/CL7-A
- Fabric 2 (10.205.14.49): SSH/HTTP -> nsallshow -> khớp CL2-A/CL4-A/CL6-A/CL8-A
Trả về: initiator_target_map = { fabric: { init_wwpn: [target_wwpns] } }`,
        protocol: 'nsallshow Lookup',
        plane: 'san-mgmt',
        phase: 'zoning',
        actors: ['node-10.211.112.173', 'san-director-01', 'san-director-02'],
        hops: [
          { from: 'node-10.211.112.173', to: 'san-director-01', plane: 'san-mgmt', protocol: 'nsallshow Dir01' },
          { from: 'node-10.211.112.173', to: 'san-director-02', plane: 'san-mgmt', protocol: 'nsallshow Dir02' },
        ],
        isParallel: true,
        cameraFocus: { position: [14, -1.5, 20], target: [8.5, -4.5, 3.0] },
        durationSec: 2.7,
      },
      {
        id: 'san-7',
        title: 'Hitachi REST: Host Group, WWN & LUN Mapping',
        shortTitle: '112.173 → HostGroup/LUN',
        description:
          'Dựa vào map WWPN từ Brocade, HBSDFCDriver tạo Host Group tự động (hitachi_group_create=True, mẫu HBSD-<host>-<wwn>), đăng ký WWPN và map LDEV → LUN trên CL1-A..CL8-A.',
        detail: `Hitachi REST (10.207.162.52:23451):
1. POST /v1/objects/host-groups  (name: HBSD-<host>-<wwn>, ports: CL1-A..CL8-A)
2. POST /v1/objects/host-wwns    (attach initiator WWPN vào Host Group)
3. POST /v1/objects/luns         (map ldevId -> lunId cho Host Group)`,
        protocol: 'REST /objects/luns',
        plane: 'san-mgmt',
        phase: 'storage',
        actors: ['node-10.211.112.173', 'san-array-SAN01'],
        hops: [{ from: 'node-10.211.112.173', to: 'san-array-SAN01', plane: 'san-mgmt', protocol: 'HostGroup + LUN Map' }],
        cameraFocus: { position: [16, -3.5, 22], target: [8.8, -6.5, 1.5] },
        durationSec: 2.7,
      },
      {
        id: 'san-8',
        title: 'Brocade Auto-Zoning song song 2 Fabric (SSH)',
        shortTitle: '112.173 → Zone Activate',
        description:
          'Vì hitachi_zoning_request=True, decorator @zm_utils.AddFCZone kích hoạt BrcdFCZoneDriver.add_connection SSH (:22) song song vào 2 Directors tạo zone initiator-target và cfgenable.',
        detail: `HLC_SANDirector01 (10.205.14.46:22 SSH):
  zonecreate "openstack_director01_<init>_<tgt>", "<init_wwpn>;<tgt_wwpn>"
  cfgadd "<active_cfg>", "..." ; cfgsave ; cfgenable
HLC_SANDirector02 (10.205.14.49:22 SSH):
  zonecreate "openstack_director02_<init>_<tgt>", "<init_wwpn>;<tgt_wwpn>"
  cfgadd "<active_cfg>", "..." ; cfgsave ; cfgenable`,
        protocol: 'SSH :22 Zoning',
        plane: 'san-mgmt',
        phase: 'zoning',
        actors: ['node-10.211.112.173', 'san-director-01', 'san-director-02'],
        hops: [
          { from: 'node-10.211.112.173', to: 'san-director-01', plane: 'san-mgmt', protocol: 'zonecreate Dir01' },
          { from: 'node-10.211.112.173', to: 'san-director-02', plane: 'san-mgmt', protocol: 'zonecreate Dir02' },
        ],
        isParallel: true,
        cameraFocus: { position: [14, -2.0, 20], target: [8.8, -4.8, 2.8] },
        durationSec: 2.8,
      },
      {
        id: 'san-9',
        title: 'Đóng Session Hitachi & trả connection_info',
        shortTitle: '112.173 → Compute SAN',
        description:
          'HBSDFCDriver gọi DELETE /v1/objects/sessions giải phóng session trên tủ E590H và trả target_wwn, target_lun, initiator_target_map về Nova Compute SAN.',
        detail: `1. DELETE /v1/objects/sessions/{sessionId}
2. Return connection_info = {
     driver_volume_type: "fibre_channel",
     data: { target_discovered: true, target_lun: N, target_wwn: [...], initiator_target_map: {...} }
   }`,
        protocol: 'REST / AMQP',
        plane: 'management',
        phase: 'control',
        actors: ['node-10.211.112.173', 'san-array-SAN01', 'group-HLC-YOGA02-SAN01-VTT'],
        hops: [
          { from: 'node-10.211.112.173', to: 'san-array-SAN01', plane: 'san-mgmt', protocol: 'DELETE session' },
          { from: 'node-10.211.112.173', to: 'group-HLC-YOGA02-SAN01-VTT', plane: 'management', protocol: 'connection_info' },
        ],
        isParallel: true,
        cameraFocus: { position: [14, -1.5, 24], target: [9.2, -3.5, 1.5] },
        durationSec: 2.2,
      },
      {
        id: 'san-10',
        title: 'SCSI Rescan & multipathd Dual-Fabric HA',
        shortTitle: 'Compute SAN ↔ E590H (FC)',
        description:
          'os-brick trên Compute SAN quét lại FC HBA trên cả 2 Fabric; multipathd gom các đường từ CL1/3/5/7-A (Dir01) và CL2/4/6/8-A (Dir02) thành thiết bị /dev/mapper/mpathX (active/active).',
        detail: `os-brick rescan: /sys/class/scsi_host/host*/scan
multipath -ll -> mpathX (policy: service-time 0, active/active)
  Fabric A: HLC_SANDirector01 -> CL1-A, CL3-A, CL5-A, CL7-A
  Fabric B: HLC_SANDirector02 -> CL2-A, CL4-A, CL6-A, CL8-A
libvirt: virsh attach-device (virtio-blk /dev/mapper/mpathX)`,
        protocol: 'FC Multipath',
        plane: 'san-fc',
        phase: 'data',
        actors: ['node-10.211.112.173', 'group-HLC-YOGA02-SAN01-VTT', 'san-director-01', 'san-director-02', 'san-array-SAN01'],
        hops: [
          { from: 'node-10.211.112.173', to: 'san-director-01', plane: 'san-fc', protocol: 'FC HBA-A' },
          { from: 'group-HLC-YOGA02-SAN01-VTT', to: 'san-director-02', plane: 'san-fc', protocol: 'FC HBA-B' },
          { from: 'san-director-01', to: 'san-array-SAN01', plane: 'san-fc', protocol: 'CL1/3/5/7-A' },
          { from: 'san-director-02', to: 'san-array-SAN01', plane: 'san-fc', protocol: 'CL2/4/6/8-A' },
          { from: 'group-HLC-YOGA02-SAN01-VTT', to: 'san-array-SAN01', plane: 'san-hba', protocol: 'HBA / Multipath' },
        ],
        isParallel: true,
        cameraFocus: { position: [16.5, -3.0, 23.5], target: [9.5, -6.5, 1.0] },
        durationSec: 3.0,
      },
      {
        id: 'san-11',
        title: 'Đồng bộ trạng thái "in-use" trên MariaDB Galera',
        shortTitle: 'Cinder/Nova → Galera Sync',
        description:
          'Volume chính thức phục vụ I/O trực tiếp trên FC SAN; Nova & Cinder ghi trạng thái in-use đồng bộ trên cả 3 node MariaDB Galera.',
        detail: `Cinder DB: UPDATE volumes SET status='in-use', attach_status='attached'
Nova DB:   INSERT INTO block_device_mapping (volume_id, device_name)
Galera wsrep sync: 10.211.112.10 ==SYNC==> .2 & .5`,
        protocol: 'SQL / wsrep',
        plane: 'messaging-db',
        phase: 'sync',
        actors: ['control-10.211.112.7', 'cluster-10.211.112.10', 'cluster-10.211.112.2', 'cluster-10.211.112.5'],
        hops: [
          { from: 'control-10.211.112.7', to: 'cluster-10.211.112.10', plane: 'messaging-db', protocol: 'status=in-use' },
          { from: 'cluster-10.211.112.10', to: 'cluster-10.211.112.2', plane: 'messaging-db', protocol: 'wsrep ACK' },
        ],
        isParallel: true,
        cameraFocus: { position: [5, 10.5, 22], target: [1, 7.6, 1.0] },
        durationSec: 2.2,
      },
    ],
  },

  {
    id: 'live-migrate-vm',
    title: 'Live Migrate VM (Compute A → Compute B · Cùng HA)',
    tag: 'Live Migrate',
    accentColor: '#38bdf8',
    summary:
      'Live Migration từ Compute A (10.211.114.40) sang Compute B (10.211.114.41) TRONG CÙNG Host Aggregate (HLC-YOGA02-CEPH03-VTCC). Flavor có metadata host_aggregate nên AggregateInstanceExtraSpecsFilter (nova-scheduler.conf) CHẶN migrate sang HA khác — mặc dù Volume Ceph RBD dùng chung các HA (volume đi được) nhưng Flavor không được!',
    vendorRefs: ['OpenStack Yoga Nova', 'Placement API', 'Libvirt / QEMU'],
    steps: [
      {
        id: 'lm-1',
        title: 'Admin gửi lệnh Live Migration (Compute A → B)',
        shortTitle: 'Client → VIP → Nova-API',
        description: 'Gửi API os-migrateLive di chuyển VM từ Compute A (10.211.114.40) sang Compute B (10.211.114.41) trong cùng HA HLC-YOGA02-CEPH03-VTCC.',
        detail: `POST https://10.211.115.252:8774/v2.1/servers/{uuid}/action
{ "os-migrateLive": { "host": "10.211.114.41", "block_migration": "auto" } }
Constraint: Flavor extra_specs có host_aggregate => đích phải cùng HA với nguồn!`,
        protocol: 'HTTPS :8774',
        plane: 'external',
        phase: 'control',
        actors: ['client', 'vip-external', 'cluster-10.211.112.2', 'control-10.211.112.1'],
        hops: [
          { from: 'client', to: 'vip-external', plane: 'external', protocol: 'HTTPS :8774' },
          { from: 'vip-external', to: 'cluster-10.211.112.2', plane: 'external', protocol: 'TLS' },
          { from: 'cluster-10.211.112.2', to: 'control-10.211.112.1', plane: 'management', protocol: 'Nova API' },
        ],
        cameraFocus: { position: [0, 12.2, 24], target: [0, 9.2, 1.5] },
        durationSec: 2.2,
      },
      {
        id: 'lm-2',
        title: 'Nova-API → Conductor khởi tạo LiveMigrationTask',
        shortTitle: 'API → MQ → Conductor',
        description: 'Nova-API đặt task_state="migrating" và chuyển giao cho nova-conductor (10.211.112.4) làm bộ điều phối trung tâm.',
        detail: `nova-conductor (10.211.112.4):
  LiveMigrationTask.execute()
  - Source: Compute A (10.211.114.40) [HA: HLC-YOGA02-CEPH03-VTCC]
  - Check instance power_state == RUNNING, lock task_state = 'migrating'`,
        protocol: 'AMQP :5672',
        plane: 'messaging-db',
        phase: 'control',
        actors: ['control-10.211.112.1', 'cluster-10.211.112.2', 'control-10.211.112.4'],
        hops: [
          { from: 'control-10.211.112.1', to: 'cluster-10.211.112.2', plane: 'messaging-db', protocol: 'AMQP :5672' },
          { from: 'cluster-10.211.112.2', to: 'control-10.211.112.4', plane: 'messaging-db', protocol: 'Conductor Task' },
        ],
        cameraFocus: { position: [0, 10.2, 20], target: [0, 7.2, 0.5] },
        durationSec: 2.0,
      },
      {
        id: 'lm-3',
        title: 'Scheduler & Placement lọc HA theo Flavor Metadata',
        shortTitle: 'Scheduler lọc Cùng HA',
        description: 'AggregateInstanceExtraSpecsFilter (kolla/config/nova/nova-scheduler.conf) khớp metadata host_aggregate trên Flavor. Dù Ceph RBD volume dùng chung mọi HA (volume đi được), Scheduler vẫn LOẠI bỏ các HA khác (vd: HLC-YOGA02-SAN01-VTT) và chọn Compute B (10.211.114.41) cùng HA.',
        detail: `nova-scheduler.conf:
  enabled_filters = AvailabilityZoneFilter, ComputeFilter,
    AggregateInstanceExtraSpecsFilter, ImagePropertiesFilter,
    ServerGroupAntiAffinityFilter, ServerGroupAffinityFilter,
    AggregateIoOpsFilter, AggregateImagePropertiesIsolation
  host_subset_size = 6 | disk_weight_multiplier = 0

Check Flavor extra_specs (aggregate_instance_extra_specs):
  [OK]  Compute B 10.211.114.41 -> cùng HA HLC-YOGA02-CEPH03-VTCC
  [BLK] Compute HA khác        -> NoValidHost! (Volume Ceph đi được nhưng Flavor KHÔNG được!)
Placement claim: giữ allocation kép (Compute A + Compute B).`,
        protocol: 'HTTP Placement',
        plane: 'management',
        phase: 'control',
        actors: ['control-10.211.112.4', 'control-10.211.112.7'],
        hops: [{ from: 'control-10.211.112.4', to: 'control-10.211.112.7', plane: 'management', protocol: 'HA Filter + Claim' }],
        cameraFocus: { position: [3, 9.8, 19], target: [1.5, 6.8, -1.5] },
        durationSec: 2.6,
      },
      {
        id: 'lm-4',
        title: 'Pre-Check tương thích Compute A ↔ Compute B',
        shortTitle: 'Conductor → A (114.40) & B (114.41)',
        description: 'Kiểm tra check_can_live_migrate_source/destination trực tiếp giữa Compute A (10.211.114.40) và Compute B (10.211.114.41): CPU flags, QEMU/libvirt, shared Ceph RBD và cùng HA.',
        detail: `RPC check_can_live_migrate_source      (Compute A: 10.211.114.40)
RPC check_can_live_migrate_destination (Compute B: 10.211.114.41)
Verify: CPU model match, shared_storage=True (Ceph RBD pool=vms), SAME HA=True`,
        protocol: 'AMQP Pre-Check',
        plane: 'messaging-db',
        phase: 'control',
        actors: ['control-10.211.112.4', 'cluster-10.211.112.2', 'node-10.211.114.40', 'node-10.211.114.41'],
        hops: [
          { from: 'cluster-10.211.112.2', to: 'node-10.211.114.40', plane: 'messaging-db', protocol: 'check_source (A)' },
          { from: 'cluster-10.211.112.2', to: 'node-10.211.114.41', plane: 'messaging-db', protocol: 'check_dest (B)' },
        ],
        isParallel: true,
        cameraFocus: { position: [-9.5, 3.8, 18], target: [-8.2, 1.2, 4.4] },
        durationSec: 2.4,
      },
      {
        id: 'lm-5',
        title: 'pre_live_migration: chuẩn bị VIF & Storage trên Compute B',
        shortTitle: 'B (114.41) ↔ Network & Ceph',
        description: 'Compute B (10.211.114.41) plug sẵn port OVS VLAN 2000:3000 qua Neutron (10.211.112.3) và xác nhận truy cập Ceph RBD shared storage trên Ceph MON (10.211.116.112).',
        detail: `Compute B (10.211.114.41) nova-compute.pre_live_migration():
- Neutron binding_activate port -> OVS br-int plug trên Compute B
- Verify shared Ceph RBD access (ceph-mon 10.211.116.112, pool=vms)
- Prepare libvirt secret & console trên hypervisor đích`,
        protocol: 'OVS / CephX',
        plane: 'management',
        phase: 'control',
        actors: ['node-10.211.114.41', 'network-10.211.112.3', 'ceph-mon-10.211.116.112'],
        hops: [
          { from: 'node-10.211.114.41', to: 'network-10.211.112.3', plane: 'management', protocol: 'VIF Pre-Plug (B)' },
          { from: 'node-10.211.114.41', to: 'ceph-mon-10.211.116.112', plane: 'ceph', protocol: 'RBD Check (B)' },
        ],
        isParallel: true,
        cameraFocus: { position: [-12.5, 2.5, 21], target: [-10.0, 0.5, 2.5] },
        durationSec: 2.5,
      },
      {
        id: 'lm-6',
        title: 'Libvirt Pre-Copy RAM trực tiếp Compute A → Compute B',
        shortTitle: 'A (114.40) ⇒ B (114.41) RAM',
        description: 'QEMU/libvirtd truyền lặp các trang RAM thay đổi (dirty pages) trực tiếp từ Compute A (10.211.114.40) sang Compute B (10.211.114.41) với auto_converge=true và completion_timeout=300s.',
        detail: `virDomainMigrateToURI3(tcp://10.211.114.41:49152/system, VIR_MIGRATE_LIVE)
Containers: nova_compute + nova_libvirt + nova_ssh (10.211.114.40 -> .41)
kolla/config/nova/nova-compute.conf:
  live_migration_permit_auto_converge = true
  live_migration_completion_timeout = 300
  images_type = rbd | images_rbd_pool = vms
Iterative Pre-Copy: Pass 1 (full RAM) -> Pass 2..N (dirty bitmap)`,
        protocol: 'libvirt TCP :49152+',
        plane: 'management',
        phase: 'data',
        actors: ['node-10.211.114.40', 'node-10.211.114.41'],
        hops: [
          { from: 'node-10.211.114.40', to: 'node-10.211.114.41', plane: 'management', protocol: 'Pre-Copy RAM (A→B)' },
        ],
        cameraFocus: { position: [-8.2, 2.2, 14.5], target: [-8.2, 1.0, 4.8] },
        durationSec: 3.0,
      },
      {
        id: 'lm-7',
        title: 'Switchover, Unpause trên Compute B & GARP',
        shortTitle: 'B (114.41) Unpause + GARP + RBD',
        description: 'Tạm dừng vài ms trên Compute A, đồng bộ CPU state cuối rồi unpause VM trên Compute B (10.211.114.41). Compute B bắn GARP qua OVS và tiếp tục I/O trực tiếp xuống Ceph OSD.',
        detail: `1. Compute A (114.40) pause VM (~10-50ms) -> send CPU registers
2. Compute B (114.41) unpause VM -> VM RUNNING on Compute B
3. Compute B sends GARP -> Network Node (112.3) updates MAC table
4. Ceph RBD I/O resumes directly from Compute B to group-ceph-osd`,
        protocol: 'GARP / RBD I/O',
        plane: 'ceph',
        phase: 'data',
        actors: ['node-10.211.114.41', 'network-10.211.112.3', 'group-ceph-osd'],
        hops: [
          { from: 'node-10.211.114.41', to: 'network-10.211.112.3', plane: 'external', protocol: 'GARP MAC Update' },
          { from: 'node-10.211.114.41', to: 'group-ceph-osd', plane: 'ceph', protocol: 'Active RBD I/O' },
        ],
        isParallel: true,
        cameraFocus: { position: [-12.5, -0.5, 22], target: [-9.8, -1.8, 2.5] },
        durationSec: 2.6,
      },
      {
        id: 'lm-8',
        title: 'post_live_migration: dọn dẹp trên Compute A (114.40)',
        shortTitle: 'A (114.40) Cleanup',
        description: 'Compute A gỡ OVS VIF cũ, undefine domain QEMU cũ và giải phóng RAM trên nguồn sau khi Compute B đã tiếp quản.',
        detail: `Compute A (10.211.114.40) nova-compute.post_live_migration():
- Unplug old OVS tap/VIF on 10.211.114.40
- virDomainUndefine (clean local XML)
- Release memory & libvirt secret cache`,
        protocol: 'libvirt Cleanup',
        plane: 'management',
        phase: 'cleanup',
        actors: ['node-10.211.114.40', 'network-10.211.112.3'],
        hops: [{ from: 'node-10.211.114.40', to: 'network-10.211.112.3', plane: 'management', protocol: 'Unplug VIF (A)' }],
        cameraFocus: { position: [-10, 4.0, 20], target: [-9.5, 3.2, 2.0] },
        durationSec: 2.0,
      },
      {
        id: 'lm-9',
        title: 'Commit Placement & đồng bộ MariaDB Galera',
        shortTitle: 'Conductor → Galera 3x',
        description: 'Conductor xóa allocation nguồn trên Compute A, giữ allocation trên Compute B (10.211.114.41), cập nhật instances.host="10.211.114.41" và đồng bộ 3 node Galera.',
        detail: `Placement: DELETE allocation(migration_uuid) on Compute A (114.40)
MariaDB (10.211.112.2):
  UPDATE instances SET host='10.211.114.41', task_state=NULL
Galera wsrep sync: .2 ==SYNC==> .5 & .10`,
        protocol: 'wsrep / Placement',
        plane: 'messaging-db',
        phase: 'sync',
        actors: ['control-10.211.112.4', 'cluster-10.211.112.2', 'cluster-10.211.112.5', 'cluster-10.211.112.10'],
        hops: [
          { from: 'control-10.211.112.4', to: 'cluster-10.211.112.2', plane: 'messaging-db', protocol: 'UPDATE host=114.41' },
          { from: 'cluster-10.211.112.2', to: 'cluster-10.211.112.5', plane: 'messaging-db', protocol: 'wsrep :4567' },
          { from: 'cluster-10.211.112.2', to: 'cluster-10.211.112.10', plane: 'messaging-db', protocol: 'wsrep :4567' },
        ],
        isParallel: true,
        cameraFocus: { position: [0, 10.5, 22], target: [0, 7.6, 1.0] },
        durationSec: 2.3,
      },
    ],
  },

  {
    id: 'reboot-vm',
    title: 'Reboot VM (Soft & Hard Reboot)',
    tag: 'Reboot VM',
    accentColor: '#fbbf24',
    summary:
      'Quy trình chuẩn OpenStack Nova reboot instance: Soft Reboot gửi ACPI shutdown (chờ tối đa 120s, quá hạn fallback Hard Reboot) hoặc Hard Reboot power-cycle trực tiếp qua libvirt, kiểm tra lại VIF & storage rồi commit trạng thái qua Conductor/Galera.',
    vendorRefs: ['OpenStack Yoga Nova', 'Libvirt / KVM', 'MariaDB Galera'],
    steps: [
      {
        id: 'rb-1',
        title: 'Client gửi lệnh Soft/Hard Reboot',
        shortTitle: 'Client → VIP → HAProxy',
        description: 'Client gọi API action reboot (type: SOFT hoặc HARD) qua External VIP 10.211.115.252.',
        detail: `POST https://10.211.115.252:8774/v2.1/servers/{uuid}/action
{ "reboot": { "type": "SOFT" } }  // hoặc "HARD"`,
        protocol: 'HTTPS :8774',
        plane: 'external',
        phase: 'control',
        actors: ['client', 'vip-external', 'cluster-10.211.112.5'],
        hops: [
          { from: 'client', to: 'vip-external', plane: 'external', protocol: 'HTTPS :8774' },
          { from: 'vip-external', to: 'cluster-10.211.112.5', plane: 'external', protocol: 'TLS' },
        ],
        cameraFocus: { position: [0, 13.5, 22], target: [0, 10.8, 3.0] },
        durationSec: 1.9,
      },
      {
        id: 'rb-2',
        title: 'Keystone xác thực & Nova-API kiểm tra trạng thái',
        shortTitle: 'HAProxy → Nova-API',
        description: 'Keystone kiểm tra token; Nova-API (10.211.112.1) xác nhận VM đang ở trạng thái hợp lệ (ACTIVE / SHUTOFF / ERROR).',
        detail: `Keystone :5000 -> Token valid
Nova-API (10.211.112.1): check instance.vm_state & locked=False`,
        protocol: 'REST :5000 / :8774',
        plane: 'management',
        phase: 'control',
        actors: ['cluster-10.211.112.5', 'control-10.211.112.1'],
        hops: [{ from: 'cluster-10.211.112.5', to: 'control-10.211.112.1', plane: 'management', protocol: 'Validate VM' }],
        cameraFocus: { position: [-2, 10.2, 20], target: [-1, 7.2, 0.5] },
        durationSec: 1.9,
      },
      {
        id: 'rb-3',
        title: 'Ghi task_state="rebooting" lên Galera & RPC Cast',
        shortTitle: 'API → Galera 3x + MQ',
        description: 'Cập nhật task_state="rebooting" đồng bộ trên 3 node MariaDB Galera và đẩy message reboot_instance qua RabbitMQ tới queue của node chứa VM.',
        detail: `MariaDB: UPDATE instances SET task_state='rebooting'
Galera wsrep sync: 10.211.112.2 ==SYNC==> .5 & .10
RabbitMQ cast: topic=compute.10.211.114.40, method=reboot_instance`,
        protocol: 'wsrep / AMQP :5672',
        plane: 'messaging-db',
        phase: 'sync',
        actors: ['control-10.211.112.1', 'cluster-10.211.112.2', 'cluster-10.211.112.5', 'cluster-10.211.112.10'],
        hops: [
          { from: 'control-10.211.112.1', to: 'cluster-10.211.112.2', plane: 'messaging-db', protocol: 'SQL rebooting' },
          { from: 'cluster-10.211.112.2', to: 'cluster-10.211.112.5', plane: 'messaging-db', protocol: 'wsrep :4567' },
          { from: 'control-10.211.112.1', to: 'cluster-10.211.112.5', plane: 'messaging-db', protocol: 'RPC Cast' },
        ],
        isParallel: true,
        cameraFocus: { position: [0, 10.8, 21], target: [0, 7.6, 1.0] },
        durationSec: 2.3,
      },
      {
        id: 'rb-4',
        title: 'Nova-Compute (10.211.114.40) nhận lệnh reboot',
        shortTitle: 'MQ → 114.40',
        description: 'Daemon nova-compute trên host chứa instance nhận message từ RabbitMQ qua bond0.2601.',
        detail: `Compute host: 10.211.114.40
nova.compute.manager.reboot_instance(reboot_type='SOFT'|'HARD')`,
        protocol: 'AMQP :5672',
        plane: 'messaging-db',
        phase: 'control',
        actors: ['cluster-10.211.112.5', 'node-10.211.114.40'],
        hops: [{ from: 'cluster-10.211.112.5', to: 'node-10.211.114.40', plane: 'messaging-db', protocol: 'reboot_instance' }],
        cameraFocus: { position: [-8, 5.2, 22], target: [-4.5, 3.0, 3.2] },
        durationSec: 2.0,
      },
      {
        id: 'rb-5',
        title: 'Libvirt Driver thực thi Soft / Hard Reboot',
        shortTitle: 'libvirtd / QEMU',
        description:
          'Soft Reboot gửi tín hiệu ACPI virDomainShutdown (chờ wait_soft_reboot_seconds=120s; nếu guest treo tự fallback Hard Reboot) rồi virDomainCreate. Hard Reboot gọi virDomainDestroy + virDomainCreate ngay lập tức.',
        detail: `if reboot_type == 'SOFT':
  dom.shutdown()          # ACPI graceful shutdown
  wait <= 120s            # fallback HARD nếu timeout
  dom.create()
else (HARD):
  dom.destroy() + dom.create()  # force power cycle`,
        protocol: 'libvirt / KVM',
        plane: 'management',
        phase: 'data',
        actors: ['node-10.211.114.40'],
        hops: [{ from: 'node-10.211.114.40', to: 'ceph-osd-10.211.116.1', plane: 'ceph', protocol: 'Flush Disk I/O' }],
        cameraFocus: { position: [-9, 1.5, 19], target: [-7.0, 0.2, 3.5] },
        durationSec: 2.6,
      },
      {
        id: 'rb-6',
        title: 'Xác nhận lại OVS VIF & kết nối Block Storage',
        shortTitle: '114.40 ↔ Network & Ceph',
        description:
          'Trước và sau khi tạo lại QEMU domain, nova-compute xác nhận cổng mạng OVS/Security Group với Network Node và kết nối ổ đĩa Ceph RBD (hoặc multipathd nếu là VM Hitachi SAN).',
        detail: `1. Verify OVS br-int port & iptables/SG rules (10.211.112.3)
2. Verify RBD image handle (ceph-mon 10.211.116.112 -> OSD)
3. Guest kernel boots -> power_state = RUNNING`,
        protocol: 'OVS / RADOS',
        plane: 'ceph',
        phase: 'storage',
        actors: ['node-10.211.114.40', 'network-10.211.112.3', 'ceph-mon-10.211.116.112', 'group-ceph-osd'],
        hops: [
          { from: 'node-10.211.114.40', to: 'network-10.211.112.3', plane: 'external', protocol: 'Verify VIF' },
          { from: 'node-10.211.114.40', to: 'ceph-mon-10.211.116.112', plane: 'ceph', protocol: 'CephX Verify' },
          { from: 'ceph-mon-10.211.116.112', to: 'group-ceph-osd', plane: 'ceph', protocol: 'Boot Read' },
        ],
        isParallel: true,
        cameraFocus: { position: [-13, 0.5, 24], target: [-9.2, -1.2, 1.5] },
        durationSec: 2.4,
      },
      {
        id: 'rb-7',
        title: 'Nova-Conductor xóa task_state & commit Galera',
        shortTitle: '114.40 → Conductor → DB',
        description: 'nova-compute không truy cập trực tiếp DB mà báo qua RabbitMQ → nova-conductor (10.211.112.4) → MariaDB Galera đặt vm_state=ACTIVE, task_state=None.',
        detail: `RPC compute -> conductor -> MariaDB (10.211.112.2):
  UPDATE instances SET task_state=NULL, power_state=1, vm_state='active'
Galera wsrep sync: .2 ==SYNC==> .5 & .10`,
        protocol: 'AMQP / wsrep',
        plane: 'messaging-db',
        phase: 'sync',
        actors: ['node-10.211.114.40', 'control-10.211.112.4', 'cluster-10.211.112.2', 'cluster-10.211.112.5'],
        hops: [
          { from: 'node-10.211.114.40', to: 'control-10.211.112.4', plane: 'messaging-db', protocol: 'instance.save()' },
          { from: 'control-10.211.112.4', to: 'cluster-10.211.112.2', plane: 'messaging-db', protocol: 'UPDATE active' },
          { from: 'cluster-10.211.112.2', to: 'cluster-10.211.112.5', plane: 'messaging-db', protocol: 'wsrep ACK' },
        ],
        isParallel: true,
        cameraFocus: { position: [-5, 6.2, 25], target: [-2, 4.5, 2.0] },
        durationSec: 2.2,
      },
    ],
  },

  {
    id: 'retype-volume-ceph',
    title: 'Retype Volume nội bộ Ceph (HDD ↔ SSD · Chung HA)',
    tag: 'Retype Ceph',
    accentColor: '#fb7185',
    summary:
      'Retype nội bộ Ceph RBD (vtcc-hdd-01 ↔ vtcc-ssd-01 hoặc vtt-hdd-01 ↔ vtt-ssd-01). Theo tài liệu OpenStack Yoga RBDDriver & Ceph.io: volume available copy qua librbd/RADOSClient kèm đồng bộ 3x MOSDPGSubOp; volume in-use chuyển sang generic migration / Nova swap_volume (cần CephX caps trên cả 2 pool).',
    vendorRefs: ['OpenStack Yoga RBDDriver', 'Ceph.io RADOS/librbd', 'Nova swap_volume'],
    steps: [
      {
        id: 'rtc-1',
        title: 'Client gửi lệnh cinder retype (nội bộ Ceph)',
        shortTitle: 'Client → VIP → Cinder-API',
        description: 'Yêu cầu đổi volume từ type vtcc-hdd-01 sang vtcc-ssd-01 (cùng cụm External Ceph) kèm --migration-policy on-demand.',
        detail: `cinder retype --migration-policy on-demand <vol-id> vtcc-ssd-01
POST /v3/{project}/volumes/{id}/action { "os-retype": { "migration_policy": "on-demand" } }
[Giới hạn] Không retype Ceph ↔ Hitachi SAN (2 cụm compute/storage tách biệt).`,
        protocol: 'HTTPS :8776',
        plane: 'external',
        phase: 'control',
        actors: ['client', 'vip-external', 'cluster-10.211.112.5', 'control-10.211.112.4'],
        hops: [
          { from: 'client', to: 'vip-external', plane: 'external', protocol: 'HTTPS :8776' },
          { from: 'vip-external', to: 'cluster-10.211.112.5', plane: 'external', protocol: 'TLS' },
          { from: 'cluster-10.211.112.5', to: 'control-10.211.112.4', plane: 'management', protocol: 'os-retype' },
        ],
        cameraFocus: { position: [0, 12.2, 24], target: [0, 9.2, 1.5] },
        durationSec: 2.2,
      },
      {
        id: 'rtc-2',
        title: 'Kiểm tra cùng storage Ceph & ghi Galera Sync',
        shortTitle: 'API → Galera → Scheduler',
        description: 'Cinder-API xác nhận nguồn & đích đều là RBDDriver (loại bỏ cross-storage sang Hitachi SAN), ghi migration_status="starting" đồng bộ trên Galera.',
        detail: `Source backend: vtcc-hdd-01 (volumes_hdd_vtcc_01)
Target backend: vtcc-ssd-01 (volumes_ssd_vtcc_01)
Driver match: RBDDriver == RBDDriver (chặn nếu đích là HBSDFCDriver!)
MariaDB: migration_status='starting', status='retyping'
Galera wsrep sync: .2 ==SYNC==> .5 & .10`,
        protocol: 'wsrep / AMQP',
        plane: 'messaging-db',
        phase: 'sync',
        actors: ['control-10.211.112.4', 'cluster-10.211.112.2', 'cluster-10.211.112.5', 'control-10.211.112.7'],
        hops: [
          { from: 'control-10.211.112.4', to: 'cluster-10.211.112.2', plane: 'messaging-db', protocol: 'SQL retyping' },
          { from: 'cluster-10.211.112.2', to: 'cluster-10.211.112.5', plane: 'messaging-db', protocol: 'wsrep :4567' },
          { from: 'cluster-10.211.112.5', to: 'control-10.211.112.7', plane: 'messaging-db', protocol: 'Scheduler retype' },
        ],
        isParallel: true,
        cameraFocus: { position: [2, 10.5, 21], target: [0, 7.6, 1.0] },
        durationSec: 2.3,
      },
      {
        id: 'rtc-3',
        title: 'Scheduler chọn đích trong cụm Cinder Ceph (chung HA)',
        shortTitle: 'Scheduler → 114.40 & 113.229',
        description: 'Vì backend_host="ceph-volumes" dùng chung trên 10.211.114.40 (VTCC) và 10.211.113.229 (VTT), Cinder Ceph phục vụ chung giữa các Host Aggregate (HA).',
        detail: `Cinder Ceph Hosts (backend_host = ceph-volumes):
  - 10.211.114.40: vtcc-hdd-01, vtcc-ssd-01
  - 10.211.113.229: vtt-hdd-01/02, vtt-ssd-01/02
Target host: ceph-volumes@vtcc-ssd-01 (chung các HA!)`,
        protocol: 'AMQP :5672',
        plane: 'messaging-db',
        phase: 'control',
        actors: ['control-10.211.112.7', 'cluster-10.211.112.5', 'node-10.211.114.40', 'node-10.211.113.229'],
        hops: [
          { from: 'cluster-10.211.112.5', to: 'node-10.211.114.40', plane: 'messaging-db', protocol: 'retype vtcc-ssd-01' },
          { from: 'cluster-10.211.112.5', to: 'node-10.211.113.229', plane: 'messaging-db', protocol: 'shared ceph-volumes' },
        ],
        isParallel: true,
        cameraFocus: { position: [-4, 3.0, 22], target: [-3.2, -0.2, 4.0] },
        durationSec: 2.3,
      },
      {
        id: 'rtc-4',
        title: 'Tạo RBD image đích qua Ceph MON (CephX)',
        shortTitle: '114.40 → Ceph MON',
        description: '10.211.114.40 xác thực CephX với Ceph MON (10.211.116.112–.114), lấy CRUSH map và khởi tạo image tạm trên pool SSD đích (volumes_ssd_vtcc_01).',
        detail: `Ceph MON: hlc-yoga02-cephmon-01..03 (fsid: c7040a9b-...)
Target pool: volumes_ssd_vtcc_01 (hoặc volumes_ssd_01/02 trên VTT)
Create temp RBD volume with same GiB size`,
        protocol: 'RADOS / CephX',
        plane: 'ceph',
        phase: 'storage',
        actors: ['node-10.211.114.40', 'ceph-mon-10.211.116.112', 'ceph-mon-10.211.116.113'],
        hops: [
          { from: 'node-10.211.114.40', to: 'ceph-mon-10.211.116.112', plane: 'ceph', protocol: 'Create RBD (SSD)' },
          { from: 'ceph-mon-10.211.116.112', to: 'ceph-mon-10.211.116.113', plane: 'ceph', protocol: 'Paxos Map Sync' },
        ],
        isParallel: true,
        cameraFocus: { position: [-13, -2.5, 22], target: [-9.2, -5.8, 2.5] },
        durationSec: 2.4,
      },
      {
        id: 'rtc-5',
        title: 'Sao chép dữ liệu nội bộ Ceph OSD (HDD → SSD)',
        shortTitle: 'Ceph OSD (HDD ⇒ SSD)',
        description: 'Di chuyển block giữa 2 pool ngay trên cùng cụm External Ceph: nếu "available" dùng rbd copy; nếu "in-use" gọi Nova swap_volume (libvirt blockCopy online).',
        detail: `if status == 'available':
  rbd copy volumes_hdd_vtcc_01/volume-<id> volumes_ssd_vtcc_01/volume-<tmp>
elif status == 'in-use':
  Nova swap_volume -> virDomainBlockCopy (online mirror sang SSD pool)
Replication 3x trên cluster network 10.211.197.0/24`,
        protocol: 'RADOS / RBD Copy',
        plane: 'ceph',
        phase: 'data',
        actors: ['node-10.211.114.40', 'ceph-osd-10.211.116.1', 'ceph-osd-10.211.116.2', 'group-ceph-osd'],
        hops: [
          { from: 'node-10.211.114.40', to: 'ceph-osd-10.211.116.1', plane: 'ceph', protocol: 'Read HDD Pool' },
          { from: 'ceph-osd-10.211.116.1', to: 'ceph-osd-10.211.116.2', plane: 'ceph', protocol: 'Write SSD Pool (3x)' },
        ],
        isParallel: true,
        cameraFocus: { position: [-14, -4.5, 22], target: [-9.5, -8.0, 0.5] },
        durationSec: 2.9,
      },
      {
        id: 'rtc-6',
        title: 'Pivot I/O sang Pool SSD đích',
        shortTitle: 'Pivot → SSD Pool',
        description: 'Khi đồng bộ đạt 100%, VM chuyển hướng I/O sang pool volumes_ssd_vtcc_01 và gửi migrate_volume_completion về Cinder.',
        detail: `libvirt blockjob --pivot -> Active I/O on volumes_ssd_vtcc_01
RPC migrate_volume_completion(new_volume_id, old_volume_id)`,
        protocol: 'RBD I/O Pivot',
        plane: 'ceph',
        phase: 'data',
        actors: ['node-10.211.114.40', 'group-ceph-osd'],
        hops: [{ from: 'node-10.211.114.40', to: 'group-ceph-osd', plane: 'ceph', protocol: 'Active SSD I/O' }],
        cameraFocus: { position: [-12, -3.5, 22], target: [-9.0, -6.5, 1.5] },
        durationSec: 2.2,
      },
      {
        id: 'rtc-7',
        title: 'Cập nhật Volume Type & DB Galera Sync',
        shortTitle: 'Cinder → Galera 3x',
        description: 'Giữ nguyên UUID volume cho người dùng, cập nhật volume_type_id=vtcc-ssd-01, host=ceph-volumes@vtcc-ssd-01 và migration_status="success" trên 3 node Galera.',
        detail: `UPDATE volumes SET
  volume_type_id='vtcc-ssd-01',
  host='ceph-volumes@vtcc-ssd-01#vtcc-ssd-01',
  migration_status='success'
Galera wsrep sync: .2 ==SYNC==> .5 & .10`,
        protocol: 'SQL / wsrep',
        plane: 'messaging-db',
        phase: 'sync',
        actors: ['control-10.211.112.4', 'cluster-10.211.112.2', 'cluster-10.211.112.5', 'cluster-10.211.112.10'],
        hops: [
          { from: 'control-10.211.112.4', to: 'cluster-10.211.112.2', plane: 'messaging-db', protocol: 'Swap Metadata' },
          { from: 'cluster-10.211.112.2', to: 'cluster-10.211.112.5', plane: 'messaging-db', protocol: 'wsrep :4567' },
          { from: 'cluster-10.211.112.2', to: 'cluster-10.211.112.10', plane: 'messaging-db', protocol: 'wsrep :4567' },
        ],
        isParallel: true,
        cameraFocus: { position: [0, 10.5, 22], target: [0, 7.6, 1.0] },
        durationSec: 2.2,
      },
      {
        id: 'rtc-8',
        title: 'Dọn dẹp RBD image nguồn trên Pool HDD',
        shortTitle: '114.40 → rbd rm (HDD)',
        description: 'Sau khi commit DB thành công, cinder-volume gọi rbd rm xóa image cũ trên volumes_hdd_vtcc_01 để thu hồi dung lượng.',
        detail: `rbd rm volumes_hdd_vtcc_01/volume-<old-temp-id>
Ceph MON cập nhật map & OSD thu hồi PG objects.`,
        protocol: 'rbd rm / RADOS',
        plane: 'ceph',
        phase: 'cleanup',
        actors: ['node-10.211.114.40', 'ceph-mon-10.211.116.112', 'group-ceph-osd'],
        hops: [
          { from: 'node-10.211.114.40', to: 'ceph-mon-10.211.116.112', plane: 'ceph', protocol: 'rbd rm (HDD)' },
          { from: 'ceph-mon-10.211.116.112', to: 'group-ceph-osd', plane: 'ceph', protocol: 'Reclaim Objects' },
        ],
        isParallel: true,
        cameraFocus: { position: [-14, -2.5, 22], target: [-9.0, -6.2, 0.5] },
        durationSec: 2.3,
      },
    ],
  },

  {
    id: 'retype-volume-san',
    title: 'Retype Volume nội bộ SAN (SAN01 → SAN02 qua Director)',
    tag: 'Retype SAN',
    accentColor: '#e879f9',
    summary:
      'Retype nội bộ Hitachi FC SAN (SAN01 → SAN02 qua cặp Brocade Director .46/.49 dùng chung). Theo tài liệu Hitachi HBSDFCDriver: storage-assisted migration chỉ hỗ trợ CÙNG tủ đĩa; chuyển khác tủ phải dùng Host-Assisted (use_multipath_for_image_xfer=True khi available) hoặc Nova swap_volume/virDomainBlockCopy (in-use), sau đó terminate_connection gỡ LUN & Host Group trên SAN01.',
    vendorRefs: ['Hitachi HBSDFCDriver Docs', 'Brocade FOS ZoneMgr', 'OpenStack Yoga Cinder'],
    steps: [
      {
        id: 'rts-1',
        title: 'Client gửi lệnh cinder retype (SAN01 → SAN02)',
        shortTitle: 'Client → VIP → Cinder-API',
        description: 'Gửi yêu cầu đổi volume từ tủ SAN01 (10.207.162.52) sang tủ SAN02 (10.207.162.53) kèm --migration-policy on-demand.',
        detail: `cinder retype --migration-policy on-demand <vol-id> HLC9406C12B.E590H.CLOUD.SAN02
POST /v3/{project}/volumes/{id}/action { "os-retype": { "migration_policy": "on-demand" } }
[Giới hạn] Không retype Hitachi SAN ↔ Ceph RBD.`,
        protocol: 'HTTPS :8776',
        plane: 'external',
        phase: 'control',
        actors: ['client', 'vip-external', 'cluster-10.211.112.5', 'control-10.211.112.4'],
        hops: [
          { from: 'client', to: 'vip-external', plane: 'external', protocol: 'HTTPS :8776' },
          { from: 'vip-external', to: 'cluster-10.211.112.5', plane: 'external', protocol: 'TLS' },
          { from: 'cluster-10.211.112.5', to: 'control-10.211.112.4', plane: 'management', protocol: 'os-retype' },
        ],
        cameraFocus: { position: [0, 12.2, 24], target: [0, 9.2, 1.5] },
        durationSec: 2.2,
      },
      {
        id: 'rts-2',
        title: 'Xác nhận cùng miền SAN & ghi Galera Sync',
        shortTitle: 'API → Galera → Scheduler',
        description: 'Cinder-API kiểm tra cả 2 volume type đều dùng HBSDFCDriver trên miền Hitachi FC SAN, ghi migration_status="starting" đồng bộ trên Galera.',
        detail: `Source: HLC9406C08.E590H.CLOUD.SAN01 (10.211.112.173 -> 10.207.162.52)
Target: HLC9406C12B.E590H.CLOUD.SAN02 (10.211.112.212 -> 10.207.162.53)
Driver match: HBSDFCDriver == HBSDFCDriver
Galera wsrep sync: .2 ==SYNC==> .5 & .10`,
        protocol: 'wsrep / AMQP',
        plane: 'messaging-db',
        phase: 'sync',
        actors: ['control-10.211.112.4', 'cluster-10.211.112.2', 'cluster-10.211.112.5', 'control-10.211.112.7'],
        hops: [
          { from: 'control-10.211.112.4', to: 'cluster-10.211.112.2', plane: 'messaging-db', protocol: 'SQL retyping' },
          { from: 'cluster-10.211.112.2', to: 'cluster-10.211.112.5', plane: 'messaging-db', protocol: 'wsrep :4567' },
          { from: 'cluster-10.211.112.5', to: 'control-10.211.112.7', plane: 'messaging-db', protocol: 'Scheduler retype' },
        ],
        isParallel: true,
        cameraFocus: { position: [2, 10.5, 21], target: [0, 7.6, 1.0] },
        durationSec: 2.3,
      },
      {
        id: 'rts-3',
        title: 'Scheduler điều phối cặp SAN01 & SAN02',
        shortTitle: 'Scheduler → 112.173 & 112.212',
        description: 'Cinder-Scheduler chọn đích 10.211.112.212@SAN02 và gửi tác vụ tới nguồn 10.211.112.173@SAN01 (tương tự cho mọi tủ trong 12 SAN01..SAN20).',
        detail: `Source host: 10.211.112.173@HLC9406C08.E590H.CLOUD.SAN01
Target host: 10.211.112.212@HLC9406C12B.E590H.CLOUD.SAN02
Note: Cả 12 host Cinder SAN dùng chung cặp Brocade Director (.46 / .49).`,
        protocol: 'AMQP :5672',
        plane: 'messaging-db',
        phase: 'control',
        actors: ['control-10.211.112.7', 'cluster-10.211.112.10', 'node-10.211.112.173', 'node-10.211.112.212'],
        hops: [
          { from: 'cluster-10.211.112.10', to: 'node-10.211.112.173', plane: 'messaging-db', protocol: 'retype SAN01' },
          { from: 'cluster-10.211.112.10', to: 'node-10.211.112.212', plane: 'messaging-db', protocol: 'alloc LDEV SAN02' },
        ],
        isParallel: true,
        cameraFocus: { position: [10, 4.2, 22], target: [8.2, 1.0, 4.6] },
        durationSec: 2.3,
      },
      {
        id: 'rts-4',
        title: '10.211.112.212 tạo LDEV đích trên Hitachi SAN02',
        shortTitle: '112.212 → SAN02 REST',
        description: 'HBSDFCDriver trên 10.211.112.212 gọi REST API :23451 tới tủ SAN02 (10.207.162.53, Storage ID 934000642434) để cấp phát DP-VOL đích mới trong Pool 1.',
        detail: `POST https://10.207.162.53:23451/ConfigurationManager/v1/objects/sessions
POST /v1/objects/ldevs (poolId: 1, same GiB as source SAN01 LDEV)`,
        protocol: 'REST :23451',
        plane: 'san-mgmt',
        phase: 'storage',
        actors: ['node-10.211.112.212', 'san-array-SAN02'],
        hops: [{ from: 'node-10.211.112.212', to: 'san-array-SAN02', plane: 'san-mgmt', protocol: 'POST /objects/ldevs' }],
        cameraFocus: { position: [17, -2.5, 25], target: [10.0, -5.8, 2.2] },
        durationSec: 2.4,
      },
      {
        id: 'rts-5',
        title: 'Kiểm tra chung Brocade SAN Switch Director & Auto-Zoning',
        shortTitle: 'Shared Director01/02 Zoning',
        description: 'Brocade Lookup xác nhận SAN01 & SAN02 cùng nằm trên HLC_SANDirector01 (.46) & HLC_SANDirector02 (.49), map HostGroup/LUN & SSH auto-zoning song song. [KHÁC SAN SWITCH sẽ FAIL tại bước này!]',
        detail: `1. nsallshow -> verify SAN01 & SAN02 share HLC_SANDirector01/02
   [NẾU KHÁC SAN SWITCH / FABRIC => KHÔNG THỂ RETYPE KHÁC SAN!]
2. Hitachi SAN02 REST: POST /objects/host-groups & /objects/luns
3. Brocade SSH :22: zonecreate openstack_director01/02_* & cfgenable`,
        protocol: 'SSH :22 Zoning',
        plane: 'san-mgmt',
        phase: 'zoning',
        actors: ['node-10.211.112.212', 'san-director-01', 'san-director-02', 'san-array-SAN02'],
        hops: [
          { from: 'node-10.211.112.212', to: 'san-director-01', plane: 'san-mgmt', protocol: 'Zone Dir01 (.46)' },
          { from: 'node-10.211.112.212', to: 'san-director-02', plane: 'san-mgmt', protocol: 'Zone Dir02 (.49)' },
          { from: 'node-10.211.112.212', to: 'san-array-SAN02', plane: 'san-mgmt', protocol: 'Map LUN SAN02' },
        ],
        isParallel: true,
        cameraFocus: { position: [16, -2.5, 25], target: [9.8, -5.8, 2.2] },
        durationSec: 2.8,
      },
      {
        id: 'rts-6',
        title: 'Sao chép dữ liệu FC: SAN01 ⇒ Director ⇒ SAN02',
        shortTitle: 'SAN01 ⇒ Director ⇒ SAN02',
        description: 'Copy block xuyên qua cặp SAN Switch Director dùng chung: offline host-assisted (use_multipath_for_image_xfer=True) hoặc online qua Nova swap_volume (virDomainBlockCopy).',
        detail: `SAN01 (10.207.162.52) ==FC==> HLC_SANDirector01/02 ==FC==> SAN02 (10.207.162.53)
if status == 'available': multipath dd/os-brick copy (use_multipath_for_image_xfer=True)
elif status == 'in-use': Nova swap_volume -> virDomainBlockCopy online mirror`,
        protocol: 'FC Fabric Copy',
        plane: 'san-fc',
        phase: 'data',
        actors: ['san-array-SAN01', 'san-director-01', 'san-director-02', 'san-array-SAN02', 'node-10.211.112.212'],
        hops: [
          { from: 'san-array-SAN01', to: 'san-director-01', plane: 'san-fc', protocol: 'Read SAN01' },
          { from: 'san-director-01', to: 'san-array-SAN02', plane: 'san-fc', protocol: 'Write SAN02 (A)' },
          { from: 'san-array-SAN01', to: 'san-director-02', plane: 'san-fc', protocol: 'Read SAN01' },
          { from: 'san-director-02', to: 'san-array-SAN02', plane: 'san-fc', protocol: 'Write SAN02 (B)' },
        ],
        isParallel: true,
        cameraFocus: { position: [14, -6.5, 22], target: [9.0, -9.2, 2.2] },
        durationSec: 3.1,
      },
      {
        id: 'rts-7',
        title: 'Pivot I/O & Multipath Active/Active trên SAN02',
        shortTitle: 'Pivot → SAN02 Dual Fabric',
        description: 'Sau khi copy đạt 100%, libvirt/Nova pivot I/O sang LUN đích trên SAN02 qua multipathd dual-fabric và gọi migrate_volume_completion.',
        detail: `libvirt blockjob --pivot -> Guest I/O active on SAN02 (CL1-A..CL8-A)
RPC migrate_volume_completion(new_volume_id, old_volume_id)`,
        protocol: 'FC Multipath',
        plane: 'san-fc',
        phase: 'data',
        actors: ['node-10.211.112.212', 'san-director-01', 'san-director-02', 'san-array-SAN02'],
        hops: [
          { from: 'node-10.211.112.212', to: 'san-director-01', plane: 'san-fc', protocol: 'Active Path A' },
          { from: 'node-10.211.112.212', to: 'san-director-02', plane: 'san-fc', protocol: 'Active Path B' },
          { from: 'san-director-01', to: 'san-array-SAN02', plane: 'san-fc', protocol: 'CL1/3/5/7-A' },
          { from: 'san-director-02', to: 'san-array-SAN02', plane: 'san-fc', protocol: 'CL2/4/6/8-A' },
        ],
        isParallel: true,
        cameraFocus: { position: [16.5, -3.5, 24], target: [10.0, -6.5, 2.0] },
        durationSec: 2.4,
      },
      {
        id: 'rts-8',
        title: 'Cập nhật Volume Type & DB Galera Sync',
        shortTitle: 'Cinder → Galera 3x',
        description: 'Giữ nguyên UUID volume, hoán đổi host=10.211.112.212@SAN02, volume_type_id và migration_status="success" trên 3 node Galera.',
        detail: `UPDATE volumes SET
  volume_type_id='HLC9406C12B.E590H.CLOUD.SAN02',
  host='10.211.112.212@HLC9406C12B.E590H.CLOUD.SAN02',
  migration_status='success'
Galera wsrep sync: .2 ==SYNC==> .5 & .10`,
        protocol: 'SQL / wsrep',
        plane: 'messaging-db',
        phase: 'sync',
        actors: ['control-10.211.112.4', 'cluster-10.211.112.2', 'cluster-10.211.112.5', 'cluster-10.211.112.10'],
        hops: [
          { from: 'control-10.211.112.4', to: 'cluster-10.211.112.2', plane: 'messaging-db', protocol: 'Swap Metadata' },
          { from: 'cluster-10.211.112.2', to: 'cluster-10.211.112.5', plane: 'messaging-db', protocol: 'wsrep :4567' },
          { from: 'cluster-10.211.112.2', to: 'cluster-10.211.112.10', plane: 'messaging-db', protocol: 'wsrep :4567' },
        ],
        isParallel: true,
        cameraFocus: { position: [0, 10.5, 22], target: [0, 7.6, 1.0] },
        durationSec: 2.2,
      },
      {
        id: 'rts-9',
        title: 'Unmap LUN, gỡ zone cũ & xóa LDEV trên SAN01',
        shortTitle: '112.173 → Cleanup SAN01',
        description: 'Sau khi DB commit, 10.211.112.173 gọi terminate_connection, gỡ zone Brocade cũ và xóa LDEV nguồn trên tủ Hitachi SAN01 (10.207.162.52).',
        detail: `DELETE https://10.207.162.52:23451/v1/objects/ldevs/{old-ldev}
Brocade SSH: zonedelete old zone (nếu không còn LUN khác) & cfgenable`,
        protocol: 'REST / SSH Cleanup',
        plane: 'san-mgmt',
        phase: 'cleanup',
        actors: ['node-10.211.112.173', 'san-director-01', 'san-array-SAN01'],
        hops: [
          { from: 'node-10.211.112.173', to: 'san-director-01', plane: 'san-mgmt', protocol: 'Remove Old Zone' },
          { from: 'node-10.211.112.173', to: 'san-array-SAN01', plane: 'san-mgmt', protocol: 'DELETE LDEV (SAN01)' },
        ],
        isParallel: true,
        cameraFocus: { position: [12, -3.0, 23], target: [6.4, -6.5, 2.2] },
        durationSec: 2.3,
      },
    ],
  },

  {
    id: 'boot-vm-ceph',
    title: 'Khởi tạo VM (Nova Boot từ Ceph)',
    tag: 'Boot VM',
    accentColor: '#10b981',
    summary:
      'Quy trình Nova + Placement + Glance + Neutron + Ceph.io: xác thực, lọc candidate, clone RBD Copy-on-Write, gắn OVS VIF và callback network-vif-plugged trước khi khởi động KVM.',
    vendorRefs: ['OpenStack Yoga Nova/Glance', 'Neutron OVS', 'Ceph.io RBD CoW'],
    steps: [
      {
        id: 'vm-1',
        title: 'Client gửi lệnh openstack server create',
        shortTitle: 'Client → VIP → HAProxy',
        description: 'Yêu cầu tạo VM đi qua External VIP 10.211.115.252 tới cụm HAProxy [cluster].',
        detail: `POST /v2.1/servers\nflavor: m1.large | image: ubuntu-22.04 | net: provider-vlan2021`,
        protocol: 'HTTPS :443',
        plane: 'external',
        phase: 'control',
        actors: ['client', 'vip-external', 'cluster-10.211.112.2'],
        hops: [
          { from: 'client', to: 'vip-external', plane: 'external', protocol: 'HTTPS :443' },
          { from: 'vip-external', to: 'cluster-10.211.112.2', plane: 'external', protocol: 'TLS' },
        ],
        durationSec: 2.0,
      },
      {
        id: 'vm-2',
        title: 'Keystone Auth, Nova-API & Galera Sync',
        shortTitle: 'Cluster → Control + DB',
        description: 'Keystone xác thực token; Nova-API tạo bản ghi instance trạng thái scheduling đồng bộ trên MariaDB Galera.',
        detail: `nova-api (10.211.112.1) -> INSERT instances (vm_state='building')\nGalera wsrep sync: .2 ==SYNC==> .5 & .10`,
        protocol: 'REST / wsrep',
        plane: 'messaging-db',
        phase: 'sync',
        actors: ['cluster-10.211.112.2', 'cluster-10.211.112.5', 'control-10.211.112.1'],
        hops: [
          { from: 'cluster-10.211.112.2', to: 'control-10.211.112.1', plane: 'management', protocol: 'Nova API :8774' },
          { from: 'cluster-10.211.112.2', to: 'cluster-10.211.112.5', plane: 'messaging-db', protocol: 'wsrep :4567' },
        ],
        isParallel: true,
        durationSec: 2.1,
      },
      {
        id: 'vm-3',
        title: 'Placement /allocation_candidates & Scheduler',
        shortTitle: 'Conductor → Scheduler',
        description: 'Nova-Scheduler hỏi Placement (10.211.112.7) tìm compute đủ VCPU/RAM/DISK và claim resource allocation trước khi giao việc.',
        detail: `GET /placement/allocation_candidates\nClaim allocation -> Selected Compute Ceph host`,
        protocol: 'HTTP Placement',
        plane: 'management',
        phase: 'control',
        actors: ['control-10.211.112.1', 'control-10.211.112.4', 'control-10.211.112.7'],
        hops: [
          { from: 'control-10.211.112.1', to: 'control-10.211.112.4', plane: 'management', protocol: 'Conductor' },
          { from: 'control-10.211.112.4', to: 'control-10.211.112.7', plane: 'management', protocol: 'Placement Claim' },
        ],
        durationSec: 2.0,
      },
      {
        id: 'vm-4',
        title: 'Glance xác minh Image RBD trên Ceph MON',
        shortTitle: 'Glance → Ceph MON',
        description: 'Vì glance_backend_ceph=yes, Glance trả RBD URI trực tiếp (rbd://...) để Compute clone CoW mà không phải tải qua HTTP.',
        detail: `glance-api (10.211.112.1) -> rbd://<fsid>/images/<img-id>/snap
Pools ảnh: images, images_hla, images_02 | VM disk pool: vms
Ceph MON quorum (ceph-mon v17 / ceph-mgr): 10.211.116.112-114`,
        protocol: 'RADOS / CephX',
        plane: 'ceph',
        phase: 'storage',
        actors: ['control-10.211.112.1', 'ceph-mon-10.211.116.112'],
        hops: [{ from: 'control-10.211.112.1', to: 'ceph-mon-10.211.116.112', plane: 'ceph', protocol: 'Glance RBD URI' }],
        cameraFocus: { position: [-11, 2.5, 25], target: [-5, 0, 0] },
        durationSec: 2.2,
      },
      {
        id: 'vm-5',
        title: 'Neutron tạo Port & DHCP trên Network Node',
        shortTitle: 'Control → Network Node',
        description: 'Neutron-Server cấp IP & MAC trên VLAN 2000:3000; DHCP agent trên [network] cập nhật lease host.',
        detail: `neutron-server -> POST /v2.0/ports\nneutron-dhcp-agent (10.211.112.3/8/11) updates dnsmasq lease`,
        protocol: 'AMQP / OVS',
        plane: 'management',
        phase: 'control',
        actors: ['control-10.211.112.1', 'vip-internal', 'network-10.211.112.3'],
        hops: [
          { from: 'control-10.211.112.1', to: 'vip-internal', plane: 'management', protocol: 'Neutron API' },
          { from: 'vip-internal', to: 'network-10.211.112.3', plane: 'management', protocol: 'Port Bind' },
        ],
        cameraFocus: { position: [-12, 9.5, 21], target: [-7, 7, 0] },
        durationSec: 2.1,
      },
      {
        id: 'vm-6',
        title: 'Ceph RBD CoW Clone & Sync 3x OSD',
        shortTitle: 'Compute → Primary → Sec OSD',
        description: 'Compute Ceph tạo clone copy-on-write tức thì từ snapshot Glance image; Primary OSD đồng bộ metadata MOSDPGSubOp sang Secondary/Tertiary OSD.',
        detail: `rbd clone images/<img-id>@snap vms/<instance-uuid>_disk\nPrimary OSD (.1) ==MOSDPGSubOp==> Secondary (.2) & (.3)`,
        protocol: 'RBD CoW + 3x Sync',
        plane: 'ceph',
        phase: 'sync',
        actors: ['group-HLC-YOGA02-CEPH03-VTCC', 'node-10.211.114.40', 'ceph-osd-10.211.116.1', 'ceph-osd-10.211.116.2'],
        hops: [
          { from: 'node-10.211.114.40', to: 'ceph-osd-10.211.116.1', plane: 'ceph', protocol: 'RBD Clone' },
          { from: 'ceph-osd-10.211.116.1', to: 'ceph-osd-10.211.116.2', plane: 'ceph', protocol: 'MOSDPGSubOp' },
        ],
        isParallel: true,
        cameraFocus: { position: [-14, -3.5, 22], target: [-9.5, -7, 0] },
        durationSec: 2.6,
      },
      {
        id: 'vm-7',
        title: 'Neutron callback network-vif-plugged & Boot KVM',
        shortTitle: 'Network → Compute (Running)',
        description: 'Sau khi OVS plug VIF hoàn tất, Neutron gửi external event network-vif-plugged về Nova; libvirt khởi chạy QEMU/KVM VM.',
        detail: `POST /v2.1/os-server-external-events (network-vif-plugged)\nvirsh create libvirt.xml -> VM ACTIVE & RUNNING`,
        protocol: 'OVS / KVM',
        plane: 'external',
        phase: 'data',
        actors: ['network-10.211.112.3', 'control-10.211.112.1', 'group-HLC-YOGA02-CEPH03-VTCC', 'node-10.211.114.40'],
        hops: [
          { from: 'network-10.211.112.3', to: 'control-10.211.112.1', plane: 'management', protocol: 'vif-plugged event' },
          { from: 'control-10.211.112.1', to: 'node-10.211.114.40', plane: 'external', protocol: 'Start VM' },
        ],
        isParallel: true,
        cameraFocus: { position: [-12, 4.2, 24], target: [-8.0, 2.0, 1.5] },
        durationSec: 2.3,
      },
      {
        id: 'vm-8',
        title: 'Commit ACTIVE & đồng bộ Galera',
        shortTitle: 'Conductor → Galera 3x',
        description: 'Nova-Conductor ghi vm_state=active, power_state=RUNNING đồng bộ trên cả 3 node MariaDB Galera.',
        detail: `UPDATE instances SET vm_state='active', task_state=NULL, power_state=1\nGalera wsrep sync: .2 ==SYNC==> .5 & .10`,
        protocol: 'SQL / wsrep',
        plane: 'messaging-db',
        phase: 'sync',
        actors: ['control-10.211.112.4', 'cluster-10.211.112.2', 'cluster-10.211.112.5'],
        hops: [
          { from: 'control-10.211.112.4', to: 'cluster-10.211.112.2', plane: 'messaging-db', protocol: 'status=ACTIVE' },
          { from: 'cluster-10.211.112.2', to: 'cluster-10.211.112.5', plane: 'messaging-db', protocol: 'wsrep ACK' },
        ],
        isParallel: true,
        durationSec: 2.0,
      },
    ],
  },

  {
    id: 'cinder-backup',
    title: 'Sao lưu Volume (Cinder Backup)',
    tag: 'Backup',
    accentColor: '#f97316',
    summary:
      'Node chuyên biệt 10.211.113.229 (enable_cinder_backup: yes) tạo RBD snapshot, đọc diff/chunk nén dữ liệu và đồng bộ replica trên Ceph trước khi commit trạng thái available.',
    vendorRefs: ['OpenStack Yoga Cinder-Backup', 'Ceph.io RBD Diff'],
    steps: [
      {
        id: 'bkp-1',
        title: 'Client kích hoạt Backup Volume',
        shortTitle: 'Client → VIP → HAProxy',
        description: 'Gửi lệnh POST backups tới External VIP 10.211.115.252 qua HAProxy.',
        detail: `POST /v3/{project}/backups\n{ "backup": { "volume_id": "...", "name": "daily-bkp", "incremental": true } }`,
        protocol: 'HTTPS :443',
        plane: 'external',
        phase: 'control',
        actors: ['client', 'vip-external', 'cluster-10.211.112.5'],
        hops: [
          { from: 'client', to: 'vip-external', plane: 'external', protocol: 'HTTPS :443' },
          { from: 'vip-external', to: 'cluster-10.211.112.5', plane: 'external', protocol: 'TLS' },
        ],
        durationSec: 1.9,
      },
      {
        id: 'bkp-2',
        title: 'Cinder-API ghi MariaDB Galera & phát RPC',
        shortTitle: 'Control → Galera 3x + MQ',
        description: 'Keystone xác thực; Cinder-API lưu backups.status="creating" đồng bộ trên Galera và đẩy queue cinder-backup.',
        detail: `MariaDB: INSERT INTO backups (status) VALUES ('creating')\nGalera wsrep sync: .5 ==SYNC==> .2 & .10`,
        protocol: 'wsrep / AMQP',
        plane: 'messaging-db',
        phase: 'sync',
        actors: ['cluster-10.211.112.5', 'control-10.211.112.4', 'cluster-10.211.112.2'],
        hops: [
          { from: 'cluster-10.211.112.5', to: 'control-10.211.112.4', plane: 'management', protocol: 'REST :8776' },
          { from: 'control-10.211.112.4', to: 'cluster-10.211.112.2', plane: 'messaging-db', protocol: 'wsrep :4567' },
        ],
        isParallel: true,
        durationSec: 2.0,
      },
      {
        id: 'bkp-3',
        title: 'Giao tác vụ tới Cinder-Backup 10.211.113.229',
        shortTitle: 'MQ → 113.229 (vtt-hdd-bak)',
        description: 'Node lai 10.211.113.229 (vừa chạy cinder-volume VTT vừa chạy cinder-backup) nhận lệnh create_backup từ RabbitMQ.',
        detail: `Host: 10.211.113.229 ([cinder-backup] + 4 backend VTT)
kolla/config/cinder/10.211.113.229/cinder-backup.conf:
  enabled_backends = vtt-hdd-bak | rbd_pool = backups
enable_cinder_backup: "yes"`,
        protocol: 'AMQP :5672',
        plane: 'messaging-db',
        phase: 'control',
        actors: ['cluster-10.211.112.5', 'node-10.211.113.229'],
        hops: [{ from: 'cluster-10.211.112.5', to: 'node-10.211.113.229', plane: 'messaging-db', protocol: 'RPC backup' }],
        cameraFocus: { position: [0, 3.8, 22], target: [0, 1.5, 3.0] },
        durationSec: 2.1,
      },
      {
        id: 'bkp-4',
        title: 'Lấy CRUSH Map & tạo RBD Snapshot',
        shortTitle: '113.229 → Ceph MON',
        description: '10.211.113.229 xác thực CephX với Ceph MON, tải CRUSH map và tạo temporary RBD snapshot hướng vào pool backups (vtt-hdd-bak).',
        detail: `rbd snap create volumes_hdd_01/volume-<id>@backup.<bkp-id>.snap
rbd export-diff -> pool: backups (backend: vtt-hdd-bak)`,
        protocol: 'CephX / Snap',
        plane: 'ceph',
        phase: 'storage',
        actors: ['node-10.211.113.229', 'ceph-mon-10.211.116.113'],
        hops: [{ from: 'node-10.211.113.229', to: 'ceph-mon-10.211.116.113', plane: 'ceph', protocol: 'Snap + Map' }],
        cameraFocus: { position: [-6, -2.5, 22], target: [-4.5, -5.5, 1.0] },
        durationSec: 2.3,
      },
      {
        id: 'bkp-5',
        title: 'Stream diff & đồng bộ Replica trên OSD',
        shortTitle: '113.229 ↔ Primary/Sec OSD',
        description: 'Đọc/nén các block thay đổi từ Ceph OSD và ghi vào pool backup; Primary OSD đồng bộ MOSDPGSubOp sang Secondary OSD.',
        detail: `Backup chunk stream -> Primary OSD (.1)\nPrimary (.1) ==MOSDPGSubOp==> Secondary (.2) & (.3) -> ACK`,
        protocol: 'RADOS / 3x Sync',
        plane: 'ceph',
        phase: 'sync',
        actors: ['node-10.211.113.229', 'ceph-osd-10.211.116.1', 'ceph-osd-10.211.116.2'],
        hops: [
          { from: 'node-10.211.113.229', to: 'ceph-osd-10.211.116.1', plane: 'ceph', protocol: 'Stream Chunks' },
          { from: 'ceph-osd-10.211.116.1', to: 'ceph-osd-10.211.116.2', plane: 'ceph', protocol: 'MOSDPGSubOp' },
        ],
        isParallel: true,
        cameraFocus: { position: [-8, -4.5, 22], target: [-6.0, -8.0, 0.5] },
        durationSec: 2.6,
      },
      {
        id: 'bkp-6',
        title: 'Commit backup available trên Galera',
        shortTitle: '113.229 → Galera Sync',
        description: 'Cập nhật backups.status="available" và dọn metadata snapshot trung gian.',
        detail: `UPDATE backups SET status='available', size=...\nGalera wsrep sync: .5 ==SYNC==> .2 & .10`,
        protocol: 'SQL / wsrep',
        plane: 'messaging-db',
        phase: 'sync',
        actors: ['node-10.211.113.229', 'cluster-10.211.112.5', 'cluster-10.211.112.2'],
        hops: [
          { from: 'node-10.211.113.229', to: 'cluster-10.211.112.5', plane: 'messaging-db', protocol: 'status=available' },
          { from: 'cluster-10.211.112.5', to: 'cluster-10.211.112.2', plane: 'messaging-db', protocol: 'wsrep ACK' },
        ],
        isParallel: true,
        durationSec: 2.0,
      },
    ],
  },

  {
    id: 'provider-network',
    title: 'Luồng mạng Provider Network (VLAN)',
    tag: 'Network',
    accentColor: '#a855f7',
    summary:
      'Gói tin VM đi qua Open vSwitch (br-int → br-ex → bond0 VLAN 2000:3000) tới cụm Network Node HA (VRRP sync giữa .3/.8/.11), xử lý L3/DHCP/Metadata và thoát ra ngoài qua bond0.2021.',
    vendorRefs: ['OpenStack Yoga Neutron', 'Open vSwitch', 'Keepalived VRRP'],
    steps: [
      {
        id: 'net-1',
        title: 'VM phát gói tin qua OVS bridge (bond0)',
        shortTitle: 'Compute → Network Node',
        description: 'Gói tin từ VM gắn VLAN tag trong dải 2000:3000 đi qua OVS br-int → br-ex → bond0 tới Network Node.',
        detail: `OVS br-int -> patch -> br-ex -> bond0\nvlan_ranges: "2000:3000"`,
        protocol: 'VLAN 2000:3000',
        plane: 'external',
        phase: 'data',
        actors: ['group-HLC-YOGA02-CEPH03-VTCC', 'node-10.211.114.40', 'network-10.211.112.3', 'network-10.211.112.8'],
        hops: [
          { from: 'group-HLC-YOGA02-CEPH03-VTCC', to: 'network-10.211.112.3', plane: 'external', protocol: 'VLAN Trunk' },
          { from: 'node-10.211.114.40', to: 'network-10.211.112.8', plane: 'external', protocol: 'VLAN Trunk' },
        ],
        isParallel: true,
        cameraFocus: { position: [-14, 7.5, 22], target: [-10, 3.2, 0] },
        durationSec: 2.3,
      },
      {
        id: 'net-2',
        title: 'L3 HA / VRRP Keepalived sync & DHCP',
        shortTitle: 'Network HA Sync (.3/.8/.11)',
        description: '3 Network Node 10.211.112.3/8/11 đồng bộ trạng thái VRRP/conntrack cho L3 Router HA, cấp IP DHCP và proxy Metadata về Nova.',
        detail: `keepalived VRRP sync: .3 <-> .8 <-> .11\nneutron-l3-agent + neutron-dhcp-agent + metadata-agent`,
        protocol: 'VRRP / Conntrack',
        plane: 'management',
        phase: 'sync',
        actors: ['network-10.211.112.3', 'network-10.211.112.8', 'network-10.211.112.11'],
        hops: [
          { from: 'network-10.211.112.3', to: 'network-10.211.112.8', plane: 'management', protocol: 'VRRP HA Sync' },
          { from: 'network-10.211.112.8', to: 'network-10.211.112.11', plane: 'management', protocol: 'VRRP HA Sync' },
        ],
        cameraFocus: { position: [-16, 8.5, 16], target: [-14.2, 6.8, -1.2] },
        durationSec: 2.1,
      },
      {
        id: 'net-3',
        title: 'Metadata proxy (nếu VM truy vấn 169.254.169.254)',
        shortTitle: 'Network → Nova Metadata',
        description: 'Metadata agent gắn header chữ ký HMAC và forward qua Internal VIP về nova-api-metadata trên Control.',
        detail: `GET http://169.254.169.254/openstack/latest/meta_data.json\n-> X-Metadata-Provider-Signature -> 10.13.3.252:8775`,
        protocol: 'HTTP :8775',
        plane: 'management',
        phase: 'control',
        actors: ['network-10.211.112.3', 'vip-internal', 'control-10.211.112.1'],
        hops: [
          { from: 'network-10.211.112.3', to: 'vip-internal', plane: 'management', protocol: 'Metadata Proxy' },
          { from: 'vip-internal', to: 'control-10.211.112.1', plane: 'management', protocol: 'Nova :8775' },
        ],
        durationSec: 2.1,
      },
      {
        id: 'net-4',
        title: 'Thoát ra External Network (bond0.2021)',
        shortTitle: 'Network → Ext Gateway',
        description: 'Lưu lượng egress qua interface bond0.2021 tới External Network / Client.',
        detail: `external_interface: bond0.2021\nSNAT / Floating IP -> External Client`,
        protocol: 'bond0.2021',
        plane: 'external',
        phase: 'data',
        actors: ['network-10.211.112.3', 'vip-external', 'client'],
        hops: [
          { from: 'network-10.211.112.3', to: 'vip-external', plane: 'external', protocol: 'bond0.2021' },
          { from: 'vip-external', to: 'client', plane: 'external', protocol: 'TCP/HTTPS' },
        ],
        cameraFocus: { position: [-8, 12.5, 22], target: [-4, 10.5, 1.5] },
        durationSec: 2.2,
      },
    ],
  },

  {
    id: 'monitoring-logging',
    title: 'Thu thập Metrics, ES/Kibana & ElastAlert',
    tag: 'Monitor',
    accentColor: '#94a3b8',
    summary:
      'Xác thực từ container runtime (docker ps): dù globals.yml ghi "no", cụm Monitoring 10.211.112.6/.9/.12 (hlc-yoga02-ctrl01..03) ĐANG CHẠY ĐẦY ĐỦ prometheus_server:v2.53.5, elasticsearch:7.14.2, kibana:7.14.2, elastalert & elastalert_praeco.',
    vendorRefs: ['Prometheus v2.53.5', 'Elasticsearch/Kibana 7.14.2', 'ElastAlert & Fluentd'],
    steps: [
      {
        id: 'mon-1',
        title: 'Prometheus Server v2.53.5 scrape exporters toàn cụm',
        shortTitle: 'All Tiers → Prometheus',
        description: 'prometheus_server:v2.53.5 trên 10.211.112.6/.9/.12 thu thập số liệu từ node, cAdvisor, libvirt, container-status, openstack, mysqld, haproxy, memcached, elasticsearch & blackbox exporters.',
        detail: `Active containers trên 10.211.112.6/.9/.12 (hlc-yoga02-ctrl01..03):
- prometheus_server:v2.53.5
- prometheus_elasticsearch_exporter + prometheus_blackbox_exporter
- Scrape: openstack_exporter (control), mysqld/haproxy_exporter (cluster), libvirt_exporter (compute), node/cadvisor/container_status_exporter (all)`,
        protocol: 'HTTP Scrape',
        plane: 'monitoring',
        phase: 'data',
        actors: [
          'control-10.211.112.7',
          'cluster-10.211.112.10',
          'node-10.211.112.173',
          'monitoring-10.211.112.6',
          'monitoring-10.211.112.9',
          'monitoring-10.211.112.12',
        ],
        hops: [
          { from: 'control-10.211.112.7', to: 'monitoring-10.211.112.6', plane: 'monitoring', protocol: 'OpenStack Exp' },
          { from: 'cluster-10.211.112.10', to: 'monitoring-10.211.112.9', plane: 'monitoring', protocol: 'Galera/HAProxy Exp' },
          { from: 'node-10.211.112.173', to: 'monitoring-10.211.112.12', plane: 'monitoring', protocol: 'libvirt-exp' },
        ],
        isParallel: true,
        cameraFocus: { position: [15, 9.5, 22], target: [8, 5.5, 0] },
        durationSec: 2.4,
      },
      {
        id: 'mon-2',
        title: 'Fluentd đẩy logs vào cụm Elasticsearch 7.14.2',
        shortTitle: 'Fluentd → ES 7.14 Cluster',
        description: 'Fluentd trên toàn cụm gửi logs đã parse vào cụm Elasticsearch:7.14.2 đang chạy active trên 10.211.112.6 ↔ .9 ↔ .12 (đồng bộ shard nội bộ).',
        detail: `fluentd -> elasticsearch:7.14.2 (10.211.112.6 / .9 / .12)
Shard replication: .6 <-> .9 <-> .12 (cluster nội bộ)
Lưu ý: runtime thực tế khác với globals.yml (enable_elasticsearch="no")!`,
        protocol: 'ES Shard Sync',
        plane: 'monitoring',
        phase: 'sync',
        actors: ['monitoring-10.211.112.6', 'monitoring-10.211.112.9', 'monitoring-10.211.112.12'],
        hops: [
          { from: 'monitoring-10.211.112.6', to: 'monitoring-10.211.112.9', plane: 'monitoring', protocol: 'ES Shard Sync' },
          { from: 'monitoring-10.211.112.9', to: 'monitoring-10.211.112.12', plane: 'monitoring', protocol: 'ES Shard Sync' },
        ],
        cameraFocus: { position: [16, 8.5, 16], target: [14.2, 6.8, -1.2] },
        durationSec: 2.3,
      },
      {
        id: 'mon-3',
        title: 'Kibana 7.14.2 & ElastAlert / Praeco qua VIP',
        shortTitle: 'Kibana/ElastAlert → VIP',
        description: 'Kibana:7.14.2, elastalert và elastalert_praeco truy vấn cụm Elasticsearch, gửi cảnh báo và expose dashboard qua VIP 10.211.115.252.',
        detail: `Active UI & Alerting containers (ctrl01..03):
- kibana:7.14.2 (query ES 7.14.2)
- elastalert + elastalert_praeco (rule evaluation & alerting)
External endpoint: VIP 10.211.115.252 (password đã được ẩn)`,
        protocol: 'HTTPS / X-Pack',
        plane: 'monitoring',
        phase: 'data',
        actors: ['monitoring-10.211.112.6', 'monitoring-10.211.112.9', 'vip-external'],
        hops: [
          { from: 'monitoring-10.211.112.6', to: 'vip-external', plane: 'monitoring', protocol: 'Kibana → VIP' },
          { from: 'monitoring-10.211.112.9', to: 'vip-external', plane: 'monitoring', protocol: 'ElastAlert → VIP' },
        ],
        isParallel: true,
        cameraFocus: { position: [10, 12.5, 22], target: [5, 9.5, 1] },
        durationSec: 2.4,
      },
    ],
  },
];

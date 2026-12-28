# Kolla-Ansible Input Schema & Sanitization Rules

## Expected Input Layout

The ingestion script supports both `<kolla>/localhost/...` (standard Kolla backup layout) and flat `<kolla>/...`:

```text
<kolla-input>/
└── localhost/
    ├── root/inventory/
    │   └── multinode*                   # Ansible INI inventory ([control], [cluster], [network], [compute:children], [storage], [cinder-backup])
    └── etc/kolla/
        ├── globals.yml                  # VIPs, VLAN ranges, enable_* feature flags, Ceph backend toggles
        └── config/
            ├── nova/
            │   └── nova-compute.conf    # images_rbd_pool, live_migration_*, cpu/ram allocation ratios
            └── cinder/
                ├── cinder-volume/
                │   └── ceph.conf        # fsid, mon_host, public network, cluster network
                └── <host-ip>/
                    ├── cinder.conf      # Per-host backend: RBDDriver (Ceph pools) or HBSDFCDriver (Hitachi SAN + Brocade directors)
                    └── cinder-backup.conf # Optional backup pool config (e.g. vtt-hdd-bak -> backups)
```

Optional Ceph inventory (`src/data/configs/inventory_ceph.txt`):
```ini
[cephosd]
10.211.116.1
...
[cephmon]
10.211.116.112
10.211.116.113
10.211.116.114
```

Optional runtime container truth (`<kolla-input>/Info.txt`):
```text
| neId: 10.211.112.6
root@hlc-yoga02-ctrl01:~# docker ps -a
CONTAINER ID   IMAGE   COMMAND   CREATED   STATUS   PORTS   NAMES
...
| neId: 10.211.116.112
root@hlc-yoga02-cephmon-01:~# ceph osd pool ls
images
volumes_hdd_01
...
```
Run `npx.cmd tsx scripts/sync-kolla-configs.ts --info-only` (or full sync when `Info.txt` exists) to extract a sanitized `src/data/configs/runtime-containers.json` with private registry prefixes stripped, real hostnames, running/unhealthy container statuses, and live Ceph pools. Delete raw `Info.txt` after extraction.

## Files Explicitly Forbidden (NEVER Read or Copy)
- `etc/kolla/passwords.yml`
- `**/*.keyring`
- `**/*.pem`, `**/*.key`, `**/*.crt`
- Any `.env` or credential vault files

## Automatic Redaction Rules (`scripts/sync-kolla-configs.ts`)
| Pattern | Redacted Output |
| :--- | :--- |
| `ansible_ssh_pass='...'` / `ansible_become_pass='...'` | `'***'` |
| `san_password = ...` / `fc_fabric_password = ...` | `***` |
| `fluentd_elasticsearch_password: ...` | `"***"` |
| `transport_url = rabbit://user:pass@host` | `rabbit://***:***@host` |
| Private Docker registry in `Info.txt` (`10.x.x.x:8890/repo:tag`) | `repo:tag` (prefix stripped) |

## Hybrid Multi-Role Node Detection
A host is automatically flagged as **`isHybrid: true`** (rendered as an atomic nucleus with **2 bold crossed orbital rings** using `UNIT_ORBIT_RING_HYBRID` and **dual opposing electrons** on ring A) when:
- Its IP belongs to `[storage]` (or has a directory under `etc/kolla/config/cinder/<ip>/cinder.conf`) **AND** belongs to a Compute HA zone under `[compute:children]`.
- If the host also appears in `[cinder-backup]` or has `cinder-backup.conf`, it gets an additional `Backup` badge and links to the backup RBD pool.

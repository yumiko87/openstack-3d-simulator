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

## Hybrid Multi-Role Node Detection
A host is automatically flagged as **`isHybrid: true`** (rendered with dual rotating orbital rings) when:
- Its IP belongs to `[storage]` (or has a directory under `etc/kolla/config/cinder/<ip>/cinder.conf`) **AND** belongs to a Compute HA zone under `[compute:children]`.
- If the host also appears in `[cinder-backup]` or has `cinder-backup.conf`, it gets an additional `Backup` badge and links to the backup RBD pool.

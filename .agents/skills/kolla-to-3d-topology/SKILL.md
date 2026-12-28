---
name: kolla-to-3d-topology
description: >-
  Use this skill whenever a user provides a Kolla-Ansible deployment backup,
  OpenStack inventory, globals.yml, Ceph inventory, or Cinder SAN/RBD configs
  and asks to build, update, or simulate an interactive 3D bubble topology and
  vendor-accurate operational flowchart app.
---

# Kolla-Ansible to 3D OpenStack Topology Skill

Build or update an interactive 3D bubble topology & vendor-verified flowchart simulator directly from real Kolla-Ansible configuration backups — safely, with zero leaked credentials and 60 FPS WebGL rendering.

## Security Rules (Non-Negotiable)

- **NEVER** read, print, commit, or bundle `passwords.yml`, `*.keyring`, `*.pem`, `*.key`, or `*.crt`.
- Always redact `ansible_ssh_pass`, `ansible_become_pass`, `san_password`, `fc_fabric_password`, `fluentd_elasticsearch_password`, and RabbitMQ `transport_url` credentials to `***`.
- Delete the raw `kolla/` directory (or ensure it is ignored by `.gitignore`) before committing or publishing.

## Step-by-Step Procedure

1. **Inspect the input Kolla directory**
   Verify the required files exist using [references/input-schema.md](./references/input-schema.md):
   - OpenStack inventory (`root/inventory/multinode*` or `inventory_openstack.txt`)
   - `etc/kolla/globals.yml`
   - Per-host Cinder configs (`etc/kolla/config/cinder/<host-ip>/cinder.conf`, optional `cinder-backup.conf`)
   - Non-secret `ceph.conf` and `nova-compute.conf`
   - Ceph host inventory (`inventory_ceph.txt` with `[cephmon]` and `[cephosd]`)

2. **Ingest, sanitize, and verify with one command**
   Run the helper script [scripts/ingest-kolla.ts](./scripts/ingest-kolla.ts) from the project root:
   ```bash
   npx tsx .agents/skills/kolla-to-3d-topology/scripts/ingest-kolla.ts --input <path-to-kolla>
   ```
   *(On Windows PowerShell use `npx.cmd`.)*
   This script:
   - Calls `scripts/sync-kolla-configs.ts --input <path>` to write sanitized outputs into `src/data/configs/`.
   - Audits all files under `src/data/configs/` for unredacted secret patterns.
   - Runs `scripts/verify-topology.ts` to assert exact node, HA cluster, Cinder, SAN array, flow, and camera frame integrity.

3. **Adapt topology, layout, and flows (if cluster differs)**
   Consult [references/architecture-and-flows.md](./references/architecture-and-flows.md) to:
   - Map every `[storage]` Cinder host IP to its parent Compute HA zone (`HLC-YOGA02-*` or equivalent).
   - Model Ceph clusters (`Controller → Cinder → Compute HA`, `Cinder → Ceph`, `Compute HA → Ceph`) and FC SAN clusters (`Controller → Cinder → Compute HA`, `Cinder → SAN Switches`, `Cinder → SAN Array REST`, `SAN Switches → SAN Array FC`, `Compute HA → SAN Switches FC`, `Compute HA → SAN Array HBA`).
   - Keep 3D performance at 60 FPS: use GPU canvas `<sprite>` labels (`src/scene/textures.ts`), batched `<lineSegments>` (`src/scene/ConnectionEdges.tsx`), `InstancedMesh` for worker bubbles, shared geometries (`src/scene/geometries.ts`), and `raycast={NOOP_RAYCAST}` on non-interactive decorations.
   - Verify flow step explanations against official **OpenStack**, **Ceph.io**, **Hitachi `HBSDFCDriver` REST API**, and **Brocade FOS Zone Manager** docs.

4. **Build & smoke-test**
   ```bash
   npm run verify
   npm run build
   ```
   Confirm exit code `0`, `0 unredacted passwords`, and valid HTTP `200 OK` on `vite preview --host 127.0.0.1 --port 4173`.

5. **Clean up raw input**
   Ensure no raw `kolla/` backup remains inside the git repo before committing or pushing.

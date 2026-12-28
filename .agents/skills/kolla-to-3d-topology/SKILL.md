---
name: kolla-to-3d-topology
description: >-
  Use this skill whenever a user provides a Kolla-Ansible deployment backup,
  OpenStack inventory, globals.yml, Ceph inventory, Cinder SAN/RBD configs, or
  runtime container dumps (Info.txt with docker ps -a / ceph osd pool ls) and
  asks to build, update, or simulate an interactive 3D atomic-orbital topology
  and vendor-accurate operational flowchart app.
---

# Kolla-Ansible to 3D OpenStack Topology Skill

Build or update an interactive 3D bubble topology & vendor-verified flowchart simulator directly from real Kolla-Ansible configuration backups — safely, with zero leaked credentials and 60 FPS WebGL rendering.

## Security Rules (Non-Negotiable)

- **NEVER** read, print, commit, or bundle `passwords.yml`, `*.keyring`, `*.pem`, `*.key`, or `*.crt`.
- Always redact `ansible_ssh_pass`, `ansible_become_pass`, `san_password`, `fc_fabric_password`, `fluentd_elasticsearch_password`, and RabbitMQ `transport_url` credentials to `***`.
- Strip internal private Docker registry prefixes (`host:port/repo:tag` → `repo:tag`) when parsing `Info.txt` into `runtime-containers.json`.
- Delete the raw `kolla/` directory and `kolla/Info.txt` (or ensure they are ignored by `.gitignore`) before committing or publishing.

## Step-by-Step Procedure

1. **Inspect the input Kolla directory**
   Verify the required files exist using [references/input-schema.md](./references/input-schema.md):
   - OpenStack inventory (`root/inventory/multinode*` or `inventory_openstack.txt`)
   - `etc/kolla/globals.yml`
   - Per-host Cinder configs (`etc/kolla/config/cinder/<host-ip>/cinder.conf`, optional `cinder-backup.conf`)
   - Non-secret `ceph.conf` and `nova-compute.conf`
   - Ceph host inventory (`inventory_ceph.txt` with `[cephmon]` and `[cephosd]`)
   - *(Optional)* Runtime container dump (`Info.txt` containing `neId: <ip>`, `docker ps -a`, and `ceph osd pool ls`)

2. **Ingest, sanitize, and verify with one command**
   Run the helper script [scripts/ingest-kolla.ts](./scripts/ingest-kolla.ts) from the project root:
   ```bash
   # Full Kolla backup + optional Info.txt
   npx tsx .agents/skills/kolla-to-3d-topology/scripts/ingest-kolla.ts --input <path-to-kolla>

   # Runtime-only refresh from Info.txt (optionally auto-delete raw Info.txt before verify)
   npx tsx .agents/skills/kolla-to-3d-topology/scripts/ingest-kolla.ts --info-only --input <path-to-kolla> --clean-info
   ```
   *(On Windows PowerShell use `npx.cmd`.)*
   This script:
   - Calls `scripts/sync-kolla-configs.ts` (with `--input <path>`, plus `--info-only` when specified) to write sanitized outputs into `src/data/configs/` (including `runtime-containers.json` when `Info.txt` is present).
   - Removes raw `Info.txt` from the input directory before verification when `--clean-info` is passed.
   - Audits all files under `src/data/configs/` for unredacted secret patterns and checks `runtime-containers.json` for leaked private registry `host:port/` prefixes.
   - Runs `scripts/verify-topology.ts` to assert exact node, HA cluster, Cinder, SAN array, runtime container truth, live Ceph pools, flow, and camera frame integrity.

3. **Adapt topology, layout, atomic visuals, and flows (if cluster differs)**
   Consult [references/architecture-and-flows.md](./references/architecture-and-flows.md) to:
   - Map every `[storage]` Cinder host IP to its parent Compute HA zone (`HLC-YOGA02-*` or equivalent).
   - Reconcile runtime container truth (`runtime-containers.json`) against stale `globals.yml` flags: promote actually-running Monitoring stacks (e.g., Elasticsearch 7.14, Kibana, Prometheus v2.53, ElastAlert), highlight host-unique services (e.g., `manila_share`/`manila_data` on specific network nodes), verify `multipathd` on SAN vs Ceph hybrid compute nodes, surface `(unhealthy)` container warnings (e.g., RabbitMQ), and populate live Ceph pools from `ceph osd pool ls`.
   - Model Ceph clusters (`Controller → Cinder → Compute HA`, `Cinder → Ceph`, `Compute HA → Ceph`) and FC SAN clusters (`Controller → Cinder → Compute HA`, `Cinder → SAN Switches`, `Cinder → SAN Array REST`, `SAN Switches → SAN Array FC`, `Compute HA → SAN Switches FC`, `Compute HA → SAN Array HBA`).
   - Keep 3D performance at 60 FPS with atomic-orbital aesthetics: batch ALL orbital rings & orbiting electrons across hero nodes, hybrid nodes, and collapsed clusters into **3 `<instancedMesh>` draw calls + 1 zero-allocation `useFrame` loop** (`src/scene/AtomicOrbitsInstanced.tsx`, shared geometries `UNIT_ORBIT_RING`, `UNIT_ORBIT_RING_HYBRID`, `UNIT_ELECTRON_SPHERE` in `src/scene/geometries.ts`), keep hover state strictly local (`hoveredRef` in `BubbleNode.tsx`/`ClusterBubble.tsx`, local `hoveredIdx` only for the single IP pill in `InstancedWorkerBubbles.tsx` with `meshLambertMaterial`), use GPU canvas `<sprite>` labels (`scale=1.5` + shared measurement canvas in `src/scene/textures.ts`), batched `<lineSegments>` (`SEGMENTS_PER_CURVE = 10` in `src/scene/ConnectionEdges.tsx`), `<points>` cluster swarms, 3 lightweight lights (no per-pixel `pointLight`), `dpr={[1, 1.25]}`, and `raycast={NOOP_RAYCAST}` on non-interactive decorations.
   - Follow UI/UX & MIT release standards: keep per-cluster collapse pills right above each expanded cluster node (`⊖ Thu gọn <label> (<count>)`) without a redundant global floating collapse button, stop flows cleanly at the final step (no auto-loop), and include a slim semantic `<footer>` (`Copyright © <year> <author> · MIT License`) plus HTML `<meta name="author">` / `<meta name="copyright">` tags for open-source MIT builds.
   - Verify flow step explanations against official **OpenStack**, **Ceph.io**, **Hitachi `HBSDFCDriver` REST API**, and **Brocade FOS Zone Manager** docs.

4. **Build & smoke-test**
   ```bash
   npm run verify
   npm run build
   ```
   Confirm exit code `0`, `0 unredacted passwords`, and valid HTTP `200 OK` on `vite preview --host 127.0.0.1 --port 4173`.

5. **Clean up raw input**
   Ensure no raw `kolla/` backup remains inside the git repo before committing or pushing.

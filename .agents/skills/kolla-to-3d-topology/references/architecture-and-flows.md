# 5-Layer Architecture, 3D Optimization & Vendor Flow Standards

## 1. Code Layering
1. **`src/parsers/`** — Pure TypeScript (Node + browser safe): `inventoryParser.ts`, `globalsParser.ts`, `cephParser.ts`, `cinderParser.ts`, `runtimeInfoParser.ts`, `topologyBuilder.ts`.
2. **`src/domain/`** — Data models (`types.ts`), 6-tier layout anchors (`layoutEngine.ts`), and vendor-verified flows (`flowDefinitions.ts`).
3. **`src/store/`** — Zustand stores: `useTopologyStore.ts` (`viewMode`, `clusterScope`, `expandedGroups`, `visiblePlanes`, `leftHudInsetPx`) and `useFlowStore.ts` (non-looping playback with `isCompleted` + mutable `flowAnimRef` outside React state).
4. **`src/scene/`** — Three.js / React Three Fiber layer optimized for 60 FPS across 600+ nodes.
5. **`src/components/`** — Command bar, interactive flowchart panel, node inspector, legend overlay, and left live HUD annotation card.

## 2. Exact Connection Topology Templates

### Ceph HA Cluster
- `Controller / Int VIP` → `Cinder Ceph` (`management`, `messaging-db`)
- `Cinder Ceph` → `Compute HA Ceph` (`management`)
- `Cinder Ceph` → `External Ceph MON/OSD` (`ceph`)
- `Compute HA Ceph` → `External Ceph MON/OSD` (`ceph`)

### Hitachi FC SAN HA Cluster
- `Controller / Int VIP` → `Cinder SAN <ip>` (`management`, `messaging-db`)
- `Cinder SAN <ip>` → `Compute HA SANxx` (`management`)
- `Cinder SAN <ip>` → `Brocade SAN Switches (.46 / .49)` (`san-mgmt`, SSH `:22` zoning & `nsallshow`)
- `Cinder SAN <ip>` → `Hitachi SAN Array <san_ip>` (`san-mgmt`, REST `:23451`)
- `Brocade SAN Switches` → `Hitachi SAN Array` (`san-fc`, FC `CL1-A..CL8-A`)
- `Compute HA SANxx` → `Brocade SAN Switches` (`san-fc`, FC Fabric A/B)
- `Compute HA SANxx` → `Hitachi SAN Array` (`san-hba`, HBA / Multipath direct data path)

## 3. 60 FPS WebGL Performance Rules
- **NO** `<Html>` overlays with CSS `backdrop-filter: blur()` for node/cluster/zone/protocol labels. Use cached offscreen `<canvas>` GPU `<sprite>` textures in `src/scene/textures.ts`.
- Batch all edges per `NetworkPlane` into `<lineSegments>` (`src/scene/ConnectionEdges.tsx`, `SEGMENTS_PER_CURVE = 10`) instead of individual Line2 meshes.
- Render collapsed cluster swarms as a single `<points>` per cluster instead of nested sphere meshes.
- Render expanded worker nodes (500+) via `<instancedMesh>` (`src/scene/InstancedWorkerBubbles.tsx`) using lightweight `meshLambertMaterial` (instead of PBR `meshStandardMaterial`).
- Reuse singleton geometries from `src/scene/geometries.ts` (`UNIT_SPHERE_OUTER`, `UNIT_SPHERE_CORE`, `UNIT_SPHERE_WORKER`, `UNIT_SPHERE_WORKER_CORE`, `UNIT_ORBIT_RING`, `UNIT_ORBIT_RING_HYBRID`, `UNIT_ELECTRON_SPHERE`) and attach `raycast={NOOP_RAYCAST}` to halos, cores, orbital rings, electrons, lines, and labels.
- **GPU-Instanced Atomic Nucleus + Orbiting Electrons (`AtomicOrbitsInstanced.tsx`, `BubbleNode.tsx`, `ClusterBubble.tsx`):**
  - Batch ALL orbital rings & orbiting electrons across hero nodes, hybrid nodes, and collapsed clusters into just **3 `<instancedMesh>` draw calls** (`normalRings`, `hybridRings`, `electrons`) driven by **1 single zero-allocation `useFrame` loop** (eliminating ~370 individual meshes/sprites and ~62 separate animation loops).
  - Hybrid nodes use bold `UNIT_ORBIT_RING_HYBRID`, `secondaryColor` on ring B, and **2 opposing electrons** on ring A.
  - Drive electron spin (opposite directions, speeding up when `isFlowActor`) and gentle orbital precession using hoisted scratch `Matrix4`/`Quaternion`/`Euler`/`Vector3`.
  - Keep hover state local (`hoveredRef` in `BubbleNode.tsx`/`ClusterBubble.tsx`, local `hoveredIdx` only for the single IP pill in `InstancedWorkerBubbles.tsx`) so pointer motion causes **zero** `SceneContent` re-renders.
  - Keep lighting lightweight (ambient + hemisphere + directional; no per-pixel `pointLight` loops), cap `<Canvas dpr={[1, 1.25]}>` with `powerPreference: 'high-performance'`, reuse a single measurement canvas context at `scale=1.5` in `src/scene/textures.ts`, and tighten halo overdraw scales (`2.7x`/`2.6x`).
- Dispose dynamically generated `THREE.BufferGeometry` objects on cleanup.

## 4. UI/UX, Release Standards & Dynamic Auto-Camera Centering
- **In-scene collapse only:** Render a compact `⊖ Thu gọn <shortLabel> (<count>)` button right above each expanded cluster node in `TopologyCanvas.tsx`; omit redundant global floating collapse buttons from the HUD.
- **Open-source web footer & metadata:** Include `<meta name="author">` and `<meta name="copyright">` in `index.html`, plus a slim non-overlapping semantic `<footer>` (`Copyright © <year> <author> · MIT License`) at the bottom of the outer flex layout in `src/App.tsx`.
- **Dynamic Auto-Camera:** `computeStepCameraFrame()` in `src/scene/positionResolver.ts` computes:
1. Bounding box (`THREE.Box3`) of every active node/group and curved hop midpoint in the current step.
2. Usable horizontal canvas width subtracting the measured left annotation card width (`leftHudInsetPx` via `ResizeObserver`).
3. Fit distance matching both full height (`vFov`) and usable width (`usableAspect`).
4. Horizontal world offset `worldOffsetX = (effectiveLeftInset / (2 * safeW)) * fullWorldWidthAtD` so the executing model sits dead-center in the open gap between the left annotation card and right Flowchart panel.

## 5. Official Vendor Flow References
- **Ceph.io RADOS Write I/O**: Client fetches CRUSH Map from Paxos MON quorum → hashes `Object → PG → Acting Set` → writes directly to **Primary OSD** → Primary replicates **`MOSDPGSubOp`** to Secondary/Tertiary OSDs → collects subop ACKs → sends Final ACK to client.
- **Hitachi `HBSDFCDriver` (`hbsd_rest_api.py`)**: `POST /v1/objects/sessions` → `POST /v1/objects/ldevs` → poll `GET /v1/objects/jobs/{jobId}` → `POST /v1/objects/host-groups` (`HBSD-<host>-<wwn>`) → `POST /v1/objects/host-wwns` → `POST /v1/objects/luns` → `DELETE /v1/objects/sessions`. Storage-assisted migration applies only within the **same array**; cross-array retype requires host-assisted (`use_multipath_for_image_xfer=True`) or Nova `swap_volume`.
- **Brocade FC Zone Manager**: `BrcdFCSanLookupService.get_device_mapping_from_network` (`nsallshow` WWPN discovery) → `BrcdFCZoneDriver.add_connection` (`zonecreate`, `cfgadd`, `cfgsave`, `cfgenable` via SSH `:22`).
- **OpenStack Yoga Nova**: `LiveMigrationTask` (`pre_live_migration`, `virDomainMigrateToURI3` pre-copy, GARP, `post_live_migration`), `reboot` (`SOFT` ACPI 120s timeout / `HARD` fallback).

## 6. Runtime Container Truth Reconciliation (`Info.txt` → `runtime-containers.json`)
When operators provide `Info.txt` (captured `neId: <ip>`, `docker ps -a`, and `ceph osd pool ls`):
1. **Parse & sanitize (`src/parsers/runtimeInfoParser.ts`):** Handle optional leading `| ` on `neId:`, extract real hostname, container `{ name, image, status, running, healthy, unhealthy }`, and live Ceph pools. Strip private Docker registry `host:port/` prefixes from image names before writing `src/data/configs/runtime-containers.json`.
2. **Override stale `globals.yml` toggles:** If `docker ps` confirms containers are actively running (e.g., `elasticsearch:7.14.2`, `kibana:7.14.2`, `prometheus_server:v2.53.5`, `elastalert`, `elastalert_praeco` on Monitoring nodes despite `enable_*: "no"` in `globals.yml`), set them `enabled: true` and update role badges, zone subtitles, and monitoring flows accordingly.
3. **Per-host role specialization:** Surface host-unique services (e.g., `manila_share` & `manila_data` only on `ctrl-network01`), confirm storage-stack differences (`multipathd` present on SAN compute `.173`, absent on Ceph compute `.40`), and preserve exact `(unhealthy)` container statuses (e.g., `rabbitmq (unhealthy)`) in specs/services/badges.
4. **Live Ceph pools:** Attach all live pools from `ceph osd pool ls` (e.g., 16 pools including `images`, `images_hla`, `images_02`, `vms`, `backups`, `volumes_hdd/ssd_*`, `.mgr`, `.rgw.root`, `default.rgw.*`) to Ceph MON node specs and flow traces.

# 5-Layer Architecture, 3D Optimization & Vendor Flow Standards

## 1. Code Layering
1. **`src/parsers/`** — Pure TypeScript (Node + browser safe): `inventoryParser.ts`, `globalsParser.ts`, `cephParser.ts`, `cinderParser.ts`, `topologyBuilder.ts`.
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
- Batch all edges per `NetworkPlane` into `<lineSegments>` (`src/scene/ConnectionEdges.tsx`) instead of individual Line2 meshes.
- Render collapsed cluster swarms as a single `<points>` per cluster instead of nested sphere meshes.
- Render expanded worker nodes (500+) via `<instancedMesh>` (`src/scene/InstancedWorkerBubbles.tsx`).
- Reuse singleton geometries from `src/scene/geometries.ts` and attach `raycast={NOOP_RAYCAST}` to halos, cores, rings, lines, and labels.
- Dispose dynamically generated `THREE.BufferGeometry` objects on cleanup.
- Cap canvas `dpr={[1, 1.5]}` and set `powerPreference: 'high-performance'`.

## 4. Dynamic Auto-Camera Centering Between Panels
`computeStepCameraFrame()` in `src/scene/positionResolver.ts` computes:
1. Bounding box (`THREE.Box3`) of every active node/group and curved hop midpoint in the current step.
2. Usable horizontal canvas width subtracting the measured left annotation card width (`leftHudInsetPx` via `ResizeObserver`).
3. Fit distance matching both full height (`vFov`) and usable width (`usableAspect`).
4. Horizontal world offset `worldOffsetX = (effectiveLeftInset / (2 * safeW)) * fullWorldWidthAtD` so the executing model sits dead-center in the open gap between the left annotation card and right Flowchart panel.

## 5. Official Vendor Flow References
- **Ceph.io RADOS Write I/O**: Client fetches CRUSH Map from Paxos MON quorum → hashes `Object → PG → Acting Set` → writes directly to **Primary OSD** → Primary replicates **`MOSDPGSubOp`** to Secondary/Tertiary OSDs → collects subop ACKs → sends Final ACK to client.
- **Hitachi `HBSDFCDriver` (`hbsd_rest_api.py`)**: `POST /v1/objects/sessions` → `POST /v1/objects/ldevs` → poll `GET /v1/objects/jobs/{jobId}` → `POST /v1/objects/host-groups` (`HBSD-<host>-<wwn>`) → `POST /v1/objects/host-wwns` → `POST /v1/objects/luns` → `DELETE /v1/objects/sessions`. Storage-assisted migration applies only within the **same array**; cross-array retype requires host-assisted (`use_multipath_for_image_xfer=True`) or Nova `swap_volume`.
- **Brocade FC Zone Manager**: `BrcdFCSanLookupService.get_device_mapping_from_network` (`nsallshow` WWPN discovery) → `BrcdFCZoneDriver.add_connection` (`zonecreate`, `cfgadd`, `cfgsave`, `cfgenable` via SSH `:22`).
- **OpenStack Yoga Nova**: `LiveMigrationTask` (`pre_live_migration`, `virDomainMigrateToURI3` pre-copy, GARP, `post_live_migration`), `reboot` (`SOFT` ACPI 120s timeout / `HARD` fallback).

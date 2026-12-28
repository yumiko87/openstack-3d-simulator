# OpenStack Yoga 3D Architecture Simulator

[![License: MIT](https://img.shields.io/badge/License-MIT-cyan.svg)](./LICENSE)
[![OpenStack](https://img.shields.io/badge/OpenStack-Yoga%20(Kolla--Ansible)-blue.svg)](https://docs.openstack.org/)
[![Ceph](https://img.shields.io/badge/Storage-External%20Ceph%20RBD-rose.svg)](https://docs.ceph.com/)
[![Hitachi](https://img.shields.io/badge/SAN-Hitachi%20VSP%20E590H-fuchsia.svg)](https://www.hitachivantara.com/)
[![Three.js](https://img.shields.io/badge/3D-Three.js%20%2F%20R3F-emerald.svg)](https://threejs.org/)
[![TypeScript](https://img.shields.io/badge/Language-TypeScript%205.6-3178c6.svg)](https://www.typescriptlang.org/)

Ứng dụng mô phỏng **kiến trúc 3D dạng bong bóng (Glass Bubble Topology)** kèm **Flowchart tương tác chuẩn tài liệu vendor** cho hệ thống **OpenStack Yoga triển khai bằng Kolla-Ansible**, tích hợp **External Ceph RBD**, **2 Brocade SAN Directors** và **12 tủ đĩa Hitachi VSP E590H FC SAN**.

---

## Demo mô phỏng 3D

<p align="center">
  <img src="./docs/demo.gif" alt="OpenStack Yoga 3D Architecture Simulator Demo" width="100%" />
</p>

<details>
  <summary>Xem ảnh tĩnh toàn cảnh độ phân giải cao (1280×720)</summary>
  <br />
  <img src="./docs/topology-overview.png" alt="Toàn cảnh kiến trúc 3D hạt nhân nguyên tử" width="100%" />
</details>

---

## Tính năng nổi bật

### Kiến trúc toàn cụm (~600 nodes)
- **Control & Hạ tầng lõi:** `3` Cluster (`HAProxy / MariaDB Galera / RabbitMQ`), `3` Controller (48 container), `3` Network (`OVS / VLAN 2000:3000`, `manila_share/data` riêng trên `.3`), `3` Monitoring (`Prometheus v2.53`, `ES 7.14`, `Kibana`, `ElastAlert`).
- **Compute & Cinder:** `15` Cụm Compute HA (`550` nodes) và `14` node **Cinder lai (Hybrid)** (`.229`, `.40`, `.173`, ...).
- **Storage Backend:** `3` Ceph MON (`.112–.114`, `ceph:v17`, 16 pool thực tế), `18` Ceph OSD (`.1–.18`), `2` Brocade SAN Directors (`.46`/`.49`) và `12` tủ Hitachi VSP E590H (`.52..74`).

### Đồ họa hạt nhân nguyên tử (60 FPS)
- **Mô hình trực quan:** Mỗi node hero/hybrid và bong bóng cụm hiển thị dạng **hạt nhân nguyên tử với 2 vòng quỹ đạo chéo và electron quay quanh** (node lai dùng vòng dày và 2 electron đối xứng).
- **Tối ưu WebGL:** Gom toàn bộ quỹ đạo & electron vào **3 draw call `<instancedMesh>`** (`AtomicOrbitsInstanced.tsx`), hover cục bộ không re-render, nhãn GPU Sprite (`scale=1.5`), `<lineSegments>` và `InstancedMesh` cho 550+ worker.
- **Auto-Camera thông minh:** Tự động căn giữa mô hình đang chạy vào khoảng trống giữa thẻ chú thích trái và bảng Flowchart phải.

### 10 kịch bản Flow chuẩn vendor (dừng ở bước cuối)
- **Ceph RBD:** *Tạo Volume*, *Khởi tạo VM (Nova Boot)*, *Cinder Backup (`.229`)*, *Retype nội bộ Ceph (HDD ↔ SSD)*.
- **Hitachi FC SAN + Brocade:** *Tạo LDEV & Gắn LUN (REST API + `nsallshow` + Auto-Zoning + `multipathd`)*, *Retype nội bộ SAN (`SAN01 → SAN02`)*.
- **Nova & Hệ thống:** *Live Migrate VM (cùng Host Aggregate)*, *Reboot VM (`SOFT` / `HARD`)*, *Provider Network VLAN `2000:3000`*, *Monitoring & Logging*.

### Tương tác & Bảo mật MIT
- **Lọc & tìm kiếm nhanh:** Chuyển 1-click giữa `Toàn cụm`, `Mẫu 2 cụm`, `3 Cụm Ceph`, `5 SAN VTT`, `7 SAN VTN`, hoặc cô lập từng cụm HA; tìm IP/service/tên SAN để bay camera tới node.
- **Bung/thu gọn tại chỗ:** Click bong bóng cụm để bung chi tiết; nút `⊖ Thu gọn` đặt ngay phía trên cụm đang mở.
- **An toàn mã nguồn mở:** Mask toàn bộ mật khẩu thành `***`, lược bỏ tiền tố Docker registry nội bộ, không chứa `kolla/`, `passwords.yml`, `*.keyring` hay `*.pem`.

---

## Sơ đồ kiến trúc tổng quan

```mermaid
flowchart TD
    Client["Client / Horizon / CLI"] --> ExtVIP["External VIP (.252, TLS bond0.2021)"]
    ExtVIP --> Cluster["Cluster x3 (HAProxy · MariaDB Galera wsrep · RabbitMQ)"]
    Cluster --> Control["Controller x3 (Keystone · Nova · Cinder-API · Glance · Placement)"]
    Cluster --> IntVIP["Internal VIP (.252, bond0.2601)"]
    Control --> Net["Network x3 (OVS · L3 HA VRRP · DHCP · VLAN 2000:3000)"]
    Control --> Mon["Monitoring x3 (Prometheus v2.53 · ES 7.14 · Kibana · ElastAlert)"]

    subgraph CEPH_SIDE["Miền Ceph (3 Cụm HA · 88 nodes)"]
        CinderCeph["Cinder Ceph: .229 (+Backup) & .40"]
        CompCeph["Compute HA: CEPH01-VTT · CEPH02-VTT · CEPH03-VTCC"]
        CephMon["External Ceph MON x3 (.112–.114)"]
        CephOsd["External Ceph OSD x18 (.1–.18)"]
        CinderCeph --> CompCeph
        CinderCeph --> CephMon
        CinderCeph --> CephOsd
        CompCeph --> CephOsd
        CephMon --> CephOsd
    end

    subgraph SAN_SIDE["Miền Hitachi FC SAN (12 Cụm HA · 462 nodes)"]
        CinderSan["12 Cinder SAN Nodes (vd: .173 cho SAN01)"]
        CompSan["12 Compute HA: SAN01-VTT..SAN05-VTT & SAN06-VTN..SAN12-VTN"]
        Brocade["Brocade SAN Switches (.46 & .49 · SSH :22 Zoning)"]
        Hitachi["12 Hitachi VSP E590H Arrays (.52..74 · REST :23451)"]
        CinderSan --> CompSan
        CinderSan -. "SSH :22 / nsallshow" .-> Brocade
        CinderSan -. "REST :23451" .-> Hitachi
        CompSan -->|"FC Fabric A/B"| Brocade
        Brocade -->|"CL1-A..CL8-A"| Hitachi
        CompSan -. "HBA / Multipath" .-> Hitachi
    end

    IntVIP --> CinderCeph
    IntVIP --> CinderSan
    Control -->|"Glance RBD"| CephMon
```

---

## Kiến trúc mã nguồn (5 lớp)

```text
openstack-3d-simulator/
├── .agents/skills/kolla-to-3d-topology/   # Bộ Agent Skill tái sử dụng cho mọi cụm Kolla
│   ├── SKILL.md
│   ├── scripts/ingest-kolla.ts            # Pipeline 1 lệnh: sync + secret audit + verify
│   └── references/                        # Input schema & chuẩn kiến trúc/vendor
├── scripts/
│   ├── sync-kolla-configs.ts              # Đọc & ẩn mật khẩu từ thư mục Kolla bất kỳ
│   └── verify-topology.ts                 # Kiểm tra 600 nodes, 15 HA, 10 flows, 75 camera frames & secrets
├── src/
│   ├── data/configs/                      # Bản cấu hình đã sanitize (0 secret)
│   ├── parsers/                           # Lớp 1: Pure TS parsers (inventory, globals, ceph, cinder, runtimeInfoParser, builder)
│   ├── domain/                            # Lớp 2: Types, 6-tier 3D layout & 10 flow definitions
│   ├── store/                             # Lớp 3: Zustand stores (topology & non-looping flow state)
│   ├── scene/                             # Lớp 4: Three.js/R3F (GPU sprites, lineSegments, InstancedMesh, CameraRig)
│   └── components/                        # Lớp 5: TopCommandBar, FlowChartPanel, NodeInspectorPanel, LegendOverlay
├── LICENSE                                # MIT License
└── CONTRIBUTING.md
```

---

## Cài đặt & Chạy ứng dụng

### Yêu cầu
- **Node.js** `>= 20` (đã kiểm thử với Node `v22.24.0`)
- Trình duyệt hỗ trợ WebGL (Chrome, Edge, Firefox)

### Chạy cục bộ

```bash
git clone https://github.com/yumiko87/openstack-3d-simulator.git
cd openstack-3d-simulator

# 1. Cài đặt dependencies
npm install

# 2. Kiểm tra toàn vẹn topology, camera framing & bảo mật secret
npm run verify

# 3. Chạy dev server
npm run dev
```

Mở trình duyệt tại `http://localhost:5173`.

### Build bản production

```bash
npm run build
npm run preview
```

> **Lưu ý cho Windows PowerShell:** Nếu gặp lỗi `PSSecurityException` khi chạy `npm` hoặc `npx`, hãy dùng `npm.cmd` và `npx.cmd`.

---

## Nạp dữ liệu từ cụm Kolla-Ansible của riêng bạn

Chuẩn bị thư mục backup Kolla-Ansible ở **bên ngoài** git repo (ví dụ `../my-kolla-backup/`), sau đó chạy:

```bash
# Nạp đầy đủ từ backup Kolla (tự động đọc kèm Info.txt nếu có)
npm run sync-kolla -- --input ../my-kolla-backup

# Hoặc chỉ cập nhật dữ liệu container thực tế từ Info.txt (docker ps -a & ceph osd pool ls)
npx tsx scripts/sync-kolla-configs.ts --info-only --input ../my-kolla-backup

npm run verify
```

Script [sync-kolla-configs.ts](./scripts/sync-kolla-configs.ts) sẽ tự động:
1. Bỏ qua hoàn toàn `passwords.yml`, `*.keyring`, `*.pem`, `*.key`.
2. Redact toàn bộ mật khẩu SSH/sudo/SAN/Brocade/Elasticsearch/RabbitMQ thành `***` và loại bỏ tiền tố Docker registry nội bộ (`host:port/`) trong `runtime-containers.json`.
3. Trích xuất cấu hình mạng, VIP, `ceph.conf`, `nova-compute.conf`, toàn bộ `cinder/<host-ip>/cinder.conf` và trạng thái container/16 Ceph pool thực tế (nếu có `Info.txt`) vào `src/data/configs/`.

---

## Cách sử dụng bộ Skill `kolla-to-3d-topology`

Project tích hợp sẵn **Agent Skill** tại [`.agents/skills/kolla-to-3d-topology/`](./.agents/skills/kolla-to-3d-topology/SKILL.md) tuân theo chuẩn Progressive Disclosure (Antigravity Customization System), giúp AI agent tự động xây dựng hoặc cập nhật mô hình 3D mỗi khi bạn cung cấp một bộ dữ liệu Kolla-Ansible mới.

### 1. Kích hoạt tự động trong workspace
Mở repo này trong Antigravity — skill nằm ở `.agents/skills/kolla-to-3d-topology/` sẽ được tự động nhận diện.

### 2. Hoặc cài đặt Global để dùng cho mọi dự án
```bash
# macOS / Linux
cp -r .agents/skills/kolla-to-3d-topology ~/.gemini/config/skills/

# Windows PowerShell
Copy-Item -Recurse .agents\skills\kolla-to-3d-topology $HOME\.gemini\config\skills\
```

### 3. Chạy trực tiếp script pipeline từ skill
```bash
# Full Kolla + optional Info.txt
npx tsx .agents/skills/kolla-to-3d-topology/scripts/ingest-kolla.ts --input ../my-kolla-backup

# Chỉ nạp lại Info.txt và tự xóa Info.txt thô sau khi trích xuất
npx tsx .agents/skills/kolla-to-3d-topology/scripts/ingest-kolla.ts --info-only --input ../my-kolla-backup --clean-info
```

### 4. Prompt mẫu dùng với AI Agent
> *"Sử dụng skill `kolla-to-3d-topology` để nạp bộ cấu hình Kolla tại `C:\path\to\kolla`, kiểm tra bảo mật ẩn toàn bộ mật khẩu, cập nhật lại sơ đồ 3D (đầy đủ cụm Compute HA, Cinder, Ceph/SAN) và verify/build sạch."*

---

## Bảo mật & Giấy phép

- Trước khi đưa mã nguồn lên cộng đồng, thư mục dữ liệu gốc `kolla/` đã được xóa khỏi project và chặn trong `.gitignore`.
- Mọi bản cấu hình trong `src/data/configs/` chỉ phục vụ mô phỏng cấu trúc và đã ẩn toàn bộ thông tin xác thực (`***`).
- Phát hành theo giấy phép **[MIT License](./LICENSE)** — Copyright © 2026 `yumiko87`.

---

<p align="center">
  Copyright &copy; 2026 <a href="https://github.com/yumiko87"><strong>yumiko87</strong></a> &middot; Released under the <a href="./LICENSE">MIT License</a>.
</p>

# Đóng góp (Contributing)

Cảm ơn bạn đã quan tâm đóng góp cho **OpenStack 3D Architecture Simulator** (MIT License)!

## Thiết lập môi trường phát triển

```bash
npm install
npm run verify
npm run build
npm run dev
```

*(Trên Windows PowerShell có ExecutionPolicy chặn `npm.ps1`, sử dụng `npm.cmd` và `npx.cmd`.)*

## Quy tắc bắt buộc trước khi gửi Pull Request

1. **Bảo mật tuyệt đối:**
   - **KHÔNG** commit thư mục `kolla/`, `passwords.yml`, `*.keyring`, `*.pem`, hoặc bất kỳ mật khẩu/token nào.
   - Mọi file cấu hình mẫu đặt trong `src/data/configs/` phải được ẩn mật khẩu thành `***` thông qua `npm run sync-kolla -- --input <path>`.
2. **Kiểm tra toàn vẹn & Build sạch:**
   - `npm run verify` phải in `FULL KOLLA TOPOLOGY VERIFICATION PASSED!` và `0 unredacted passwords`.
   - `npm run build` (`tsc --noEmit && vite build`) phải thoát với mã `0`.
3. **Hiệu năng 3D:**
   - Tránh thêm `<Html>` có `backdrop-filter: blur()` cho từng node trong scene 3D — hãy dùng GPU `<sprite>` cached từ `src/scene/textures.ts`, `InstancedMesh` cho worker nodes và `<lineSegments>` gộp theo `NetworkPlane`.
   - Dùng `raycast={NOOP_RAYCAST}` cho các đối tượng trang trí (halo, core, rings, lines, labels).

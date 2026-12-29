# 🚀 09. ĐẶC TẢ NÂNG CẤP TOÀN DIỆN PHIÊN BẢN V3.0 (COMBAT, AI, ENGINE, NETCODE & BẢO MẬT)
## Dự án: Project Xeno: Reloaded (Fullstack Online Edition v3.0)

> **Mục đích tài liệu**: Ghi nhận đầy đủ toàn bộ kiến trúc, thuật toán, thông số cân bằng, quy chuẩn bảo mật và các chế độ chơi mới được triển khai trong bản nâng cấp toàn diện **V3.0** (tích hợp trên Google Sheets Cloud Database đã tối ưu hóa).

---

## 🛡️ 1. BẢO MẬT CLOUD OAUTH 2.0 & TỐI ƯU GOOGLE SHEETS (`api/sync.js` & `Code.gs`)

### A. Vá triệt để lỗ hổng giả mạo `LOGIN_GOOGLE` (P0 Security Hardening)
* **Vercel Serverless Proxy** (`alien-shooter-fullstack/api/sync.js` & `frontend/api/sync.js` — đã đồng bộ 100%):
  1. Xóa sạch `bodyObj.google_user` và `bodyObj._proxy_secret` do client gửi lên ngay đầu request.
  2. Với `LOGIN_GOOGLE`, bắt buộc có `credential` (ID Token) và xác thực trực tiếp qua `https://oauth2.googleapis.com/tokeninfo`.
  3. Kiểm tra nghiêm ngặt `tokenInfo.aud === EXPECTED_GOOGLE_CLIENT_ID` và `String(tokenInfo.email_verified) === "true"`.
  4. Chỉ sau khi xác thực đạt chuẩn, proxy mới gắn `google_user` kèm chữ ký bí mật nội bộ `_proxy_secret` (`process.env.XENO_PROXY_SECRET`).
  5. Siết CORS theo whitelist domain hợp lệ (`project-xeno-online.vercel.app`, preview deploy hợp lệ, `localhost`) và giới hạn kích thước payload tối đa **64 KB**.

### B. Tối ưu Hiệu năng & Anti-Cheat trên Google Apps Script (`google-sheets-backend/Code.gs`)
* **Xác thực chữ ký Proxy**: `handleLoginGoogle` chỉ chấp nhận `data.google_user` khi `data._proxy_secret` khớp với `PropertiesService.getScriptProperties().getProperty("XENO_PROXY_SECRET")`; các truy cập trực tiếp bắt buộc xác thực `id_token` qua `UrlFetchApp` kèm kiểm tra `aud` & `email_verified`.
* **Tách Lock Đọc / Ghi (No-Lock Read)**: Gỡ bỏ `LockService.getScriptLock()` cho 4 API chỉ đọc (`GET_LEADERBOARD`, `GET_PUBLIC_CONFIG`, `GET_DONATE_CONFIG`, `GET_PROFILE`), loại bỏ nghẽn cổ chai toàn hệ thống khi nhiều người xem bảng xếp hạng.
* **Script Caching (`CacheService`)**:
  * `GET_LEADERBOARD`: cache 45 giây (`xeno_lb_top20_v1`), tự xóa cache ngay khi `RECORD_VICTORY_OR_SCORE` ghi kỷ lục mới.
  * `GET_PUBLIC_CONFIG`: cache 60 giây (`xeno_pub_cfg_v1`).
* **Server Anti-Cheat Sanity Bounds**:
  * `SAVE_PROGRESS`: kẹp trần cấp RPG (`1..6`), UAV (`0..3`), ID vũ khí (`0..6`), tiền tệ (`0..999,999`).
  * `RECORD_VICTORY_OR_SCORE`: kẹp `map_reached` (`1..10`), `kills` (`0..50,000`), và chỉ công nhận `totalVictories++` khi `map_reached >= 10` và `time_sec >= 120`.

---

## 🌐 2. MÁY CHỦ MULTIPLAYER V3.0 (`backend/server.js`)

* **Bảo vệ Hạ tầng**: `maxHttpBufferSize: 64KB`, Rate Limiter per-socket (tối đa 180 gói tick/giây, 30 thao tác phòng/phút), Stale Room GC tự dọn phòng treo mỗi 60 giây (timeout 20 phút).
* **Cửa sổ kết nối lại 25 giây (Reconnect Grace Window)**: Khi người chơi rớt mạng 4G/Wi-Fi trong trận, máy chủ phát `peer_connection_unstable` và giữ nguyên slot kèm `reconnectToken` trong **25 giây** (`reconnect_room`), ngăn rớt phòng oan.
* **Dual-Channel Transport (Chống Head-of-Line Blocking)**:
  * `sync_pos` / `SYNC_ENEMIES`: truyền qua `socket.volatile.to(room)` để luôn ưu tiên tọa độ mới nhất ở 60–90Hz.
  * `sync_tick`, `ENEMY_HIT`, `ENEMY_DIE`, `tactical_ping`, `bomb_event`, `revive_success`: truyền qua kênh tin cậy.
* **Hỗ trợ Mở rộng 2–4 Người chơi & Chế độ Mới**: Chuyển cấu trúc phòng sang `players: Map<socketId, PlayerSlot>` (hỗ trợ `maxPlayers: 2 | 4`), bổ sung chế độ `bomb_defusal` (Đấu Trường Bom Online), `endless`, `boss_rush` tương thích ngược 100% với luồng 2P hiện có.

---

## ⚡ 3. TỐI ƯU ENGINE & ĐỒ HỌA THẾ HỆ MỚI

1. **Flow Field Web Worker Offload (`initFlowFieldWorker`, `syncFlowGridToWorker`)**:
   * Đẩy thuật toán Dijkstra/BFS 11.700 ô trong `computeFlowField()` sang **Inline Blob Web Worker** bằng Transferable TypedArrays (`Int32Array`/`Float32Array`), loại bỏ CPU spike mỗi 14 frames trên main thread.
   * Tự động fallback chạy main-thread an toàn trên giao thức `file:///`.
2. **Triệt tiêu dựng trùng Spatial Hash Grid + Chèn $O(1)$**:
   * Loại bỏ lần gọi `buildEnemySpatialGrid()` dư thừa ở giữa `updateWorld()`.
   * Thêm `insertEnemyIntoSpatialGrid(i)` chèn trực tiếp quái/Boss mới sinh vào lưới trong $O(1)$.
3. **Laser Hyperion X-7 Grid DDA Ray Traversal**:
   * Thay thế vòng lặp duyệt tuyến tính 520 quái bằng bước ô lưới DDA có mảng dấu chống trùng zero-allocation `_laserCellStamp = new Uint16Array(ENEMY_GRID_TOTAL)`.
4. **Đổ bóng Đèn Pin Động 2D Raycasted Shadows (`castFlashlightVisibilityCone`)**:
   * Quét 36 tia có tinh chỉnh nhị phân 3 nhịp (sai số ~3px, dùng mảng phẳng `_flashPolyX`/`_flashPolyY` zero-allocation) để cắt đa giác ánh sáng đèn pin bởi tường và cửa trượt đóng.
   * Luôn kích hoạt trong `pvp_gungame` & `bomb_defusal`, và kích hoạt ở Campaign từ Graphics Tier Cao trở lên.

---

## ⚔️ 4. HỆ THỐNG CHIẾN ĐẤU V3.0 (`window.XENO_V3`)

### A. 4 Chủng Loài Quái Chiến Thuật Mới (`ENEMY_TYPES`)
| Mã Loại | Tên Hiển Thị | Xuất Hiện Từ | Chỉ Số Cơ Bản (HP / Spd / Dmg) | Cơ Chế Độc Bản |
| :--- | :--- | :---: | :---: | :--- |
| `swarmer` | **Volatile Swarmer** | Map 2 / Endless W2 | `44 / 3.18 / 16` | Cảm tử axit phát sáng; chết phát nổ 110px (65 dmg lan cả quái lân cận) và để lại vũng axit nhỏ. |
| `weaver` | **Aegis Weaver** | Map 4 / Endless W4 | `135 / 1.85 / 10` | Mỗi 3 giây tạo **Khiên Aegis (+45 HP)** cho tối đa 3 quái lân cận qua Spatial Grid. |
| `lurker` | **Phase Lurker** | Map 5 / Endless W5 | `105 / 2.95 / 17` | Bán tàng hình (`alpha 0.14`) trong bóng tối; hiện rõ khi lọt vào đèn pin, khi trạm có điện hoặc bật NVG `[N]`. |
| `goliath` | **Siege Goliath** | Map 7 / Endless W7 | `390 / 1.38 / 24` | Khiên giáp mặt trước 120° giảm **68%** sát thương đạn thường; yếu khi bọc hậu hoặc dùng Gauss/Laze/Lửa. |

### B. Combo Nguyên Tố, Combat Juice & Killstreak
* **Sốc Nhiệt (`triggerThermalShock`)**: Đạn Lửa trúng quái đang Chilled hoặc đạn Băng trúng quái đang Burn ➔ nổ lan 125px (95 dmg thường / 55 dmg Boss) + sóng xung kích cam + âm thanh nổ nguyên tố.
* **Xung Axit-Điện (`triggerElectroAcidChain`)**: Pháo Gauss / Laze trúng quái dính Hồ Axit (`nuclearSlowTimer > 0`) ➔ giật sét dây chuyền sang tối đa 3 quái trong bán kính 190px.
* **Killstreak Combo**: Chuỗi hạ gục trong 3.5 giây tăng từ `x2` ➔ `x5`, thưởng thêm `+12%..+30%` tiền tín dụng và tăng tốc độ bắn (`-5%..-10%` delay).
* **Combat Juice không làm rung camera**: Hit Marker chữ X quanh tâm ngắm (trắng/vàng chí mạng/đỏ hạ gục) kèm tiếng tick, tâm ngắm Diegetic 2 vòng cung (Đạn/Nhiệt Laze bên trái, Dash/Mana bên phải), độ giật mở rộng tâm ngắm `recoilKick`.

### C. Kỹ Năng Bắn Phụ Alt-Fire (`[V]` / `Left Shift`) cho 7 Loại Súng
| Slot | Vũ Khí | Kỹ Năng Alt-Fire `[V]` | Hồi Chiêu |
| :---: | :--- | :--- | :---: |
| **1** | Song Lục MK23 | Tứ Liên Xạ (4 viên tốc độ cao chuẩn xác) | `2.6s` |
| **2** | Shotgun M1014 | Đạn Slug Xuyên Giáp (xuyên 3 mục tiêu, 155 dmg) | `3.3s` |
| **3** | M134 Minigun | Quạt Đạn Áp Chế 11 tia diện rộng | `4.0s` |
| **4** | Phun Lửa M9A2 | Phóng Lựu Đạn Napalm tạo tường lửa 6 giây | `4.0s` |
| **5** | M4-Cryo Băng | Cầu Băng Nova đóng băng diện rộng 165px | `4.3s` |
| **6** | Pháo Gauss M82 | Siêu Xung Gauss xuyên 6 mục tiêu (290 dmg) | `4.8s` |
| **7** | Laze Hyperion X-7 | Xung EMP 360° đẩy lùi toàn bộ quái trong 230px | `4.5s` |

### D. 8 Chip Cấy Ghép Roguelite (`#perkSelectModal`), 3 Chế Độ Tháp Pháo (`[Y]`) & Biome Hazards
* **8 Chip Perk** (chọn 1 trong 3 sau mỗi 2 đợt quái, hỗ trợ phím `[1]/[2]/[3]`): *Nanite Hút Máu*, *Quang Học Chí Mạng (+18% Crit x1.75)*, *Ép Xung Nòng Súng (+18% Fire Rate)*, *Xác Nổ Dây Chuyền (24%)*, *Mìn Phản Lực Dash*, *Đạn Phủ Hàn Băng*, *Tái Tạo Giáp Nano (+2/2s)*, *Đầu Đạn Xuyên Giáp (+20% Dmg)*.
* **3 Chế độ Tháp Pháo (`[Y]`)**: `LIÊN THANH` (đạn kép chuẩn), `BĂNG CRYO` (làm chậm quái), `TRỤ HỖ TRỢ` (hồi +12 Giáp & +6% đạn mỗi 3 giây cho người chơi đứng trong 190px).
* **Tactical Ping (`[G]` / Chuột giữa)**: Thả điểm định vị 3D trên sàn đấu kèm âm thanh Stereo, đồng bộ thời gian thực qua `TACTICAL_PING` trong Co-Op.
* **Biome Hazards**: Vùng Bão Tuyết (Map 3), Miệng Phun Magma (Map 4), Hố Đen Hút Lực (Map 6), Khe Thời Gian (Map 9).

---

## 🎮 5. CÁC CHẾ ĐỘ CHƠI MỚI, ÂM THANH 3D, GAMEPAD & THỐNG KÊ

1. **Đấu Trường Bom (`bomb_defusal`) — Đã sửa toàn bộ lỗi & hỗ trợ Online**:
   * Đạn Bot dùng pool `spawnBullet()` chuẩn (triệt tiêu rò rỉ mảng `bullets`), cấp `radius: 16` và điều hướng Whiskers né tường qua cửa trượt.
   * Phân vai chuẩn: chỉ `attacker` được cài bom `[E]`, chỉ `defender` được gỡ bom `[E]`; thể thức **Best-of-5** tự động đổi phe sau hiệp 2; đồng bộ `BOMB_PLANTED` & `BOMB_DEFUSED` trong chế độ Online.
2. **Solo 1v1 PvP Practice Bot (`PVP_PRACTICE_BOT`)**:
   * Tích hợp trực tiếp AI Bot `[BOT] SHADOW HUNTER` cho chế độ tập luyện 1v1 (săn theo Sonar Ping, lướt né Q/E, xả đạn theo cấp Gun Game, hồi sinh sau 2.5s).
3. **Endless Horde Survival (`window.gameMode = "endless"`)**: Sóng quái vô tận, Trùm xuất hiện mỗi 5 đợt, chọn Chip Perk mỗi 2 đợt, lưu kỷ lục Wave cao nhất (`xeno_v3_records`).
4. **Boss Rush Arena (`window.gameMode = "boss_rush"`)**: Mở sẵn toàn bộ 7 vũ khí, đấu liên hoàn từ Trùm Map 1 tới Trùm Map 10 kèm đồng hồ tốc độ và hồi tiếp tế giữa các ải.
5. **Spatial Stereo Audio & Adaptive BGM**: `StereoPannerNode` định vị trái/phải + suy hao theo khoảng cách 1.350px; nhạc nền tự tăng tốc độ/âm lượng khi có Boss và hạ trầm khi máu < 25%.
6. **Gamepad API, Analytics & 10 Huy Chương**: Hỗ trợ tay cầm twin-stick (Left/Right Stick, RT/LT, A/X/Y/LB/RB/Start); hiển thị **Post-Match Analytics** (`#winAnalyticsStrip`, `#overAnalyticsStrip`) và **10 Huy Chương** (`#achievementsModal`).

---

## 📦 6. PWA OFFLINE V3.0, BUILD TAILWIND TĨNH & FIX DEPLOY

* **Service Worker v3.0 (`sw.js`)**: Áp dụng **Cache-First + Background Revalidate** cho `/assets/`, `/audio/`, `/map/` vào kho `project-xeno-media-v3`, giúp mở tức thì và chơi Campaign offline 100%.
* **Biên dịch Tailwind tĩnh (`build.cjs`)**: Tự động chạy `tailwindcss --minify` sinh `styles.min.css` thay thế runtime CDN khi build trên môi trường Node/Vercel.
* **Khắc phục `deploy_nhanh.bat`**: Bổ sung `chcp 65001` + `pushd` chống lỗi đường dẫn tiếng Việt (`thêm map`), kiểm tra `git` trước khi chạy (gợi ý mở thẳng `Tools\Git-2.56.0.4-64-bit.exe` nếu máy mới chưa cài), tự đảm bảo Git Author và chỉ báo thành công khi `git push origin main` thực sự thành công.
* **Kết quả đóng gói & kiểm định**: JS gốc `1897.3 KB` ➔ `game.min.js` `803.8 KB`; 4/4 file backend/SW/Cloud pass syntax check; Live Headless Edge Smoke Test trên `dist/index.html` pass 100% (`ERRORS=0`).

# ⚔️ 03. CƠ CHẾ GAMEPLAY, VŨ KHÍ, CÂN BẰNG & TIẾN TRÌNH
## Dự án: Project Xeno: Reloaded (Fullstack Online Edition)

> **Mục đích tài liệu**: Cung cấp toàn bộ thông số kỹ thuật của 7 loại vũ khí, cơ chế điều khiển (PC & Mobile), tương tác vật thể môi trường, quy tắc phân bổ Boss theo bản đồ, và hệ thống lưu trữ tiến trình gameplay (`carryOver`).

---

## 🔫 1. HỆ THỐNG 7 LOẠI VŨ KHÍ TÁC CHIẾN

Trò chơi trang bị 7 loại vũ khí với cơ chế hỏa lực và phong cách chiến thuật riêng biệt:

| Slot | Tên Vũ Khí | Tốc Bắn (`fireRate`) | Sát Thương Cơ Bản | Băng Đạn Tối Đa | Đặc Điểm Hỏa Lực & Cân Bằng Mới |
| :---: | :--- | :---: | :---: | :---: | :--- |
| **1** | **Song Lục Tác Chiến MK23** | `135ms` | $2 \times 22$ | $\infty$ Vô hạn | Bắn luân phiên 2 tay, sát thương tăng cường để dọn quái linh hoạt. |
| **2** | **Shotgun Chiến Thuật M1014** | `450ms` | $8 \times 23$ | 200 viên | Gom chùm đạn (độ tỏa 0.22), knockback 9.2, cực mạnh ở cự ly gần và trung. |
| **3** | **Minigun 6 Nòng M134** | `50ms` | 18 | 1,200 viên | Tốc xả 20 phát/giây, băng đạn tăng 1,200 viên sấy đạn uy lực 60s liên tục. |
| **4** | **Súng Phun Lửa M9A2** | `34ms` | $3 \times 4.8$ / tick | 1,100 viên | Mở khóa từ Map 4 ($1,950). Sát thương quái nhỏ được cân bằng chống quá bá; bình napalm 1,100. |
| **5** | **Súng Trường Băng M4-Cryo** | `170ms` | $3 \times 35$ | 360 viên | Làm chậm 60% quái thường (giảm nhẹ trên Boss), nạp đạn hạ còn $200. |
| **6** | **Đại Bác Cao Tần Gauss M82** | `310ms` | 165 | 160 viên | Đạn xuyên thấu nhiều mục tiêu trên một đường thẳng, sát thương cực lớn, nạp $280. |
| **7** | **Pháo Laze Tập Trung Hyperion X-7** | `50ms` | 42 / tick | 750 viên | Siêu vũ khí tích nhiệt, nâng max đạn 750 (xả tia 37.5 giây), giá nạp $350. |

---

## 🖱️ 2. CƠ CHẾ BẮN LIÊN TỤC KHI GIỮ CHUỘT (PC AUTOMATIC CONTINUOUS FIRE)

* **Vấn đề đã khắc phục triệt để**:
  * Trước đây, hàm cập nhật điều khiển cảm ứng `updateTouchOverlayVisibility()` chạy định kỳ mỗi 250ms tự động gán `mouse.down = false` khi ở môi trường PC, khiến các loại súng sấy liên tục bị ngắt quãng và súng nhấp chậm (Shotgun, Gauss) không thể bắn phát thứ hai nếu giữ chặt chuột trái.
* **Cơ chế hoạt động hiện tại**:
  * Tách biệt 100% giữa cờ chuột vật lý PC (`mouse.down`) và cờ cần ảo cảm ứng mobile (`window.touchAimActive`).
  * Chỉ giải phóng chuột khi đang ngắm bằng cần ảo cảm ứng (`touchAimActive === true`), **tuyệt đối không bao giờ ghi đè `mouse.down` của chuột vật lý PC**.
  * Bổ sung bộ bắt sự kiện chuột toàn cục `window.addEventListener("mousedown")` (Zero Click Latency) và tự động nhả chuột an toàn khi người chơi chuyển tab (`window.addEventListener("blur")`).

---

## 🛡️ 3. ĐƠN VỊ HỖ TRỢ CHIẾN ĐẤU & KỸ NĂNG

1. **Tháp Pháo Tự Động (`[T]`)**:
   * Triển khai tối đa **4 tháp pháo** trên sàn đấu.
   * Tự động quét và ngắm bắn mục tiêu trong phạm vi **520px**, xả đạn kép 5 phát/giây.
   * **Chuẩn hóa tỉ lệ Asset (`phao_tu_dong.png`)**: Sử dụng tỉ lệ hình học chuẩn hóa:
     $$\text{pivotXRatio} = 0.443, \quad \text{pivotYRatio} = 0.50, \quad \text{baseDiameterRatio} = 0.50$$
     nhân trực tiếp với kích thước thực tế của ảnh, đảm bảo tháp pháo hiển thị sắc nét và xoay quanh đúng tâm ở mọi độ phân giải.
2. **Drone UAV Hỗ Trợ Chiến Đấu**:
   * Bay theo quỹ đạo tròn quanh người chơi với hiệu ứng cánh quạt mờ.
   * Tự động phát hiện mục tiêu và bắn tia laze phụ trợ tiêu diệt quái vật.
3. **Lướt Phản Lực Jetpack Dash (`[SPACE]`)**:
   * Lướt nhanh theo hướng di chuyển WASD hoặc hướng trỏ chuột.
   * **Bất tử hoàn toàn trong 11 frame** lướt, vệt bóng ma mờ dần và ngọn lửa phụt dài sau lưng. Thời gian hồi chiêu: **2.75 giây**.

---

## ⚡ 4. VẬT THỂ MÔI TRƯỜNG & TƯƠNG TÁC CHIẾN TRƯỜNG

1. **Máy Phát Điện Trạm Không Gian (`[E]` 5 giây)**:
   * **Vòng tròn nạp màu xanh lá dưới chân (Circular Load Ring)**:
     * Khi đứng trong phạm vi **95px** và giữ phím `[E]`, một vòng tròn màu xanh lá (`#22c55e`) quét tròn **360° theo chiều kim đồng hồ quanh chân (`r = 34px`)**.
     * Có điểm sáng dẫn hướng (`#86efac` lõi trắng) trượt theo đầu vòng nạp, hiệu ứng hào quang sàn dịu mắt và hiển thị số phần trăm nạp điện tử (`xx%`).
     * Bảng thông báo trên đầu máy phát điện được tinh gọn (cao 26px, viền xanh hiển thị `ĐANG KHỞI ĐỘNG: xx%`).
2. **Máy Gia Tốc Hạt (`assets/may_gia_toc.png` — `560x167`)**:
   * Tự động nhận diện hướng nằm ngang (`sp.orient === "h"`) hoặc dọc (`sp.orient === "v"` / `sp.h > sp.w`) của vật thể trên bản đồ để xoay $90^\circ$ tương ứng.
   * Hiệu ứng hào quang viền phát sáng nhẹ (đã pre-bake VRAM) kết hợp **2 tia sét điện từ phân nhánh** và **3 hạt Photon chớp nháy** chạy dọc bên trong đường ống kính.
3. **Kén Ngủ Đông Thí Nghiệm (`ken_ngudong.png`, `ken_ngudong2.png` — `433x577`)**:
   * Chứa mẫu thí nghiệm quái vật đột biến, pre-bake sẵn hào quang phát quang sinh học dịu nhẹ.
4. **Thùng Nhiên Liệu Phát Nổ (Explosive Barrels)**:
   * Thùng TNT (nổ diện rộng sát thương cao), Thùng Axit (tạo vũng axit ăn mòn quái), Thùng Đông Lạnh (sóng băng đóng cứng quái), và Thùng Dầu (bắt lửa cháy dữ dội).
5. **Thùng Gỗ Tiếp Tế (Supply Crates)**:
   * Bắn vỡ để nhận ngẫu nhiên tiền tín dụng, máu, giáp hoặc các vật phẩm đặc biệt.

---

## 👑 5. CÂN BẰNG SỐ LƯỢNG BOSS THEO MAP & XÓA BOSS TỐC BIẾN

1. **Quy Tắc Phân Bổ Số Lượng Boss & Pacing Màn Chơi Cân Bằng Mới**:
   * Cân bằng nhịp độ tinh gọn, giảm tải wave lặp lại và dành riêng danh hiệu 4 Boss cho Trận Chung Kết Map 10:
     * **Map 1**: 5 Waves, 1 Boss (*OMEGA BEHEMOTH*)
     * **Map 2**: 6 Waves, 1 Boss (*VOID EMPEROR*)
     * **Map 3**: 7 Waves, 2 Boss (*CRYO LEVIATHAN x2*)
     * **Map 4**: 7 Waves, 2 Boss (*MAGMA ABOMINATION x2*) — Mở quyền mua Phun Lửa M9A2
     * **Map 5**: 8 Waves, 2 Boss (*SONG TRÙM HIVE EMPRESS x2*)
     * **Map 6**: 9 Waves, 3 Boss (*TAM TRÙM HƯ KHÔNG THẦN x3*)
     * **Map 7**: 10 Waves, 3 Boss (*TAM ĐẠI TITAN CƠ KHÍ x3*)
     * **Map 8**: 10 Waves, 3 Boss (*TAM ĐẠI THỦY QUÁI ĐÁY VỰC x3*)
     * **Map 9**: 11 Waves, 3 Boss (*TAM ĐẠI GIÁM NGỤC THỜI GIAN x3*)
     * **Map 10**: 12 Waves, 4 Boss (*TỨ ĐẠI THỦY TỔ XENOMORPH x4 — Đỉnh Cao Duy Nhất*)
2. **Xóa Sổ Vĩnh Viễn Cơ Chế Boss Tốc Biến (Anti-stuck Teleport Bug)**:
   * Đã loại bỏ hoàn toàn đoạn mã tự động dịch chuyển Boss sát cạnh người chơi khi cách xa > 1050px quá 4 giây (`boss.farTimer > 240`).
   * Boss giờ đây di chuyển tự nhiên theo thuật toán Flow Field và AI né vật cản, bảo toàn 100% tính công bằng cho chiến thuật thả diều (kiting) của người chơi.

---

## 📈 6. LOGIC TIẾN TRÌNH GAMEPLAY & BẢO LƯU THÔNG SỐ (`carryOver` & OFFLINE LOCAL STORAGE)

Hệ thống hỗ trợ lưu trữ kép linh hoạt (Offline-First Persistent Storage + Cloud Database):

1. **Hệ Thống Lưu Cục Bộ Vĩnh Viễn (Offline Local Storage `xeno_local_progress`)**:
   * Toàn bộ tiến trình game: **Bản đồ đã mở khóa (`maxUnlockedMap`)**, **Tiền tệ tích lũy (`credits`)**, **Cấp nâng cấp Máu/Tốc chạy/Sát thương/Drone**, và **Toàn bộ súng đã mua** được tự động lưu vĩnh viễn trên máy tính qua LocalStorage.
   * Người chơi có thể trải nghiệm mượt mà như một **game PC cài đặt độc lập (Native Offline Game)**, không bắt buộc đăng nhập, không lo mất tiến trình khi tắt web, đóng trình duyệt hay khởi động lại máy (dữ liệu chỉ mất khi chủ động chọn "Xóa Dữ Liệu Web" hoặc bấm "Đặt Lại Tiến Trình" trong Cài đặt).
   * Tự động sao lưu an toàn khi qua màn, mua súng, nâng cấp, tạm dừng trận (`ESC`), chuyển tab hoặc thoát game (`beforeunload`, `visibilitychange`).
2. **Tài Khoản Cloud Đã Đăng Nhập (`XenoAuth.user`)**:
   * Tự động đồng bộ song song tiến trình từ LocalStorage lên Google Sheets Cloud Database. Khi chuyển sang máy tính hoặc điện thoại khác, chỉ cần đăng nhập Google để nạp lại đầy đủ dữ liệu.
3. **Chơi Lại & Khởi Tạo Màn Mới (`!carryOver`)**:
   * Khi bắt đầu lại một bản đồ, hệ thống kiểm tra `hasLocalSave` hoặc `isUserLoggedIn`: Bảo vệ 100% số tiền, cấp độ nâng cấp và các súng đã mua, chỉ đặt lại máu/giáp của nhân vật về chỉ số khởi đầu màn chơi.
4. **Chiến Thắng & Chuyển Màn Tiếp Theo (`transitionToNextMap` với `carryOver === true`)**:
   * Giữ nguyên 100% toàn bộ số tiền đang tích lũy, các loại súng đã mua và cấp nâng cấp để mang sang chiến trường tiếp theo.

---

## 🏆 7. MODAL CHIẾN THẮNG & RADAR MINI MAP

1. **Modal Chiến Thắng (`#victoryModal` — `MISSION COMPLETED`)**:
   * Khi Boss cuối bị tiêu diệt, game **chờ đúng 950ms** để người chơi xem trọn vẹn vụ nổ tung hoành tráng của Boss và hiệu ứng rung chấn màn hình.
   * Sau 950ms, hiển thị banner lục giác xanh lá **`MISSION COMPLETED`**, dòng chữ **`PRESS ANY KEY TO CONTINUE`** và **vòng tròn SVG màu xanh lá đếm ngược `3, 2, 1`**.
   * Bấm phím bất kỳ (hoặc click chuột, hoặc chờ hết 3 giây) sẽ tự động mở màn hình nạp sang Map kế tiếp.
2. **Mini Map Định Hướng Tinh Gọn (`renderRadarMinimap`)**:
   * Vị trí của người chơi ("Bạn") được hiển thị bằng **hình tam giác mũi tên màu xanh lá viền trắng** xoay nhọn theo hướng di chuyển tương đối (`player.moveAngle`).
   * Đã lược bỏ toàn bộ các chấm xanh thừa thãi, chỉ vẽ đúng 5 đối tượng có trong chú thích: **Bạn**, **Quái/Boss**, **Á Trùm**, **⚡ Nhà Máy Điện**, **Cổng Dịch**.
3. **Điều Khiển Cảm Ứng Mobile Touch & Tùy Biến Bố Cục Phím PUBG Mobile Style**:
   * **Xóa bỏ các nút đè lên Mini Map**: Đã loại bỏ hoàn toàn nút `[🔄 ĐỔI SÚNG]` và `[🛒 KHO [B]]` ở góc trên bên phải (Kho vũ khí đã có sẵn trong 4 nút chức năng ngay dưới Mini Map).
   * **Nút Tháp Pháo [T] Đặt Gọn Cạnh Nút [E]**: Chuyển nút Tháp Pháo `[T]` xuống cụm phím hành động góc dưới bên phải, nằm ngay sát cạnh nút `[E] BẬT` với kích thước tròn chuẩn hóa, giải phóng 100% không gian cho Radar Mini Map.
   * **Đổi súng tức thì khi đang di chuyển**: Thanh vũ khí mép dưới màn hình (`#weaponDockContainer`) được nâng lên `z-index: 35` cao hơn lớp cảm ứng và tích hợp sự kiện `touchstart` (`e.stopPropagation()`). Người chơi có thể vừa dùng ngón cái trái di chuyển vừa dùng ngón tay khác chạm thẳng vào các ô súng ở mép dưới để đổi vũ khí tức thì mà không bị khựng bước chạy.
   * **Tùy biến vị trí phím cảm ứng (PUBG Mobile Style)**:
     * Trong Cài đặt Điều khiển (Tab 04), bổ sung nút **`🎮 CHỈNH VỊ TRÍ PHÍM (LAYOUT EDITOR)`**.
     * Cho phép chạm và kéo thả tự do 5 phím điều khiển (Cần Di chuyển, Cần Ngắm & Bắn, Nút Dash, Nút [E], Tháp pháo [T]) đến bất kỳ tọa độ nào trên màn hình theo thói quen tay cầm của từng người chơi.
     * Tự động lưu tọa độ tỉ lệ phần trăm màn hình vào `localStorage` (`xeno_touch_layout`), có nút `↺ MẶC ĐỊNH` để khôi phục nhanh.

---

## 📦 8. HỘP TIẾP TẾ ĐẠN DƯỢC & KINH TẾ CO-OP SHARED CREDIT

1. **Hộp Tiếp Tế Đạn Dược Trên Sàn Đấu (`ammo_pack`)**:
   * Tỉ lệ rơi 16% trong bảng rơi vật phẩm chiến trường `spawnItemDrop`.
   * Nhặt hộp đạn lập tức cấp **+35% đạn** cho vũ khí chính đang cầm và **+20% đạn** cho toàn bộ kho vũ khí dự trữ, duy trì luồng xả đạn arcade liên tục không cần mở shop.
2. **Cơ Chế Kinh Tế Co-Op Shared Credit & Revive**:
   * **Chia sẻ tiền diệt quái**: Người kết liễu phát bắn cuối hưởng **70%** tiền thưởng; đồng đội yểm trợ/khống chế nhận **50%** tiền trợ công. Cả 2 cùng phát triển sức mạnh song hành, xóa bỏ hoàn toàn tình trạng cướp tiền Last-Hit.
   * **Cứu đồng đội cấp cứu (Revive 3.5s)**: Rút ngắn thời gian cứu từ 5.0s xuống **3.5s**; khi hồi sinh thành công phát ra **sóng xung kích đẩy lùi quái** trong bán kính 160px kèm **Khiên Bất Tử 1.8 giây** bảo vệ người vừa đứng dậy.

---

## 🗺️ 9. NÂNG CẤP KIẾN TRÚC BẢN ĐỒ & CHIA PHÒNG ĐA DẠNG (MODULAR FACILITY & STARSHIP DECKS)

Nhằm loại bỏ sự rập khuôn của các phòng lớn trống trải, hệ thống bản đồ được chuyển đổi sang mô hình **Phòng chức năng chuyên biệt nhỏ và vừa** kết hợp hành lang chiến thuật:

1. **Map 1: Căn Cứ Ngầm Alpha (Nâng cấp lên 17 Phòng)**:
   * **Dải Bắc**: Phòng Lab Đột Biến Gen Alpha, Kho Mẫu Vật Sống, Kho Vũ Khí Bắc, Kho Tiếp Tế Đạn Dược, Trạm Máy Chủ Quantum, Đài Viễn Thông Vệ Tinh Alpha.
   * **Dải Giữa**: Sảnh Hội Ý Tác Chiến Tây, Doanh Trại Phòng Thủ, Trung Tâm Chỉ Huy Tối Cao (Hub trung tâm), Sảnh Kiểm Soát An Ninh Đông, Trạm Y Tế Cấp Cứu.
   * **Dải Nam**: Hầm Cách Ly Sinh Học Tây-Nam, Buồng Khử Trùng & Lọc Độc, Phòng Lõi Năng Lượng Nam, Trạm Làm Nguội & Điều Áp, Buồng Đông Lạnh Cryo, Hầm Kho Vật Liệu Nguy Hiểm.
   * **Cửa trượt tự động**: 26 cửa trượt chuẩn hóa rộng $260 - 300\text{px}$, kết nối đa hướng liên hoàn, triệt tiêu hoàn toàn góc cụt.
2. **Map 2: Tàu Không Gian Orion-IX (Nâng cấp lên 15 Khoang)**:
   * **Khu Hangar Tiêm Kích Phía Bắc**: 4 Khoang Tiêm Kích Hangar độc lập (Alpha-1, Alpha-2, Beta-1, Beta-2).
   * **Trục Hành Lang Giữa**: Đài Chỉ Huy Mũi Tàu, Phòng Điều Hướng & Hải Đồ, Đại Sảnh Trục Tàu Orion-IX, Trạm Kiểm Soát Động Cơ, Buồng Động Cơ Đẩy Ion.
   * **Khu Khoang Kỹ Thuật Phía Nam**: Khoang Ngủ Đông, Trạm Duy Trì Sự Sống & Oxy, Phòng Lõi Năng Lượng Warp, Máy Phát Trường Lực, Lò Phản Ứng Phụ Trợ, Kho Vũ Khí Ngư Lôi.
3. **Tối Ưu Kích Thước Boss (`radius: 40px`)**:
   * Thu gọn nhẹ bán kính hitbox Boss từ `46px` xuống `40px` (đường kính $80\text{px}$) giúp Boss di chuyển linh hoạt qua các cửa trượt và hành lang $260 - 280\text{px}$, không bao giờ bị nghẽn hay kẹt mép tường khi truy sát người chơi.
   * Đảm bảo an toàn tuyệt đối cho 5 Cổng Dịch Chuyển Teleporter và Máy Phát Điện Trạm.

---

## 🔥 10. HỆ THỐNG CHIẾN ĐẤU & CHẾ ĐỘ CHƠI MỞ RỘNG V3.0 (`window.XENO_V3`)

1. **4 Chủng loài Quái Chiến thuật Mới**: `Volatile Swarmer` (cảm tử nổ axit từ Map 2), `Aegis Weaver` (tạo khiên năng lượng cho đồng đội từ Map 4), `Phase Lurker` (tàng hình trong màn đêm, lộ rõ khi soi đèn pin/NVG từ Map 5), và `Siege Goliath` (khiên giáp mặt trước 120° giảm 68% sát thương đạn thường từ Map 7).
2. **Combo Nguyên Tố & Killstreak**:
   * **Sốc Nhiệt**: Kết hợp Lửa (`M9A2`) + Băng (`M4-Cryo`) tạo vụ nổ lan 125px (150% uy lực).
   * **Xung Axit-Điện**: Bắn Gauss/Laze vào quái đang dính Hồ Axit phóng sét chuỗi sang 3 mục tiêu lân cận.
   * **Killstreak (`x2..x5`)**: Thưởng thêm `+12%..+30%` tiền tín dụng và tăng tốc độ bắn khi hạ quái liên hoàn trong 3.5 giây.
3. **Kỹ Năng Bắn Phụ Alt-Fire (`[V]` / `Left Shift`)**, **8 Chip Cấy Ghép Roguelite** (chọn 1 trong 3 sau mỗi 2 đợt quái qua phím `[1]/[2]/[3]`), **3 Chế độ Tháp Pháo (`[Y]`)** (Liên thanh / Băng Cryo / Trụ Hỗ trợ hồi Giáp & Đạn), **Tactical Ping (`[G]` / Chuột giữa)** và **Biome Hazards** theo Map 3/4/6/9.
4. **Chế Độ Chơi Mới & Nâng Cấp**: **Endless Horde Survival** (vô hạn đợt, Trùm mỗi 5 đợt), **Boss Rush 10 Trùm**, **Đấu Trường Bom Best-of-5** (Bot né tường + Online), **Solo 1v1 PvP Practice Bot**, **Gamepad API**, **Post-Match Analytics** và **10 Huy Chương**. Xem đặc tả chi tiết tại [`09_NANG_CAP_TOAN_DIEN_V3_COMBAT_AI_NETCODE_BAO_MAT.md`](./09_NANG_CAP_TOAN_DIEN_V3_COMBAT_AI_NETCODE_BAO_MAT.md).

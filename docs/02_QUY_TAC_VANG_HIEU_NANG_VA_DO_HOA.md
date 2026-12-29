# ⚡ 02. QUY TẮC VÀNG VỀ HIỆU NĂNG, VRAM & BỘ NHỚ
## Dự án: Project Xeno: Reloaded (Fullstack Online Edition)

> **CẢNH BÁO SỐNG CÒN DÀNH CHO AI & NHÀ PHÁT TRIỂN**:  
> Trò chơi đạt mức khung hình **60 – 200 FPS** và duy trì ổn định ngay cả khi có hơn 400 quái vật cùng lúc là nhờ vào **7 quy tắc kiến trúc bất biến** dưới đây. Bất kỳ sự vi phạm nào đối với các quy tắc này đều có thể gây tràn VRAM, giật lag tụt FPS hoặc làm đen toàn bộ màn hình game.

---

## 💎 QUY TẮC 1: BẢO VỆ MẶT SÀN KÍNH TRONG SUỐT (`surfaceCanvas` `alpha: true`)

* **Khởi tạo bắt buộc**:
  ```javascript
  const surfaceCtx = surfaceCanvas.getContext("2d", { alpha: true });
  ```
* **Lý do kỹ thuật**:
  * Canvas mặt sàn có kích thước bản đồ $5200 \times 3600\text{ px}$.
  * Từ **Map 2 đến Map 10**, mặt sàn các căn phòng trạm không gian được thiết kế bằng kính bán trong suốt (`rgba(..., 0.42 - 0.55)`), các khoảng trống bên ngoài phòng được xóa trong suốt (`surfaceCtx.clearRect`) để người chơi nhìn xuyên thấu xuống cảnh nền Vũ trụ, Sao Hải Vương, Tinh vân, Băng giá và Dung nham phía dưới.
* **Cấm kỵ**:
  > [!CAUTION]
  > **Tuyệt đối KHÔNG gán `{ alpha: false }`** cho `surfaceCanvas` với suy nghĩ "tối ưu RAM". Nếu đặt `alpha: false`, toàn bộ các vùng không gian trong suốt sẽ bị trình duyệt tô đen đặc xì, phá hủy 100% vẻ đẹp đồ họa của các màn chơi từ Map 2 trở đi!

---

## 🚀 QUY TẮC 2: TRIỆT TIÊU 100% `ctx.shadowBlur` THỜI GIAN THỰC (GPU PRE-BAKING)

* **Nguyên nhân gây tụt FPS**:
  * Lệnh `ctx.shadowBlur` trong Canvas 2D bắt buộc CPU phải thực hiện phép tính làm mờ Gaussian (Gaussian Blur) trên từng pixel trong mỗi frame 60Hz. Khi có nhiều vật thể phát sáng (Kén ngủ đông, Máy gia tốc, Hào quang nhân vật, Quái vật), FPS sẽ lập tức rơi từ 60 xuống dưới 15 FPS.
* **Giải pháp chuẩn hóa**:
  * Mọi hiệu ứng phát sáng quanh vật thể đều được vẽ trước **duy nhất 1 lần** vào canvas phụ lúc tải trang qua các hàm:
    * `bakeCustomPlayerSkinToGpu()`
    * `bakeCustomCryoPodToGpu()`
    * `bakeCustomParticleAcceleratorToGpu()`
    * `bakeCustomEntityStripToGpu()`
  * Chuyển thẳng bitmap đã làm mờ lên VRAM thông qua hàm `promoteCanvasToGpuBitmap()` (`createImageBitmap`), sau đó giải phóng hoàn toàn canvas tạm (`c.width = 0; c.height = 0`).
  * Trong vòng lặp render `renderWorld()`, chỉ dùng lệnh vẽ ảnh siêu tốc:
    ```javascript
    ctx.drawImage(bakedGlowSprite, drawX, drawY, drawW, drawH);
    ```
    kết hợp với `ctx.globalAlpha` hoặc `ctx.globalCompositeOperation = "lighter"`.

---

## 🎨 QUY TẮC 3: TÁI SỬ DỤNG `CanvasGradient` (CHỐNG GC CHURN)

* **Nguyên nhân**:
  * Việc gọi `ctx.createRadialGradient` hoặc `ctx.createLinearGradient` mới trong vòng lặp 60Hz tạo ra hàng chục nghìn đối tượng rác mỗi giây, khiến bộ thu gom rác (Garbage Collector) của trình duyệt kích hoạt liên tục, gây ra các cú giật khựng (Micro-stuttering).
* **Giải pháp chuẩn hóa**:
  * Luôn sử dụng hai hàm cache dùng chung:
    ```javascript
    getCachedRadialGradient(ctx, key, x0, y0, r0, x1, y1, r1, colorStops);
    getCachedLinearGradient(ctx, key, x0, y0, x1, y1, colorStops);
    ```
  * Đối với các hiệu ứng có kích thước biến thiên như vệt lửa sàn (`firePatches`) hoặc hồ phóng xạ (`nuclearPools`), luôn **làm tròn bán kính theo bước 4px** (`Math.round(r / 4) * 4`) để tái sử dụng tối đa gradient trong bộ nhớ cache.

---

## 🗂️ QUY TẮC 4: LƯỚI KHÔNG GIAN PHÂN VÙNG VẬT CẢN TĨNH ($O(1)$ SPATIAL HASH GRID)

* **Vấn đề khi có 400+ quái vật**:
  * Nếu duyệt tuyến tính mảng 300+ chướng ngại vật (`WALLS`, bàn điều khiển, kén ngủ đông, máy gia tốc, rào chắn, bồn hóa chất, thùng tiếp tế) cho 400 quái vật mỗi frame, CPU phải thực hiện trên 120,000 phép tính va chạm hình học/frame.
* **Giải pháp Spatial Hash Grid**:
  * Bản đồ $5200 \times 3600$ được phân chia thành lưới $26 \times 18 = 468$ ô, kích thước mỗi ô là `OBS_GRID_CELL = 200px`.
  * Các hàm va chạm:
    * `resolveWallSliding(entity)` (Trượt mép tường)
    * `circleHitsStaticObstacle(x, y, pad)` (Va chạm hình tròn)
    * `pointHitsWall(x, y)` (Đạn bắn trúng tường)
    * `hasLineOfSight(x1, y1, x2, y2)` (Kiểm tra che chắn tầm nhìn)
  * Chỉ truy vấn các ô lưới nằm trực tiếp quanh đối tượng (1–4 ô), giảm số phép thử va chạm từ 300+ xuống trung bình 2–4 vật cản (**giảm 98.7% tải tính toán CPU**).
  * Giữ nguyên vẹn 100% công thức toán học tính lực đẩy trượt (`overlap`) và tiếp xúc điểm, bảo toàn cảm giác di chuyển mượt mà.

---

## 🧠 QUY TẮC 5: BỘ ĐỆM THÔNG THOÁNG AI & SCREEN LOD

1. **Bộ Đệm Thông Thoáng Raycast Xen Kẽ (AI Clearance Interleaved Cache)**:
   * Quá trình kiểm tra thông thoáng đường đi `hasPathClearance()` của quái vật được lưu cache 3 frame so le theo mã định danh `e.id % 3`.
   * Giảm 66% số lượng tia raycast kiểm tra địa hình mà quái vật vẫn luồn lách qua chướng ngại vật cực kỳ nhạy bén.
2. **Screen LOD Ngoài Màn Hình (`dist > 1100px`)**:
   * Quái vật nằm ngoài khung nhìn người chơi (> 1100px) được giãn cách nhịp tính toán góc lái phức tạp sang 3 frame/lần.
3. **Bảo Toàn Thuật Toán Tìm Đường Bầy Đàn (BFS Flow Field 11,700 Ô)**:
   * Bản đồ trường véc-tơ Gradient Flow Field với 11,700 ô vẫn được cập nhật độc lập, đảm bảo quái vật từ mọi ngóc ngách bản đồ luôn biết tìm đường ngắn nhất để bao vây người chơi.

---

## ⏱️ QUY TẮC 6: FRAME PACER & SELF-HEALING WATCHDOG (400MS)

* **Nguyên nhân gây treo màn hình (Freeze Bug)**:
  * Trước đây, khi người chơi mở/đóng Kho Vũ Khí `[B]`, Cài đặt `[ESC]` hoặc màn hình chuyển Map, hàm `resetFramePacer()` hủy timer nhưng không kích hoạt lại frame kế tiếp khiến vòng lặp game chết đứng.
* **Cơ chế Khắc phục Triệt để**:
  1. Trong `resetFramePacer()`: Luôn kiểm tra điều kiện an toàn:
     ```javascript
     if (!loopRafId && !loopTimeoutId) {
         scheduleNextFrame();
     }
     ```
  2. **Watchdog Tự Phục Hồi 400ms**:
     * Một timer chạy ngầm độc lập mỗi 400ms: nếu phát hiện `performance.now() - lastLoopHeartbeat > 350` mà không có requestAnimationFrame nào đang chờ, nó sẽ **ngay lập tức đánh thức lại vòng lặp game**.
  3. **Khắc phục Spike Giật Hình khi Resume Game**:
     * Trong hàm `resumeGame()`, luôn gọi `resetFramePacer()` trước khi mở cờ `isPaused = false` để làm mới `loopLastTime`, tránh việc vòng lặp dồn 5 tick vật lý liên tiếp trong frame đầu tiên.

---

## 🛡️ QUY TẮC 7: MÔ HÌNH LAI 3 TẦNG WEBGPU (LEVEL 2 GPU LIGHTING) → WEBGL → CANVAS 2D FAIL-SAFE

Để mang lại đồ họa điện ảnh & hiệu năng tối đa mà vẫn an toàn 100% trên mọi thiết bị:

```mermaid
flowchart TD
    START["Kiểm tra Giao thức & GPU (navigator.gpu / WebGL)"]
    START -->|Giao thức file:/// (Local Offline)| FILE_MODE["Tắt WebGPU & WebGL Canvas<br>Chạy Canvas 2D Thuần Túy 100%<br>Tránh lỗi CORS Tainted Canvas gây đen màn hình"]
    START -->|HTTP/HTTPS Secure Context| WEBGPU_TRY["Ưu tiên WebGPU Level 2 (D3D12 / Metal / Vulkan)<br>WGSL Shader hợp nhất Ánh sáng Màn đêm + 36-Ray Soft Shadows + 48 Nguồn sáng + Hậu kỳ<br>Bỏ qua 100% lightCanvas 2D!"]
    WEBGPU_TRY -->|Lỗi / Không hỗ trợ WebGPU| WEBGL_MODE["Tự động Fallback sang WebGL1 Shader GLSL ES 1.0<br>lightCanvas 2D + Neon Bloom, Chromatic Aberration, CRT, Vignette"]
    WEBGL_MODE -->|Lỗi Runtime / Mất Context GPU| AUTO_HIDE["Tự động ẩn GPU Canvas (display = none)<br>Lộ Canvas 2D bên dưới ngay lập tức (Zero Black Screen)"]
    WEBGPU_TRY -->|Khả dụng| RENDER_OK["Hiển thị WebGPU Level 2 + Lớp hudFxCanvas (Đạn sáng & Tâm ngắm sắc nét)"]
    WEBGL_MODE -->|Bình Thường| RENDER_OK_GL["Hiển thị WebGL1 Fallback 60 FPS"]
```

* **Tiêu Chuẩn Không Bao Giờ Đen Màn Hình (Zero-Black-Screen Standard)**:
  * `gameCanvas` 2D luôn ở trạng thái hiển thị 100% (`opacity: 1`, `display: block`).
  * `webglCanvas` và `webgpuCanvas` được tách riêng 2 phần tử DOM (do chuẩn HTML5 không cho gọi đồng thời `webgl` và `webgpu` trên cùng 1 canvas) để hỗ trợ chuyển nóng (hot-swap) và tự động dự phòng `WebGPU → WebGL1 → Canvas 2D` mượt mà.
  * Khi `WebGPU Level 2` hoạt động: toàn bộ lớp tối (`lightCanvas`), hào quang nhân vật/đồng đội, bóng đổ đèn pin 36 tia (`_flashRayDists`), tia Laze và 48 nguồn sáng môi trường được tính trực tiếp trong 1 pass WGSL duy nhất; riêng tâm ngắm (`drawCrosshair`) và đạn phát sáng trong bóng tối được vẽ siêu nhẹ lên `#hudFxCanvas` (`z-[1]`, xóa cục bộ dirty-rect `116×116px` khi trạm có điện).
  * Lắng nghe `device.lost`, `uncapturederror` và `shaderModule.getCompilationInfo()` trước khi bật; bất kỳ lỗi nào cũng tự động hạ cấp ngay về WebGL1 hoặc Canvas 2D mà không gián đoạn trận đấu.

---

## 🧹 DỌN DẸP TÀI NGUYÊN (CLEANUP PROTOCOL)

* **Web Audio API**:
  * Mọi `AudioBufferSourceNode` và `OscillatorNode` đều bắt buộc đăng ký sự kiện:
    ```javascript
    source.onended = () => {
        try { source.disconnect(); gain.disconnect(); } catch (e) {}
    };
    ```
  * Triệt tiêu hoàn toàn rò rỉ AudioNode trong Audio Graph của trình duyệt.
* **Mạng Co-Op**:
  * Khi người chơi trở về sảnh chờ hoặc chơi đơn (Solo), bắt buộc gọi `XENO_COOP.cleanup()` để ngắt toàn bộ timer ping, ngắt kết nối WebSocket/WebRTC và làm rỗng mảng `teammate.snapshotBuffer = []`.



---

## 🌌 QUY TẮC 8: CHẾ ĐỘ ĐỒ HỌA EPIC (NEXT-GEN SCI-FI) & KHỬ TRIỆT ĐỂ LỖI ẢO ẢNH NÒNG SÚNG / ĐẠN

Trò chơi cung cấp 3 cấp độ đồ họa độc lập có thể tùy biến tự do trong Cài đặt (`Tab 01`):
1. **2D CHUẨN (Tối đa FPS)**: Chạy hoàn toàn trên Canvas 2D gốc, tắt 100% WebGL canvas, duy trì 60-120 FPS trên mọi thiết bị cấu hình thấp.
2. **CAO (Shader cơ bản)**: Bật WebGL Post-Processing với Bloom Neon, Chromatic Aberration, Vignette và CRT Scanlines.
3. **EPIC (Next-Gen Sci-Fi)**: Nâng cấp trải nghiệm điện ảnh với 5 hiệu ứng đồ họa cao cấp:
   * **Volumetric God Rays & Bụi Không Gian**: Tia sáng hình nón quét theo hướng đèn pin nhân vật với hạt bụi photon chớp nháy lơ lửng.
   * **Glossy Screen-Space Floor Specular**: Phản xạ ánh sáng mặt sàn kim loại và kính. **Quy tắc an toàn chống bóng ma**: Sử dụng bộ lọc nhòe tán xạ 3 điểm (`Roughness Gloss Blur`) và ngưỡng bắt sáng cao `0.78` (chỉ bắt ánh sáng chớp lửa nổ, máy gia tốc, không in bóng sắc nét thân người và súng).
   * **Thermal Air Distortion (Sóng nhiệt không khí)**: Gợn sóng nhiệt vi mô trước đầu nòng súng (`player.angle + cos*36, sin*36`) và trên các vệt lửa sàn Napalm.
   * **Sci-Fi HDR Diffuse Halo**: Quầng sáng năng lượng mềm mại đa hướng. **Quy tắc triệt tiêu 100% ảo ảnh nhân bản**: Tuyệt đối không dùng offset bước nhảy lớn theo trục hoành (`texel.x * spread`), sử dụng Bilateral Smooth Blur 4 hướng đối xứng với ngưỡng cô lập độ sáng cao `0.82`, xóa sạch hoàn toàn hiện tượng tạo bản sao nòng súng và tia đạn song song.
   * **Cinematic Film Grain**: Hạt nhiễu điện ảnh tinh tế kết hợp thanh trượt cường độ 50% - 150% và 3 nút gạt tính năng con, tự động lưu vào `localStorage`.

---

## 📳 QUY TẮC 9: TRIỆT TIÊU HOÀN TOÀN TÍNH NĂNG RUNG MÀN HÌNH (GỠ BỎ SCREEN SHAKE CHO TỐI ĐA HIỆU NĂNG)

* **Vấn đề cũ**:
  * Hàm tính `shakeX` và `shakeY` dùng `(Math.random() - 0.5) * screenShake * sm` sinh ra các số thực có phần thập phân liên tục.
  * Tọa độ camera lẻ buộc GPU phải thực hiện phép tính nội suy song tuyến (Bilinear Texture Filtering) trên toàn bộ tấm sàn khổng lồ `surfaceCanvas` ($2600 \times 1800\text{ px}$) ở mỗi khung hình 60Hz.
  * Lệnh `ctx.translate(-camX, -camY)` dịch chuyển hơn 400 quái vật, decal máu, đạn, vệt lửa theo tọa độ lẻ thập phân, khiến trình duyệt phải rasterize sub-pixel liên tục gây tụt FPS và micro-stuttering, đồng thời gây mỏi mắt người chơi khi combat dồn dập.
* **Quy chuẩn mới**:
  1. **Gỡ bỏ hoàn toàn Screen Shake trong Canvas Loop**: Trong `renderWorld()`, camera luôn tịnh tiến trơn tru và trực tiếp theo `camera.x` và `camera.y`. Loại bỏ hoàn toàn các phép toán `shakeX` / `shakeY` và `Math.random()`.
  2. **Tối ưu hóa GPU Direct Blit**: GPU luôn vẽ tấm nền `surfaceCanvas` và các lớp sprite mà không phải chịu bất kỳ đợt tái tạo sub-pixel nào do hiệu ứng rung gây ra, mang lại trải nghiệm mượt mà 100% không còn giật lag.
  3. **Tinh giản Modal Cài Đặt Hệ Thống**: Gỡ bỏ thanh trượt rung màn hình và tab Hình nền/Avatar sảnh chờ. Đẩy dồn các tab còn lại lên đầu để giao diện gọn gàng, khoa học (`01 ĐỒ HỌA & FPS`, `02 ÂM THANH`, `03 ĐIỀU KHIỂN`, `04 HỖ TRỢ`).

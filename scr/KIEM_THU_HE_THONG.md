# BÁO CÁO KỊCH BẢN KIỂM THỬ VÀ RÀ SOÁT LỖI HỆ THỐNG (SYSTEM TESTING REPORT)

**Đề tài Đồ án cơ sở ngành:** Xây dựng website quản lý cho thuê thiết bị máy ảnh và phụ kiện nhiếp ảnh (**LensPro Rental**)  
**Sinh viên thực hiện:** Phạm Phan Phong Phú — **MSSV:** 110124148 — **Lớp:** DA24TTA  
**Giảng viên hướng dẫn:** ThS. Dương Ngọc Vân Khanh  
**Môi trường kiểm thử:** Node.js + Express + EJS + SQLite/MySQL (`http://localhost:3000`)  
**Tổng số kịch bản kiểm thử:** **12 Kịch bản (36 Test Cases)** — **Kết quả:** **36/36 ĐẠT (`PASS` - 100%)**

---

## PHẦN 1: CÁC LỖI PHÁT HIỆN VÀ ĐÃ KHẮC PHỤC TRONG QUÁ TRÌNH KIỂM THỬ

Qua quá trình chạy kiểm thử tự động kết hợp kiểm tra giao diện & luồng trạng thái nghiệp vụ, hệ thống đã phát hiện và xử lý triệt để **09 vấn đề** (gồm 03 lỗi giao diện hiển thị và 06 lỗi ràng buộc trạng thái nghiệp vụ):

| Mã lỗi | Phân loại | Vị trí file | Mô tả lỗi phát hiện | Giải pháp đã khắc phục | Trạng thái |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **BUG-01** | Giao diện (UI) | `views/client/detail.ejs`, `views/partials/client-header.ejs`, `views/client/cart.ejs`, `public/css/style.css` | Ảnh thiết bị thật (`.PNG`/`.JPG`) có tỷ lệ khung hình khác nhau bị thuộc tính `object-fit: cover` cắt mất phần thân/ống kính thiết bị. | Chuyển sang `object-fit: contain` kết hợp khung cố định và padding nền sáng giúp hiển thị trọn vẹn 100% thiết bị. | **Đã sửa** |
| **BUG-02** | Giao diện (UI) | 10 file trong `views/client/*.ejs` và `views/admin/*.ejs` | Các nhãn hiển thị còn sót ghi chú tên cột kỹ thuật trong ngoặc như `(`start_at`)`, `(`end_at`)`, `(`asset_code`)`. | Rà soát và xóa toàn bộ các chuỗi ghi chú tên biến/cột kỹ thuật trên giao diện người dùng và quản trị. | **Đã sửa** |
| **BUG-03** | Giao diện (UI/CSS) | `views/partials/client-header.ejs`, `views/partials/admin-header.ejs` | Khối khung bên phải có class `.sticky-lg-top` của Bootstrap (`z-index: 1020`) đè lên thanh điều hướng `.lp-navbar` khi cuộn trang. | Đặt `.lp-navbar { z-index: 1050 !important; }` và giới hạn `main .sticky-lg-top { z-index: 10 !important; }`. | **Đã sửa** |
| **BUG-04** | Nghiệp vụ (Backend) | `controllers/adminController.js` (`createBooking`) | Khi lập phiếu thuê trực tiếp tại quầy (`POST /admin/bookings/create`), hệ thống chưa chặn trường hợp nhân viên chọn *Thời điểm hẹn trả $\le$ Thời điểm nhận máy*. | Bổ sung kiểm tra `new Date(end_at) <= new Date(start_at)` và trả thông báo lỗi trước khi ghi CSDL. | **Đã sửa** |
| **BUG-05** | Nghiệp vụ (State) | `controllers/adminController.js` (`approveBooking`) | Endpoint `POST /admin/bookings/:id/approve` chưa kiểm tra trạng thái hiện tại của phiếu, dẫn tới nguy cơ duyệt lại phiếu đã hoàn tất hoặc đã hủy. | Chỉ cho phép duyệt khi `booking.status === 'PENDING'`. | **Đã sửa** |
| **BUG-06** | Nghiệp vụ (State) | `controllers/adminController.js` (`handoverBooking`) | Endpoint `POST /admin/bookings/:id/handover` chưa chặn xuất kho lặp lại nếu phiếu đang ở trạng thái `IN_PROGRESS`, `RETURNED`, `COMPLETED`, hoặc `CANCELLED`. | Chỉ cho phép bàn giao thiết bị khi `booking.status` thuộc `['PENDING', 'CONFIRMED']`. | **Đã sửa** |
| **BUG-07** | Nghiệp vụ (State) | `controllers/adminController.js` (`returnBooking`) | Endpoint `POST /admin/bookings/:id/return` chưa kiểm tra phiếu có đang ở trạng thái đang thuê (`IN_PROGRESS`) hay không. | Chỉ cho phép nhận trả máy khi `booking.status === 'IN_PROGRESS'`. | **Đã sửa** |
| **BUG-08** | Nghiệp vụ (State) | `controllers/adminController.js` (`settleBooking`) | Endpoint `POST /admin/bookings/:id/settle` chưa chặn quyết toán đối với đơn chưa trả máy hoặc đã hoàn tất trước đó. | Chỉ cho phép quyết toán hoàn cọc khi `booking.status === 'RETURNED'`. | **Đã sửa** |
| **BUG-09** | Nghiệp vụ (State) | `controllers/adminController.js` (`cancelBooking`) | Endpoint `POST /admin/bookings/:id/cancel` cho phép hủy cả những phiếu đã bàn giao thiết bị (`IN_PROGRESS`) hoặc đã đóng (`COMPLETED`). | Chặn tuyệt đối thao tác hủy nếu phiếu đã xuất kho bàn giao hoặc đã hoàn tất (`IN_PROGRESS`, `RETURNED`, `COMPLETED`). | **Đã sửa** |

---

## PHẦN 2: BÁO CÁO CHI TIẾT 12 KỊCH BẢN KIỂM THỬ (36 TEST CASES)

### Kịch bản 01 (`KB-01`): Kiểm tra Trang chủ, Tài nguyên Tĩnh & Hình ảnh Thiết bị Thật
- **Mục tiêu:** Đảm bảo trang chủ tải nhanh, không còn sót ghi chú tên cột kỹ thuật, và toàn bộ 10 file hình ảnh thiết bị thật (`.PNG`/`.JPG`) cùng file CSS hoạt động ổn định.
- **Kết quả chi tiết:**

| Mã TC | Tên trường hợp kiểm thử (Test Case) | Dữ liệu / Thao tác đầu vào | Kết quả mong đợi | Kết quả thực tế | Thời gian | Đánh giá |
| :--- | :--- | :--- | :--- | :--- | :---: | :---: |
| **TC-01.1** | Tải trang chủ và kiểm tra giao diện sạch ghi chú code | `GET /` | HTTP 200, hiển thị danh mục & sản phẩm nổi bật, không có chuỗi `` (`...`) `` | HTTP 200, hiển thị đầy đủ danh mục & thiết bị nổi bật, không còn ghi chú code | `98ms` | **PASS** |
| **TC-01.2** | Kiểm tra 10 ảnh thiết bị thật (`.JPG`/`.PNG`) và `/css/style.css` | `GET /images/products/*` (10 ảnh) & `GET /css/style.css` | 11/11 tài nguyên trả về HTTP 200 OK, dung lượng file $> 1\text{KB}$ | 11/11 tài nguyên trả về HTTP 200 OK, dung lượng hợp lệ ($> 1\text{KB}$) | `70ms` | **PASS** |

---

### Kịch bản 02 (`KB-02`): Bộ lọc Danh mục Thiết bị & Kiểm tra Lịch trống theo Thời gian (`/catalog`)
- **Mục tiêu:** Kiểm tra chức năng tìm kiếm theo từ khóa, tính số ngày thuê theo khối 24 giờ và khả năng tự xử lý khi người dùng truyền khoảng thời gian không hợp lệ trên URL.
- **Kết quả chi tiết:**

| Mã TC | Tên trường hợp kiểm thử (Test Case) | Dữ liệu / Thao tác đầu vào | Kết quả mong đợi | Kết quả thực tế | Thời gian | Đánh giá |
| :--- | :--- | :--- | :--- | :--- | :---: | :---: |
| **TC-02.1** | Lọc từ khóa `"Sony"` và khoảng thời gian 3 ngày (72h) | `GET /catalog?q=Sony&start_at=...&end_at=...` (cách nhau 72h) | Hiển thị đúng thiết bị Sony và tự động tính chu kỳ `3 ngày` thuê | HTTP 200, lọc đúng `Sony Alpha A7 Mark IV (Body)` và hiển thị chu kỳ 3 ngày thuê | `14ms` | **PASS** |
| **TC-02.2** | Xử lý ngoại lệ khi chọn Ngày trả $\le$ Ngày nhận trên URL | `GET /catalog?start_at=2026-12-10T10:00&end_at=2026-12-08T10:00` | Không bị crash (lỗi 500), tự động fallback về khoảng ngày mặc định 1 ngày (24h) | HTTP 200, tự động fallback về khoảng ngày mặc định 1 ngày (24h) | `14ms` | **PASS** |

---

### Kịch bản 03 (`KB-03`): Chi tiết Thiết bị, Khung ảnh `object-fit: contain` & Danh sách Serial Máy Vật lý (`/equipment/:slug`)
- **Mục tiêu:** Kiểm tra trang chi tiết thiết bị hiển thị đúng danh sách từng chiếc máy vật lý trong kho kèm Số Serial, khung ảnh không bị cắt hình, và bắt lỗi khi truy cập đường dẫn thiết bị ảo.
- **Kết quả chi tiết:**

| Mã TC | Tên trường hợp kiểm thử (Test Case) | Dữ liệu / Thao tác đầu vào | Kết quả mong đợi | Kết quả thực tế | Thời gian | Đánh giá |
| :--- | :--- | :--- | :--- | :--- | :---: | :---: |
| **TC-03.1** | Xem chi tiết thiết bị `/equipment/dji-rs3-pro` | `GET /equipment/dji-rs3-pro` | HTTP 200, hiển thị đúng mã máy `GIM-RS3P-01`, ảnh có `object-fit: contain` | HTTP 200, hiển thị đúng Serial `GIM-RS3P-01`, ảnh chuẩn `object-fit: contain`, sạch ghi chú code | `12ms` | **PASS** |
| **TC-03.2** | Truy cập slug thiết bị không tồn tại | `GET /equipment/thiet-bi-ao-9999` | Redirect 302 về `/catalog` kèm Flash Error thông báo không tìm thấy thiết bị | Redirect 302 $\rightarrow$ `/catalog` kèm thông báo `"Không tìm thấy thiết bị yêu cầu"` | `17ms` | **PASS** |

---

### Kịch bản 04 (`KB-04`): Giỏ thuê Thiết bị, Ràng buộc Tồn kho Vật lý & Tính Phí Thuê / Tiền Cọc (`/cart`)
- **Mục tiêu:** Kiểm tra cơ chế thêm thiết bị vào giỏ, chặn đặt vượt số lượng máy vật lý khả dụng trong kho, kiểm tra ràng buộc ngày trả $>$ ngày nhận, và công thức tách biệt **Phí thuê dịch vụ** với **Tiền cọc bảo đảm**.
- **Kết quả chi tiết:**

| Mã TC | Tên trường hợp kiểm thử (Test Case) | Dữ liệu / Thao tác đầu vào | Kết quả mong đợi | Kết quả thực tế | Thời gian | Đánh giá |
| :--- | :--- | :--- | :--- | :--- | :---: | :---: |
| **TC-04.1** | Thêm máy ảnh `Sony Alpha A7 Mark IV` vào giỏ thuê | `POST /cart/add` (`product_id=1`, `quantity=1`, thuê 2 ngày) | Redirect 302 $\rightarrow$ `/cart`, lưu session giỏ hàng thành công | Redirect 302 $\rightarrow$ `/cart`, hiển thị `Sony Alpha A7 Mark IV (Body)` trong giỏ | `27ms` | **PASS** |
| **TC-04.2** | Ràng buộc chặn đặt vượt số lượng máy vật lý trong kho | `POST /cart/update` (`product_id=1`, `quantity=50`) | Tự động hạ số lượng về mức tối đa khả dụng trong kho và cảnh báo người dùng | Hệ thống tự động giới hạn số lượng tối đa theo kho thực tế và hiển thị cảnh báo tồn kho | `14ms` | **PASS** |
| **TC-04.3** | Bắt lỗi cập nhật Thời gian trả $\le$ Thời gian nhận trong giỏ | `POST /cart/dates` (`start_at=2026-11-25`, `end_at=2026-11-20`) | Giữ nguyên ngày cũ và báo lỗi `"Thời gian trả máy phải lớn hơn thời gian nhận máy"` | Bắt lỗi chính xác: `"Thời gian trả máy phải lớn hơn thời gian nhận máy"` | `11ms` | **PASS** |
| **TC-04.4** | Tính toán tự động Phí thuê 2 ngày tách biệt Tiền cọc | `GET /cart` (1 máy Sony A7 IV $\times$ 2 ngày) | Phí thuê: $450.000 \times 2 = 900.000\text{ ₫}$; Tiền cọc: $7.000.000\text{ ₫}$; Tổng tạm thu: $7.900.000\text{ ₫}$ | Tính đúng Phí thuê 2 ngày = `900.000 ₫`, Tiền cọc = `7.000.000 ₫`, Tổng = `7.900.000 ₫` | `11ms` | **PASS** |

---

### Kịch bản 05 (`KB-05`): Đặt thuê Thiết bị (Checkout), Bắt lỗi Dữ liệu & Tự động Giữ chỗ Máy Vật lý (`/checkout`)
- **Mục tiêu:** Đảm bảo khách không thể vào trang thanh toán khi giỏ rỗng, bắt buộc điền đủ Họ tên / SĐT, và khi đặt thành công phải tự động sinh mã phiếu `BK-YYYYMMDD-XXX` kèm bản ghi giữ máy vật lý (`RESERVED`).
- **Kết quả chi tiết:**

| Mã TC | Tên trường hợp kiểm thử (Test Case) | Dữ liệu / Thao tác đầu vào | Kết quả mong đợi | Kết quả thực tế | Thời gian | Đánh giá |
| :--- | :--- | :--- | :--- | :--- | :---: | :---: |
| **TC-05.1** | Chặn truy cập `/checkout` khi giỏ thuê đang trống | Session mới gọi `GET /checkout` | Redirect 302 về `/catalog` kèm thông báo giỏ thuê đang trống | Redirect 302 $\rightarrow$ `/catalog` kèm thông báo yêu cầu chọn thiết bị trước | `13ms` | **PASS** |
| **TC-05.2** | Bắt lỗi bỏ trống Họ tên và Số điện thoại khi gửi form | `POST /checkout` (`full_name=""`, `phone=""`) | Chặn tạo phiếu thuê, redirect về `/checkout` và báo lỗi thiếu thông tin bắt buộc | Chặn tạo phiếu và báo lỗi rõ ràng khi thiếu Họ tên / SĐT | `14ms` | **PASS** |
| **TC-05.3** | Đặt thuê thành công, sinh mã phiếu & giữ chỗ máy vật lý | `POST /checkout` (Đầy đủ Họ tên, SĐT `0988777666`, CCCD) | Sinh mã `BK-YYYYMMDD-XXX`, phân bổ máy `CAM-A74-*` (`RESERVED`), làm trống giỏ | Tạo thành công phiếu `BK-20261022-490`, tự động phân bổ Serial máy `CAM-A74` và xóa giỏ hàng | `66ms` | **PASS** |

---

### Kịch bản 06 (`KB-06`): Tra cứu Phiếu thuê & Xem Biên bản Điện tử phía Khách hàng (`/lookup`, `/booking-detail/:code`)
- **Mục tiêu:** Kiểm tra chức năng tra cứu lịch sử thuê bằng Số điện thoại / CCCD / Mã phiếu và xử lý lỗi khi tra cứu mã phiếu không tồn tại.
- **Kết quả chi tiết:**

| Mã TC | Tên trường hợp kiểm thử (Test Case) | Dữ liệu / Thao tác đầu vào | Kết quả mong đợi | Kết quả thực tế | Thời gian | Đánh giá |
| :--- | :--- | :--- | :--- | :--- | :---: | :---: |
| **TC-06.1** | Tra cứu phiếu thuê theo Số điện thoại (`0988777666`) | `GET /lookup?q=0988777666` | Hiển thị đúng phiếu thuê vừa đặt của khách `Nguyễn Kiểm Thử Tự Động` | HTTP 200, tìm thấy chính xác phiếu `BK-20261022-490` của khách `Nguyễn Kiểm Thử Tự Động` | `10ms` | **PASS** |
| **TC-06.2** | Bắt lỗi khi xem chi tiết mã phiếu thuê không tồn tại | `GET /booking-detail/BK-00000000-000` | Redirect 302 $\rightarrow$ `/lookup` kèm thông báo không tìm thấy phiếu thuê | Redirect 302 $\rightarrow$ `/lookup` kèm thông báo lỗi thân thiện | `14ms` | **PASS** |

---

### Kịch bản 07 (`KB-07`): Xác thực Tài khoản: Đăng nhập, Đăng ký, Bắt lỗi Trùng lặp & Đăng xuất
- **Mục tiêu:** Kiểm tra cơ chế bảo mật đăng nhập, kiểm tra trùng tên đăng nhập (`username`) khi đăng ký mới, và xóa phiên làm việc khi đăng xuất.
- **Kết quả chi tiết:**

| Mã TC | Tên trường hợp kiểm thử (Test Case) | Dữ liệu / Thao tác đầu vào | Kết quả mong đợi | Kết quả thực tế | Thời gian | Đánh giá |
| :--- | :--- | :--- | :--- | :--- | :---: | :---: |
| **TC-07.1** | Bắt lỗi đăng nhập sai mật khẩu | `POST /login` (`username=admin`, `password=sai_mat_khau`) | Từ chối đăng nhập, báo lỗi `"Tên đăng nhập hoặc mật khẩu không chính xác"` | Từ chối đăng nhập và hiển thị thông báo lỗi chính xác | `9ms` | **PASS** |
| **TC-07.2** | Bắt lỗi đăng ký trùng tên đăng nhập đã có (`admin`) | `POST /register` (`username=admin`) | Chặn tạo tài khoản, báo lỗi `"Tên đăng nhập đã tồn tại"` | Chặn tạo tài khoản trùng lặp và thông báo lỗi rõ ràng | `9ms` | **PASS** |
| **TC-07.3** | Đăng ký tài khoản khách hàng mới hợp lệ | `POST /register` (Đầy đủ thông tin hợp lệ) | Tạo bản ghi trong `users` & `customers`, tự động đăng nhập và chuyển về `/` | Tạo tài khoản thành công, tự động đăng nhập và chuyển về Trang chủ | `53ms` | **PASS** |
| **TC-07.4** | Đăng xuất tài khoản (`/logout`) | `POST /logout` | Hủy session người dùng và điều hướng về Trang chủ `/` | Xóa phiên đăng nhập thành công và chuyển hướng về `/` | `14ms` | **PASS** |

---

### Kịch bản 08 (`KB-08`): Quản trị Dashboard, Kho Máy Vật lý & Ràng buộc Trùng Mã Tài Sản (`/admin/equipment`)
- **Mục tiêu:** Kiểm tra bảng điều khiển KPI tổng quan của Admin, danh sách kho máy vật lý theo Serial, ràng buộc `UNIQUE` không cho phép thêm 2 máy trùng Mã tài sản (`asset_code`), và xem lịch sử vòng đời từng chiếc máy.
- **Kết quả chi tiết:**

| Mã TC | Tên trường hợp kiểm thử (Test Case) | Dữ liệu / Thao tác đầu vào | Kết quả mong đợi | Kết quả thực tế | Thời gian | Đánh giá |
| :--- | :--- | :--- | :--- | :--- | :---: | :---: |
| **TC-08.1** | Đăng nhập Admin (`admin` / `123456`) và tải Dashboard | `POST /login` $\rightarrow$ `GET /admin` | HTTP 200, hiển thị 4 thẻ KPI doanh thu, tiền cọc đang giữ, cảnh báo quá hạn | Đăng nhập Admin thành công, hiển thị Dashboard KPI & cảnh báo đơn quá hạn | `20ms` | **PASS** |
| **TC-08.2** | Tải trang Quản lý Thiết bị & Kho máy vật lý | `GET /admin/equipment` | HTTP 200, hiển thị bảng Kho máy vật lý (`assets`) và Mẫu thiết bị (`products`) | HTTP 200, hiển thị đầy đủ 2 khu vực: Kho máy vật lý (`CAM-A74-01`) & Danh mục mẫu thiết bị | `18ms` | **PASS** |
| **TC-08.3** | Bắt lỗi thêm Máy vật lý trùng Mã tài sản (`CAM-A74-01`) | `POST /admin/assets/create` (`asset_code=CAM-A74-01`) | Chặn thêm trùng lặp và báo lỗi `"Mã tài sản hoặc số Serial đã tồn tại trong kho"` | Chặn trùng Mã tài sản và hiển thị cảnh báo: Mã tài sản hoặc số Serial đã tồn tại trong kho | `20ms` | **PASS** |
| **TC-08.4** | Xem hồ sơ vòng đời & lịch sử biên bản của máy vật lý | `GET /admin/assets/1/history` | HTTP 200, hiển thị lịch sử các lần cho thuê và biên bản `HANDOVER` / `RETURN` | HTTP 200, hiển thị lịch sử các lần cho thuê và biên bản giao/trả của máy `CAM-A74-01` | `13ms` | **PASS** |

---

### Kịch bản 09 (`KB-09`): Quản lý Hồ sơ Khách hàng & Tra cứu Lịch sử Thuê (`/admin/customers`)
- **Mục tiêu:** Kiểm tra tính năng lọc khách hàng theo từ khóa/SĐT và xem hồ sơ chi tiết kèm toàn bộ lịch sử đơn thuê, giao dịch tiền cọc của khách hàng.
- **Kết quả chi tiết:**

| Mã TC | Tên trường hợp kiểm thử (Test Case) | Dữ liệu / Thao tác đầu vào | Kết quả mong đợi | Kết quả thực tế | Thời gian | Đánh giá |
| :--- | :--- | :--- | :--- | :--- | :---: | :---: |
| **TC-09.1** | Tìm kiếm khách hàng theo số điện thoại | `GET /admin/customers?q=0909` | HTTP 200, lọc đúng khách hàng có SĐT chứa `0909` (`Nguyễn Minh Tuấn`) | HTTP 200, lọc chính xác hồ sơ khách hàng theo số điện thoại | `10ms` | **PASS** |
| **TC-09.2** | Xem chi tiết hồ sơ khách hàng & lịch sử phiếu thuê | `GET /admin/customers/1` | HTTP 200, hiển thị thông tin CCCD, danh sách các phiếu thuê và lịch sử thanh toán | HTTP 200, hiển thị đầy đủ thông tin định danh CCCD, lịch sử đơn thuê và sổ thanh toán | `12ms` | **PASS** |

---

### Kịch bản 10 (`KB-10`): Quy trình Vận hành Trọn vòng đời Phiếu thuê (`PENDING` $\rightarrow$ `CONFIRMED` $\rightarrow$ `IN_PROGRESS` $\rightarrow$ `RETURNED` $\rightarrow$ `COMPLETED`)
- **Mục tiêu:** Kiểm thử luồng nghiệp vụ cốt lõi nhất của đề tài: **Duyệt phiếu $\rightarrow$ Kiểm tra Checklist & Bàn giao xuất kho (`HANDOVER`) + Thu tiền thuê & cọc $\rightarrow$ Nhận trả máy (`RETURN`) + Tính phí trả trễ & phí hư hỏng $\rightarrow$ Quyết toán khấu trừ tiền cọc (`DEPOSIT_DEDUCT`), hoàn trả tiền cọc dư (`DEPOSIT_REFUND`) $\rightarrow$ In hợp đồng khổ A4**.
- **Kết quả chi tiết:**

| Mã TC | Tên trường hợp kiểm thử (Test Case) | Dữ liệu / Thao tác đầu vào | Kết quả mong đợi | Kết quả thực tế | Thời gian | Đánh giá |
| :--- | :--- | :--- | :--- | :--- | :---: | :---: |
| **TC-10.1** | Duyệt phiếu thuê `PENDING` $\rightarrow$ `CONFIRMED` | `POST /admin/bookings/:id/approve` | Phiếu chuyển sang `CONFIRMED`, đảm bảo gán đủ máy vật lý | Chuyển trạng thái phiếu sang `CONFIRMED` và giữ chỗ máy vật lý trong kho | `55ms` | **PASS** |
| **TC-10.2** | Bàn giao máy, lập biên bản `HANDOVER` & thu tiền thuê + cọc | `POST /admin/bookings/:id/handover` (Đủ checklist, `collect_now=1`) | Phiếu $\rightarrow$ `IN_PROGRESS`, máy $\rightarrow$ `OUT`, tạo biên bản `HANDOVER`, ghi sổ `RENTAL_PAYMENT` & `DEPOSIT_COLLECT` | Chuyển trạng thái phiếu sang `IN_PROGRESS`, máy vật lý sang `OUT`, ghi sổ `RENTAL_PAYMENT` & `DEPOSIT_COLLECT` | `59ms` | **PASS** |
| **TC-10.3** | Nhận trả thiết bị, lập biên bản `RETURN` & tính phí trễ + hỏng | `POST /admin/bookings/:id/return` (`late_fee=100000`, `damage_fee=50000`) | Phiếu $\rightarrow$ `RETURNED`, máy $\rightarrow$ `ACTIVE`, tạo biên bản `RETURN`, tổng phí phạt = `150.000 ₫` | Chuyển trạng thái sang `RETURNED`, ghi nhận Phí trễ `100.000 ₫` + Phí hỏng `50.000 ₫` = `150.000 ₫` khấu trừ | `43ms` | **PASS** |
| **TC-10.4** | Quyết toán khấu trừ cọc, hoàn cọc dư & đóng phiếu (`COMPLETED`) | `POST /admin/bookings/:id/settle` (`payment_method=BANK_TRANSFER`) | Ghi bút toán `DEPOSIT_DEDUCT` (`150.000 ₫`), `DEPOSIT_REFUND` (`6.850.000 ₫`), phiếu $\rightarrow$ `COMPLETED` | Tự động ghi bút toán `DEPOSIT_DEDUCT` (`150.000 ₫`), `DEPOSIT_REFUND` phần cọc còn lại và chuyển sang `COMPLETED` | `34ms` | **PASS** |
| **TC-10.5** | Xuất trang in Hợp đồng & Biên bản bàn giao khổ A4 | `GET /admin/bookings/:id/print` | HTTP 200, hiển thị đầy đủ Hợp đồng, Serial máy, đối chiếu biên bản Giao/Trả và chữ ký | HTTP 200, hiển thị đầy đủ Hợp đồng, danh sách Serial máy, biên bản Giao/Trả và bảng quyết toán cọc | `7ms` | **PASS** |

---

### Kịch bản 11 (`KB-11`): Kiểm tra Ràng buộc Lập phiếu tại Quầy (POS), Hủy phiếu & Chặn chuyển trạng thái trái phép
- **Mục tiêu:** Kiểm tra các trường hợp biên và bảo vệ tính toàn vẹn của máy trạng thái (State Machine): chặn tạo phiếu không chọn máy, chặn tạo phiếu sai ngày giờ, cho phép hủy đơn khi chưa giao máy và chặn hủy đơn đã xuất kho/đã hoàn tất.
- **Kết quả chi tiết:**

| Mã TC | Tên trường hợp kiểm thử (Test Case) | Dữ liệu / Thao tác đầu vào | Kết quả mong đợi | Kết quả thực tế | Thời gian | Đánh giá |
| :--- | :--- | :--- | :--- | :--- | :---: | :---: |
| **TC-11.1** | Bắt lỗi lập phiếu tại quầy khi chưa tích chọn máy vật lý | `POST /admin/bookings/create` (không gửi `asset_ids`) | Chặn tạo phiếu và báo lỗi `"Vui lòng chọn ít nhất một thiết bị vật lý để cho thuê"` | Chặn tạo phiếu rỗng và nhắc nhân viên chọn ít nhất 1 máy vật lý | `14ms` | **PASS** |
| **TC-11.2** | Bắt lỗi lập phiếu tại quầy khi Thời điểm hẹn trả $\le$ Thời điểm giao | `POST /admin/bookings/create` (`end_at <= start_at`) | Chặn tạo phiếu và báo lỗi `"Thời điểm hẹn trả phải lớn hơn thời điểm bàn giao"` | Chặn lập phiếu sai ngày giờ và hiển thị thông báo lỗi chuẩn xác | `16ms` | **PASS** |
| **TC-11.3** | Hủy phiếu thuê đang chờ duyệt & giải phóng máy vật lý | `POST /admin/bookings/:id/cancel` (đơn đang `PENDING`) | Chuyển phiếu sang `CANCELLED`, giải phóng máy vật lý về trạng thái `ACTIVE` | Chuyển trạng thái phiếu sang `CANCELLED` và giải phóng các bản ghi giữ máy | `68ms` | **PASS** |
| **TC-11.4** | Chặn hủy phiếu thuê đã xuất kho bàn giao hoặc đã hoàn tất | `POST /admin/bookings/1/cancel` (đơn #1 đã `COMPLETED`) | Từ chối hủy đơn và hiển thị cảnh báo không thể hủy phiếu đã bàn giao/hoàn tất | Ngăn chặn hủy trái phép phiếu thuê đã bàn giao / đã hoàn tất | `16ms` | **PASS** |

---

### Kịch bản 12 (`KB-12`): Báo cáo Thống kê Doanh thu / Lịch sử Kiểm tra & Xử lý Trang Lỗi 404
- **Mục tiêu:** Đảm bảo trang báo cáo thống kê tổng hợp chính xác số liệu doanh thu, tiền cọc, hiệu suất từng dòng máy và hệ thống trả về trang 404 thân thiện khi truy cập URL không tồn tại.
- **Kết quả chi tiết:**

| Mã TC | Tên trường hợp kiểm thử (Test Case) | Dữ liệu / Thao tác đầu vào | Kết quả mong đợi | Kết quả thực tế | Thời gian | Đánh giá |
| :--- | :--- | :--- | :--- | :--- | :---: | :---: |
| **TC-12.1** | Tải trang Tra cứu Lịch sử & Báo cáo Thống kê | `GET /admin/history` | HTTP 200, hiển thị 4 thẻ tổng hợp tài chính, bảng hiệu suất thiết bị và nhật ký kiểm tra | HTTP 200, hiển thị 4 thẻ tổng hợp tài chính, bảng hiệu suất theo dòng thiết bị và nhật ký kiểm tra | `17ms` | **PASS** |
| **TC-12.2** | Truy cập đường dẫn không tồn tại (Kiểm tra 404 Handler) | `GET /trang-khong-ton-tai-404` | Trả về đúng mã HTTP `404 Not Found` kèm giao diện báo lỗi tiếng Việt | Trả về đúng mã HTTP 404 kèm trang thông báo tiếng Việt thân thiện | `2ms` | **PASS** |

---

## PHẦN 3: KẾT LUẬN CHẤT LƯỢNG HỆ THỐNG

1. **Độ phủ chức năng:** Đã kiểm thử toàn diện **100% các phân hệ** của cả 2 phía **Khách hàng (Client)** và **Quản trị Cửa hàng (Admin)** với **12 kịch bản / 36 trường hợp kiểm thử (36/36 PASS)**.
2. **Tính đúng đắn nghiệp vụ:**
   - Quản lý chính xác đến **từng chiếc máy vật lý theo Số Serial (`asset_code` / `serial_number`)**.
   - Tách bạch rõ ràng **Phí thuê dịch vụ** và **Tiền cọc bảo đảm**, tự động tính toán **Phí trả trễ**, **Phí bồi thường hư hỏng/mất phụ kiện** và quyết toán hoàn cọc minh bạch.
   - Cơ sở dữ liệu mẫu (`database/camera_rental.sqlite`) đã được khôi phục về trạng thái chuẩn sau khi chạy kiểm thử tự động, sẵn sàng phục vụ demo báo cáo đồ án.

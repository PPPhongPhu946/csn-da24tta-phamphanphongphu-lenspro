# BÁO CÁO TIẾN ĐỘ THỰC HIỆN ĐỒ ÁN CƠ SỞ NGÀNH

- **Đề tài**: Xây dựng website quản lý cho thuê thiết bị máy ảnh và phụ kiện nhiếp ảnh (*LensPro Rental*)
- **Sinh viên thực hiện**: Phạm Phan Phong Phú – MSSV: `110124148` – Lớp: `DA24TTA`
- **Giảng viên hướng dẫn**: ThS. Dương Ngọc Vân Khanh

---

## Tổng hợp tiến độ theo giai đoạn

| Tuần / Giai đoạn | Công việc đã thực hiện | Kết quả đầu ra | Trạng thái |
| :--- | :--- | :--- | :---: |
| **Tuần 1** | Khảo sát nghiệp vụ cho thuê thiết bị máy ảnh, xác định yêu cầu chức năng và phi chức năng, lập tài liệu đặc tả yêu cầu (`FRD`). | `thesis/doc/FRD_camera_rental.docx` | Hoàn thành |
| **Tuần 2** | Phân tích thiết kế cơ sở dữ liệu: xây dựng sơ đồ ERD, chuyển đổi sang mô hình dữ liệu vật lý PDM trên SAP PowerDesigner (11 bảng) và xuất kịch bản SQL. | `setup/CameraRental_ERD.png`, `setup/CameraRental_PDM.pdm`, `setup/pdm_tables.sql`, `setup/schema.sql` | Hoàn thành |
| **Tuần 3** | Khởi tạo kiến trúc ứng dụng Node.js + Express.js theo mô hình MVC; thiết lập tầng kết nối CSDL linh hoạt (MySQL/XAMPP + SQLite fallback). | `scr/app.js`, `scr/config/db.js`, `scr/package.json` | Hoàn thành |
| **Tuần 4** | Xây dựng phân hệ Khách hàng: trang chủ, danh mục & lọc thiết bị, xem chi tiết, tính giá thuê theo chu kỳ 24 giờ, giỏ thuê, kiểm tra trùng lịch và đặt đơn. | `scr/controllers/clientController.js`, `scr/routes/clientRoutes.js`, `scr/views/client/` | Hoàn thành |
| **Tuần 5** | Xây dựng phân hệ Quản trị & Phân quyền RBAC (`ADMIN`/`STAFF`/`CUSTOMER`): đăng nhập bắt buộc cho `/admin`, Dashboard thống kê, duyệt đơn, cấp phát Serial khi giao máy, nhận trả & quyết toán tiền cọc, quản lý kho thiết bị. | `scr/middleware/auth.js`, `scr/controllers/adminController.js`, `scr/routes/adminRoutes.js`, `scr/views/admin/` | Hoàn thành |
| **Tuần 6** | Chuẩn hóa hình ảnh sản phẩm thực tế, sửa lỗi hiển thị giao diện/tràn khung, hoàn thiện 12 kịch bản kiểm thử (36 test case đạt 100% PASS). | `scr/public/`, `scr/KIEM_THU_HE_THONG.md` | Hoàn thành |
| **Tuần 7** | Biên soạn hoàn chỉnh quyển báo cáo Đồ án Cơ sở ngành theo đúng quy định trình bày của Trường Đại học Trà Vinh, xuất bản Word/PDF và đóng gói mã nguồn nộp GitHub. | `thesis/doc/BAO_CAO_DO_AN_CO_SO_NGANH_CHUAN_TVU.docx`, `thesis/pdf/BAO_CAO_DO_AN_CO_SO_NGANH_CHUAN_TVU.pdf` | Hoàn thành |

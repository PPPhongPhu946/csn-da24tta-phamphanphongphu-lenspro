# Hướng dẫn Cài đặt & Triển khai Hệ thống LensPro Rental

## 1. Thành phần trong thư mục `setup/`

| Tập tin | Vai trò |
| :--- | :--- |
| `schema.sql` | Kịch bản SQL khởi tạo đầy đủ 11 bảng CSDL MySQL, khóa ngoại, ràng buộc toàn vẹn và dữ liệu mẫu. |
| `pdm_tables.sql` | Kịch bản DDL xuất trực tiếp từ mô hình vật lý SAP PowerDesigner (`CameraRental_PDM.pdm`). |
| `CameraRental_PDM.pdm` | Tập tin mô hình dữ liệu vật lý (Physical Data Model) thiết kế bằng SAP PowerDesigner. |
| `CameraRental_ERD.png` | Hình ảnh sơ đồ thực thể kết hợp (Entity Relationship Diagram) của hệ thống. |
| `camera_rental.sqlite` | Tệp CSDL SQLite tích hợp chứa sẵn dữ liệu thử nghiệm khớp với các kịch bản kiểm thử trong báo cáo. |
| `.env.example` | Tệp cấu hình mẫu cho biến môi trường (cổng chạy và thông số kết nối MySQL). |

---

## 2. Sơ đồ triển khai hệ thống

```text
[Trình duyệt Web (Khách hàng / Nhân viên / Quản trị viên)]
                        │ HTTP (Port 3000)
                        ▼
        [Máy chủ Ứng dụng Node.js + Express.js]
           (scr/app.js + EJS + Middleware RBAC)
                        │
          ┌─────────────┴─────────────┐
          ▼                           ▼
 [MySQL Server (XAMPP)]      [SQLite Embedded (Fallback)]
  (127.0.0.1:3306)            (scr/database/camera_rental.sqlite)
  (Chế độ chính thức)         (Tự động kích hoạt khi MySQL tắt)
```

---

## 3. Hướng dẫn cài đặt chi tiết

### Cách 1: Chạy nhanh bằng SQLite tích hợp (Không cần cài đặt XAMPP)
1. Cài đặt **Node.js LTS** tại https://nodejs.org.
2. Mở Terminal/PowerShell tại thư mục `scr/`:
   ```bash
   npm install
   copy .env.example .env
   node app.js
   ```
3. Mở trình duyệt và truy cập `http://localhost:3000`.

### Cách 2: Chạy với hệ quản trị CSDL MySQL (XAMPP)
1. Cài đặt và mở **XAMPP Control Panel**, nhấn **Start** cho dịch vụ **Apache** và **MySQL**.
2. Truy cập `http://localhost/phpmyadmin`, tạo cơ sở dữ liệu mới tên `camera_rental_db` (Collation: `utf8mb4_unicode_ci`).
3. Chọn tab **Import**, tải lên tập tin `setup/schema.sql` và nhấn **Import** để tạo đủ 11 bảng cùng dữ liệu mẫu.
4. Kiểm tra tập tin `scr/.env` sao cho đúng thông số `DB_HOST=127.0.0.1`, `DB_PORT=3306`, `DB_USER=root`, `DB_PASSWORD=`, `DB_NAME=camera_rental_db`.
5. Chạy `node app.js` trong thư mục `scr/`. Khi khởi chạy, màn hình dòng lệnh sẽ thông báo kết nối thành công tới MySQL.

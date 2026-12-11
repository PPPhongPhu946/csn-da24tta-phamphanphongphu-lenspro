# ĐỒ ÁN CƠ SỞ NGÀNH – XÂY DỰNG WEBSITE QUẢN LÝ CHO THUÊ THIẾT BỊ MÁY ẢNH VÀ PHỤ KIỆN NHIẾP ẢNH (LENSPRO RENTAL)

![Node.js](https://img.shields.io/badge/Node.js-LTS-339933?logo=node.js&logoColor=white)
![Express.js](https://img.shields.io/badge/Express.js-MVC-000000?logo=express&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL-XAMPP-4479A1?logo=mysql&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-Embedded%20Fallback-003B57?logo=sqlite&logoColor=white)
![Bootstrap](https://img.shields.io/badge/Bootstrap-5-7952B3?logo=bootstrap&logoColor=white)

---

## 1. Thông tin chung

| Hạng mục | Nội dung |
| :--- | :--- |
| **Tên đề tài** | Xây dựng website quản lý cho thuê thiết bị máy ảnh và phụ kiện nhiếp ảnh (*LensPro Rental*) |
| **Học phần** | Đồ án Cơ sở ngành – Ngành Công nghệ thông tin |
| **Đơn vị đào tạo** | Trường Kỹ thuật và Công nghệ – Khoa Công nghệ Thông tin – Trường Đại học Trà Vinh (TVU) |
| **Sinh viên thực hiện** | **Phạm Phan Phong Phú** |
| **MSSV / Lớp** | `110124148` – `DA24TTA` |
| **Giảng viên hướng dẫn** | **ThS. Dương Ngọc Vân Khanh** |
| **Email liên hệ** | `phongphu162020@gmail.com` |
| **Điện thoại liên hệ** | *(Cập nhật số điện thoại của sinh viên tại đây trước khi nộp cuối kỳ nếu cần)* |

---

## 2. Tổng quan hệ thống

**LensPro Rental** là hệ thống ứng dụng web hỗ trợ tin học hóa toàn diện quy trình kinh doanh và quản lý cho thuê thiết bị máy ảnh, ống kính và phụ kiện nhiếp ảnh tại cửa hàng. Hệ thống giải quyết triệt để các bài toán đặc thù của nghiệp vụ cho thuê:

- **Quản lý thiết bị đến từng đơn vị vật lý (Serial Number)** thông qua 11 bảng cơ sở dữ liệu quan hệ chuẩn hóa.
- **Chống trùng lịch thuê (Anti-Double Booking)** theo khoảng thời gian giao – nhận (`start_at` đến `end_at`).
- **Tính giá thuê tự động theo chu kỳ 24 giờ** kết hợp kiểm soát tiền cọc (30% tổng giá trị đơn thuê).
- **Quy trình bàn giao – thu hồi – kiểm định – thanh quyết toán** rõ ràng: cấp phát Serial cụ thể khi giao máy (`RENTING`), ghi nhận tình trạng hoàn trả, khấu trừ phí hư hỏng/quá hạn và hoàn cọc minh bạch (`COMPLETED`).
- **Phân quyền truy cập theo vai trò (RBAC)** tách biệt hoàn toàn giữa 3 nhóm người dùng: Khách hàng (`CUSTOMER`), Nhân viên (`STAFF`) và Quản trị viên (`ADMIN`).
- **Kiến trúc cơ sở dữ liệu linh hoạt**: ưu tiên kết nối **MySQL (XAMPP)** và tự động chuyển đổi dự phòng sang **SQLite tích hợp** (`scr/database/camera_rental.sqlite`) khi chạy thử nghiệm ngoại tuyến.

---

## 3. Cấu trúc thư mục Repository (Chuẩn Khoa CNTT – TVU)

```text
csn-da24tta-phamphanphongphu-lenspro/
├── README.md                                  # Tài liệu giới thiệu & hướng dẫn tổng quan
├── .gitignore                                 # Danh sách tệp bỏ qua khi commit
├── setup/                                     # Tệp cài đặt, CSDL và dữ liệu mẫu
│   ├── SETUP.md                               # Hướng dẫn cài đặt, cấu hình & sơ đồ triển khai
│   ├── .env.example                           # Mẫu cấu hình biến môi trường
│   ├── schema.sql                             # Kịch bản tạo 11 bảng CSDL & dữ liệu mẫu (MySQL)
│   ├── pdm_tables.sql                         # Kịch bản SQL xuất từ SAP PowerDesigner
│   ├── CameraRental_PDM.pdm                   # Mô hình dữ liệu vật lý (PowerDesigner PDM)
│   ├── CameraRental_ERD.png                   # Sơ đồ thực thể kết hợp (ERD)
│   └── camera_rental.sqlite                   # Cơ sở dữ liệu SQLite dữ liệu thử nghiệm
├── scr/                                       # Mã nguồn hệ thống & tài liệu kiểm thử
│   ├── app.js                                 # Tệp khởi chạy máy chủ Express.js
│   ├── package.json                           # Khai báo phụ thuộc & kịch bản chạy
│   ├── config/db.js                           # Tầng kết nối CSDL (MySQL + SQLite fallback)
│   ├── controllers/                           # Xử lý nghiệp vụ Client & Admin
│   ├── middleware/auth.js                     # Xác thực phiên & phân quyền RBAC
│   ├── routes/                                # Định tuyến Client & Admin
│   ├── views/                                 # Giao diện động EJS (Client, Admin, Partials)
│   ├── public/                                # Tài nguyên tĩnh (CSS, hình ảnh thiết bị)
│   ├── database/camera_rental.sqlite          # Tệp CSDL tích hợp để chạy nhanh
│   └── KIEM_THU_HE_THONG.md                   # 12 kịch bản kiểm thử (36 test case – 100% PASS)
├── progress-report/                           # Báo cáo tiến độ thực hiện đồ án
│   └── BAO_CAO_TIEN_DO.md                     # Nhật ký tiến độ từng tuần
└── thesis/                                    # Tài liệu báo cáo đồ án
    ├── doc/                                   # Bản Word báo cáo chuẩn TVU & tài liệu FRD
    │   ├── BAO_CAO_DO_AN_CO_SO_NGANH_CHUAN_TVU.docx
    │   └── FRD_camera_rental.docx
    ├── pdf/                                   # Bản PDF báo cáo chính thức
    │   └── BAO_CAO_DO_AN_CO_SO_NGANH_CHUAN_TVU.pdf
    ├── html/                                  # Trang giới thiệu đồ án dạng web
    │   └── index.html
    ├── abs/                                   # Nơi lưu slide thuyết trình (.pptx) / video demo
    └── refs/                                  # Danh mục tài liệu tham khảo chuẩn IEEE
        └── TAI_LIEU_THAM_KHAO.md
```

---

## 4. Hướng dẫn cài đặt và chạy nhanh

### Yêu cầu môi trường
- **Node.js** (khuyến nghị bản LTS 18.x trở lên) và **npm**.
- *(Tùy chọn)* **XAMPP / MySQL 8.0+** nếu muốn chạy trên hệ quản trị CSDL MySQL. Nếu chưa bật MySQL, ứng dụng sẽ tự động vận hành với SQLite tích hợp.

### Các bước thực hiện
```bash
# 1. Di chuyển vào thư mục mã nguồn
cd scr

# 2. Cài đặt các gói thư viện phụ thuộc
npm install

# 3. Tạo tệp cấu hình môi trường từ tệp mẫu
cp .env.example .env

# 4. Khởi chạy máy chủ web
node app.js
```

Sau khi khởi động thành công, truy cập trình duyệt tại:
- **Giao diện Khách hàng**: `http://localhost:3000`
- **Giao diện Quản trị (Admin/Staff)**: `http://localhost:3000/admin` *(yêu cầu đăng nhập đúng vai trò)*

> Xem hướng dẫn cài đặt chi tiết (bao gồm cách nạp `schema.sql` vào phpMyAdmin/XAMPP) tại [`setup/SETUP.md`](setup/SETUP.md).

---

## 5. Tài khoản kiểm thử hệ thống

| Vai trò | Tên đăng nhập / Email | Mật khẩu | Quyền hạn chính |
| :--- | :--- | :--- | :--- |
| **Quản trị viên (`ADMIN`)** | `admin@lenspro.vn` | `123456` | Toàn quyền: Dashboard, duyệt/giao/trả đơn, quản lý thiết bị & Serial, người dùng, báo cáo doanh thu |
| **Nhân viên (`STAFF`)** | `staff@lenspro.vn` | `123456` | Xử lý đơn thuê, kiểm tra tình trạng giao – nhận máy, quản lý danh mục & Serial |
| **Khách hàng (`CUSTOMER`)** | `khachhang@gmail.com` | `123456` | Duyệt thiết bị, chọn lịch thuê, đặt đơn, theo dõi lịch sử & hóa đơn cá nhân |

---

## 6. Công nghệ sử dụng

- **Backend**: Node.js, Express.js (kiến trúc MVC).
- **Template Engine & Giao diện**: EJS, Bootstrap 5, CSS tùy biến (tương thích đa thiết bị).
- **Cơ sở dữ liệu**: MySQL (XAMPP) & SQLite tích hợp (thiết kế ERD/PDM bằng SAP PowerDesigner).
- **Xác thực & Bảo mật**: `express-session`, phân quyền Middleware RBAC, truy vấn tham số hóa chống SQL Injection.

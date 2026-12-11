-- ========================================================
-- ĐỒ ÁN CƠ SỞ NGÀNH: XÂY DỰNG WEBSITE QUẢN LÝ CHO THUÊ THIẾT BỊ MÁY ẢNH VÀ PHỤ KIỆN
-- Sinh viên: Phạm Phan Phong Phú (MSSV: 110124148)
-- GVHD: ThS. Dương Ngọc Vân Khanh
-- Hệ quản trị CSDL: MySQL 8.x
-- ========================================================

DROP DATABASE IF EXISTS camera_rental_db;
CREATE DATABASE camera_rental_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE camera_rental_db;

-- 1. BẢNG TÀI KHOẢN NGƯỜI DÙNG
CREATE TABLE users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(50) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(100) NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'CUSTOMER' COMMENT 'ADMIN, STAFF, CUSTOMER',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 2. BẢNG KHÁCH HÀNG
CREATE TABLE customers (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NULL UNIQUE,
    full_name VARCHAR(100) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    id_card VARCHAR(20) NULL COMMENT 'Số CCCD/CMND',
    email VARCHAR(100) NULL,
    address VARCHAR(255) NULL,
    notes TEXT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_customers_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

-- 3. BẢNG DANH MỤC THIẾT BỊ
CREATE TABLE categories (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    slug VARCHAR(100) NOT NULL UNIQUE,
    description VARCHAR(255) NULL
);

-- 4. BẢNG THƯƠNG HIỆU
CREATE TABLE brands (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    slug VARCHAR(100) NOT NULL UNIQUE
);

-- 5. BẢNG MẪU SẢN PHẨM / MODEL
CREATE TABLE products (
    id INT AUTO_INCREMENT PRIMARY KEY,
    category_id INT NOT NULL,
    brand_id INT NOT NULL,
    name VARCHAR(150) NOT NULL,
    slug VARCHAR(150) NOT NULL UNIQUE,
    daily_rate DECIMAL(12,0) NOT NULL COMMENT 'Giá thuê 1 ngày (VND)',
    deposit_amount DECIMAL(12,0) NOT NULL COMMENT 'Tiền cọc tiêu chuẩn mỗi chiếc (VND)',
    standard_accessories TEXT NULL COMMENT 'Phụ kiện tiêu chuẩn kèm theo (Pin, sạc, dây đeo, nắp body/lens)',
    description TEXT NULL,
    image_url VARCHAR(255) NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_products_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT,
    CONSTRAINT fk_products_brand FOREIGN KEY (brand_id) REFERENCES brands(id) ON DELETE RESTRICT
);

-- 6. BẢNG THIẾT BỊ VẬT LÝ CỤ THỂ (TỪNG CHIẾC TRONG KHO)
CREATE TABLE assets (
    id INT AUTO_INCREMENT PRIMARY KEY,
    product_id INT NOT NULL,
    asset_code VARCHAR(50) NOT NULL UNIQUE COMMENT 'Mã quản lý thiết bị (VD: CAM-A74-01)',
    serial_number VARCHAR(100) NULL UNIQUE COMMENT 'Số serial vật lý của nhà sản xuất',
    condition_note VARCHAR(255) NULL COMMENT 'Tình trạng ngoại hình ban đầu',
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' COMMENT 'ACTIVE, INSPECTION, MAINTENANCE, RETIRED',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_assets_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT
);

-- 7. BẢNG PHIẾU THUÊ - TRẢ
CREATE TABLE bookings (
    id INT AUTO_INCREMENT PRIMARY KEY,
    booking_code VARCHAR(50) NOT NULL UNIQUE COMMENT 'Mã phiếu thuê (VD: BK-20261017-001)',
    customer_id INT NOT NULL,
    start_at DATETIME NOT NULL COMMENT 'Thời gian dự kiến nhận máy',
    end_at DATETIME NOT NULL COMMENT 'Thời gian dự kiến trả máy',
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING' COMMENT 'PENDING, CONFIRMED, IN_PROGRESS, RETURNED, COMPLETED, CANCELLED',
    total_rental_fee DECIMAL(12,0) NOT NULL DEFAULT 0 COMMENT 'Tổng tiền thuê',
    total_deposit_fee DECIMAL(12,0) NOT NULL DEFAULT 0 COMMENT 'Tổng tiền cọc yêu cầu',
    total_late_fee DECIMAL(12,0) NOT NULL DEFAULT 0 COMMENT 'Phí trả trễ phát sinh',
    total_damage_fee DECIMAL(12,0) NOT NULL DEFAULT 0 COMMENT 'Phí bồi thường hư hỏng / mất phụ kiện',
    notes TEXT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_bookings_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE RESTRICT
);

-- 8. BẢNG CHI TIẾT DÒNG THUÊ (MODEL ĐẶT THUÊ)
CREATE TABLE booking_items (
    id INT AUTO_INCREMENT PRIMARY KEY,
    booking_id INT NOT NULL,
    product_id INT NOT NULL,
    quantity INT NOT NULL DEFAULT 1,
    unit_rate DECIMAL(12,0) NOT NULL,
    unit_deposit DECIMAL(12,0) NOT NULL,
    line_total DECIMAL(12,0) NOT NULL,
    CONSTRAINT fk_items_booking FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE,
    CONSTRAINT fk_items_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT
);

-- 9. BẢNG PHÂN BỔ MÁY VẬT LÝ VÀO PHIẾU THUÊ
CREATE TABLE rental_allocations (
    id INT AUTO_INCREMENT PRIMARY KEY,
    booking_item_id INT NOT NULL,
    asset_id INT NOT NULL,
    handed_over_at DATETIME NULL COMMENT 'Thời điểm bàn giao máy thực tế',
    returned_at DATETIME NULL COMMENT 'Thời điểm nhận lại máy thực tế',
    allocation_status VARCHAR(20) NOT NULL DEFAULT 'RESERVED' COMMENT 'RESERVED, OUT, RETURNED',
    CONSTRAINT fk_allocations_item FOREIGN KEY (booking_item_id) REFERENCES booking_items(id) ON DELETE CASCADE,
    CONSTRAINT fk_allocations_asset FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE RESTRICT
);

-- 10. BẢNG BIÊN BẢN KIỂM TRA THIẾT BỊ (GIAO - TRẢ)
CREATE TABLE inspections (
    id INT AUTO_INCREMENT PRIMARY KEY,
    allocation_id INT NOT NULL,
    inspection_type VARCHAR(20) NOT NULL COMMENT 'HANDOVER (Giao), RETURN (Trả)',
    inspector_id INT NULL,
    checklist_result JSON NULL COMMENT 'Kết quả kiểm tra chi tiết phụ kiện, thân máy, sensor...',
    condition_notes TEXT NULL,
    damage_fee_proposed DECIMAL(12,0) NOT NULL DEFAULT 0 COMMENT 'Phí đề xuất bồi thường nếu có sự cố',
    inspected_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_inspections_allocation FOREIGN KEY (allocation_id) REFERENCES rental_allocations(id) ON DELETE CASCADE,
    CONSTRAINT fk_inspections_user FOREIGN KEY (inspector_id) REFERENCES users(id) ON DELETE SET NULL
);

-- 11. BẢNG GIAO DỊCH THANH TOÁN VÀ CỌC
CREATE TABLE payments (
    id INT AUTO_INCREMENT PRIMARY KEY,
    booking_id INT NOT NULL,
    payment_type VARCHAR(30) NOT NULL COMMENT 'RENTAL_PAYMENT, DEPOSIT_COLLECT, DEPOSIT_DEDUCT, DEPOSIT_REFUND',
    amount DECIMAL(12,0) NOT NULL,
    payment_method VARCHAR(20) NOT NULL DEFAULT 'CASH' COMMENT 'CASH, BANK_TRANSFER',
    reference_code VARCHAR(100) NULL,
    note VARCHAR(255) NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_payments_booking FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
);

-- ========================================================
-- DỮ LIỆU KHỞI TẠO MẪU (SEED DATA)
-- ========================================================

-- Danh mục thiết bị
INSERT INTO categories (id, name, slug, description) VALUES
(1, 'Máy ảnh (Body)', 'may-anh', 'Các dòng thân máy ảnh DSLR và Mirrorless chuyên nghiệp'),
(2, 'Ống kính (Lens)', 'ong-kinh', 'Ống kính đa dạng dải tiêu cự cho Sony, Canon, Fujifilm'),
(3, 'Đèn Flash & Ánh sáng', 'den-flash', 'Đèn Flash Speedlite và đèn studio di động'),
(4, 'Gimbal & Chống rung', 'gimbal', 'Thiết bị chống rung quay phim cầm tay'),
(5, 'Chân máy (Tripod)', 'tripod', 'Chân máy ảnh chuyên dụng chịu tải cao'),
(6, 'Phụ kiện nhiếp ảnh', 'phu-kien', 'Thẻ nhớ, pin sạc dự phòng, túi máy ảnh');

-- Thương hiệu
INSERT INTO brands (id, name, slug) VALUES
(1, 'Sony', 'sony'),
(2, 'Canon', 'canon'),
(3, 'Fujifilm', 'fujifilm'),
(4, 'DJI', 'dji'),
(5, 'Godox', 'godox'),
(6, 'Benro', 'benro');

-- Mẫu sản phẩm
INSERT INTO products (id, category_id, brand_id, name, slug, daily_rate, deposit_amount, standard_accessories, description, image_url) VALUES
(1, 1, 1, 'Sony Alpha A7 Mark IV (Body)', 'sony-a7-iv', 450000, 7000000, '1 Thân máy, 2 Pin NP-FZ100, 1 Sạc đôi, 1 Dây đeo zin, 1 Nắp body, 1 Túi chống sốc', 'Máy ảnh Full-frame đa năng 33MP, lấy nét AI, quay phim 4K 60p 10-bit', '/images/products/sony-a7iv.jpg'),
(2, 1, 2, 'Canon EOS R6 Mark II (Body)', 'canon-r6-ii', 500000, 8000000, '1 Thân máy, 2 Pin LP-E6NH, 1 Sạc zin, 1 Dây đeo, 1 Nắp body, 1 Túi đựng', 'Máy ảnh Full-frame tốc độ cao 40fps, chống rung 8 stop, quay 4K 60p', '/images/products/canon-r6ii.jpg'),
(3, 1, 3, 'Fujifilm X-T5 (Body Silver)', 'fujifilm-xt5', 380000, 6000000, '1 Thân máy, 2 Pin NP-W235, 1 Củ cáp sạc, 1 Dây đeo, 1 Nắp body, 1 Túi máy', 'Cảm biến X-Trans CMOS 5 HR 40MP hoài cổ, giả lập màu phim độc quyền', '/images/products/fujifilm-xt5.jpg'),
(4, 2, 1, 'Ống kính Sony FE 24-70mm f/2.8 GM II', 'sony-24-70-gm2', 350000, 5000000, '1 Ống kính, 1 Nắp trước, 1 Nắp sau, 1 Hood che nắng, 1 Túi đựng', 'Ống kính zoom tiêu chuẩn hàng đầu dòng G Master thế hệ 2 siêu nhẹ', '/images/products/2470sony.PNG'),
(5, 2, 2, 'Ống kính Canon RF 24-70mm f/2.8 L IS USM', 'canon-rf-24-70', 350000, 5000000, '1 Ống kính, 1 Nắp trước, 1 Nắp sau, 1 Hood, 1 Bao đựng', 'Ống kính zoom khẩu độ lớn cao cấp ngàm RF sắc nét toàn dải', '/images/products/rf24-70.PNG'),
(6, 2, 1, 'Ống kính Sony FE 70-200mm f/2.8 GM OSS II', 'sony-70-200-gm2', 420000, 6500000, '1 Ống kính, 1 Nắp trước, 1 Nắp sau, 1 Hood tròn, 1 Collar gắn tripod', 'Ống kính tele khẩu lớn thế hệ 2 nhẹ hơn 29%, bắt nét thể thao siêu tốc', '/images/products/sony-70-200-gm2.jpg'),
(7, 4, 4, 'Gimbal DJI RS 3 Pro Combo', 'dji-rs3-pro', 300000, 4000000, '1 Thân gimbal, 1 Tay nắm pin, 1 Motor Focus, 1 Ngàm chữ L, 1 Vali chống sốc', 'Thiết bị chống rung chuyên nghiệp tải trọng 4.5kg bằng sợi carbon', '/images/products/dji-rs3-pro.jpg'),
(8, 3, 5, 'Đèn Flash Godox V860III (For Sony/Canon)', 'godox-v860iii', 120000, 1500000, '1 Đèn Flash, 1 Pin Li-ion VB26A, 1 Sạc, 1 Chân vịt, 1 Bao đựng', 'Đèn Speedlite pin Li-ion hồi đèn siêu nhanh 1.5s, tích hợp đèn dẫn hướng', '/images/products/godox-v860iii.jpg'),
(9, 5, 6, 'Chân máy Benro Mach3 TMA28A + Ballhead B2', 'benro-mach3-tma28a', 80000, 1000000, '1 Chân tripod, 1 Ballhead B2, 1 Plate tháo nhanh, 1 Túi đựng', 'Chân máy hợp kim nhôm chịu lực 14kg siêu đầm chắc', '/images/products/benro-mach3.jpg'),
(10, 6, 4, 'Bộ Micro không dây DJI Mic 2 (2 TX + 1 RX)', 'dji-mic-2', 200000, 3000000, '2 Đầu phát TX, 1 Đầu thu RX, 1 Hộp sạc, 2 Bông lọc gió, 1 Cáp 3.5mm', 'Hệ thống micro thu âm không dây 32-bit float internal recording, khử ồn thông minh', '/images/products/dji-mic-2.jpg');

-- Từng máy vật lý cụ thể (Assets)
INSERT INTO assets (id, product_id, asset_code, serial_number, condition_note, status) VALUES
(1, 1, 'CAM-A74-01', 'SN3048912', 'Mới 98%, sensor sạch, kính ngắm rõ, cao su nguyên vẹn', 'ACTIVE'),
(2, 1, 'CAM-A74-02', 'SN3048995', 'Mới 95%, trầy nhẹ đáy máy, hoạt động hoàn hảo', 'ACTIVE'),
(3, 2, 'CAM-R62-01', 'SN4912041', 'Mới 99%, hoạt động xuất sắc', 'ACTIVE'),
(4, 3, 'LEN-2470-01', 'SN8810294', 'Kính trong veo không mốc rễ, zoom êm', 'ACTIVE'),
(5, 3, 'LEN-2470-02', 'SN8810301', 'Kính đẹp, vòng cao su chắc chắn', 'ACTIVE'),
(6, 4, 'LEN-RF2470-01', 'SN7719203', 'Hoạt động hoàn hảo, kính đẹp không trầy', 'ACTIVE'),
(7, 5, 'GIM-RS3P-01', 'SN6610924', 'Trục xoay mượt mà, pin khỏe', 'ACTIVE'),
(8, 6, 'FLA-V860-01', 'SN5519204', 'Choá đèn sáng trắng, pin tốt', 'ACTIVE'),
(9, 7, 'TRI-BENRO-01', 'SN2210491', 'Các khớp khóa chặt, bọt thủy tinh cân bằng tốt', 'ACTIVE');

-- Tài khoản quản trị và nhân viên (mật khẩu mặc định: 123456)
INSERT INTO users (id, username, password_hash, full_name, role) VALUES
(1, 'admin', '$2b$10$fVp6gB4u8hYq0iU1q7K3O.M1v7zKz6Q6xZ9d2fG7jQ0sM4rX8sM4r', 'Quản Trị Viên', 'ADMIN'),
(2, 'nhanvien', '$2b$10$fVp6gB4u8hYq0iU1q7K3O.M1v7zKz6Q6xZ9d2fG7jQ0sM4rX8sM4r', 'Nguyễn Văn Nhân Viên', 'STAFF'),
(3, 'khachhang', '$2b$10$fVp6gB4u8hYq0iU1q7K3O.M1v7zKz6Q6xZ9d2fG7jQ0sM4rX8sM4r', 'Trần Thị Thuê Máy', 'CUSTOMER');

-- Hồ sơ khách hàng
INSERT INTO customers (id, user_id, full_name, phone, id_card, email, address, notes) VALUES
(1, 3, 'Trần Thị Thuê Máy', '0909123456', '084200001234', 'tranthithue@gmail.com', '123 Nguyễn Văn Cừ, Vĩnh Long', 'Khách hàng thân thiết, uy tín tốt');

const path = require('path');
const fs = require('fs');
require('dotenv').config();

let engineType = 'sqlite';
let mysqlPool = null;
let sqliteDb = null;

const dbDir = path.join(__dirname, '..', 'database');
if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
}

const SCHEMA_TABLES = [
    `CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTO_INCREMENT,
        username VARCHAR(50) NOT NULL UNIQUE,
        password_hash VARCHAR(255) NOT NULL,
        full_name VARCHAR(100) NOT NULL,
        role VARCHAR(20) NOT NULL DEFAULT 'CUSTOMER',
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS customers (
        id INTEGER PRIMARY KEY AUTO_INCREMENT,
        user_id INTEGER NULL UNIQUE,
        full_name VARCHAR(100) NOT NULL,
        phone VARCHAR(20) NOT NULL,
        id_card VARCHAR(20) NULL,
        email VARCHAR(100) NULL,
        address VARCHAR(255) NULL,
        notes TEXT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    )`,
    `CREATE TABLE IF NOT EXISTS categories (
        id INTEGER PRIMARY KEY AUTO_INCREMENT,
        name VARCHAR(100) NOT NULL,
        slug VARCHAR(100) NOT NULL UNIQUE,
        description VARCHAR(255) NULL
    )`,
    `CREATE TABLE IF NOT EXISTS brands (
        id INTEGER PRIMARY KEY AUTO_INCREMENT,
        name VARCHAR(100) NOT NULL,
        slug VARCHAR(100) NOT NULL UNIQUE
    )`,
    `CREATE TABLE IF NOT EXISTS products (
        id INTEGER PRIMARY KEY AUTO_INCREMENT,
        category_id INTEGER NOT NULL,
        brand_id INTEGER NOT NULL,
        name VARCHAR(150) NOT NULL,
        slug VARCHAR(150) NOT NULL UNIQUE,
        daily_rate DECIMAL(12,0) NOT NULL,
        deposit_amount DECIMAL(12,0) NOT NULL,
        standard_accessories TEXT NULL,
        description TEXT NULL,
        image_url VARCHAR(255) NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT,
        FOREIGN KEY (brand_id) REFERENCES brands(id) ON DELETE RESTRICT
    )`,
    `CREATE TABLE IF NOT EXISTS assets (
        id INTEGER PRIMARY KEY AUTO_INCREMENT,
        product_id INTEGER NOT NULL,
        asset_code VARCHAR(50) NOT NULL UNIQUE,
        serial_number VARCHAR(100) NULL UNIQUE,
        condition_note VARCHAR(255) NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT
    )`,
    `CREATE TABLE IF NOT EXISTS bookings (
        id INTEGER PRIMARY KEY AUTO_INCREMENT,
        booking_code VARCHAR(50) NOT NULL UNIQUE,
        customer_id INTEGER NOT NULL,
        start_at DATETIME NOT NULL,
        end_at DATETIME NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
        total_rental_fee DECIMAL(12,0) NOT NULL DEFAULT 0,
        total_deposit_fee DECIMAL(12,0) NOT NULL DEFAULT 0,
        total_late_fee DECIMAL(12,0) NOT NULL DEFAULT 0,
        total_damage_fee DECIMAL(12,0) NOT NULL DEFAULT 0,
        notes TEXT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE RESTRICT
    )`,
    `CREATE TABLE IF NOT EXISTS booking_items (
        id INTEGER PRIMARY KEY AUTO_INCREMENT,
        booking_id INTEGER NOT NULL,
        product_id INTEGER NOT NULL,
        quantity INTEGER NOT NULL DEFAULT 1,
        unit_rate DECIMAL(12,0) NOT NULL,
        unit_deposit DECIMAL(12,0) NOT NULL,
        line_total DECIMAL(12,0) NOT NULL,
        FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE,
        FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT
    )`,
    `CREATE TABLE IF NOT EXISTS rental_allocations (
        id INTEGER PRIMARY KEY AUTO_INCREMENT,
        booking_item_id INTEGER NOT NULL,
        asset_id INTEGER NOT NULL,
        handed_over_at DATETIME NULL,
        returned_at DATETIME NULL,
        allocation_status VARCHAR(20) NOT NULL DEFAULT 'RESERVED',
        FOREIGN KEY (booking_item_id) REFERENCES booking_items(id) ON DELETE CASCADE,
        FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE RESTRICT
    )`,
    `CREATE TABLE IF NOT EXISTS inspections (
        id INTEGER PRIMARY KEY AUTO_INCREMENT,
        allocation_id INTEGER NOT NULL,
        inspection_type VARCHAR(20) NOT NULL,
        inspector_id INTEGER NULL,
        checklist_result TEXT NULL,
        condition_notes TEXT NULL,
        damage_fee_proposed DECIMAL(12,0) NOT NULL DEFAULT 0,
        inspected_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (allocation_id) REFERENCES rental_allocations(id) ON DELETE CASCADE,
        FOREIGN KEY (inspector_id) REFERENCES users(id) ON DELETE SET NULL
    )`,
    `CREATE TABLE IF NOT EXISTS payments (
        id INTEGER PRIMARY KEY AUTO_INCREMENT,
        booking_id INTEGER NOT NULL,
        payment_type VARCHAR(30) NOT NULL,
        amount DECIMAL(12,0) NOT NULL,
        payment_method VARCHAR(20) NOT NULL DEFAULT 'CASH',
        reference_code VARCHAR(100) NULL,
        note VARCHAR(255) NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
    )`
];

async function seedDatabase(queryFn) {
    const realImagesMap = [
        [1, '/images/products/sony-a7iv.jpg'],
        [2, '/images/products/canon-r6ii.jpg'],
        [3, '/images/products/fujifilm-xt5.jpg'],
        [4, '/images/products/2470sony.PNG'],
        [5, '/images/products/rf24-70.PNG'],
        [6, '/images/products/sony-70-200-gm2.jpg'],
        [7, '/images/products/dji-rs3-pro.jpg'],
        [8, '/images/products/godox-v860iii.jpg'],
        [9, '/images/products/benro-mach3.jpg'],
        [10, '/images/products/dji-mic-2.jpg']
    ];

    const [existingCats] = await queryFn('SELECT COUNT(*) as cnt FROM categories');
    if (existingCats[0].cnt > 0) {
        for (const [id, imgUrl] of realImagesMap) {
            await queryFn('UPDATE products SET image_url = ? WHERE id = ?', [imgUrl, id]);
        }
        return;
    }

    console.log('Đang nạp dữ liệu mẫu ban đầu cho hệ thống...');

    // 1. Categories
    const categories = [
        [1, 'Máy ảnh (Body)', 'may-anh', 'Các dòng thân máy ảnh DSLR và Mirrorless chuyên nghiệp'],
        [2, 'Ống kính (Lens)', 'ong-kinh', 'Ống kính đa dạng dải tiêu cự cho Sony, Canon, Fujifilm'],
        [3, 'Đèn Flash & Ánh sáng', 'den-flash', 'Đèn Flash Speedlite và đèn LED studio di động'],
        [4, 'Gimbal & Chống rung', 'gimbal', 'Thiết bị chống rung quay phim cầm tay chuyên dụng'],
        [5, 'Chân máy (Tripod)', 'tripod', 'Chân máy ảnh, chân quay phim chịu tải cao'],
        [6, 'Phụ kiện nhiếp ảnh', 'phu-kien', 'Micro thu âm, thẻ nhớ tốc độ cao, pin sạc dự phòng']
    ];
    for (const c of categories) {
        await queryFn('INSERT INTO categories (id, name, slug, description) VALUES (?, ?, ?, ?)', c);
    }

    // 2. Brands
    const brands = [
        [1, 'Sony', 'sony'],
        [2, 'Canon', 'canon'],
        [3, 'Fujifilm', 'fujifilm'],
        [4, 'DJI', 'dji'],
        [5, 'Godox', 'godox'],
        [6, 'Benro', 'benro']
    ];
    for (const b of brands) {
        await queryFn('INSERT INTO brands (id, name, slug) VALUES (?, ?, ?)', b);
    }

    // 3. Products
    const products = [
        [
            1, 1, 1, 'Sony Alpha A7 Mark IV (Body)', 'sony-a7-iv', 450000, 7000000,
            '1 Thân máy, 2 Pin NP-FZ100, 1 Sạc đôi, 1 Dây đeo zin, 1 Nắp body, 1 Túi chống sốc',
            'Máy ảnh Full-frame Hybrid 33MP thế hệ mới, lấy nét Real-time Eye AF, quay phim 4K 60p 10-bit 4:2:2 S-Cinetone.',
            '/images/products/sony-a7iv.jpg'
        ],
        [
            2, 1, 2, 'Canon EOS R6 Mark II (Body)', 'canon-r6-ii', 500000, 8000000,
            '1 Thân máy, 2 Pin LP-E6NH, 1 Sạc zin LC-E6, 1 Dây đeo Canon, 1 Nắp body, 1 Túi đựng',
            'Máy ảnh Mirrorless Full-frame 24.2MP tốc độ chụp liên tiếp 40fps, chống rung IBIS 8-stop, quay 4K 60p.',
            '/images/products/canon-r6ii.jpg'
        ],
        [
            3, 1, 3, 'Fujifilm X-T5 (Body Silver)', 'fujifilm-xt5', 380000, 6000000,
            '1 Thân máy, 2 Pin NP-W235, 1 Củ cáp sạc, 1 Dây đeo, 1 Nắp body, 1 Túi máy',
            'Cảm biến X-Trans CMOS 5 HR 40MP hoài cổ, giả lập màu phim độc quyền, chống rung 5 trục 7-stop.',
            '/images/products/fujifilm-xt5.jpg'
        ],
        [
            4, 2, 1, 'Ống kính Sony FE 24-70mm f/2.8 GM II', 'sony-24-70-gm2', 350000, 5000000,
            '1 Ống kính, 1 Nắp trước, 1 Nắp sau, 1 Hood ALC-SH168, 1 Filter UV, 1 Túi đựng lens',
            'Ống kính zoom đa dụng cao cấp nhất dòng G Master thế hệ 2, siêu gọn nhẹ 695g, nét căng ngay tại f/2.8.',
            '/images/products/2470sony.PNG'
        ],
        [
            5, 2, 2, 'Ống kính Canon RF 24-70mm f/2.8 L IS USM', 'canon-rf-24-70', 350000, 5000000,
            '1 Ống kính, 1 Nắp trước, 1 Nắp sau, 1 Hood EW-88E, 1 Filter bảo vệ, 1 Bao da',
            'Ống kính zoom tiêu chuẩn dòng L cao cấp ngàm RF, tích hợp chống rung quang học 5-stop, lấy nét Nano USM.',
            '/images/products/rf24-70.PNG'
        ],
        [
            6, 2, 1, 'Ống kính Sony FE 70-200mm f/2.8 GM OSS II', 'sony-70-200-gm2', 420000, 6500000,
            '1 Ống kính, 1 Nắp trước, 1 Nắp sau, 1 Hood tròn, 1 Collar gắn tripod, 1 Túi chống sốc',
            'Ống kính tele khẩu lớn thế hệ 2 nhẹ hơn 29%, bắt nét thể thao và sự kiện siêu tốc.',
            '/images/products/sony-70-200-gm2.jpg'
        ],
        [
            7, 4, 4, 'Gimbal DJI RS 3 Pro Combo', 'dji-rs3-pro', 300000, 4000000,
            '1 Thân gimbal carbon, 1 Tay cầm pin BG30, 1 Tripod mini, 1 Motor Focus, 1 Tay cầm Briefcase, 1 Vali',
            'Gimbal chống rung chuyên nghiệp bằng sợi carbon chịu tải 4.5kg, khóa trục tự động, màn hình OLED cảm ứng.',
            '/images/products/dji-rs3-pro.jpg'
        ],
        [
            8, 3, 5, 'Đèn Flash Godox V860III (For Sony/Canon)', 'godox-v860iii', 120000, 1500000,
            '1 Đèn Flash, 1 Pin Li-ion VB26, 1 Đế sạc + cáp, 1 Chân vịt, 1 Tản sáng mini, 1 Bao đựng',
            'Đèn Speedlite TTL công suất GN60, pin Li-ion hồi đèn 1.5 giây, tích hợp đèn LED Modeling Light 10 cấp độ.',
            '/images/products/godox-v860iii.jpg'
        ],
        [
            9, 5, 6, 'Chân máy Benro Mach3 TMA28A + Ballhead B2', 'benro-mach3-tma28a', 80000, 1000000,
            '1 Chân tripod hợp kim, 1 Đầu bi Benro B2, 1 Plate tháo nhanh PU60, 1 Túi đeo có đệm',
            'Chân máy ảnh chuyên dụng chịu tải 14kg, chiều cao tối đa 165cm, cực kỳ vững chắc khi phơi sáng và quay phim.',
            '/images/products/benro-mach3.jpg'
        ],
        [
            10, 6, 4, 'Bộ Micro không dây DJI Mic 2 (2 TX + 1 RX)', 'dji-mic-2', 200000, 3000000,
            '2 Đầu phát TX, 1 Đầu thu RX, 1 Hộp sạc, 2 Bông lọc gió, 1 Cáp 3.5mm, 1 Adapter Type-C & Lightning, 1 Túi đựng',
            'Hệ thống micro thu âm không dây 32-bit float internal recording, khử ồn thông minh, truyền dẫn 250m.',
            '/images/products/dji-mic-2.jpg'
        ]
    ];
    for (const p of products) {
        await queryFn(
            `INSERT INTO products (id, category_id, brand_id, name, slug, daily_rate, deposit_amount, standard_accessories, description, image_url)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            p
        );
    }

    // 4. Assets (Physical items in inventory)
    const assets = [
        [1, 1, 'CAM-A74-01', 'SN3048912', 'Mới 98%, sensor sạch, kính ngắm rõ, cao su nguyên vẹn', 'OUT'],
        [2, 1, 'CAM-A74-02', 'SN3048995', 'Mới 96%, xước dăm nhẹ đáy máy, hoạt động hoàn hảo', 'ACTIVE'],
        [3, 1, 'CAM-A74-03', 'SN3049102', 'Mới 99%, vừa nhập kho, đầy đủ phụ kiện zin', 'ACTIVE'],
        [4, 2, 'CAM-R62-01', 'SN4912041', 'Mới 99%, hoạt động xuất sắc, màn trập 3k shot', 'ACTIVE'],
        [5, 2, 'CAM-R62-02', 'SN4912088', 'Mới 95%, ngoại hình đẹp, sensor sạch sẽ', 'OUT'],
        [6, 3, 'CAM-XT5-01', 'SN5102934', 'Mới 98%, màu bạc đẹp không cấn móp', 'ACTIVE'],
        [7, 4, 'LEN-2470GM-01', 'SN8810294', 'Kính trong veo không mốc rễ, vòng zoom êm', 'OUT'],
        [8, 4, 'LEN-2470GM-02', 'SN8810301', 'Kính đẹp, không trầy xước, có sẵn filter UV', 'ACTIVE'],
        [9, 5, 'LEN-RF2470-01', 'SN7719203', 'Hoạt động hoàn hảo, kính trước sau nguyên zin', 'ACTIVE'],
        [10, 6, 'LEN-70200GM-01', 'SN9920112', 'Kính đẹp, chống rung tốt, vòng focus mượt', 'ACTIVE'],
        [11, 7, 'GIM-RS3P-01', 'SN6610924', 'Trục motor cân bằng tốt, pin cầm 10 tiếng', 'ACTIVE'],
        [12, 7, 'GIM-RS3P-02', 'SN6610988', 'Đang bảo dưỡng cân chỉnh lại trục Roll', 'MAINTENANCE'],
        [13, 8, 'FLA-V860-01', 'SN5519204', 'Choá đèn sáng trắng, hồi đèn nhanh, pin khỏe', 'ACTIVE'],
        [14, 8, 'FLA-V860-02', 'SN5519299', 'Hoạt động tốt, chân gài chắc chắn', 'ACTIVE'],
        [15, 9, 'TRI-BENRO-01', 'SN2210491', 'Các khớp khóa chặt, đầu bi mượt, đủ plate', 'ACTIVE'],
        [16, 10, 'MIC-DJIM2-01', 'SN1190234', '2 TX + 1 RX hoạt động hoàn hảo, hộp sạc đầy đủ', 'ACTIVE']
    ];
    for (const a of assets) {
        await queryFn(
            `INSERT INTO assets (id, product_id, asset_code, serial_number, condition_note, status)
             VALUES (?, ?, ?, ?, ?, ?)`,
            a
        );
    }

    // 5. Users (Mật khẩu demo đơn giản: 123456)
    const users = [
        [1, 'admin', '123456', 'Phạm Phan Phong Phú (Admin)', 'ADMIN', 1],
        [2, 'nhanvien', '123456', 'Nguyễn Hoàng Nhân Viên', 'STAFF', 1],
        [3, 'khachhang', '123456', 'Trần Minh Tuấn', 'CUSTOMER', 1],
        [4, 'lethihoa', '123456', 'Lê Thị Hoa', 'CUSTOMER', 1]
    ];
    for (const u of users) {
        await queryFn(
            `INSERT INTO users (id, username, password_hash, full_name, role, is_active)
             VALUES (?, ?, ?, ?, ?, ?)`,
            u
        );
    }

    // 6. Customers
    const customers = [
        [1, 3, 'Trần Minh Tuấn', '0909123456', '086202001234', 'tranminhtuan@gmail.com', 'Số 45 Nguyễn Huệ, P.2, TP. Vĩnh Long', 'Khách quen chụp ảnh cưới, luôn giữ máy kỹ'],
        [2, 4, 'Lê Thị Hoa', '0918234567', '086203005678', 'lethihoa.media@gmail.com', '112 Phạm Thái Bường, P.4, TP. Vĩnh Long', 'Freelancer quay TikTok & sự kiện'],
        [3, null, 'Nguyễn Quốc Bảo', '0987654321', '086199004321', 'quocbao.photo@gmail.com', '28 Trần Phú, P.4, TP. Vĩnh Long', 'Khách thuê trực tiếp tại cửa hàng'],
        [4, null, 'Đặng Gia Huy', '0939888999', '086201009876', 'giahuy.studio@gmail.com', 'Khu phố 3, Thị trấn Long Hồ, Vĩnh Long', 'Hay thuê combo máy Sony và Gimbal']
    ];
    for (const c of customers) {
        await queryFn(
            `INSERT INTO customers (id, user_id, full_name, phone, id_card, email, address, notes)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            c
        );
    }

    // 7. Sample Bookings (Completed, In-Progress, Overdue, Pending)
    const bookings = [
        // Đơn 1: Đã hoàn tất (Thuê 2 ngày)
        [
            1, 'BK-20261010-001', 1,
            '2026-10-10 08:00:00', '2026-10-12 08:00:00', 'COMPLETED',
            1600000, 12000000, 0, 0,
            'Thuê chụp phóng sự cưới tại Vĩnh Long (2 ngày)'
        ],
        // Đơn 2: Đang thuê trong hạn
        [
            2, 'BK-20261016-002', 2,
            '2026-10-16 09:00:00', '2026-10-18 09:00:00', 'IN_PROGRESS',
            1600000, 12000000, 0, 0,
            'Quay TVC quảng cáo sản phẩm (2 ngày)'
        ],
        // Đơn 3: Đang thuê nhưng đã QUÁ HẠN trả (để demo tính phí trễ tự động)
        [
            3, 'BK-20261014-003', 3,
            '2026-10-14 14:00:00', '2026-10-16 14:00:00', 'IN_PROGRESS',
            1000000, 8000000, 0, 0,
            'Thuê chụp kỷ yếu ngoại tỉnh, khách báo về trễ'
        ],
        // Đơn 4: Khách đặt online đang chờ duyệt
        [
            4, 'BK-20261017-004', 4,
            '2026-10-19 08:00:00', '2026-10-20 08:00:00', 'PENDING',
            500000, 7000000, 0, 0,
            'Đặt trước Gimbal và Micro quay sự kiện khai trương'
        ]
    ];
    for (const bk of bookings) {
        await queryFn(
            `INSERT INTO bookings (id, booking_code, customer_id, start_at, end_at, status, total_rental_fee, total_deposit_fee, total_late_fee, total_damage_fee, notes)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            bk
        );
    }

    // 8. Booking Items
    const items = [
        // Đơn 1: Sony A7IV (450k x 2) + Lens 24-70 GM2 (350k x 2) = 1.600.000
        [1, 1, 1, 1, 450000, 7000000, 900000],
        [2, 1, 4, 1, 350000, 5000000, 700000],
        // Đơn 2: Sony A7IV (450k x 2) + Lens 24-70 GM2 (350k x 2) = 1.600.000
        [3, 2, 1, 1, 450000, 7000000, 900000],
        [4, 2, 4, 1, 350000, 5000000, 700000],
        // Đơn 3: Canon R6 II (500k x 2) = 1.000.000
        [5, 3, 2, 1, 500000, 8000000, 1000000],
        // Đơn 4: Gimbal RS3 Pro (300k) + DJI Mic 2 (200k) = 500.000
        [6, 4, 7, 1, 300000, 4000000, 300000],
        [7, 4, 10, 1, 200000, 3000000, 200000]
    ];
    for (const it of items) {
        await queryFn(
            `INSERT INTO booking_items (id, booking_id, product_id, quantity, unit_rate, unit_deposit, line_total)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            it
        );
    }

    // 9. Rental Allocations
    const allocations = [
        [1, 1, 2, '2026-10-10 08:05:00', '2026-10-12 07:50:00', 'RETURNED'],
        [2, 2, 8, '2026-10-10 08:05:00', '2026-10-12 07:50:00', 'RETURNED'],
        [3, 3, 1, '2026-10-16 09:00:00', null, 'OUT'],
        [4, 4, 7, '2026-10-16 09:00:00', null, 'OUT'],
        [5, 5, 5, '2026-10-14 14:00:00', null, 'OUT'],
        [6, 6, 11, null, null, 'RESERVED'],
        [7, 7, 16, null, null, 'RESERVED']
    ];
    for (const al of allocations) {
        await queryFn(
            `INSERT INTO rental_allocations (id, booking_item_id, asset_id, handed_over_at, returned_at, allocation_status)
             VALUES (?, ?, ?, ?, ?, ?)`,
            al
        );
    }

    // 10. Inspections
    const inspections = [
        [
            1, 1, 'HANDOVER', 2,
            JSON.stringify({ body: 'PASS', sensor: 'PASS', battery_qty: 2, charger: 'PASS', strap: 'PASS', cap: 'PASS' }),
            'Bàn giao máy CAM-A74-02 hoạt động tốt, đủ 2 pin FZ100, sạc đôi, nắp body.', 0, '2026-10-10 08:05:00'
        ],
        [
            2, 2, 'HANDOVER', 2,
            JSON.stringify({ glass_front: 'PASS', glass_rear: 'PASS', hood: 'PASS', cap_front: 'PASS', cap_rear: 'PASS', pouch: 'PASS' }),
            'Bàn giao ống kính LEN-2470GM-02 kính trong, đủ cáp trước sau và hood.', 0, '2026-10-10 08:05:00'
        ],
        [
            3, 1, 'RETURN', 2,
            JSON.stringify({ body: 'PASS', sensor: 'PASS', battery_qty: 2, charger: 'PASS', strap: 'PASS', cap: 'PASS' }),
            'Khách trả máy đúng hạn, sensor sạch, ngoại hình nguyên vẹn như lúc giao.', 0, '2026-10-12 07:50:00'
        ],
        [
            4, 2, 'RETURN', 2,
            JSON.stringify({ glass_front: 'PASS', glass_rear: 'PASS', hood: 'PASS', cap_front: 'PASS', cap_rear: 'PASS', pouch: 'PASS' }),
            'Ống kính trả đủ phụ kiện, không trầy xước.', 0, '2026-10-12 07:50:00'
        ],
        [
            5, 3, 'HANDOVER', 2,
            JSON.stringify({ body: 'PASS', sensor: 'PASS', battery_qty: 2, charger: 'PASS', strap: 'PASS', cap: 'PASS' }),
            'Đã kiểm tra cùng khách Lê Thị Hoa: Máy CAM-A74-01 mới 98%, sensor sạch, đủ 2 pin + sạc.', 0, '2026-10-16 09:00:00'
        ],
        [
            6, 4, 'HANDOVER', 2,
            JSON.stringify({ glass_front: 'PASS', glass_rear: 'PASS', hood: 'PASS', cap_front: 'PASS', cap_rear: 'PASS', pouch: 'PASS' }),
            'Đã kiểm tra ống kính LEN-2470GM-01: Kính đẹp, đủ hood và filter UV.', 0, '2026-10-16 09:00:00'
        ],
        [
            7, 5, 'HANDOVER', 1,
            JSON.stringify({ body: 'PASS', sensor: 'PASS', battery_qty: 2, charger: 'PASS', strap: 'PASS', cap: 'PASS' }),
            'Bàn giao máy Canon R6 II (CAM-R62-02) đủ 2 pin LP-E6NH, sạc zin, dây đeo.', 0, '2026-10-14 14:00:00'
        ]
    ];
    for (const ins of inspections) {
        await queryFn(
            `INSERT INTO inspections (id, allocation_id, inspection_type, inspector_id, checklist_result, condition_notes, damage_fee_proposed, inspected_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            ins
        );
    }

    // 11. Payments
    const payments = [
        // Đơn 1: Thu tiền thuê, thu cọc, hoàn cọc
        [1, 1, 'RENTAL_PAYMENT', 1600000, 'BANK_TRANSFER', 'VCB-9920182', 'Thu đủ phí thuê 2 ngày', '2026-10-10 08:00:00'],
        [2, 1, 'DEPOSIT_COLLECT', 12000000, 'BANK_TRANSFER', 'VCB-9920182', 'Nhận tiền cọc bảo đảm thiết bị', '2026-10-10 08:00:00'],
        [3, 1, 'DEPOSIT_REFUND', 12000000, 'BANK_TRANSFER', 'VCB-OUT-1102', 'Hoàn trả 100% tiền cọc sau khi kiểm tra máy đạt', '2026-10-12 08:00:00'],
        // Đơn 2: Đã thu tiền thuê + tiền cọc lúc nhận máy
        [4, 2, 'RENTAL_PAYMENT', 1600000, 'BANK_TRANSFER', 'MB-8839201', 'Thu tiền thuê lúc bàn giao máy', '2026-10-16 09:00:00'],
        [5, 2, 'DEPOSIT_COLLECT', 12000000, 'BANK_TRANSFER', 'MB-8839201', 'Thu tiền cọc Sony A7IV + 24-70 GM2', '2026-10-16 09:00:00'],
        // Đơn 3: Đã thu tiền thuê + tiền cọc lúc nhận máy
        [6, 3, 'RENTAL_PAYMENT', 1000000, 'CASH', 'PT-2026-003', 'Thu tiền mặt phí thuê 2 ngày', '2026-10-14 14:00:00'],
        [7, 3, 'DEPOSIT_COLLECT', 8000000, 'BANK_TRANSFER', 'TCB-7718294', 'Thu tiền cọc Canon R6 Mark II', '2026-10-14 14:00:00']
    ];
    for (const pm of payments) {
        await queryFn(
            `INSERT INTO payments (id, booking_id, payment_type, amount, payment_method, reference_code, note, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            pm
        );
    }

    console.log('Hoàn tất nạp dữ liệu mẫu!');
}

async function initDatabase() {
    // 1. Try connecting to MySQL first
    try {
        const mysql = require('mysql2/promise');
        const tempConn = await mysql.createConnection({
            host: process.env.DB_HOST || '127.0.0.1',
            port: Number(process.env.DB_PORT || 3306),
            user: process.env.DB_USER || 'root',
            password: process.env.DB_PASSWORD || '',
            connectTimeout: 1500
        });
        const dbName = process.env.DB_NAME || 'camera_rental_db';
        await tempConn.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
        await tempConn.end();

        mysqlPool = mysql.createPool({
            host: process.env.DB_HOST || '127.0.0.1',
            port: Number(process.env.DB_PORT || 3306),
            user: process.env.DB_USER || 'root',
            password: process.env.DB_PASSWORD || '',
            database: dbName,
            waitForConnections: true,
            connectionLimit: 10
        });

        engineType = 'mysql';
        console.log('Đã kết nối thành công tới Hệ quản trị CSDL MySQL!');

        for (const ddl of SCHEMA_TABLES) {
            await mysqlPool.query(ddl);
        }
        await seedDatabase((sql, params = []) => mysqlPool.query(sql, params));
        return;
    } catch (err) {
        // Fallback to Node.js built-in SQLite so the app works immediately without requiring XAMPP to be running
        const { DatabaseSync } = require('node:sqlite');
        const sqlitePath = path.join(dbDir, 'camera_rental.sqlite');
        sqliteDb = new DatabaseSync(sqlitePath);
        sqliteDb.exec('PRAGMA foreign_keys = ON;');
        engineType = 'sqlite';
        console.log('Chế độ CSDL: Đang sử dụng SQL Engine tích hợp (database/camera_rental.sqlite). Khi bạn bật MySQL/XAMPP, hệ thống sẽ tự động kết nối MySQL.');

        for (const ddl of SCHEMA_TABLES) {
            const sqliteDdl = ddl.replace(/INTEGER PRIMARY KEY AUTO_INCREMENT/gi, 'INTEGER PRIMARY KEY AUTOINCREMENT');
            sqliteDb.exec(sqliteDdl);
        }
        await seedDatabase(query);
    }
}

async function query(sql, params = []) {
    if (engineType === 'mysql' && mysqlPool) {
        return await mysqlPool.query(sql, params);
    }

    const trimmed = sql.trim();
    const isSelect = /^SELECT\b/i.test(trimmed);
    const stmt = sqliteDb.prepare(sql);
    const cleanParams = params.map(p => (p === undefined ? null : p));

    if (isSelect) {
        const rows = stmt.all(...cleanParams).map(r => ({ ...r }));
        return [rows];
    } else {
        const result = stmt.run(...cleanParams);
        return [{
            insertId: Number(result.lastInsertRowid || 0),
            affectedRows: Number(result.changes || 0)
        }];
    }
}

function getEngineInfo() {
    return engineType === 'mysql'
        ? 'MySQL Server (camera_rental_db)'
        : 'Relational SQL Engine (Localhost Ready)';
}

module.exports = {
    initDatabase,
    query,
    getEngineInfo
};

const express = require('express');
const session = require('express-session');
const path = require('path');
require('dotenv').config();

const db = require('./config/db');

const app = express();
const PORT = process.env.PORT || 3000;

// Cấu hình View Engine EJS
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Middleware xử lý dữ liệu form và file tĩnh
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Cấu hình Session
app.use(session({
    secret: process.env.SESSION_SECRET || 'camera_rental_secret_110124148',
    resave: false,
    saveUninitialized: false,
    cookie: {
        maxAge: 1000 * 60 * 60 * 24 // 24 giờ
    }
}));

// Hàm lấy thời gian mặc định cho giỏ thuê (08:00 ngày mai -> 08:00 ngày mốt)
function getDefaultRentalDates() {
    const now = new Date();
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 8, 0, 0);
    const nextDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2, 8, 0, 0);
    const toLocalInput = (d) => {
        const pad = (n) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    };
    return {
        start_at: toLocalInput(tomorrow),
        end_at: toLocalInput(nextDay)
    };
}

// Middleware truyền biến dùng chung (res.locals) cho toàn bộ EJS Views
app.use((req, res, next) => {
    if (!req.session.cart) {
        req.session.cart = [];
    }
    if (!req.session.cartDates) {
        req.session.cartDates = getDefaultRentalDates();
    }

    res.locals.user = req.session.user || null;
    res.locals.cart = req.session.cart;
    res.locals.cartDates = req.session.cartDates;
    res.locals.dbEngine = db.getEngineInfo();

    // Flash messages
    res.locals.flash = {
        success: req.session.flashSuccess || null,
        error: req.session.flashError || null
    };
    delete req.session.flashSuccess;
    delete req.session.flashError;

    // Helpers định dạng tiền tệ VND và thời gian
    res.locals.formatCurrency = (val) => {
        const num = Number(val || 0);
        return new Intl.NumberFormat('vi-VN').format(Math.round(num)) + ' ₫';
    };

    res.locals.formatDateTime = (dt) => {
        if (!dt) return '—';
        const d = new Date(String(dt).replace(' ', 'T'));
        if (isNaN(d.getTime())) return String(dt);
        const pad = (n) => String(n).padStart(2, '0');
        return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    };

    res.locals.calcRentalDays = (start, end) => {
        if (!start || !end) return 1;
        const s = new Date(String(start).replace(' ', 'T'));
        const e = new Date(String(end).replace(' ', 'T'));
        const diffHours = (e - s) / (1000 * 60 * 60);
        if (isNaN(diffHours) || diffHours <= 0) return 1;
        return Math.max(1, Math.ceil(diffHours / 24));
    };

    next();
});

// Nạp Routes sau khi các file route sẵn sàng
const clientRoutes = require('./routes/clientRoutes');
const adminRoutes = require('./routes/adminRoutes');

app.use('/', clientRoutes);
app.use('/admin', adminRoutes);

// Xử lý lỗi 404
app.use((req, res) => {
    res.status(404).send(`
        <!DOCTYPE html>
        <html lang="vi">
        <head>
            <meta charset="UTF-8">
            <title>404 - Không tìm thấy trang</title>
            <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet">
        </head>
        <body class="bg-light d-flex align-items-center justify-content-center" style="min-height:100vh;">
            <div class="text-center p-5 bg-white rounded-4 shadow-sm">
                <h1 class="display-4 fw-bold text-primary">404</h1>
                <p class="lead text-muted mb-4">Trang bạn yêu cầu không tồn tại hoặc đã được di chuyển.</p>
                <a href="/" class="btn btn-primary px-4">Về Trang Chủ</a>
                <a href="/admin" class="btn btn-outline-secondary px-4 ms-2">Trang Quản Trị</a>
            </div>
        </body>
        </html>
    `);
});

// Xử lý lỗi hệ thống
app.use((err, req, res, next) => {
    console.error('Server Error:', err);
    res.status(500).send(`
        <!DOCTYPE html>
        <html lang="vi">
        <head>
            <meta charset="UTF-8">
            <title>Lỗi hệ thống</title>
            <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet">
        </head>
        <body class="bg-light d-flex align-items-center justify-content-center" style="min-height:100vh;">
            <div class="p-5 bg-white rounded-4 shadow-sm" style="max-width:650px;">
                <h3 class="text-danger fw-bold mb-3">Đã xảy ra lỗi khi xử lý yêu cầu</h3>
                <pre class="bg-light p-3 rounded text-danger small">${err.message}</pre>
                <a href="javascript:history.back()" class="btn btn-secondary">Quay lại</a>
                <a href="/" class="btn btn-primary ms-2">Trang chủ</a>
            </div>
        </body>
        </html>
    `);
});

async function startServer() {
    await db.initDatabase();
    app.listen(PORT, () => {
        console.log('================================================================');
        console.log(' HỆ THỐNG QUẢN LÝ CHO THUÊ THIẾT BỊ MÁY ẢNH & PHỤ KIỆN NHIẾP ẢNH');
        console.log(' SV thực hiện: Phạm Phan Phong Phú - MSSV: 110124148 - Lớp: DA24TTA');
        console.log(' GVHD: ThS. Dương Ngọc Vân Khanh');
        console.log(` Website Khách hàng : http://localhost:${PORT}`);
        console.log(` Trang Quản trị     : http://localhost:${PORT}/admin`);
        console.log('================================================================');
    });
}

startServer();

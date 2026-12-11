const db = require('../config/db');

/**
 * Chuyển đổi Date hoặc chuỗi ngày giờ sang định dạng chuẩn SQL 'YYYY-MM-DD HH:mm:ss'
 * Tương thích hoàn toàn với cả MySQL và SQLite
 */
function toSqlDateTime(dateInput = new Date()) {
    if (typeof dateInput === 'string') {
        const trimmed = dateInput.trim();
        if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)) {
            return trimmed;
        }
        if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(trimmed)) {
            const normalized = trimmed.replace('T', ' ');
            return normalized.length === 16 ? `${normalized}:00` : normalized.slice(0, 19);
        }
        if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
            return `${trimmed} 08:00:00`;
        }
    }
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    const validDate = isNaN(d.getTime()) ? new Date() : d;
    const pad = (n) => String(n).padStart(2, '0');
    return `${validDate.getFullYear()}-${pad(validDate.getMonth() + 1)}-${pad(validDate.getDate())} ${pad(validDate.getHours())}:${pad(validDate.getMinutes())}:${pad(validDate.getSeconds())}`;
}

/**
 * Tạo slug chuẩn tiếng Việt không dấu
 */
function slugify(str = '') {
    return String(str)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D')
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9\s-]/g, '')
        .replace(/[\s_-]+/g, '-')
        .replace(/^-+|-+$/g, '');
}

/**
 * Lưu thông báo flash vào session (tương thích với app.js và views)
 */
function setFlash(req, type, message) {
    if (req && req.session) {
        req.session.flash = { type, message };
        if (type === 'error') {
            req.session.flashError = message;
        } else {
            req.session.flashSuccess = message;
        }
    }
}

/**
 * Parse chuỗi JSON checklist an toàn
 */
function parseChecklist(raw) {
    if (!raw) return {};
    if (typeof raw === 'object') return raw;
    try {
        return JSON.parse(raw);
    } catch (e) {
        return { raw_note: String(raw) };
    }
}

/**
 * Tính số ngày thuê (tối thiểu 1 ngày)
 */
function calculateRentalDays(startAt, endAt) {
    const start = new Date(String(startAt).replace(' ', 'T'));
    const end = new Date(String(endAt).replace(' ', 'T'));
    if (isNaN(start.getTime()) || isNaN(end.getTime())) return 1;
    const diffMs = end.getTime() - start.getTime();
    return Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
}

/**
 * Kiểm tra phiếu thuê có đang quá hạn trả hay không
 */
function checkIsOverdue(booking, now = new Date()) {
    if (!booking || booking.status !== 'IN_PROGRESS') return false;
    const end = new Date(String(booking.end_at).replace(' ', 'T'));
    if (isNaN(end.getTime())) return false;
    return end.getTime() < now.getTime();
}

// ============================================================================
// 1. DASHBOARD TỔNG QUAN (GET /admin)
// ============================================================================
exports.getDashboard = async (req, res) => {
    try {
        const now = new Date();
        const currentTimeSql = toSqlDateTime(now);

        const [[prodCountRow]] = await db.query('SELECT COUNT(*) AS cnt FROM products');
        const [[assetTotalRow]] = await db.query('SELECT COUNT(*) AS cnt FROM assets');
        const [[assetActiveRow]] = await db.query("SELECT COUNT(*) AS cnt FROM assets WHERE status = 'ACTIVE'");
        const [[assetRentedRow]] = await db.query("SELECT COUNT(*) AS cnt FROM assets WHERE status = 'OUT'");
        const [[assetMaintRow]] = await db.query("SELECT COUNT(*) AS cnt FROM assets WHERE status IN ('MAINTENANCE', 'INSPECTION')");

        const [[activeBkRow]] = await db.query("SELECT COUNT(*) AS cnt FROM bookings WHERE status = 'IN_PROGRESS'");
        const [[pendingBkRow]] = await db.query("SELECT COUNT(*) AS cnt FROM bookings WHERE status = 'PENDING'");
        const [[overdueBkRow]] = await db.query(
            "SELECT COUNT(*) AS cnt FROM bookings WHERE status = 'IN_PROGRESS' AND end_at < ?",
            [currentTimeSql]
        );

        const [paymentSums] = await db.query(
            'SELECT payment_type, COALESCE(SUM(amount), 0) AS total_amount FROM payments GROUP BY payment_type'
        );

        const payMap = {
            RENTAL_PAYMENT: 0,
            DEPOSIT_COLLECT: 0,
            DEPOSIT_DEDUCT: 0,
            DEPOSIT_REFUND: 0,
            EXTRA_FEE: 0,
            PENALTY_DEDUCT: 0
        };
        for (const row of paymentSums) {
            payMap[row.payment_type] = Number(row.total_amount || 0);
        }

        const totalRevenue = payMap.RENTAL_PAYMENT + payMap.DEPOSIT_DEDUCT + payMap.EXTRA_FEE + payMap.PENALTY_DEDUCT;
        const holdingDeposit = Math.max(0, payMap.DEPOSIT_COLLECT - payMap.DEPOSIT_REFUND - payMap.DEPOSIT_DEDUCT);

        const stats = {
            totalProducts: Number(prodCountRow?.cnt || 0),
            totalAssets: Number(assetTotalRow?.cnt || 0),
            activeAssets: Number(assetActiveRow?.cnt || 0),
            rentedAssets: Number(assetRentedRow?.cnt || 0),
            maintenanceAssets: Number(assetMaintRow?.cnt || 0),
            activeBookings: Number(activeBkRow?.cnt || 0),
            pendingBookings: Number(pendingBkRow?.cnt || 0),
            overdueBookings: Number(overdueBkRow?.cnt || 0),
            totalRevenue,
            holdingDeposit
        };

        // Danh sách phiếu thuê cần chú ý / gần đây
        const [recentRows] = await db.query(
            `SELECT b.*,
                    c.full_name AS customer_name,
                    c.phone AS customer_phone,
                    c.id_card AS customer_id_card
             FROM bookings b
             JOIN customers c ON b.customer_id = c.id
             ORDER BY b.id DESC
             LIMIT 10`
        );

        // Lấy thông tin tóm tắt thiết bị cho từng đơn
        const [allBookingItems] = await db.query(
            `SELECT bi.booking_id, bi.quantity, p.name AS product_name
             FROM booking_items bi
             JOIN products p ON bi.product_id = p.id`
        );
        const itemSummaryMap = {};
        for (const it of allBookingItems) {
            if (!itemSummaryMap[it.booking_id]) itemSummaryMap[it.booking_id] = [];
            itemSummaryMap[it.booking_id].push(`${it.product_name} (x${it.quantity})`);
        }

        const recentBookings = recentRows.map((b) => ({
            ...b,
            full_name: b.customer_name,
            phone: b.customer_phone,
            rental_days: calculateRentalDays(b.start_at, b.end_at),
            is_overdue: checkIsOverdue(b, now),
            equipment_summary: (itemSummaryMap[b.id] || []).join(', ')
        }));

        // Danh sách các đơn đang quá hạn trả
        const [overdueRows] = await db.query(
            `SELECT b.*,
                    c.full_name AS customer_name,
                    c.phone AS customer_phone,
                    c.id_card AS customer_id_card
             FROM bookings b
             JOIN customers c ON b.customer_id = c.id
             WHERE b.status = 'IN_PROGRESS' AND b.end_at < ?
             ORDER BY b.end_at ASC`,
            [currentTimeSql]
        );

        const overdueList = overdueRows.map((b) => {
            const endAtDate = new Date(String(b.end_at).replace(' ', 'T'));
            const diffHours = Math.max(1, Math.round((now.getTime() - endAtDate.getTime()) / (1000 * 60 * 60)));
            const lateDays = Math.max(1, Math.ceil((now.getTime() - endAtDate.getTime() - 30 * 60 * 1000) / (1000 * 60 * 60 * 24)));
            return {
                ...b,
                full_name: b.customer_name,
                phone: b.customer_phone,
                is_overdue: true,
                overdue_hours: diffHours,
                late_days: lateDays,
                equipment_summary: (itemSummaryMap[b.id] || []).join(', ')
            };
        });

        res.render('admin/dashboard', {
            title: 'Tổng quan Vận hành Cửa hàng',
            page: 'dashboard',
            stats,
            recentBookings,
            overdueList
        });
    } catch (error) {
        console.error('Lỗi tại getDashboard:', error);
        res.status(500).send('Đã xảy ra lỗi khi tải trang Dashboard Quản trị.');
    }
};

// ============================================================================
// 2. QUẢN LÝ THIẾT BỊ, DANH MỤC & KHO MÁY VẬT LÝ
// ============================================================================
exports.getEquipment = async (req, res) => {
    try {
        const category_id = req.query.category_id ? String(req.query.category_id).trim() : '';
        const brand_id = req.query.brand_id ? String(req.query.brand_id).trim() : '';
        const status = req.query.status ? String(req.query.status).trim() : '';
        const q = (req.query.q || req.query.search || '').trim();

        const [categories] = await db.query(
            `SELECT c.*,
                    (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id) AS product_count
             FROM categories c
             ORDER BY c.id ASC`
        );

        const [brands] = await db.query(
            `SELECT b.*,
                    (SELECT COUNT(*) FROM products p WHERE p.brand_id = b.id) AS product_count
             FROM brands b
             ORDER BY b.id ASC`
        );

        // Lấy danh sách mẫu thiết bị (products) kèm số lượng máy vật lý
        let productSql = `
            SELECT p.*,
                   c.name AS category_name,
                   b.name AS brand_name,
                   (SELECT COUNT(*) FROM assets a WHERE a.product_id = p.id) AS total_assets,
                   (SELECT COUNT(*) FROM assets a WHERE a.product_id = p.id AND a.status = 'ACTIVE') AS active_assets,
                   (SELECT COUNT(*) FROM assets a WHERE a.product_id = p.id AND a.status = 'ACTIVE') AS available_assets,
                   (SELECT COUNT(*) FROM assets a WHERE a.product_id = p.id AND a.status = 'OUT') AS rented_assets,
                   (SELECT COUNT(*) FROM assets a WHERE a.product_id = p.id AND a.status IN ('MAINTENANCE', 'INSPECTION')) AS maintenance_assets
            FROM products p
            JOIN categories c ON p.category_id = c.id
            JOIN brands b ON p.brand_id = b.id
            WHERE 1 = 1
        `;
        const productParams = [];

        if (category_id) {
            productSql += ' AND p.category_id = ?';
            productParams.push(Number(category_id));
        }
        if (brand_id) {
            productSql += ' AND p.brand_id = ?';
            productParams.push(Number(brand_id));
        }
        if (q) {
            productSql += ' AND (p.name LIKE ? OR p.standard_accessories LIKE ? OR c.name LIKE ? OR b.name LIKE ?)';
            const likeQ = `%${q}%`;
            productParams.push(likeQ, likeQ, likeQ, likeQ);
        }
        productSql += ' ORDER BY p.id DESC';

        const [products] = await db.query(productSql, productParams);

        // Lấy danh sách máy vật lý (assets) kèm thông tin mẫu thiết bị, danh mục, hãng
        let assetSql = `
            SELECT a.*,
                   p.name AS product_name,
                   p.daily_rate,
                   p.deposit_amount,
                   p.standard_accessories,
                   p.image_url,
                   p.category_id,
                   p.brand_id,
                   c.name AS category_name,
                   b.name AS brand_name
            FROM assets a
            JOIN products p ON a.product_id = p.id
            JOIN categories c ON p.category_id = c.id
            JOIN brands b ON p.brand_id = b.id
            WHERE 1 = 1
        `;
        const assetParams = [];

        if (category_id) {
            assetSql += ' AND p.category_id = ?';
            assetParams.push(Number(category_id));
        }
        if (brand_id) {
            assetSql += ' AND p.brand_id = ?';
            assetParams.push(Number(brand_id));
        }
        if (status) {
            assetSql += ' AND a.status = ?';
            assetParams.push(status);
        }
        if (q) {
            assetSql += ' AND (a.asset_code LIKE ? OR a.serial_number LIKE ? OR p.name LIKE ? OR a.condition_note LIKE ?)';
            const likeQ = `%${q}%`;
            assetParams.push(likeQ, likeQ, likeQ, likeQ);
        }
        assetSql += ' ORDER BY a.id DESC';

        const [assets] = await db.query(assetSql, assetParams);

        res.render('admin/equipment', {
            title: 'Quản lý Thiết bị, Danh mục & Kho máy vật lý',
            page: 'equipment',
            categories,
            brands,
            products,
            assets,
            filters: { category_id, brand_id, status, q }
        });
    } catch (error) {
        console.error('Lỗi tại getEquipment:', error);
        res.status(500).send('Đã xảy ra lỗi khi tải trang Quản lý thiết bị.');
    }
};

exports.createCategory = async (req, res) => {
    try {
        const name = (req.body.name || '').trim();
        const description = (req.body.description || '').trim() || null;
        let slug = (req.body.slug || '').trim() || slugify(name);

        if (!name) {
            setFlash(req, 'error', 'Vui lòng nhập tên danh mục thiết bị.');
            return res.redirect('/admin/equipment');
        }

        const [existing] = await db.query('SELECT id FROM categories WHERE slug = ?', [slug]);
        if (existing.length > 0) {
            slug = `${slug}-${Date.now().toString().slice(-4)}`;
        }

        await db.query(
            'INSERT INTO categories (name, slug, description) VALUES (?, ?, ?)',
            [name, slug, description]
        );

        setFlash(req, 'success', `Đã thêm danh mục "${name}" thành công.`);
        res.redirect('/admin/equipment');
    } catch (error) {
        console.error('Lỗi tại createCategory:', error);
        setFlash(req, 'error', 'Không thể thêm danh mục thiết bị mới.');
        res.redirect('/admin/equipment');
    }
};

exports.createBrand = async (req, res) => {
    try {
        const name = (req.body.name || '').trim();
        let slug = (req.body.slug || '').trim() || slugify(name);

        if (!name) {
            setFlash(req, 'error', 'Vui lòng nhập tên thương hiệu / hãng sản xuất.');
            return res.redirect('/admin/equipment');
        }

        const [existing] = await db.query('SELECT id FROM brands WHERE slug = ?', [slug]);
        if (existing.length > 0) {
            slug = `${slug}-${Date.now().toString().slice(-4)}`;
        }

        await db.query('INSERT INTO brands (name, slug) VALUES (?, ?)', [name, slug]);

        setFlash(req, 'success', `Đã thêm thương hiệu "${name}" thành công.`);
        res.redirect('/admin/equipment');
    } catch (error) {
        console.error('Lỗi tại createBrand:', error);
        setFlash(req, 'error', 'Không thể thêm thương hiệu mới.');
        res.redirect('/admin/equipment');
    }
};

exports.createProduct = async (req, res) => {
    try {
        const category_id = Number(req.body.category_id || 1);
        const brand_id = Number(req.body.brand_id || 1);
        const name = (req.body.name || '').trim();
        const daily_rate = Math.max(0, Number(req.body.daily_rate || 0));
        const deposit_amount = Math.max(0, Number(req.body.deposit_amount || 0));
        const standard_accessories = (req.body.standard_accessories || '').trim() || '1 Thiết bị chính, Pin, Sạc, Nắp đậy, Túi bảo vệ';
        const description = (req.body.description || '').trim() || null;

        if (!name) {
            setFlash(req, 'error', 'Vui lòng nhập tên mẫu thiết bị.');
            return res.redirect('/admin/equipment');
        }

        let slug = (req.body.slug || '').trim() || slugify(name);
        const [existing] = await db.query('SELECT id FROM products WHERE slug = ?', [slug]);
        if (existing.length > 0) {
            slug = `${slug}-${Date.now().toString().slice(-4)}`;
        }

        const defaultImagesByCat = {
            1: '/images/products/sony-a7iv.jpg',
            2: '/images/products/2470sony.PNG',
            3: '/images/products/godox-v860iii.jpg',
            4: '/images/products/dji-rs3-pro.jpg',
            5: '/images/products/benro-mach3.jpg',
            6: '/images/products/dji-mic-2.jpg'
        };
        const image_url = (req.body.image_url || '').trim() || defaultImagesByCat[category_id] || '/images/products/sony-a7iv.jpg';

        const [insertResult] = await db.query(
            `INSERT INTO products (category_id, brand_id, name, slug, daily_rate, deposit_amount, standard_accessories, description, image_url, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [category_id, brand_id, name, slug, daily_rate, deposit_amount, standard_accessories, description, image_url, toSqlDateTime()]
        );

        const productId = insertResult.insertId;

        // Nếu người dùng nhập luôn mã máy vật lý đầu tiên khi tạo mẫu thiết bị
        const initialAssetCode = (req.body.initial_asset_code || req.body.asset_code || '').trim();
        const initialSerial = (req.body.initial_serial || req.body.serial_number || '').trim() || null;
        const initialCondition = (req.body.initial_condition_note || '').trim() || 'Mới 99%, hoạt động hoàn hảo, đầy đủ phụ kiện chuẩn';

        if (initialAssetCode && productId) {
            await db.query(
                `INSERT INTO assets (product_id, asset_code, serial_number, condition_note, status, created_at)
                 VALUES (?, ?, ?, ?, 'ACTIVE', ?)`,
                [productId, initialAssetCode, initialSerial, initialCondition, toSqlDateTime()]
            );
            setFlash(req, 'success', `Đã thêm mẫu thiết bị "${name}" và nhập kho máy vật lý "${initialAssetCode}" thành công.`);
        } else {
            setFlash(req, 'success', `Đã thêm mẫu thiết bị "${name}" thành công.`);
        }

        res.redirect('/admin/equipment');
    } catch (error) {
        console.error('Lỗi tại createProduct:', error);
        setFlash(req, 'error', 'Không thể thêm mẫu thiết bị mới. Vui lòng kiểm tra lại thông tin.');
        res.redirect('/admin/equipment');
    }
};

exports.updateProduct = async (req, res) => {
    try {
        const productId = Number(req.params.id);
        const [rows] = await db.query('SELECT * FROM products WHERE id = ?', [productId]);
        if (rows.length === 0) {
            setFlash(req, 'error', 'Không tìm thấy mẫu thiết bị cần cập nhật.');
            return res.redirect('/admin/equipment');
        }

        const current = rows[0];
        const category_id = req.body.category_id ? Number(req.body.category_id) : current.category_id;
        const brand_id = req.body.brand_id ? Number(req.body.brand_id) : current.brand_id;
        const name = req.body.name !== undefined && req.body.name.trim() !== '' ? req.body.name.trim() : current.name;
        const daily_rate = req.body.daily_rate !== undefined ? Math.max(0, Number(req.body.daily_rate)) : current.daily_rate;
        const deposit_amount = req.body.deposit_amount !== undefined ? Math.max(0, Number(req.body.deposit_amount)) : current.deposit_amount;
        const standard_accessories = req.body.standard_accessories !== undefined ? req.body.standard_accessories.trim() : current.standard_accessories;
        const description = req.body.description !== undefined ? req.body.description.trim() : current.description;
        const image_url = req.body.image_url !== undefined && req.body.image_url.trim() !== '' ? req.body.image_url.trim() : current.image_url;

        await db.query(
            `UPDATE products
             SET category_id = ?, brand_id = ?, name = ?, daily_rate = ?, deposit_amount = ?,
                 standard_accessories = ?, description = ?, image_url = ?
             WHERE id = ?`,
            [category_id, brand_id, name, daily_rate, deposit_amount, standard_accessories, description, image_url, productId]
        );

        setFlash(req, 'success', `Đã cập nhật thông tin mẫu thiết bị "${name}".`);
        res.redirect('/admin/equipment');
    } catch (error) {
        console.error('Lỗi tại updateProduct:', error);
        setFlash(req, 'error', 'Không thể cập nhật thông tin mẫu thiết bị.');
        res.redirect('/admin/equipment');
    }
};

exports.createAsset = async (req, res) => {
    try {
        const product_id = Number(req.body.product_id);
        const asset_code = (req.body.asset_code || '').trim().toUpperCase();
        const serial_number = (req.body.serial_number || '').trim() || null;
        const condition_note = (req.body.condition_note || '').trim() || 'Mới 98%, hoạt động tốt, đầy đủ phụ kiện chuẩn';
        const status = (req.body.status || 'ACTIVE').trim();

        if (!product_id || !asset_code) {
            setFlash(req, 'error', 'Vui lòng chọn mẫu thiết bị và nhập Mã tài sản (Asset Code).');
            return res.redirect('/admin/equipment');
        }

        await db.query(
            `INSERT INTO assets (product_id, asset_code, serial_number, condition_note, status, created_at)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [product_id, asset_code, serial_number, condition_note, status, toSqlDateTime()]
        );

        setFlash(req, 'success', `Đã thêm máy vật lý "${asset_code}" vào kho thành công.`);
        res.redirect('/admin/equipment');
    } catch (error) {
        console.error('Lỗi tại createAsset:', error);
        setFlash(req, 'error', 'Mã tài sản hoặc số Serial đã tồn tại trong kho. Vui lòng kiểm tra lại.');
        res.redirect('/admin/equipment');
    }
};

exports.updateAssetStatus = async (req, res) => {
    try {
        const assetId = Number(req.params.id);
        const [rows] = await db.query('SELECT * FROM assets WHERE id = ?', [assetId]);
        if (rows.length === 0) {
            setFlash(req, 'error', 'Không tìm thấy máy vật lý trong kho.');
            return res.redirect('/admin/equipment');
        }

        const current = rows[0];
        const allowedStatuses = ['ACTIVE', 'OUT', 'MAINTENANCE', 'INSPECTION', 'RETIRED'];
        const status = allowedStatuses.includes(req.body.status) ? req.body.status : current.status;
        const condition_note = req.body.condition_note !== undefined ? req.body.condition_note.trim() : current.condition_note;

        await db.query(
            'UPDATE assets SET status = ?, condition_note = ? WHERE id = ?',
            [status, condition_note, assetId]
        );

        setFlash(req, 'success', `Đã cập nhật trạng thái máy "${current.asset_code}" sang ${status}.`);
        const referer = req.get('Referer');
        res.redirect(referer || '/admin/equipment');
    } catch (error) {
        console.error('Lỗi tại updateAssetStatus:', error);
        setFlash(req, 'error', 'Không thể cập nhật trạng thái máy vật lý.');
        res.redirect('/admin/equipment');
    }
};

exports.getAssetHistory = async (req, res) => {
    try {
        const assetId = Number(req.params.id);
        const [assetRows] = await db.query(
            `SELECT a.*,
                    p.name AS product_name,
                    p.slug AS product_slug,
                    p.daily_rate,
                    p.deposit_amount,
                    p.standard_accessories,
                    p.image_url,
                    c.name AS category_name,
                    b.name AS brand_name
             FROM assets a
             JOIN products p ON a.product_id = p.id
             JOIN categories c ON p.category_id = c.id
             JOIN brands b ON p.brand_id = b.id
             WHERE a.id = ?`,
            [assetId]
        );

        if (assetRows.length === 0) {
            setFlash(req, 'error', 'Không tìm thấy hồ sơ máy vật lý.');
            return res.redirect('/admin/equipment');
        }

        const asset = assetRows[0];

        // Lịch sử các lần phân bổ cho thuê của chiếc máy vật lý này
        const [history] = await db.query(
            `SELECT ra.*,
                    bi.booking_id,
                    bi.unit_rate,
                    bi.unit_deposit,
                    bi.line_total,
                    bk.booking_code,
                    bk.start_at,
                    bk.end_at,
                    bk.status AS booking_status,
                    bk.customer_id,
                    c.full_name AS customer_name,
                    c.phone AS customer_phone,
                    c.id_card AS customer_id_card
             FROM rental_allocations ra
             JOIN booking_items bi ON ra.booking_item_id = bi.id
             JOIN bookings bk ON bi.booking_id = bk.id
             JOIN customers c ON bk.customer_id = c.id
             WHERE ra.asset_id = ?
             ORDER BY ra.id DESC`,
            [assetId]
        );

        // Toàn bộ biên bản kiểm tra lúc Giao (HANDOVER) và lúc Trả (RETURN) của chiếc máy này
        const [inspectionRows] = await db.query(
            `SELECT ins.*,
                    ra.handed_over_at,
                    ra.returned_at,
                    bk.id AS booking_id,
                    bk.booking_code,
                    c.id AS customer_id,
                    c.full_name AS customer_name,
                    c.phone AS customer_phone,
                    u.full_name AS inspector_name
             FROM inspections ins
             JOIN rental_allocations ra ON ins.allocation_id = ra.id
             JOIN booking_items bi ON ra.booking_item_id = bi.id
             JOIN bookings bk ON bi.booking_id = bk.id
             JOIN customers c ON bk.customer_id = c.id
             LEFT JOIN users u ON ins.inspector_id = u.id
             WHERE ra.asset_id = ?
             ORDER BY ins.inspected_at DESC, ins.id DESC`,
            [assetId]
        );

        const inspections = inspectionRows.map((ins) => ({
            ...ins,
            checklist_parsed: parseChecklist(ins.checklist_result)
        }));

        res.render('admin/asset-history', {
            title: `Hồ sơ Vòng đời Máy vật lý: ${asset.asset_code}`,
            page: 'equipment',
            asset,
            history,
            inspections
        });
    } catch (error) {
        console.error('Lỗi tại getAssetHistory:', error);
        res.status(500).send('Đã xảy ra lỗi khi tải lịch sử thiết bị vật lý.');
    }
};

// ============================================================================
// 3. QUẢN LÝ KHÁCH HÀNG
// ============================================================================
exports.getCustomers = async (req, res) => {
    try {
        const q = (req.query.q || req.query.search || '').trim();

        let sql = `
            SELECT c.*,
                   (SELECT COUNT(*) FROM bookings b WHERE b.customer_id = c.id) AS total_bookings,
                   (SELECT COUNT(*) FROM bookings b WHERE b.customer_id = c.id) AS booking_count,
                   (SELECT COUNT(*) FROM bookings b WHERE b.customer_id = c.id AND b.status = 'IN_PROGRESS') AS active_bookings,
                   (SELECT COALESCE(SUM(b.total_rental_fee), 0) FROM bookings b WHERE b.customer_id = c.id AND b.status != 'CANCELLED') AS total_spent
            FROM customers c
            WHERE 1 = 1
        `;
        const params = [];

        if (q) {
            sql += ' AND (c.full_name LIKE ? OR c.phone LIKE ? OR c.id_card LIKE ? OR c.email LIKE ? OR c.address LIKE ?)';
            const likeQ = `%${q}%`;
            params.push(likeQ, likeQ, likeQ, likeQ, likeQ);
        }

        sql += ' ORDER BY c.id DESC';
        const [customers] = await db.query(sql, params);

        res.render('admin/customers', {
            title: 'Quản lý Hồ sơ Khách hàng',
            page: 'customers',
            customers,
            q,
            search: q
        });
    } catch (error) {
        console.error('Lỗi tại getCustomers:', error);
        res.status(500).send('Đã xảy ra lỗi khi tải danh sách khách hàng.');
    }
};

exports.createCustomer = async (req, res) => {
    try {
        const full_name = (req.body.full_name || '').trim();
        const phone = (req.body.phone || '').trim();
        const id_card = (req.body.id_card || '').trim() || null;
        const email = (req.body.email || '').trim() || null;
        const address = (req.body.address || '').trim() || null;
        const notes = (req.body.notes || '').trim() || null;

        if (!full_name || !phone) {
            setFlash(req, 'error', 'Vui lòng nhập đầy đủ Họ tên và Số điện thoại khách hàng.');
            return res.redirect('/admin/customers');
        }

        await db.query(
            `INSERT INTO customers (full_name, phone, id_card, email, address, notes, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [full_name, phone, id_card, email, address, notes, toSqlDateTime()]
        );

        setFlash(req, 'success', `Đã thêm hồ sơ khách hàng "${full_name}" thành công.`);
        res.redirect('/admin/customers');
    } catch (error) {
        console.error('Lỗi tại createCustomer:', error);
        setFlash(req, 'error', 'Không thể thêm hồ sơ khách hàng mới.');
        res.redirect('/admin/customers');
    }
};

exports.updateCustomer = async (req, res) => {
    try {
        const customerId = Number(req.params.id);
        const [rows] = await db.query('SELECT * FROM customers WHERE id = ?', [customerId]);
        if (rows.length === 0) {
            setFlash(req, 'error', 'Không tìm thấy khách hàng cần cập nhật.');
            return res.redirect('/admin/customers');
        }

        const current = rows[0];
        const full_name = (req.body.full_name || '').trim() || current.full_name;
        const phone = (req.body.phone || '').trim() || current.phone;
        const id_card = req.body.id_card !== undefined ? (req.body.id_card.trim() || null) : current.id_card;
        const email = req.body.email !== undefined ? (req.body.email.trim() || null) : current.email;
        const address = req.body.address !== undefined ? (req.body.address.trim() || null) : current.address;
        const notes = req.body.notes !== undefined ? (req.body.notes.trim() || null) : current.notes;

        await db.query(
            `UPDATE customers
             SET full_name = ?, phone = ?, id_card = ?, email = ?, address = ?, notes = ?
             WHERE id = ?`,
            [full_name, phone, id_card, email, address, notes, customerId]
        );

        setFlash(req, 'success', `Đã cập nhật hồ sơ khách hàng "${full_name}".`);
        const referer = req.get('Referer');
        res.redirect(referer || `/admin/customers/${customerId}`);
    } catch (error) {
        console.error('Lỗi tại updateCustomer:', error);
        setFlash(req, 'error', 'Không thể cập nhật thông tin khách hàng.');
        res.redirect('/admin/customers');
    }
};

exports.getCustomerDetail = async (req, res) => {
    try {
        const customerId = Number(req.params.id);
        const [custRows] = await db.query('SELECT * FROM customers WHERE id = ?', [customerId]);
        if (custRows.length === 0) {
            setFlash(req, 'error', 'Không tìm thấy hồ sơ khách hàng.');
            return res.redirect('/admin/customers');
        }

        const customer = custRows[0];
        const now = new Date();

        // Danh sách tất cả phiếu thuê của khách hàng
        const [bookingRows] = await db.query(
            'SELECT * FROM bookings WHERE customer_id = ? ORDER BY id DESC',
            [customerId]
        );

        // Lấy danh sách thiết bị & máy vật lý đã phân bổ cho các phiếu của khách này
        const [allocRows] = await db.query(
            `SELECT ra.*,
                    bi.booking_id,
                    bi.product_id,
                    bi.quantity,
                    bi.unit_rate,
                    bi.line_total,
                    p.name AS product_name,
                    a.asset_code,
                    a.serial_number
             FROM booking_items bi
             JOIN products p ON bi.product_id = p.id
             LEFT JOIN rental_allocations ra ON ra.booking_item_id = bi.id
             LEFT JOIN assets a ON ra.asset_id = a.id
             JOIN bookings bk ON bi.booking_id = bk.id
             WHERE bk.customer_id = ?
             ORDER BY bi.id ASC`,
            [customerId]
        );

        // Lấy các biên bản kiểm tra của khách hàng này
        const [inspectionRows] = await db.query(
            `SELECT ins.*,
                    bk.id AS booking_id,
                    bk.booking_code,
                    a.id AS asset_id,
                    a.asset_code,
                    a.serial_number,
                    p.name AS product_name,
                    u.full_name AS inspector_name
             FROM inspections ins
             JOIN rental_allocations ra ON ins.allocation_id = ra.id
             JOIN assets a ON ra.asset_id = a.id
             JOIN products p ON a.product_id = p.id
             JOIN booking_items bi ON ra.booking_item_id = bi.id
             JOIN bookings bk ON bi.booking_id = bk.id
             LEFT JOIN users u ON ins.inspector_id = u.id
             WHERE bk.customer_id = ?
             ORDER BY ins.inspected_at DESC, ins.id DESC`,
            [customerId]
        );

        const inspections = inspectionRows.map((ins) => ({
            ...ins,
            checklist_parsed: parseChecklist(ins.checklist_result)
        }));

        const allocByBooking = {};
        for (const row of allocRows) {
            if (!allocByBooking[row.booking_id]) allocByBooking[row.booking_id] = [];
            allocByBooking[row.booking_id].push(row);
        }

        const insByBooking = {};
        for (const ins of inspections) {
            if (!insByBooking[ins.booking_id]) insByBooking[ins.booking_id] = [];
            insByBooking[ins.booking_id].push(ins);
        }

        const bookings = bookingRows.map((b) => {
            const bAllocs = allocByBooking[b.id] || [];
            const summaryParts = bAllocs.map((al) =>
                al.asset_code ? `${al.product_name} [${al.asset_code}]` : `${al.product_name} (x${al.quantity})`
            );
            return {
                ...b,
                rental_days: calculateRentalDays(b.start_at, b.end_at),
                is_overdue: checkIsOverdue(b, now),
                allocations: bAllocs,
                inspections: insByBooking[b.id] || [],
                equipment_summary: summaryParts.join(', ')
            };
        });

        // Lịch sử thanh toán & tiền cọc của khách hàng
        const [payments] = await db.query(
            `SELECT pm.*,
                    bk.booking_code
             FROM payments pm
             JOIN bookings bk ON pm.booking_id = bk.id
             WHERE bk.customer_id = ?
             ORDER BY pm.created_at DESC, pm.id DESC`,
            [customerId]
        );

        res.render('admin/customer-detail', {
            title: `Hồ sơ Khách hàng: ${customer.full_name}`,
            page: 'customers',
            customer,
            bookings,
            payments,
            inspections
        });
    } catch (error) {
        console.error('Lỗi tại getCustomerDetail:', error);
        res.status(500).send('Đã xảy ra lỗi khi tải chi tiết hồ sơ khách hàng.');
    }
};

// ============================================================================
// 4. QUẢN LÝ PHIẾU THUÊ – TRẢ THIẾT BỊ
// ============================================================================
exports.getBookings = async (req, res) => {
    try {
        const rawStatus = req.query.status ? String(req.query.status).trim() : '';
        const status = rawStatus === 'ALL' ? '' : rawStatus;
        const q = (req.query.q || req.query.search || '').trim();
        const overdue = req.query.overdue ? String(req.query.overdue).trim() : '';

        let sql = `
            SELECT b.*,
                   c.full_name AS customer_name,
                   c.phone AS customer_phone,
                   c.id_card AS customer_id_card
            FROM bookings b
            JOIN customers c ON b.customer_id = c.id
            WHERE 1 = 1
        `;
        const params = [];

        if (status && status !== 'OVERDUE') {
            sql += ' AND b.status = ?';
            params.push(status);
        }
        if (q) {
            sql += ' AND (b.booking_code LIKE ? OR c.full_name LIKE ? OR c.phone LIKE ? OR c.id_card LIKE ? OR b.notes LIKE ?)';
            const likeQ = `%${q}%`;
            params.push(likeQ, likeQ, likeQ, likeQ, likeQ);
        }
        sql += ' ORDER BY b.id DESC';

        const [rows] = await db.query(sql, params);

        // Lấy danh sách thiết bị & máy vật lý cho từng đơn
        const [allocRows] = await db.query(
            `SELECT bi.booking_id, bi.quantity, p.name AS product_name, a.asset_code
             FROM booking_items bi
             JOIN products p ON bi.product_id = p.id
             LEFT JOIN rental_allocations ra ON ra.booking_item_id = bi.id
             LEFT JOIN assets a ON ra.asset_id = a.id`
        );
        const equipMap = {};
        for (const r of allocRows) {
            if (!equipMap[r.booking_id]) equipMap[r.booking_id] = [];
            const label = r.asset_code ? `${r.product_name} [${r.asset_code}]` : `${r.product_name} (x${r.quantity})`;
            if (!equipMap[r.booking_id].includes(label)) {
                equipMap[r.booking_id].push(label);
            }
        }

        const now = new Date();
        let bookings = rows.map((b) => {
            const is_overdue = checkIsOverdue(b, now);
            return {
                ...b,
                full_name: b.customer_name,
                phone: b.customer_phone,
                rental_days: calculateRentalDays(b.start_at, b.end_at),
                is_overdue,
                equipment_summary: (equipMap[b.id] || []).join(', ')
            };
        });

        if (overdue === '1' || overdue === 'true' || status === 'OVERDUE') {
            bookings = bookings.filter((b) => b.is_overdue);
        }

        res.render('admin/bookings', {
            title: 'Quản lý Phiếu thuê – trả thiết bị',
            page: 'bookings',
            bookings,
            filters: { status: status || 'ALL', q, overdue },
            status: status || 'ALL',
            statusFilter: status || 'ALL',
            q,
            search: q
        });
    } catch (error) {
        console.error('Lỗi tại getBookings:', error);
        res.status(500).send('Đã xảy ra lỗi khi tải danh sách phiếu thuê.');
    }
};

exports.getNewBooking = async (req, res) => {
    try {
        const preselectedCustomerId = req.query.customer_id ? String(req.query.customer_id).trim() : '';

        const [customers] = await db.query('SELECT * FROM customers ORDER BY full_name ASC');

        const [products] = await db.query(
            `SELECT p.*,
                    c.name AS category_name,
                    b.name AS brand_name,
                    (SELECT COUNT(*) FROM assets a WHERE a.product_id = p.id AND a.status = 'ACTIVE') AS available_count
             FROM products p
             JOIN categories c ON p.category_id = c.id
             JOIN brands b ON p.brand_id = b.id
             ORDER BY p.category_id ASC, p.name ASC`
        );

        const [availableAssets] = await db.query(
            `SELECT a.*,
                    p.name AS product_name,
                    p.daily_rate,
                    p.deposit_amount,
                    p.standard_accessories,
                    p.image_url,
                    c.name AS category_name,
                    b.name AS brand_name
             FROM assets a
             JOIN products p ON a.product_id = p.id
             JOIN categories c ON p.category_id = c.id
             JOIN brands b ON p.brand_id = b.id
             WHERE a.status = 'ACTIVE'
             ORDER BY p.category_id ASC, p.name ASC, a.asset_code ASC`
        );

        res.render('admin/booking-new', {
            title: 'Lập Phiếu thuê thiết bị trực tiếp tại quầy',
            page: 'booking-new',
            customers,
            products,
            availableAssets,
            assets: availableAssets,
            preselectedCustomerId
        });
    } catch (error) {
        console.error('Lỗi tại getNewBooking:', error);
        res.status(500).send('Đã xảy ra lỗi khi tải màn hình lập phiếu thuê.');
    }
};

exports.createBooking = async (req, res) => {
    try {
        let customerId = req.body.customer_id && req.body.customer_id !== 'new' ? Number(req.body.customer_id) : 0;
        const newName = (req.body.new_customer_name || '').trim();
        const newPhone = (req.body.new_customer_phone || '').trim();
        const newIdCard = (req.body.new_customer_id_card || '').trim() || null;
        const newAddress = (req.body.new_customer_address || '').trim() || null;
        const newEmail = (req.body.new_customer_email || '').trim() || null;

        // Cho phép tạo nhanh khách hàng mới ngay trên form lập phiếu
        if ((!customerId || req.body.customer_id === 'new') && newName && newPhone) {
            const [custResult] = await db.query(
                `INSERT INTO customers (full_name, phone, id_card, email, address, notes, created_at)
                 VALUES (?, ?, ?, ?, ?, 'Tạo trực tiếp khi lập phiếu tại quầy', ?)`,
                [newName, newPhone, newIdCard, newEmail, newAddress, toSqlDateTime()]
            );
            customerId = custResult.insertId;
        }

        if (!customerId) {
            setFlash(req, 'error', 'Vui lòng chọn khách hàng có sẵn hoặc nhập Họ tên & SĐT khách hàng mới.');
            return res.redirect('/admin/bookings/new');
        }

        const rawAssetIds = req.body.asset_ids;
        const assetIds = (Array.isArray(rawAssetIds) ? rawAssetIds : (rawAssetIds ? [rawAssetIds] : []))
            .map((id) => Number(id))
            .filter((id) => id > 0);

        if (assetIds.length === 0) {
            setFlash(req, 'error', 'Vui lòng chọn ít nhất 1 máy vật lý trong kho để lập phiếu thuê.');
            return res.redirect('/admin/bookings/new');
        }

        const start_at = toSqlDateTime(req.body.start_at || new Date());
        const end_at = toSqlDateTime(req.body.end_at || new Date(Date.now() + 24 * 60 * 60 * 1000));
        if (new Date(end_at.replace(' ', 'T')) <= new Date(start_at.replace(' ', 'T'))) {
            setFlash(req, 'error', 'Thời điểm hẹn trả máy phải lớn hơn thời điểm bàn giao máy.');
            return res.redirect('/admin/bookings/new');
        }
        const rentalDays = calculateRentalDays(start_at, end_at);
        const notes = (req.body.notes || '').trim() || null;

        // Lấy thông tin các máy vật lý được chọn kèm đơn giá & tiền cọc của mẫu
        const placeholders = assetIds.map(() => '?').join(',');
        const [selectedAssets] = await db.query(
            `SELECT a.*, p.daily_rate, p.deposit_amount, p.name AS product_name
             FROM assets a
             JOIN products p ON a.product_id = p.id
             WHERE a.id IN (${placeholders})`,
            assetIds
        );

        if (selectedAssets.length === 0) {
            setFlash(req, 'error', 'Không tìm thấy máy vật lý hợp lệ.');
            return res.redirect('/admin/bookings/new');
        }

        // Nhóm các máy vật lý theo product_id
        const groupedByProduct = {};
        let totalRentalFee = 0;
        let totalDepositFee = 0;

        for (const asset of selectedAssets) {
            const pid = asset.product_id;
            if (!groupedByProduct[pid]) {
                groupedByProduct[pid] = {
                    product_id: pid,
                    unit_rate: Number(asset.daily_rate || 0),
                    unit_deposit: Number(asset.deposit_amount || 0),
                    assets: []
                };
            }
            groupedByProduct[pid].assets.push(asset);
            totalRentalFee += Number(asset.daily_rate || 0) * rentalDays;
            totalDepositFee += Number(asset.deposit_amount || 0);
        }

        // Sinh mã phiếu thuê chuẩn BK-YYYYMMDD-XXX
        const now = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        const datePart = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
        const [[cntRow]] = await db.query('SELECT COUNT(*) AS cnt FROM bookings');
        const seqPart = String(Number(cntRow?.cnt || 0) + 1).padStart(3, '0');
        let bookingCode = `BK-${datePart}-${seqPart}`;

        const [dupCheck] = await db.query('SELECT id FROM bookings WHERE booking_code = ?', [bookingCode]);
        if (dupCheck.length > 0) {
            bookingCode = `BK-${datePart}-${Date.now().toString().slice(-4)}`;
        }

        const handoverNow = req.body.handover_now === '1'
            || req.body.handover_now === 'on'
            || req.body.handover_now === 'true';
        const initialBookingStatus = handoverNow ? 'IN_PROGRESS' : 'CONFIRMED';

        const nowSql = toSqlDateTime(now);
        const [bkResult] = await db.query(
            `INSERT INTO bookings (booking_code, customer_id, start_at, end_at, status, total_rental_fee, total_deposit_fee, total_late_fee, total_damage_fee, notes, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`,
            [bookingCode, customerId, start_at, end_at, initialBookingStatus, totalRentalFee, totalDepositFee, notes, nowSql]
        );

        const bookingId = bkResult.insertId;
        const inspectorId = req.session?.user?.id || 1;
        const defaultHandoverChecklist = JSON.stringify({
            body: 'PASS',
            sensor_glass: 'PASS',
            battery: 'PASS',
            charger: 'PASS',
            accessories: 'PASS'
        });

        // Tạo booking_items và rental_allocations
        for (const group of Object.values(groupedByProduct)) {
            const qty = group.assets.length;
            const lineTotal = group.unit_rate * qty * rentalDays;
            const [itemResult] = await db.query(
                `INSERT INTO booking_items (booking_id, product_id, quantity, unit_rate, unit_deposit, line_total)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [bookingId, group.product_id, qty, group.unit_rate, group.unit_deposit, lineTotal]
            );
            const bookingItemId = itemResult.insertId;

            for (const asset of group.assets) {
                const allocStatus = handoverNow ? 'OUT' : 'RESERVED';
                const handedOverAt = handoverNow ? nowSql : null;

                const [allocResult] = await db.query(
                    `INSERT INTO rental_allocations (booking_item_id, asset_id, handed_over_at, allocation_status)
                     VALUES (?, ?, ?, ?)`,
                    [bookingItemId, asset.id, handedOverAt, allocStatus]
                );

                if (handoverNow) {
                    await db.query("UPDATE assets SET status = 'OUT' WHERE id = ?", [asset.id]);
                    await db.query(
                        `INSERT INTO inspections (allocation_id, inspection_type, inspector_id, checklist_result, condition_notes, damage_fee_proposed, inspected_at)
                         VALUES (?, 'HANDOVER', ?, ?, ?, 0, ?)`,
                        [
                            allocResult.insertId,
                            inspectorId,
                            defaultHandoverChecklist,
                            `[${asset.asset_code}] Đã kiểm tra và bàn giao trực tiếp tại quầy khi lập phiếu.`,
                            nowSql
                        ]
                    );
                }
            }
        }

        // Nếu chọn thu tiền thuê + tiền cọc ngay khi lập phiếu
        const collectNow = req.body.collect_payment_now === '1'
            || req.body.collect_payment_now === 'on'
            || req.body.collect_payment_now === 'true';
        const paymentMethod = (req.body.payment_method || 'CASH').trim();
        const refCode = (req.body.reference_code || '').trim() || `PT-${bookingCode}`;

        if (collectNow) {
            if (totalRentalFee > 0) {
                await db.query(
                    `INSERT INTO payments (booking_id, payment_type, amount, payment_method, reference_code, note, created_at)
                     VALUES (?, 'RENTAL_PAYMENT', ?, ?, ?, 'Thu tiền thuê thiết bị khi lập phiếu tại quầy', ?)`,
                    [bookingId, totalRentalFee, paymentMethod, refCode, nowSql]
                );
            }
            if (totalDepositFee > 0) {
                await db.query(
                    `INSERT INTO payments (booking_id, payment_type, amount, payment_method, reference_code, note, created_at)
                     VALUES (?, 'DEPOSIT_COLLECT', ?, ?, ?, 'Thu tiền cọc bảo đảm thiết bị khi lập phiếu tại quầy', ?)`,
                    [bookingId, totalDepositFee, paymentMethod, refCode, nowSql]
                );
            }
        }

        setFlash(
            req,
            'success',
            handoverNow
                ? `Đã lập phiếu thuê "${bookingCode}", thu tiền và bàn giao thiết bị cho khách hàng.`
                : `Đã lập phiếu thuê "${bookingCode}" thành công. Tiến hành kiểm tra và bàn giao thiết bị.`
        );
        res.redirect(`/admin/bookings/${bookingId}`);
    } catch (error) {
        console.error('Lỗi tại createBooking:', error);
        setFlash(req, 'error', 'Đã xảy ra lỗi khi tạo phiếu thuê mới.');
        res.redirect('/admin/bookings/new');
    }
};

/**
 * Helper dựng dữ liệu chi tiết đầy đủ cho 1 phiếu thuê (dùng chung cho trang chi tiết và trang in)
 */
async function buildBookingDetailData(bookingId) {
    const [bkRows] = await db.query(
        `SELECT b.*,
                c.full_name AS customer_name,
                c.phone AS customer_phone,
                c.id_card AS customer_id_card,
                c.email AS customer_email,
                c.address AS customer_address,
                c.notes AS customer_notes
         FROM bookings b
         JOIN customers c ON b.customer_id = c.id
         WHERE b.id = ?`,
        [bookingId]
    );

    if (bkRows.length === 0) return null;

    const now = new Date();
    const rawBooking = bkRows[0];
    const rentalDays = calculateRentalDays(rawBooking.start_at, rawBooking.end_at);
    const isOverdue = checkIsOverdue(rawBooking, now);

    const booking = {
        ...rawBooking,
        full_name: rawBooking.customer_name,
        phone: rawBooking.customer_phone,
        id_card: rawBooking.customer_id_card,
        email: rawBooking.customer_email,
        address: rawBooking.customer_address,
        rental_days: rentalDays,
        is_overdue: isOverdue,
        customer: {
            id: rawBooking.customer_id,
            full_name: rawBooking.customer_name,
            phone: rawBooking.customer_phone,
            id_card: rawBooking.customer_id_card,
            email: rawBooking.customer_email,
            address: rawBooking.customer_address,
            notes: rawBooking.customer_notes
        }
    };

    const [items] = await db.query(
        `SELECT bi.*,
                p.name AS product_name,
                p.slug AS product_slug,
                p.daily_rate,
                p.deposit_amount,
                p.standard_accessories,
                p.image_url,
                c.name AS category_name,
                b.name AS brand_name
         FROM booking_items bi
         JOIN products p ON bi.product_id = p.id
         JOIN categories c ON p.category_id = c.id
         JOIN brands b ON p.brand_id = b.id
         WHERE bi.booking_id = ?
         ORDER BY bi.id ASC`,
        [bookingId]
    );

    const [allocations] = await db.query(
        `SELECT ra.*,
                bi.booking_id,
                bi.product_id,
                bi.unit_rate,
                bi.unit_deposit,
                p.name AS product_name,
                p.daily_rate,
                p.deposit_amount,
                p.standard_accessories,
                p.image_url,
                a.asset_code,
                a.serial_number,
                a.condition_note,
                a.status AS asset_status
         FROM rental_allocations ra
         JOIN booking_items bi ON ra.booking_item_id = bi.id
         JOIN products p ON bi.product_id = p.id
         JOIN assets a ON ra.asset_id = a.id
         WHERE bi.booking_id = ?
         ORDER BY ra.id ASC`,
        [bookingId]
    );

    const [inspectionRows] = await db.query(
        `SELECT ins.*,
                ra.asset_id,
                a.asset_code,
                a.serial_number,
                p.name AS product_name,
                u.full_name AS inspector_name
         FROM inspections ins
         JOIN rental_allocations ra ON ins.allocation_id = ra.id
         JOIN booking_items bi ON ra.booking_item_id = bi.id
         JOIN assets a ON ra.asset_id = a.id
         JOIN products p ON a.product_id = p.id
         LEFT JOIN users u ON ins.inspector_id = u.id
         WHERE bi.booking_id = ?
         ORDER BY ins.inspected_at ASC, ins.id ASC`,
        [bookingId]
    );

    const inspections = inspectionRows.map((ins) => ({
        ...ins,
        checklist_parsed: parseChecklist(ins.checklist_result)
    }));

    const [payments] = await db.query(
        'SELECT * FROM payments WHERE booking_id = ? ORDER BY created_at ASC, id ASC',
        [bookingId]
    );

    // Lấy danh sách máy vật lý ACTIVE (hoặc đang thuộc chính đơn này) theo từng product_id để đổi/gán máy
    const availableAssetsByProduct = {};
    const productIds = [...new Set(items.map((it) => it.product_id))];
    if (productIds.length > 0) {
        const allocatedAssetIds = allocations.map((al) => al.asset_id);
        const [candidateAssets] = await db.query('SELECT * FROM assets ORDER BY asset_code ASC');
        for (const pid of productIds) {
            availableAssetsByProduct[pid] = candidateAssets.filter(
                (a) => a.product_id === pid && (a.status === 'ACTIVE' || allocatedAssetIds.includes(a.id))
            );
        }
    }

    // Tính toán tự động gợi ý phí trả trễ (nếu trả trễ quá 30 phút so với end_at)
    const endAtDate = new Date(String(booking.end_at).replace(' ', 'T'));
    const gracePeriodMs = 30 * 60 * 1000;
    const dailyTotalRate = items.reduce((sum, it) => sum + Number(it.unit_rate || 0) * Number(it.quantity || 1), 0);

    let lateDays = 0;
    let overdueHours = 0;
    let suggestedLateFee = Number(booking.total_late_fee || 0);

    if (booking.status === 'IN_PROGRESS' && !isNaN(endAtDate.getTime())) {
        const rawDiffMs = now.getTime() - endAtDate.getTime();
        if (rawDiffMs > 0) {
            overdueHours = Math.max(1, Math.round(rawDiffMs / (1000 * 60 * 60)));
        }
        const overdueMs = rawDiffMs - gracePeriodMs;
        if (overdueMs > 0) {
            lateDays = Math.ceil(overdueMs / (1000 * 60 * 60 * 24));
            suggestedLateFee = lateDays * dailyTotalRate;
        }
    }

    // Bảng tổng hợp tài chính & đối soát tiền cọc
    let paidRental = 0;
    let collectedDeposit = 0;
    let deductedDeposit = 0;
    let refundedDeposit = 0;

    for (const pm of payments) {
        const amt = Number(pm.amount || 0);
        if (pm.payment_type === 'RENTAL_PAYMENT') paidRental += amt;
        if (pm.payment_type === 'DEPOSIT_COLLECT') collectedDeposit += amt;
        if (pm.payment_type === 'DEPOSIT_DEDUCT' || pm.payment_type === 'EXTRA_FEE' || pm.payment_type === 'PENALTY_DEDUCT') {
            deductedDeposit += amt;
        }
        if (pm.payment_type === 'DEPOSIT_REFUND') refundedDeposit += amt;
    }

    const totalExtraFees = Number(booking.total_late_fee || 0) + Number(booking.total_damage_fee || 0);
    const remainingDepositToRefund = Math.max(
        0,
        collectedDeposit - deductedDeposit - refundedDeposit - Math.max(0, totalExtraFees - deductedDeposit)
    );

    const financialSummary = {
        paidRental,
        collectedRental: paidRental,
        collectedDeposit,
        deductedDeposit,
        refundedDeposit,
        totalExtraFees,
        remainingDepositToRefund,
        unpaidRental: Math.max(0, Number(booking.total_rental_fee || 0) - paidRental),
        uncollectedDeposit: Math.max(0, Number(booking.total_deposit_fee || 0) - collectedDeposit),
        dailyTotalRate
    };

    return {
        booking,
        items,
        bookingItems: items,
        allocations,
        inspections,
        payments,
        availableAssetsByProduct,
        suggestedLateFee,
        lateDays,
        overdueHours,
        financialSummary
    };
}

exports.getBookingDetail = async (req, res) => {
    try {
        const bookingId = Number(req.params.id);
        const detail = await buildBookingDetailData(bookingId);
        if (!detail) {
            setFlash(req, 'error', 'Không tìm thấy phiếu thuê.');
            return res.redirect('/admin/bookings');
        }

        res.render('admin/booking-detail', {
            title: `Xử lý Phiếu thuê: ${detail.booking.booking_code}`,
            page: 'bookings',
            ...detail
        });
    } catch (error) {
        console.error('Lỗi tại getBookingDetail:', error);
        res.status(500).send('Đã xảy ra lỗi khi tải chi tiết phiếu thuê.');
    }
};

// ============================================================================
// 5. CÁC THAO TÁC NGHIỆP VỤ TRÊN PHIẾU THUÊ (/admin/bookings/:id/...)
// ============================================================================

/**
 * Duyệt phiếu thuê từ PENDING -> CONFIRMED và tự động gán máy ACTIVE nếu chưa đủ phân bổ
 */
exports.approveBooking = async (req, res) => {
    try {
        const bookingId = Number(req.params.id);
        const [bkRows] = await db.query('SELECT * FROM bookings WHERE id = ?', [bookingId]);
        if (bkRows.length === 0) {
            setFlash(req, 'error', 'Không tìm thấy phiếu thuê.');
            return res.redirect('/admin/bookings');
        }
        if (bkRows[0].status !== 'PENDING') {
            setFlash(req, 'error', 'Chỉ có thể duyệt phiếu thuê đang ở trạng thái Chờ duyệt.');
            return res.redirect(`/admin/bookings/${bookingId}`);
        }
        const [items] = await db.query('SELECT * FROM booking_items WHERE booking_id = ?', [bookingId]);

        for (const item of items) {
            const [existingAllocs] = await db.query(
                'SELECT * FROM rental_allocations WHERE booking_item_id = ?',
                [item.id]
            );
            const needed = Number(item.quantity || 1) - existingAllocs.length;
            if (needed > 0) {
                const usedAssetIds = existingAllocs.map((a) => a.asset_id);
                const [activeAssets] = await db.query(
                    "SELECT * FROM assets WHERE product_id = ? AND status = 'ACTIVE' ORDER BY id ASC",
                    [item.product_id]
                );
                const candidates = activeAssets.filter((a) => !usedAssetIds.includes(a.id)).slice(0, needed);
                for (const asset of candidates) {
                    await db.query(
                        "INSERT INTO rental_allocations (booking_item_id, asset_id, allocation_status) VALUES (?, ?, 'RESERVED')",
                        [item.id, asset.id]
                    );
                }
            }
        }

        await db.query("UPDATE bookings SET status = 'CONFIRMED' WHERE id = ?", [bookingId]);
        setFlash(req, 'success', 'Đã duyệt phiếu thuê và giữ chỗ thiết bị trong kho.');
        res.redirect(`/admin/bookings/${bookingId}`);
    } catch (error) {
        console.error('Lỗi tại approveBooking:', error);
        setFlash(req, 'error', 'Không thể duyệt phiếu thuê.');
        res.redirect(`/admin/bookings/${req.params.id}`);
    }
};

/**
 * Đổi chiếc máy vật lý cụ thể trước khi bàn giao
 */
exports.changeBookingAsset = async (req, res) => {
    try {
        const bookingId = Number(req.params.id);
        const allocationId = Number(req.body.allocation_id || 0);
        const newAssetId = Number(req.body.new_asset_id || 0);
        const bookingItemId = Number(req.body.booking_item_id || 0);

        if (!newAssetId) {
            setFlash(req, 'error', 'Vui lòng chọn máy vật lý muốn gán.');
            return res.redirect(`/admin/bookings/${bookingId}`);
        }

        if (allocationId) {
            await db.query(
                'UPDATE rental_allocations SET asset_id = ? WHERE id = ?',
                [newAssetId, allocationId]
            );
            setFlash(req, 'success', 'Đã đổi máy vật lý phân bổ cho đơn thuê.');
        } else if (bookingItemId) {
            await db.query(
                "INSERT INTO rental_allocations (booking_item_id, asset_id, allocation_status) VALUES (?, ?, 'RESERVED')",
                [bookingItemId, newAssetId]
            );
            setFlash(req, 'success', 'Đã gán máy vật lý cho hạng mục thuê.');
        }

        res.redirect(`/admin/bookings/${bookingId}`);
    } catch (error) {
        console.error('Lỗi tại changeBookingAsset:', error);
        setFlash(req, 'error', 'Không thể thay đổi máy vật lý phân bổ.');
        res.redirect(`/admin/bookings/${req.params.id}`);
    }
};

/**
 * Bàn giao thiết bị & Lập biên bản kiểm tra khi Giao (HANDOVER)
 */
exports.handoverBooking = async (req, res) => {
    try {
        const bookingId = Number(req.params.id);
        const nowSql = toSqlDateTime();
        const inspectorId = req.session?.user?.id || 1;

        const [bkRows] = await db.query('SELECT * FROM bookings WHERE id = ?', [bookingId]);
        if (bkRows.length === 0) {
            setFlash(req, 'error', 'Không tìm thấy phiếu thuê.');
            return res.redirect('/admin/bookings');
        }
        const booking = bkRows[0];
        if (!['PENDING', 'CONFIRMED'].includes(booking.status)) {
            setFlash(req, 'error', 'Chỉ có thể bàn giao máy cho phiếu thuê đang ở trạng thái Chờ duyệt hoặc Đã duyệt.');
            return res.redirect(`/admin/bookings/${bookingId}`);
        }

        // Đảm bảo các booking_items đều đã có rental_allocations trước khi bàn giao
        const [items] = await db.query('SELECT * FROM booking_items WHERE booking_id = ?', [bookingId]);
        for (const item of items) {
            const [existingAllocs] = await db.query(
                'SELECT * FROM rental_allocations WHERE booking_item_id = ?',
                [item.id]
            );
            const needed = Number(item.quantity || 1) - existingAllocs.length;
            if (needed > 0) {
                const [activeAssets] = await db.query(
                    "SELECT * FROM assets WHERE product_id = ? AND status = 'ACTIVE' ORDER BY id ASC",
                    [item.product_id]
                );
                for (const asset of activeAssets.slice(0, needed)) {
                    await db.query(
                        "INSERT INTO rental_allocations (booking_item_id, asset_id, allocation_status) VALUES (?, ?, 'RESERVED')",
                        [item.id, asset.id]
                    );
                }
            }
        }

        const [allocations] = await db.query(
            `SELECT ra.*, a.asset_code, p.name AS product_name
             FROM rental_allocations ra
             JOIN booking_items bi ON ra.booking_item_id = bi.id
             JOIN assets a ON ra.asset_id = a.id
             JOIN products p ON bi.product_id = p.id
             WHERE bi.booking_id = ?`,
            [bookingId]
        );

        if (allocations.length === 0) {
            setFlash(req, 'error', 'Phiếu thuê chưa có máy vật lý nào khả dụng để bàn giao.');
            return res.redirect(`/admin/bookings/${bookingId}`);
        }

        // Xây dựng dữ liệu checklist bàn giao (HANDOVER)
        const checklistObj = {
            body: req.body.check_body || req.body.body || 'PASS',
            sensor_glass: req.body.check_sensor || req.body.sensor || 'PASS',
            battery: req.body.check_battery || req.body.battery || 'PASS',
            charger: req.body.check_charger || req.body.charger || 'PASS',
            cap_hood: req.body.check_cap || req.body.cap || 'PASS',
            accessories: req.body.check_accessories || req.body.accessories || 'PASS'
        };
        const checklistJson = JSON.stringify(checklistObj);
        const conditionNotes = (req.body.condition_notes || '').trim()
            || 'Đã kiểm tra ngoại hình, cảm biến/kính, pin sạc và bàn giao đầy đủ phụ kiện chuẩn cho khách hàng.';

        // Thu tiền thuê & tiền cọc nếu chọn thu lúc bàn giao
        const collectNow = req.body.collect_now === '1'
            || req.body.collect_now === 'on'
            || req.body.collect_now === 'true'
            || req.body.collect_payment === '1'
            || req.body.collect_payment === 'on'
            || req.body.collect_payment === 'true';
        const paymentMethod = (req.body.payment_method || 'BANK_TRANSFER').trim();
        const referenceCode = (req.body.reference_code || '').trim() || `BG-${booking.booking_code}`;

        if (collectNow) {
            const [existingPayments] = await db.query('SELECT * FROM payments WHERE booking_id = ?', [bookingId]);
            let paidRental = 0;
            let collectedDeposit = 0;
            for (const pm of existingPayments) {
                if (pm.payment_type === 'RENTAL_PAYMENT') paidRental += Number(pm.amount || 0);
                if (pm.payment_type === 'DEPOSIT_COLLECT') collectedDeposit += Number(pm.amount || 0);
            }

            const rentalRemaining = Math.max(0, Number(booking.total_rental_fee || 0) - paidRental);
            const depositRemaining = Math.max(0, Number(booking.total_deposit_fee || 0) - collectedDeposit);

            if (rentalRemaining > 0) {
                await db.query(
                    `INSERT INTO payments (booking_id, payment_type, amount, payment_method, reference_code, note, created_at)
                     VALUES (?, 'RENTAL_PAYMENT', ?, ?, ?, 'Thu tiền thuê lúc bàn giao thiết bị', ?)`,
                    [bookingId, rentalRemaining, paymentMethod, referenceCode, nowSql]
                );
            }
            if (depositRemaining > 0) {
                await db.query(
                    `INSERT INTO payments (booking_id, payment_type, amount, payment_method, reference_code, note, created_at)
                     VALUES (?, 'DEPOSIT_COLLECT', ?, ?, ?, 'Thu tiền cọc bảo đảm lúc bàn giao thiết bị', ?)`,
                    [bookingId, depositRemaining, paymentMethod, referenceCode, nowSql]
                );
            }
        }

        // Tạo biên bản kiểm tra HANDOVER và chuyển trạng thái từng máy sang OUT
        for (const alloc of allocations) {
            const notePerAsset = `[${alloc.asset_code}] ${conditionNotes}`;
            await db.query(
                `INSERT INTO inspections (allocation_id, inspection_type, inspector_id, checklist_result, condition_notes, damage_fee_proposed, inspected_at)
                 VALUES (?, 'HANDOVER', ?, ?, ?, 0, ?)`,
                [alloc.id, inspectorId, checklistJson, notePerAsset, nowSql]
            );

            await db.query(
                "UPDATE rental_allocations SET allocation_status = 'OUT', handed_over_at = ? WHERE id = ?",
                [nowSql, alloc.id]
            );

            await db.query(
                "UPDATE assets SET status = 'OUT' WHERE id = ?",
                [alloc.asset_id]
            );
        }

        await db.query("UPDATE bookings SET status = 'IN_PROGRESS' WHERE id = ?", [bookingId]);

        setFlash(req, 'success', 'Đã lập Biên bản bàn giao (HANDOVER) và xuất kho thiết bị cho khách hàng.');
        res.redirect(`/admin/bookings/${bookingId}`);
    } catch (error) {
        console.error('Lỗi tại handoverBooking:', error);
        setFlash(req, 'error', 'Đã xảy ra lỗi khi thực hiện bàn giao thiết bị.');
        res.redirect(`/admin/bookings/${req.params.id}`);
    }
};

/**
 * Nhận trả thiết bị & Lập biên bản kiểm tra khi Trả (RETURN)
 */
exports.returnBooking = async (req, res) => {
    try {
        const bookingId = Number(req.params.id);
        const [bkRows] = await db.query('SELECT * FROM bookings WHERE id = ?', [bookingId]);
        if (bkRows.length === 0) {
            setFlash(req, 'error', 'Không tìm thấy phiếu thuê.');
            return res.redirect('/admin/bookings');
        }
        if (bkRows[0].status !== 'IN_PROGRESS') {
            setFlash(req, 'error', 'Chỉ có thể nhận trả thiết bị cho phiếu đang trong quá trình thuê.');
            return res.redirect(`/admin/bookings/${bookingId}`);
        }
        const nowSql = toSqlDateTime();
        const inspectorId = req.session?.user?.id || 1;

        const lateFee = Math.max(0, Number(req.body.late_fee || 0));
        const damageFee = Math.max(0, Number(req.body.damage_fee || 0));
        const nextAssetStatus = ['ACTIVE', 'MAINTENANCE', 'INSPECTION'].includes(req.body.next_asset_status)
            ? req.body.next_asset_status
            : (damageFee > 0 ? 'MAINTENANCE' : 'ACTIVE');

        const checklistObj = {
            body: req.body.return_body || req.body.check_body || req.body.body || 'PASS',
            sensor_glass: req.body.return_sensor || req.body.check_sensor || req.body.sensor || 'PASS',
            battery_charger: req.body.return_battery || req.body.check_battery || req.body.battery || 'PASS',
            accessories: req.body.return_accessories || req.body.check_accessories || req.body.accessories || 'PASS'
        };
        const checklistJson = JSON.stringify(checklistObj);
        const conditionNotes = (req.body.condition_notes || '').trim()
            || (damageFee > 0
                ? 'Phát hiện hao mòn/thiếu phụ kiện khi trả máy, đã ghi nhận phí đền bù.'
                : 'Khách hàng hoàn trả thiết bị đầy đủ phụ kiện, hoạt động hoàn hảo.');

        const [allocations] = await db.query(
            `SELECT ra.*, a.asset_code
             FROM rental_allocations ra
             JOIN booking_items bi ON ra.booking_item_id = bi.id
             JOIN assets a ON ra.asset_id = a.id
             WHERE bi.booking_id = ?`,
            [bookingId]
        );

        for (let idx = 0; idx < allocations.length; idx++) {
            const alloc = allocations[idx];
            const proposedDamage = idx === 0 ? damageFee : 0;
            const notePerAsset = `[${alloc.asset_code}] ${conditionNotes}`;

            await db.query(
                `INSERT INTO inspections (allocation_id, inspection_type, inspector_id, checklist_result, condition_notes, damage_fee_proposed, inspected_at)
                 VALUES (?, 'RETURN', ?, ?, ?, ?, ?)`,
                [alloc.id, inspectorId, checklistJson, notePerAsset, proposedDamage, nowSql]
            );

            await db.query(
                "UPDATE rental_allocations SET allocation_status = 'RETURNED', returned_at = ? WHERE id = ?",
                [nowSql, alloc.id]
            );

            // Nếu chuyển sang bảo dưỡng thì cập nhật kèm ghi chú tình trạng trên máy
            if (nextAssetStatus === 'MAINTENANCE' && req.body.condition_notes) {
                await db.query(
                    'UPDATE assets SET status = ?, condition_note = ? WHERE id = ?',
                    [nextAssetStatus, req.body.condition_notes.trim(), alloc.asset_id]
                );
            } else {
                await db.query(
                    'UPDATE assets SET status = ? WHERE id = ?',
                    [nextAssetStatus, alloc.asset_id]
                );
            }
        }

        await db.query(
            `UPDATE bookings
             SET status = 'RETURNED', total_late_fee = ?, total_damage_fee = ?
             WHERE id = ?`,
            [lateFee, damageFee, bookingId]
        );

        setFlash(req, 'success', 'Đã lập Biên bản nhận trả (RETURN) và thu hồi thiết bị về kho. Vui lòng thực hiện Quyết toán tiền cọc.');
        res.redirect(`/admin/bookings/${bookingId}`);
    } catch (error) {
        console.error('Lỗi tại returnBooking:', error);
        setFlash(req, 'error', 'Đã xảy ra lỗi khi nhận trả thiết bị.');
        res.redirect(`/admin/bookings/${req.params.id}`);
    }
};

/**
 * Quyết toán tiền cọc & Hoàn tất phiếu thuê (COMPLETED)
 */
exports.settleBooking = async (req, res) => {
    try {
        const bookingId = Number(req.params.id);
        const nowSql = toSqlDateTime();

        const [bkRows] = await db.query('SELECT * FROM bookings WHERE id = ?', [bookingId]);
        if (bkRows.length === 0) {
            setFlash(req, 'error', 'Không tìm thấy phiếu thuê.');
            return res.redirect('/admin/bookings');
        }
        const booking = bkRows[0];
        if (booking.status !== 'RETURNED') {
            setFlash(req, 'error', 'Chỉ có thể quyết toán hoàn cọc cho phiếu đã nhận trả thiết bị.');
            return res.redirect(`/admin/bookings/${bookingId}`);
        }

        const [payments] = await db.query('SELECT * FROM payments WHERE booking_id = ?', [bookingId]);

        let paidRental = 0;
        let collectedDeposit = 0;
        let deductedDeposit = 0;
        let refundedDeposit = 0;

        for (const pm of payments) {
            const amt = Number(pm.amount || 0);
            if (pm.payment_type === 'RENTAL_PAYMENT') paidRental += amt;
            if (pm.payment_type === 'DEPOSIT_COLLECT') collectedDeposit += amt;
            if (pm.payment_type === 'DEPOSIT_DEDUCT' || pm.payment_type === 'EXTRA_FEE' || pm.payment_type === 'PENALTY_DEDUCT') {
                deductedDeposit += amt;
            }
            if (pm.payment_type === 'DEPOSIT_REFUND') refundedDeposit += amt;
        }

        const paymentMethod = (req.body.payment_method || 'BANK_TRANSFER').trim();
        const referenceCode = (req.body.reference_code || '').trim() || `QT-${booking.booking_code}`;

        // Nếu tiền thuê chính chưa thu đủ thì ghi nhận thu đủ khi quyết toán
        const unpaidRental = Math.max(0, Number(booking.total_rental_fee || 0) - paidRental);
        if (unpaidRental > 0 && req.body.collect_unpaid_rental === '1') {
            await db.query(
                `INSERT INTO payments (booking_id, payment_type, amount, payment_method, reference_code, note, created_at)
                 VALUES (?, 'RENTAL_PAYMENT', ?, ?, ?, 'Thu bổ sung phí thuê khi quyết toán', ?)`,
                [bookingId, unpaidRental, paymentMethod, referenceCode, nowSql]
            );
        }

        const totalExtraFees = Number(booking.total_late_fee || 0) + Number(booking.total_damage_fee || 0);
        const availableDeposit = Math.max(0, collectedDeposit - deductedDeposit - refundedDeposit);
        const extraFeesToCover = Math.max(0, totalExtraFees - deductedDeposit);

        // 1. Ghi nhận bút toán Khấu trừ tiền cọc (DEPOSIT_DEDUCT) nếu có phí trễ + phí hỏng > 0
        const deductAmount = Math.min(availableDeposit, extraFeesToCover);
        if (deductAmount > 0) {
            await db.query(
                `INSERT INTO payments (booking_id, payment_type, amount, payment_method, reference_code, note, created_at)
                 VALUES (?, 'DEPOSIT_DEDUCT', ?, ?, ?, ?, ?)`,
                [
                    bookingId,
                    deductAmount,
                    paymentMethod,
                    referenceCode,
                    `Khấu trừ cọc thanh toán phí trả trễ (${Number(booking.total_late_fee).toLocaleString('vi-VN')}đ) & đền bù hư hỏng (${Number(booking.total_damage_fee).toLocaleString('vi-VN')}đ)`,
                    nowSql
                ]
            );
        }

        // 2. Ghi nhận bút toán Hoàn trả tiền cọc còn dư (DEPOSIT_REFUND)
        const calculatedRefund = Math.max(0, availableDeposit - deductAmount);
        const refundAmount = req.body.refund_amount !== undefined && req.body.refund_amount !== ''
            ? Math.max(0, Number(req.body.refund_amount))
            : calculatedRefund;

        if (refundAmount > 0) {
            await db.query(
                `INSERT INTO payments (booking_id, payment_type, amount, payment_method, reference_code, note, created_at)
                 VALUES (?, 'DEPOSIT_REFUND', ?, ?, ?, ?, ?)`,
                [
                    bookingId,
                    refundAmount,
                    paymentMethod,
                    referenceCode,
                    req.body.note?.trim() || 'Hoàn trả tiền cọc còn dư sau khi quyết toán hợp đồng thuê',
                    nowSql
                ]
            );
        }

        await db.query("UPDATE bookings SET status = 'COMPLETED' WHERE id = ?", [bookingId]);

        setFlash(req, 'success', `Đã quyết toán tiền cọc và hoàn tất hợp đồng "${booking.booking_code}".`);
        res.redirect(`/admin/bookings/${bookingId}`);
    } catch (error) {
        console.error('Lỗi tại settleBooking:', error);
        setFlash(req, 'error', 'Đã xảy ra lỗi khi quyết toán phiếu thuê.');
        res.redirect(`/admin/bookings/${req.params.id}`);
    }
};

/**
 * Ghi nhận thêm giao dịch thu/chi thủ công vào bảng payments
 */
exports.addBookingPayment = async (req, res) => {
    try {
        const bookingId = Number(req.params.id);
        const payment_type = (req.body.payment_type || 'RENTAL_PAYMENT').trim();
        const amount = Math.max(0, Number(req.body.amount || 0));
        const payment_method = (req.body.payment_method || 'CASH').trim();
        const reference_code = (req.body.reference_code || '').trim() || null;
        const note = (req.body.note || '').trim() || 'Giao dịch ghi nhận thủ công tại quầy';

        if (amount <= 0) {
            setFlash(req, 'error', 'Số tiền giao dịch phải lớn hơn 0.');
            return res.redirect(`/admin/bookings/${bookingId}`);
        }

        await db.query(
            `INSERT INTO payments (booking_id, payment_type, amount, payment_method, reference_code, note, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [bookingId, payment_type, amount, payment_method, reference_code, note, toSqlDateTime()]
        );

        setFlash(req, 'success', 'Đã ghi nhận bút toán thanh toán thành công.');
        res.redirect(`/admin/bookings/${bookingId}`);
    } catch (error) {
        console.error('Lỗi tại addBookingPayment:', error);
        setFlash(req, 'error', 'Không thể thêm giao dịch thanh toán.');
        res.redirect(`/admin/bookings/${req.params.id}`);
    }
};

/**
 * Hủy phiếu thuê và giải phóng các máy đang giữ về ACTIVE
 */
exports.cancelBooking = async (req, res) => {
    try {
        const bookingId = Number(req.params.id);
        const [bkRows] = await db.query('SELECT * FROM bookings WHERE id = ?', [bookingId]);
        if (bkRows.length === 0) {
            setFlash(req, 'error', 'Không tìm thấy phiếu thuê.');
            return res.redirect('/admin/bookings');
        }
        if (['IN_PROGRESS', 'RETURNED', 'COMPLETED'].includes(bkRows[0].status)) {
            setFlash(req, 'error', 'Không thể hủy phiếu thuê đã xuất kho bàn giao hoặc đã hoàn tất.');
            return res.redirect(`/admin/bookings/${bookingId}`);
        }
        const [allocations] = await db.query(
            `SELECT ra.*
             FROM rental_allocations ra
             JOIN booking_items bi ON ra.booking_item_id = bi.id
             WHERE bi.booking_id = ?`,
            [bookingId]
        );

        for (const alloc of allocations) {
            await db.query(
                "UPDATE rental_allocations SET allocation_status = 'CANCELLED' WHERE id = ?",
                [alloc.id]
            );
            await db.query(
                "UPDATE assets SET status = 'ACTIVE' WHERE id = ? AND status = 'OUT'",
                [alloc.asset_id]
            );
        }

        await db.query("UPDATE bookings SET status = 'CANCELLED' WHERE id = ?", [bookingId]);

        setFlash(req, 'warning', 'Đã hủy phiếu thuê và giải phóng thiết bị về trạng thái sẵn sàng.');
        res.redirect(`/admin/bookings/${bookingId}`);
    } catch (error) {
        console.error('Lỗi tại cancelBooking:', error);
        setFlash(req, 'error', 'Không thể hủy phiếu thuê.');
        res.redirect(`/admin/bookings/${req.params.id}`);
    }
};

/**
 * In Hợp đồng thuê & Biên bản bàn giao / kiểm tra thiết bị
 */
exports.printBooking = async (req, res) => {
    try {
        const bookingId = Number(req.params.id);
        const detail = await buildBookingDetailData(bookingId);
        if (!detail) {
            setFlash(req, 'error', 'Không tìm thấy phiếu thuê để in.');
            return res.redirect('/admin/bookings');
        }

        res.render('admin/booking-print', {
            title: `In Hợp đồng & Biên bản - ${detail.booking.booking_code}`,
            page: 'bookings',
            ...detail
        });
    } catch (error) {
        console.error('Lỗi tại printBooking:', error);
        res.status(500).send('Đã xảy ra lỗi khi tải bản in hợp đồng.');
    }
};

// ============================================================================
// 6. TRA CỨU LỊCH SỬ & BÁO CÁO THỐNG KÊ (GET /admin/history)
// ============================================================================
exports.getHistoryReports = async (req, res) => {
    try {
        const customer_id = req.query.customer_id ? String(req.query.customer_id).trim() : '';
        const asset_id = req.query.asset_id ? String(req.query.asset_id).trim() : '';
        const status = req.query.status ? String(req.query.status).trim() : '';
        const q = (req.query.q || req.query.search || '').trim();

        // Danh sách khách hàng & máy vật lý cho bộ lọc
        const [customers] = await db.query('SELECT id, full_name, phone, id_card FROM customers ORDER BY full_name ASC');
        const [assets] = await db.query(
            `SELECT a.id, a.asset_code, a.serial_number, a.status, p.name AS product_name
             FROM assets a
             JOIN products p ON a.product_id = p.id
             ORDER BY a.asset_code ASC`
        );

        // Truy vấn danh sách phiếu thuê lịch sử
        let bkSql = `
            SELECT DISTINCT b.*,
                   c.full_name AS customer_name,
                   c.phone AS customer_phone,
                   c.id_card AS customer_id_card
            FROM bookings b
            JOIN customers c ON b.customer_id = c.id
            LEFT JOIN booking_items bi ON bi.booking_id = b.id
            LEFT JOIN rental_allocations ra ON ra.booking_item_id = bi.id
            LEFT JOIN assets a ON ra.asset_id = a.id
            LEFT JOIN products p ON bi.product_id = p.id
            WHERE 1 = 1
        `;
        const bkParams = [];

        if (customer_id) {
            bkSql += ' AND b.customer_id = ?';
            bkParams.push(Number(customer_id));
        }
        if (asset_id) {
            bkSql += ' AND ra.asset_id = ?';
            bkParams.push(Number(asset_id));
        }
        if (status) {
            bkSql += ' AND b.status = ?';
            bkParams.push(status);
        }
        if (q) {
            bkSql += ' AND (b.booking_code LIKE ? OR c.full_name LIKE ? OR c.phone LIKE ? OR a.asset_code LIKE ? OR p.name LIKE ?)';
            const likeQ = `%${q}%`;
            bkParams.push(likeQ, likeQ, likeQ, likeQ, likeQ);
        }
        bkSql += ' ORDER BY b.id DESC';

        const [bookingRows] = await db.query(bkSql, bkParams);

        const [allocRows] = await db.query(
            `SELECT bi.booking_id, bi.quantity, p.name AS product_name, a.id AS asset_id, a.asset_code, a.serial_number
             FROM booking_items bi
             JOIN products p ON bi.product_id = p.id
             LEFT JOIN rental_allocations ra ON ra.booking_item_id = bi.id
             LEFT JOIN assets a ON ra.asset_id = a.id`
        );
        const equipMap = {};
        const assetCodesMap = {};
        for (const r of allocRows) {
            if (!equipMap[r.booking_id]) equipMap[r.booking_id] = [];
            if (!assetCodesMap[r.booking_id]) assetCodesMap[r.booking_id] = [];
            const label = r.asset_code ? `${r.product_name} [${r.asset_code}]` : `${r.product_name} (x${r.quantity})`;
            if (!equipMap[r.booking_id].includes(label)) {
                equipMap[r.booking_id].push(label);
            }
            if (r.asset_code && !assetCodesMap[r.booking_id].includes(r.asset_code)) {
                assetCodesMap[r.booking_id].push(r.asset_code);
            }
        }

        const now = new Date();
        const bookings = bookingRows.map((b) => ({
            ...b,
            full_name: b.customer_name,
            phone: b.customer_phone,
            rental_days: calculateRentalDays(b.start_at, b.end_at),
            is_overdue: checkIsOverdue(b, now),
            equipment_summary: (equipMap[b.id] || []).join(', '),
            asset_codes: assetCodesMap[b.id] || []
        }));

        // Danh sách các biên bản kiểm tra Giao / Trả
        let insSql = `
            SELECT ins.*,
                   ra.asset_id,
                   a.asset_code,
                   a.serial_number,
                   p.name AS product_name,
                   bk.id AS booking_id,
                   bk.booking_code,
                   bk.customer_id,
                   c.full_name AS customer_name,
                   c.phone AS customer_phone,
                   u.full_name AS inspector_name
            FROM inspections ins
            JOIN rental_allocations ra ON ins.allocation_id = ra.id
            JOIN assets a ON ra.asset_id = a.id
            JOIN products p ON a.product_id = p.id
            JOIN booking_items bi ON ra.booking_item_id = bi.id
            JOIN bookings bk ON bi.booking_id = bk.id
            JOIN customers c ON bk.customer_id = c.id
            LEFT JOIN users u ON ins.inspector_id = u.id
            WHERE 1 = 1
        `;
        const insParams = [];
        if (customer_id) {
            insSql += ' AND bk.customer_id = ?';
            insParams.push(Number(customer_id));
        }
        if (asset_id) {
            insSql += ' AND ra.asset_id = ?';
            insParams.push(Number(asset_id));
        }
        if (q) {
            insSql += ' AND (bk.booking_code LIKE ? OR c.full_name LIKE ? OR a.asset_code LIKE ? OR p.name LIKE ? OR ins.condition_notes LIKE ?)';
            const likeQ = `%${q}%`;
            insParams.push(likeQ, likeQ, likeQ, likeQ, likeQ);
        }
        insSql += ' ORDER BY ins.inspected_at DESC, ins.id DESC';

        const [inspectionRows] = await db.query(insSql, insParams);
        const inspections = inspectionRows.map((ins) => ({
            ...ins,
            checklist_parsed: parseChecklist(ins.checklist_result)
        }));

        // Bảng thống kê hiệu suất cho thuê theo từng mẫu thiết bị
        const [productStats] = await db.query(
            `SELECT p.id,
                    p.name,
                    p.daily_rate,
                    p.deposit_amount,
                    c.name AS category_name,
                    b.name AS brand_name,
                    (SELECT COUNT(*) FROM assets a WHERE a.product_id = p.id) AS total_assets,
                    (SELECT COUNT(*) FROM assets a WHERE a.product_id = p.id AND a.status = 'ACTIVE') AS active_assets,
                    (SELECT COUNT(*) FROM assets a WHERE a.product_id = p.id AND a.status = 'ACTIVE') AS available_assets,
                    (SELECT COUNT(*) FROM booking_items bi JOIN bookings bk ON bi.booking_id = bk.id WHERE bi.product_id = p.id AND bk.status != 'CANCELLED') AS rental_count,
                    (SELECT COALESCE(SUM(bi.line_total), 0) FROM booking_items bi JOIN bookings bk ON bi.booking_id = bk.id WHERE bi.product_id = p.id AND bk.status != 'CANCELLED') AS total_revenue
             FROM products p
             JOIN categories c ON p.category_id = c.id
             JOIN brands b ON p.brand_id = b.id
             ORDER BY total_revenue DESC, rental_count DESC`
        );

        // Tổng hợp tài chính toàn hệ thống
        const [paymentSums] = await db.query(
            'SELECT payment_type, COALESCE(SUM(amount), 0) AS total_amount FROM payments GROUP BY payment_type'
        );
        const payMap = {
            RENTAL_PAYMENT: 0,
            DEPOSIT_COLLECT: 0,
            DEPOSIT_DEDUCT: 0,
            DEPOSIT_REFUND: 0,
            EXTRA_FEE: 0,
            PENALTY_DEDUCT: 0
        };
        for (const row of paymentSums) {
            payMap[row.payment_type] = Number(row.total_amount || 0);
        }

        const [[extraFeeRow]] = await db.query(
            "SELECT COALESCE(SUM(total_late_fee), 0) AS late_sum, COALESCE(SUM(total_damage_fee), 0) AS damage_sum FROM bookings WHERE status != 'CANCELLED'"
        );

        const totalExtraCollected = payMap.DEPOSIT_DEDUCT + payMap.EXTRA_FEE + payMap.PENALTY_DEDUCT;
        const financialTotals = {
            totalRentalRevenue: payMap.RENTAL_PAYMENT,
            totalDepositCollected: payMap.DEPOSIT_COLLECT,
            totalDepositDeducted: totalExtraCollected,
            totalDepositRefunded: payMap.DEPOSIT_REFUND,
            holdingDeposit: Math.max(0, payMap.DEPOSIT_COLLECT - payMap.DEPOSIT_DEDUCT - payMap.DEPOSIT_REFUND),
            totalLateFees: Number(extraFeeRow?.late_sum || 0),
            totalDamageFees: Number(extraFeeRow?.damage_sum || 0),
            netRevenue: payMap.RENTAL_PAYMENT + totalExtraCollected,
            totalRevenue: payMap.RENTAL_PAYMENT + totalExtraCollected
        };

        res.render('admin/history-reports', {
            title: 'Tra cứu Lịch sử & Báo cáo Thống kê',
            page: 'history',
            bookings,
            inspections,
            productStats,
            customers,
            assets,
            filters: { customer_id, asset_id, status, q },
            financialTotals
        });
    } catch (error) {
        console.error('Lỗi tại getHistoryReports:', error);
        res.status(500).send('Đã xảy ra lỗi khi tải trang Tra cứu Lịch sử & Báo cáo.');
    }
};

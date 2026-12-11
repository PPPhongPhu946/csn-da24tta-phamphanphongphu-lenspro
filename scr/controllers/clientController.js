const db = require('../config/db');

// =========================================================================
// HELPERS NGÀY GIỜ & TÍNH CHU KỲ THUÊ KHỐI 24 GIỜ
// =========================================================================

function pad2(n) {
    return String(n).padStart(2, '0');
}

function nowSql() {
    const d = new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

function getDefaultRentalDates() {
    const now = new Date();
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 8, 0, 0);
    const nextDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2, 8, 0, 0);
    const toLocalInput = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
    return {
        start_at: toLocalInput(tomorrow),
        end_at: toLocalInput(nextDay)
    };
}

function toInputDateTime(val) {
    if (!val) return '';
    const str = String(val).trim();
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(str)) {
        return str.slice(0, 16);
    }
    const d = new Date(str.replace(' ', 'T'));
    if (isNaN(d.getTime())) return str;
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function toSqlDateTime(val) {
    if (!val) return nowSql();
    const str = String(val).trim();
    const d = new Date(str.replace(' ', 'T'));
    if (isNaN(d.getTime())) {
        return str.replace('T', ' ').slice(0, 19);
    }
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

function calcRentalDays(start_at, end_at) {
    if (!start_at || !end_at) return 1;
    const s = new Date(String(start_at).replace(' ', 'T'));
    const e = new Date(String(end_at).replace(' ', 'T'));
    const diffMs = e - s;
    if (isNaN(diffMs) || diffMs <= 0) return 1;
    return Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
}

function resolveRentalDates(req) {
    const def = (req.session && req.session.cartDates) ? req.session.cartDates : getDefaultRentalDates();
    const rawStart = (req.query && req.query.start_at) || (req.body && req.body.start_at) || def.start_at;
    const rawEnd = (req.query && req.query.end_at) || (req.body && req.body.end_at) || def.end_at;

    let startInput = toInputDateTime(rawStart);
    let endInput = toInputDateTime(rawEnd);

    const sDate = new Date(startInput);
    const eDate = new Date(endInput);
    if (isNaN(sDate.getTime()) || isNaN(eDate.getTime()) || eDate <= sDate) {
        const fallback = getDefaultRentalDates();
        startInput = fallback.start_at;
        endInput = fallback.end_at;
    }

    if (req.session) {
        req.session.cartDates = { start_at: startInput, end_at: endInput };
    }
    return {
        start_at: startInput,
        end_at: endInput,
        startSql: toSqlDateTime(startInput),
        endSql: toSqlDateTime(endInput),
        rentalDays: calcRentalDays(startInput, endInput)
    };
}

// =========================================================================
// KIỂM TRA SỐ LƯỢNG MÁY VẬT LÝ CÒN TRỐNG TRONG KHOẢNG [start_at, end_at]
// =========================================================================

async function getBusyAssetIds(startSql, endSql) {
    const [busyRows] = await db.query(
        `SELECT DISTINCT ra.asset_id
         FROM rental_allocations ra
         JOIN booking_items bi ON ra.booking_item_id = bi.id
         JOIN bookings b ON bi.booking_id = b.id
         WHERE b.status IN ('PENDING', 'CONFIRMED', 'IN_PROGRESS')
           AND ra.allocation_status IN ('RESERVED', 'OUT')
           AND b.start_at < ? AND b.end_at > ?`,
        [endSql, startSql]
    );
    return new Set(busyRows.map(r => Number(r.asset_id)));
}

async function enrichProductsWithAvailability(products, startSql, endSql) {
    if (!products || products.length === 0) return [];
    const [allAssets] = await db.query('SELECT * FROM assets ORDER BY id ASC');
    const busySet = await getBusyAssetIds(startSql, endSql);

    return products.map(p => {
        const pAssets = allAssets.filter(a => Number(a.product_id) === Number(p.id));
        const rentableAssets = pAssets.filter(a => a.status === 'ACTIVE' || a.status === 'OUT');
        const activeNowAssets = pAssets.filter(a => a.status === 'ACTIVE');
        const freeAssets = rentableAssets.filter(a => !busySet.has(Number(a.id)));

        return {
            ...p,
            total_assets: pAssets.length,
            total_active_assets: activeNowAssets.length,
            available_count: freeAssets.length,
            stock_count: freeAssets.length,
            available_assets: freeAssets
        };
    });
}

async function getAvailableAssetsForProduct(productId, startSql, endSql) {
    const [pAssets] = await db.query(
        `SELECT * FROM assets WHERE product_id = ? AND status IN ('ACTIVE', 'OUT') ORDER BY status ASC, id ASC`,
        [Number(productId)]
    );
    const busySet = await getBusyAssetIds(startSql, endSql);
    return pAssets.filter(a => !busySet.has(Number(a.id)));
}

// =========================================================================
// 1. TRANG CHỦ: GET /
// =========================================================================

exports.home = async (req, res, next) => {
    try {
        const { start_at, end_at, startSql, endSql, rentalDays } = resolveRentalDates(req);

        const [categories] = await db.query(
            `SELECT c.*, COUNT(p.id) as product_count
             FROM categories c
             LEFT JOIN products p ON p.category_id = c.id
             GROUP BY c.id, c.name, c.slug, c.description
             ORDER BY c.id ASC`
        );
        const [brands] = await db.query('SELECT * FROM brands ORDER BY id ASC');

        const [rawProducts] = await db.query(
            `SELECT p.*, c.name as category_name, c.slug as category_slug,
                    b.name as brand_name, b.slug as brand_slug
             FROM products p
             JOIN categories c ON p.category_id = c.id
             JOIN brands b ON p.brand_id = b.id
             ORDER BY p.id ASC`
        );

        const products = await enrichProductsWithAvailability(rawProducts, startSql, endSql);

        res.render('client/home', {
            title: 'Trang chủ - Cho thuê máy ảnh & Phụ kiện',
            categories,
            brands,
            products,
            featuredProducts: products,
            filters: { start_at, end_at },
            start_at,
            end_at,
            rentalDays
        });
    } catch (err) {
        next(err);
    }
};

// =========================================================================
// 2. KHO THIẾT BỊ (CATALOG): GET /catalog
// =========================================================================

exports.catalog = async (req, res, next) => {
    try {
        const { start_at, end_at, startSql, endSql, rentalDays } = resolveRentalDates(req);
        const category = (req.query.category_id || req.query.category || '').trim();
        const brand = (req.query.brand_id || req.query.brand || '').trim();
        const q = (req.query.q || '').trim();

        const [categories] = await db.query(
            `SELECT c.*, COUNT(p.id) as product_count
             FROM categories c
             LEFT JOIN products p ON p.category_id = c.id
             GROUP BY c.id, c.name, c.slug, c.description
             ORDER BY c.id ASC`
        );
        const [brands] = await db.query('SELECT * FROM brands ORDER BY id ASC');

        let sql = `
            SELECT p.*, c.name as category_name, c.slug as category_slug,
                   b.name as brand_name, b.slug as brand_slug
            FROM products p
            JOIN categories c ON p.category_id = c.id
            JOIN brands b ON p.brand_id = b.id
            WHERE 1=1
        `;
        const params = [];

        if (category) {
            if (/^\d+$/.test(category)) {
                sql += ' AND p.category_id = ?';
                params.push(Number(category));
            } else {
                sql += ' AND (c.slug = ? OR c.name LIKE ?)';
                params.push(category, `%${category}%`);
            }
        }

        if (brand) {
            if (/^\d+$/.test(brand)) {
                sql += ' AND p.brand_id = ?';
                params.push(Number(brand));
            } else {
                sql += ' AND (b.slug = ? OR b.name LIKE ?)';
                params.push(brand.toLowerCase(), `%${brand}%`);
            }
        }

        if (q) {
            sql += ' AND (p.name LIKE ? OR p.slug LIKE ? OR p.description LIKE ? OR p.standard_accessories LIKE ? OR b.name LIKE ? OR c.name LIKE ?)';
            const kw = `%${q}%`;
            params.push(kw, kw, kw, kw, kw, kw);
        }

        sql += ' ORDER BY p.id ASC';

        const [rawProducts] = await db.query(sql, params);
        const products = await enrichProductsWithAvailability(rawProducts, startSql, endSql);

        res.render('client/catalog', {
            title: 'Kho thiết bị cho thuê',
            categories,
            brands,
            products,
            filters: {
                category,
                category_id: category,
                brand,
                brand_id: brand,
                q,
                start_at,
                end_at
            },
            category,
            category_id: category,
            brand,
            brand_id: brand,
            q,
            start_at,
            end_at,
            rentalDays
        });
    } catch (err) {
        next(err);
    }
};

// =========================================================================
// 3. CHI TIẾT THIẾT BỊ: GET /equipment/:slug
// =========================================================================

exports.productDetail = async (req, res, next) => {
    try {
        const slugOrId = (req.params.slug || '').trim();
        const { start_at, end_at, startSql, endSql, rentalDays } = resolveRentalDates(req);

        const [prodRows] = await db.query(
            `SELECT p.*, c.name as category_name, c.slug as category_slug,
                    b.name as brand_name, b.slug as brand_slug
             FROM products p
             JOIN categories c ON p.category_id = c.id
             JOIN brands b ON p.brand_id = b.id
             WHERE p.slug = ? OR p.id = ?`,
            [slugOrId, /^\d+$/.test(slugOrId) ? Number(slugOrId) : -1]
        );

        if (!prodRows || prodRows.length === 0) {
            req.session.flashError = 'Không tìm thấy thiết bị bạn yêu cầu.';
            return res.redirect('/catalog');
        }

        const enrichedList = await enrichProductsWithAvailability(prodRows, startSql, endSql);
        const product = enrichedList[0];

        const [rawAssets] = await db.query(
            'SELECT * FROM assets WHERE product_id = ? ORDER BY id ASC',
            [product.id]
        );
        const busySet = await getBusyAssetIds(startSql, endSql);
        const assets = rawAssets.map(a => ({
            ...a,
            is_available_in_range: (a.status === 'ACTIVE' || a.status === 'OUT') && !busySet.has(Number(a.id))
        }));

        const availableCount = product.available_count;

        const [rawRelated] = await db.query(
            `SELECT p.*, c.name as category_name, b.name as brand_name
             FROM products p
             JOIN categories c ON p.category_id = c.id
             JOIN brands b ON p.brand_id = b.id
             WHERE p.category_id = ? AND p.id != ?
             ORDER BY p.id ASC
             LIMIT 4`,
            [product.category_id, product.id]
        );
        const relatedProducts = await enrichProductsWithAvailability(rawRelated, startSql, endSql);

        res.render('client/detail', {
            title: product.name,
            product,
            assets,
            availableCount,
            available_count: availableCount,
            relatedProducts,
            filters: { start_at, end_at },
            start_at,
            end_at,
            rentalDays
        });
    } catch (err) {
        next(err);
    }
};

// =========================================================================
// 4. GIỎ THUÊ THIẾT BỊ: GET /cart, POST /cart/add, /cart/update, /cart/remove, /cart/dates
// =========================================================================

async function syncCartWithInventory(req) {
    if (!req.session.cart) {
        req.session.cart = [];
    }
    const { start_at, end_at, startSql, endSql, rentalDays } = resolveRentalDates(req);
    const updatedCart = [];

    for (const item of req.session.cart) {
        const pid = Number(item.product_id || item.id);
        const [prodRows] = await db.query(
            `SELECT p.*, c.name as category_name, b.name as brand_name
             FROM products p
             JOIN categories c ON p.category_id = c.id
             JOIN brands b ON p.brand_id = b.id
             WHERE p.id = ?`,
            [pid]
        );
        if (!prodRows || prodRows.length === 0) continue;

        const p = prodRows[0];
        const freeAssets = await getAvailableAssetsForProduct(p.id, startSql, endSql);
        const maxAvailable = freeAssets.length;
        const qty = Math.max(1, Math.min(Number(item.quantity || 1), Math.max(1, maxAvailable)));

        updatedCart.push({
            product_id: p.id,
            id: p.id,
            name: p.name,
            slug: p.slug,
            image_url: p.image_url,
            brand_name: p.brand_name,
            category_name: p.category_name,
            daily_rate: Number(p.daily_rate),
            deposit_amount: Number(p.deposit_amount),
            standard_accessories: p.standard_accessories,
            quantity: qty,
            max_available: maxAvailable,
            available_count: maxAvailable
        });
    }

    req.session.cart = updatedCart;

    const totalRentalFee = updatedCart.reduce((sum, it) => sum + it.daily_rate * it.quantity * rentalDays, 0);
    const totalDepositFee = updatedCart.reduce((sum, it) => sum + it.deposit_amount * it.quantity, 0);

    return {
        cart: updatedCart,
        cartDates: { start_at, end_at },
        start_at,
        end_at,
        startSql,
        endSql,
        rentalDays,
        totalRentalFee,
        totalDepositFee,
        grandTotal: totalRentalFee + totalDepositFee
    };
}

exports.viewCart = async (req, res, next) => {
    try {
        const cartData = await syncCartWithInventory(req);
        res.render('client/cart', {
            title: 'Giỏ thiết bị thuê',
            cart: cartData.cart,
            cartItems: cartData.cart,
            cartDates: cartData.cartDates,
            start_at: cartData.start_at,
            end_at: cartData.end_at,
            rentalDays: cartData.rentalDays,
            totalRentalFee: cartData.totalRentalFee,
            totalDepositFee: cartData.totalDepositFee,
            grandTotal: cartData.grandTotal
        });
    } catch (err) {
        next(err);
    }
};

exports.addToCart = async (req, res, next) => {
    try {
        const productId = Number(req.body.product_id || req.body.id);
        const addQty = Math.max(1, Number(req.body.quantity || 1));
        const { startSql, endSql } = resolveRentalDates(req);

        const [prodRows] = await db.query(
            `SELECT p.*, c.name as category_name, b.name as brand_name
             FROM products p
             JOIN categories c ON p.category_id = c.id
             JOIN brands b ON p.brand_id = b.id
             WHERE p.id = ?`,
            [productId]
        );

        if (!prodRows || prodRows.length === 0) {
            req.session.flashError = 'Không tìm thấy thiết bị cần thêm vào giỏ thuê.';
            return res.redirect('/catalog');
        }

        const p = prodRows[0];
        const freeAssets = await getAvailableAssetsForProduct(p.id, startSql, endSql);
        const maxAvailable = freeAssets.length;

        if (maxAvailable <= 0) {
            req.session.flashError = `Thiết bị "${p.name}" hiện đã kín lịch trong khoảng thời gian bạn chọn.`;
            return res.redirect(`/equipment/${p.slug}`);
        }

        if (!req.session.cart) {
            req.session.cart = [];
        }

        const existingIndex = req.session.cart.findIndex(it => Number(it.product_id || it.id) === p.id);
        if (existingIndex >= 0) {
            const newQty = Math.min(maxAvailable, Number(req.session.cart[existingIndex].quantity || 1) + addQty);
            req.session.cart[existingIndex].quantity = newQty;
            req.session.cart[existingIndex].max_available = maxAvailable;
            req.session.cart[existingIndex].available_count = maxAvailable;
        } else {
            req.session.cart.push({
                product_id: p.id,
                id: p.id,
                name: p.name,
                slug: p.slug,
                image_url: p.image_url,
                brand_name: p.brand_name,
                category_name: p.category_name,
                daily_rate: Number(p.daily_rate),
                deposit_amount: Number(p.deposit_amount),
                standard_accessories: p.standard_accessories,
                quantity: Math.min(maxAvailable, addQty),
                max_available: maxAvailable,
                available_count: maxAvailable
            });
        }

        req.session.flashSuccess = `Đã thêm "${p.name}" vào giỏ thuê thiết bị.`;
        res.redirect('/cart');
    } catch (err) {
        next(err);
    }
};

exports.updateCart = async (req, res, next) => {
    try {
        if (!req.session.cart) req.session.cart = [];
        const { startSql, endSql } = resolveRentalDates(req);

        const productId = Number(req.body.product_id || req.body.id);
        const requestedQty = Number(req.body.quantity);

        if (productId) {
            if (requestedQty <= 0) {
                req.session.cart = req.session.cart.filter(it => Number(it.product_id || it.id) !== productId);
                req.session.flashSuccess = 'Đã xóa thiết bị khỏi giỏ thuê.';
            } else {
                const freeAssets = await getAvailableAssetsForProduct(productId, startSql, endSql);
                const maxAvail = Math.max(1, freeAssets.length);
                const item = req.session.cart.find(it => Number(it.product_id || it.id) === productId);
                if (item) {
                    item.quantity = Math.min(maxAvail, requestedQty);
                    item.max_available = maxAvail;
                    item.available_count = maxAvail;
                    if (requestedQty > maxAvail) {
                        req.session.flashError = `Kho chỉ còn tối đa ${maxAvail} máy trống cho thiết bị "${item.name}" trong lịch đã chọn.`;
                    } else {
                        req.session.flashSuccess = 'Đã cập nhật số lượng thiết bị trong giỏ thuê.';
                    }
                }
            }
        }
        res.redirect('/cart');
    } catch (err) {
        next(err);
    }
};

exports.removeFromCart = async (req, res, next) => {
    try {
        const productId = Number(req.body.product_id || req.body.id || req.query.product_id);
        if (req.session.cart && productId) {
            req.session.cart = req.session.cart.filter(it => Number(it.product_id || it.id) !== productId);
            req.session.flashSuccess = 'Đã xóa thiết bị khỏi giỏ thuê.';
        }
        res.redirect('/cart');
    } catch (err) {
        next(err);
    }
};

exports.updateCartDates = async (req, res, next) => {
    try {
        const rawStart = req.body.start_at;
        const rawEnd = req.body.end_at;
        const s = new Date(String(rawStart).replace(' ', 'T'));
        const e = new Date(String(rawEnd).replace(' ', 'T'));

        if (isNaN(s.getTime()) || isNaN(e.getTime()) || e <= s) {
            req.session.flashError = 'Thời gian trả máy phải lớn hơn thời gian nhận máy.';
            return res.redirect('/cart');
        }

        req.session.cartDates = {
            start_at: toInputDateTime(rawStart),
            end_at: toInputDateTime(rawEnd)
        };
        await syncCartWithInventory(req);
        req.session.flashSuccess = 'Đã cập nhật lịch nhận – trả và tính lại số ngày thuê (khối 24 giờ).';
        res.redirect('/cart');
    } catch (err) {
        next(err);
    }
};

// =========================================================================
// 5. ĐẶT THUÊ THIẾT BỊ (CHECKOUT): GET /checkout, POST /checkout
// =========================================================================

exports.checkoutForm = async (req, res, next) => {
    try {
        const cartData = await syncCartWithInventory(req);
        if (!cartData.cart || cartData.cart.length === 0) {
            req.session.flashError = 'Giỏ thuê của bạn đang trống. Vui lòng chọn thiết bị trước khi đặt lịch thuê.';
            return res.redirect('/catalog');
        }

        let customerInfo = {
            full_name: '',
            phone: '',
            id_card: '',
            email: '',
            address: ''
        };

        if (req.session.user) {
            const [custRows] = await db.query(
                'SELECT * FROM customers WHERE user_id = ? LIMIT 1',
                [req.session.user.id]
            );
            if (custRows && custRows.length > 0) {
                customerInfo = custRows[0];
            } else {
                customerInfo.full_name = req.session.user.full_name || '';
            }
        }

        res.render('client/checkout', {
            title: 'Xác nhận đặt lịch thuê thiết bị',
            cart: cartData.cart,
            cartItems: cartData.cart,
            cartDates: cartData.cartDates,
            start_at: cartData.start_at,
            end_at: cartData.end_at,
            rentalDays: cartData.rentalDays,
            totalRentalFee: cartData.totalRentalFee,
            totalDepositFee: cartData.totalDepositFee,
            grandTotal: cartData.grandTotal,
            customerInfo,
            customer: customerInfo
        });
    } catch (err) {
        next(err);
    }
};

exports.submitCheckout = async (req, res, next) => {
    try {
        const cartData = await syncCartWithInventory(req);
        if (!cartData.cart || cartData.cart.length === 0) {
            req.session.flashError = 'Giỏ thuê đang trống, không thể tạo phiếu thuê.';
            return res.redirect('/catalog');
        }

        const full_name = (req.body.full_name || '').trim();
        const phone = (req.body.phone || '').trim();
        const id_card = (req.body.id_card || '').trim();
        const email = (req.body.email || '').trim();
        const address = (req.body.address || '').trim();
        const notes = (req.body.notes || '').trim();

        if (!full_name || !phone) {
            req.session.flashError = 'Vui lòng nhập đầy đủ Họ tên và Số điện thoại người thuê.';
            return res.redirect('/checkout');
        }

        const { startSql, endSql, rentalDays } = resolveRentalDates(req);
        const nowStr = nowSql();

        // Kiểm tra lại tồn kho khả dụng của từng thiết bị trước khi tạo đơn
        for (const item of cartData.cart) {
            const freeAssets = await getAvailableAssetsForProduct(item.product_id, startSql, endSql);
            if (freeAssets.length < item.quantity) {
                req.session.flashError = `Thiết bị "${item.name}" chỉ còn ${freeAssets.length} máy trống trong khung giờ đã chọn.`;
                return res.redirect('/cart');
            }
        }

        // Tìm hoặc tạo bản ghi trong bảng customers
        let customerId = null;
        const userId = req.session.user ? req.session.user.id : null;

        if (userId) {
            const [byUser] = await db.query('SELECT * FROM customers WHERE user_id = ? LIMIT 1', [userId]);
            if (byUser && byUser.length > 0) {
                customerId = byUser[0].id;
            }
        }

        if (!customerId) {
            const [byPhone] = await db.query('SELECT * FROM customers WHERE phone = ? LIMIT 1', [phone]);
            if (byPhone && byPhone.length > 0) {
                customerId = byPhone[0].id;
            }
        }

        if (customerId) {
            await db.query(
                `UPDATE customers
                 SET full_name = ?, phone = ?, id_card = ?, email = ?, address = ?
                 WHERE id = ?`,
                [full_name, phone, id_card || null, email || null, address || null, customerId]
            );
        } else {
            const [insCust] = await db.query(
                `INSERT INTO customers (user_id, full_name, phone, id_card, email, address, notes, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                [userId, full_name, phone, id_card || null, email || null, address || null, 'Khách đặt lịch thuê qua website', nowStr]
            );
            customerId = insCust.insertId;
        }

        // Sinh mã phiếu thuê BK-YYYYMMDD-XXX
        const d = new Date();
        const datePart = `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
        const randPart = String(Math.floor(100 + Math.random() * 900));
        const booking_code = `BK-${datePart}-${randPart}`;

        const total_rental_fee = cartData.cart.reduce((s, it) => s + it.daily_rate * it.quantity * rentalDays, 0);
        const total_deposit_fee = cartData.cart.reduce((s, it) => s + it.deposit_amount * it.quantity, 0);

        const [insBooking] = await db.query(
            `INSERT INTO bookings
             (booking_code, customer_id, start_at, end_at, status, total_rental_fee, total_deposit_fee, total_late_fee, total_damage_fee, notes, created_at)
             VALUES (?, ?, ?, ?, 'PENDING', ?, ?, 0, 0, ?, ?)`,
            [booking_code, customerId, startSql, endSql, total_rental_fee, total_deposit_fee, notes || null, nowStr]
        );
        const bookingId = insBooking.insertId;

        // Tạo booking_items và gán sẵn máy vật lý vào rental_allocations (RESERVED)
        for (const item of cartData.cart) {
            const lineTotal = item.daily_rate * item.quantity * rentalDays;
            const [insItem] = await db.query(
                `INSERT INTO booking_items (booking_id, product_id, quantity, unit_rate, unit_deposit, line_total)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [bookingId, item.product_id, item.quantity, item.daily_rate, item.deposit_amount, lineTotal]
            );
            const bookingItemId = insItem.insertId;

            const freeAssets = await getAvailableAssetsForProduct(item.product_id, startSql, endSql);
            const chosenAssets = freeAssets.slice(0, item.quantity);

            for (const asset of chosenAssets) {
                await db.query(
                    `INSERT INTO rental_allocations (booking_item_id, asset_id, handed_over_at, returned_at, allocation_status)
                     VALUES (?, ?, NULL, NULL, 'RESERVED')`,
                    [bookingItemId, asset.id]
                );
            }
        }

        // Xóa giỏ hàng sau khi đặt thành công
        req.session.cart = [];
        req.session.flashSuccess = `Đặt lịch thuê thiết bị thành công! Mã phiếu thuê của bạn là ${booking_code}.`;
        res.redirect(`/booking-detail/${booking_code}`);
    } catch (err) {
        next(err);
    }
};

// =========================================================================
// 6. TRA CỨU LỊCH SỬ & CHI TIẾT PHIẾU THUÊ: GET /lookup, GET /booking-detail/:code
// =========================================================================

exports.lookup = async (req, res, next) => {
    try {
        const q = (req.query.q || req.query.code || req.query.keyword || '').trim();
        let bookings = [];

        if (q) {
            const kw = `%${q}%`;
            const [rows] = await db.query(
                `SELECT b.*, c.full_name as customer_name, c.phone as customer_phone,
                        c.id_card as customer_id_card, c.email as customer_email
                 FROM bookings b
                 JOIN customers c ON b.customer_id = c.id
                 WHERE b.booking_code LIKE ? OR c.phone LIKE ? OR c.id_card LIKE ?
                 ORDER BY b.id DESC`,
                [kw, kw, kw]
            );
            bookings = rows;

            // Fallback: nếu người dùng bấm nút demo mã phiếu có đuôi -001, -002, -003
            if (bookings.length === 0 && /^BK-\d{8}-(\d{3})$/i.test(q)) {
                const suffix = q.slice(-4);
                const [fallbackRows] = await db.query(
                    `SELECT b.*, c.full_name as customer_name, c.phone as customer_phone,
                            c.id_card as customer_id_card, c.email as customer_email
                     FROM bookings b
                     JOIN customers c ON b.customer_id = c.id
                     WHERE b.booking_code LIKE ?
                     ORDER BY b.id DESC`,
                    [`%${suffix}`]
                );
                bookings = fallbackRows;
            }
        } else if (req.session.user && req.session.user.role === 'CUSTOMER') {
            const [rows] = await db.query(
                `SELECT b.*, c.full_name as customer_name, c.phone as customer_phone,
                        c.id_card as customer_id_card, c.email as customer_email
                 FROM bookings b
                 JOIN customers c ON b.customer_id = c.id
                 WHERE c.user_id = ?
                 ORDER BY b.id DESC`,
                [req.session.user.id]
            );
            bookings = rows;
        }

        // Nếu chưa có kết quả khi vào trang /lookup không kèm từ khóa, hiển thị danh sách phiếu thuê mẫu gần đây
        if (!q && bookings.length === 0) {
            const [recentRows] = await db.query(
                `SELECT b.*, c.full_name as customer_name, c.phone as customer_phone,
                        c.id_card as customer_id_card, c.email as customer_email
                 FROM bookings b
                 JOIN customers c ON b.customer_id = c.id
                 ORDER BY b.id DESC
                 LIMIT 10`
            );
            bookings = recentRows;
        }

        const now = new Date();
        for (const bk of bookings) {
            bk.rental_days = calcRentalDays(bk.start_at, bk.end_at);
            bk.total_deposit = Number(bk.total_deposit_fee || 0);
            bk.deposit_amount = Number(bk.total_deposit_fee || 0);
            bk.late_fee = Number(bk.total_late_fee || 0);
            bk.damage_fee = Number(bk.total_damage_fee || 0);

            const endDt = bk.end_at ? new Date(String(bk.end_at).replace(' ', 'T')) : null;
            bk.is_overdue = (bk.status === 'IN_PROGRESS' || bk.status === 'ACTIVE' || bk.status === 'HANDED_OVER') && endDt && endDt < now;

            const [itemRows] = await db.query(
                `SELECT bi.*, p.name as product_name, p.slug as product_slug, p.image_url
                 FROM booking_items bi
                 JOIN products p ON bi.product_id = p.id
                 WHERE bi.booking_id = ?`,
                [bk.id]
            );
            bk.items = itemRows;
            bk.item_count = itemRows.reduce((s, it) => s + Number(it.quantity || 1), 0);
        }

        res.render('client/lookup', {
            title: 'Tra cứu lịch sử & Phiếu thuê',
            bookings,
            query: q,
            q
        });
    } catch (err) {
        next(err);
    }
};

exports.bookingDetail = async (req, res, next) => {
    try {
        const code = (req.params.code || '').trim();
        let [bkRows] = await db.query(
            `SELECT b.*,
                    c.full_name as customer_name, c.phone as customer_phone,
                    c.id_card as customer_id_card, c.email as customer_email, c.address as customer_address,
                    c.full_name, c.phone, c.id_card, c.email, c.address
             FROM bookings b
             JOIN customers c ON b.customer_id = c.id
             WHERE b.booking_code = ? OR b.id = ?
             LIMIT 1`,
            [code, /^\d+$/.test(code) ? Number(code) : -1]
        );

        if ((!bkRows || bkRows.length === 0) && /^BK-\d{8}-(\d{3})$/i.test(code)) {
            const suffix = code.slice(-4);
            const [fallbackRows] = await db.query(
                `SELECT b.*,
                        c.full_name as customer_name, c.phone as customer_phone,
                        c.id_card as customer_id_card, c.email as customer_email, c.address as customer_address,
                        c.full_name, c.phone, c.id_card, c.email, c.address
                 FROM bookings b
                 JOIN customers c ON b.customer_id = c.id
                 WHERE b.booking_code LIKE ?
                 LIMIT 1`,
                [`%${suffix}`]
            );
            bkRows = fallbackRows;
        }

        if (!bkRows || bkRows.length === 0) {
            req.session.flashError = `Không tìm thấy phiếu thuê với mã "${code}".`;
            return res.redirect('/lookup');
        }

        const booking = bkRows[0];
        const rentalDays = calcRentalDays(booking.start_at, booking.end_at);
        booking.rental_days = rentalDays;
        booking.total_deposit = Number(booking.total_deposit_fee || 0);
        booking.deposit_amount = Number(booking.total_deposit_fee || 0);
        booking.late_fee = Number(booking.total_late_fee || 0);
        booking.damage_fee = Number(booking.total_damage_fee || 0);

        // 1. Danh sách booking_items
        const [rawItems] = await db.query(
            `SELECT bi.*, p.name as product_name, p.slug as product_slug,
                    p.image_url, p.standard_accessories,
                    b.name as brand_name, c.name as category_name
             FROM booking_items bi
             JOIN products p ON bi.product_id = p.id
             JOIN brands b ON p.brand_id = b.id
             JOIN categories c ON p.category_id = c.id
             WHERE bi.booking_id = ?
             ORDER BY bi.id ASC`,
            [booking.id]
        );
        const items = rawItems.map(it => ({
            ...it,
            daily_rate: Number(it.unit_rate || 0),
            unit_price: Number(it.unit_rate || 0),
            deposit_amount: Number(it.unit_deposit || 0)
        }));

        // 2. Danh sách máy vật lý được gán (rental_allocations)
        const [allocations] = await db.query(
            `SELECT ra.*, a.asset_code, a.serial_number, a.condition_note, a.status as asset_status,
                    bi.product_id, p.name as product_name, p.slug as product_slug, p.standard_accessories
             FROM rental_allocations ra
             JOIN booking_items bi ON ra.booking_item_id = bi.id
             JOIN assets a ON ra.asset_id = a.id
             JOIN products p ON bi.product_id = p.id
             WHERE bi.booking_id = ?
             ORDER BY ra.id ASC`,
            [booking.id]
        );

        const firstHandover = allocations.find(a => a.handed_over_at);
        const firstReturn = allocations.find(a => a.returned_at);
        booking.handed_over_at = firstHandover ? firstHandover.handed_over_at : null;
        booking.actual_pickup_at = booking.handed_over_at;
        booking.returned_at = firstReturn ? firstReturn.returned_at : null;
        booking.actual_return_at = booking.returned_at;

        // 3. Danh sách biên bản kiểm tra (inspections: HANDOVER & RETURN)
        const [rawInspections] = await db.query(
            `SELECT ins.*, ra.asset_id, a.asset_code, a.serial_number,
                    p.name as product_name, u.full_name as inspector_name
             FROM inspections ins
             JOIN rental_allocations ra ON ins.allocation_id = ra.id
             JOIN booking_items bi ON ra.booking_item_id = bi.id
             JOIN assets a ON ra.asset_id = a.id
             JOIN products p ON bi.product_id = p.id
             LEFT JOIN users u ON ins.inspector_id = u.id
             WHERE bi.booking_id = ?
             ORDER BY ins.inspected_at ASC, ins.id ASC`,
            [booking.id]
        );

        const inspections = rawInspections.map(ins => {
            let parsed = {};
            try {
                parsed = ins.checklist_result ? JSON.parse(ins.checklist_result) : {};
            } catch (e) {
                parsed = { note: ins.checklist_result };
            }
            return {
                ...ins,
                checklist_parsed: parsed,
                checklist_json: parsed,
                condition_note: ins.condition_notes,
                condition_summary: ins.condition_notes,
                suggested_fee: Number(ins.damage_fee_proposed || 0),
                damage_fee: Number(ins.damage_fee_proposed || 0)
            };
        });

        // 4. Lịch sử giao dịch tài chính & tiền cọc (payments)
        const [payments] = await db.query(
            `SELECT * FROM payments WHERE booking_id = ? ORDER BY created_at ASC, id ASC`,
            [booking.id]
        );

        // Tính đối soát tiền cọc & công nợ
        const paidRental = payments
            .filter(p => p.payment_type === 'RENTAL_PAYMENT' || p.payment_type === 'SETTLEMENT_EXTRA')
            .reduce((s, p) => s + Number(p.amount || 0), 0);
        const collectedDeposit = payments
            .filter(p => p.payment_type === 'DEPOSIT_COLLECT')
            .reduce((s, p) => s + Number(p.amount || 0), 0);
        const refundedDeposit = payments
            .filter(p => p.payment_type === 'DEPOSIT_REFUND')
            .reduce((s, p) => s + Number(p.amount || 0), 0);

        const totalExtraFees = Number(booking.total_late_fee || 0) + Number(booking.total_damage_fee || 0);
        const refundableAmount = Math.max(0, Number(booking.total_deposit_fee || 0) - totalExtraFees);

        res.render('client/booking-detail', {
            title: `Chi tiết phiếu thuê ${booking.booking_code}`,
            booking,
            items,
            allocations,
            inspections,
            payments,
            rentalDays,
            reconciliation: {
                paidRental,
                collectedDeposit,
                refundedDeposit,
                totalExtraFees,
                refundableAmount
            }
        });
    } catch (err) {
        next(err);
    }
};

// =========================================================================
// 7. CHÍNH SÁCH & QUY ĐỊNH CHO THUÊ: GET /policies
// =========================================================================

exports.policies = (req, res) => {
    res.render('client/policies', {
        title: 'Chính sách & Quy định cho thuê'
    });
};

// =========================================================================
// 8. XÁC THỰC TÀI KHOẢN: LOGIN, REGISTER, LOGOUT
// =========================================================================

exports.loginForm = (req, res) => {
    if (req.session.user) {
        if (req.session.user.role === 'ADMIN' || req.session.user.role === 'STAFF') {
            return res.redirect('/admin');
        }
        return res.redirect('/');
    }
    res.render('client/login', {
        title: 'Đăng nhập hệ thống'
    });
};

exports.login = async (req, res, next) => {
    try {
        const username = (req.body.username || '').trim();
        const password = (req.body.password || '').trim();

        if (!username || !password) {
            req.session.flashError = 'Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.';
            return res.redirect('/login');
        }

        const [users] = await db.query(
            'SELECT * FROM users WHERE username = ? LIMIT 1',
            [username]
        );

        if (!users || users.length === 0) {
            req.session.flashError = 'Tên đăng nhập hoặc mật khẩu không chính xác.';
            return res.redirect('/login');
        }

        const user = users[0];
        if (!Number(user.is_active)) {
            req.session.flashError = 'Tài khoản này hiện đang tạm khóa.';
            return res.redirect('/login');
        }

        if (String(user.password_hash) !== String(password)) {
            req.session.flashError = 'Tên đăng nhập hoặc mật khẩu không chính xác.';
            return res.redirect('/login');
        }

        req.session.user = {
            id: user.id,
            username: user.username,
            full_name: user.full_name,
            role: user.role
        };

        req.session.flashSuccess = `Xin chào ${user.full_name}! Bạn đã đăng nhập thành công.`;

        if (user.role === 'ADMIN' || user.role === 'STAFF') {
            return res.redirect('/admin');
        }
        return res.redirect('/');
    } catch (err) {
        next(err);
    }
};

exports.registerForm = (req, res) => {
    if (req.session.user) {
        return res.redirect('/');
    }
    res.render('client/register', {
        title: 'Đăng ký tài khoản khách hàng'
    });
};

exports.register = async (req, res, next) => {
    try {
        const username = (req.body.username || '').trim();
        const password = (req.body.password || '').trim();
        const confirm_password = (req.body.confirm_password || req.body.password || '').trim();
        const full_name = (req.body.full_name || '').trim();
        const phone = (req.body.phone || '').trim();
        const id_card = (req.body.id_card || '').trim();
        const email = (req.body.email || '').trim();
        const address = (req.body.address || '').trim();

        if (!username || !password || !full_name || !phone) {
            req.session.flashError = 'Vui lòng điền đầy đủ các thông tin bắt buộc (Tài khoản, Mật khẩu, Họ tên, Số điện thoại).';
            return res.redirect('/register');
        }

        if (password !== confirm_password) {
            req.session.flashError = 'Mật khẩu xác nhận không khớp.';
            return res.redirect('/register');
        }

        const [existingUsers] = await db.query('SELECT id FROM users WHERE username = ? LIMIT 1', [username]);
        if (existingUsers && existingUsers.length > 0) {
            req.session.flashError = 'Tên đăng nhập này đã được sử dụng. Vui lòng chọn tên khác.';
            return res.redirect('/register');
        }

        const nowStr = nowSql();
        const [insUser] = await db.query(
            `INSERT INTO users (username, password_hash, full_name, role, is_active, created_at)
             VALUES (?, ?, ?, 'CUSTOMER', 1, ?)`,
            [username, password, full_name, nowStr]
        );
        const newUserId = insUser.insertId;

        // Liên kết hoặc tạo mới hồ sơ khách hàng trong bảng customers
        const [existingCust] = await db.query('SELECT id FROM customers WHERE phone = ? LIMIT 1', [phone]);
        if (existingCust && existingCust.length > 0) {
            await db.query(
                `UPDATE customers
                 SET user_id = ?, full_name = ?, id_card = ?, email = ?, address = ?
                 WHERE id = ?`,
                [newUserId, full_name, id_card || null, email || null, address || null, existingCust[0].id]
            );
        } else {
            await db.query(
                `INSERT INTO customers (user_id, full_name, phone, id_card, email, address, notes, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, 'Đăng ký tài khoản trực tuyến', ?)`,
                [newUserId, full_name, phone, id_card || null, email || null, address || null, nowStr]
            );
        }

        req.session.user = {
            id: newUserId,
            username,
            full_name,
            role: 'CUSTOMER'
        };

        req.session.flashSuccess = 'Đăng ký tài khoản khách hàng thành công!';
        res.redirect('/');
    } catch (err) {
        next(err);
    }
};

exports.logout = (req, res) => {
    req.session.user = null;
    req.session.flashSuccess = 'Bạn đã đăng xuất khỏi hệ thống.';
    res.redirect('/');
};

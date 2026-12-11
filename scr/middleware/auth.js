/**
 * Middleware kiểm tra xác thực và phân quyền truy cập hệ thống
 * Đồ án: Website Quản lý Cho thuê Thiết bị Máy ảnh và Phụ kiện Nhiếp ảnh
 */

// Bắt buộc phải đăng nhập và có vai trò ADMIN hoặc STAFF mới được vào phân hệ Quản trị
exports.requireAdminOrStaff = (req, res, next) => {
    if (!req.session || !req.session.user) {
        req.session.flashError = 'Vui lòng đăng nhập với tài khoản Quản trị viên hoặc Nhân viên để truy cập.';
        return res.redirect('/login');
    }

    const role = req.session.user.role;
    if (role !== 'ADMIN' && role !== 'STAFF') {
        req.session.flashError = 'Tài khoản của bạn không có quyền truy cập vào khu vực Quản trị.';
        return res.redirect('/');
    }

    next();
};

// Bắt buộc phải đăng nhập (dành cho các thao tác yêu cầu tài khoản)
exports.requireLogin = (req, res, next) => {
    if (!req.session || !req.session.user) {
        req.session.flashError = 'Vui lòng đăng nhập để tiếp tục.';
        return res.redirect('/login');
    }
    next();
};

// Chỉ dành riêng cho ADMIN cấp cao
exports.requireAdminOnly = (req, res, next) => {
    if (!req.session || !req.session.user) {
        req.session.flashError = 'Vui lòng đăng nhập với tài khoản Quản trị viên để truy cập.';
        return res.redirect('/login');
    }

    if (req.session.user.role !== 'ADMIN') {
        req.session.flashError = 'Chỉ Quản trị viên cấp cao mới có quyền thực hiện thao tác này.';
        return res.redirect('/admin');
    }

    next();
};

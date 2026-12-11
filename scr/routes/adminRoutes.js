const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');
const { requireAdminOrStaff } = require('../middleware/auth');

// Bắt buộc phải đăng nhập với vai trò ADMIN hoặc STAFF mới được vào phân hệ Quản trị
router.use(requireAdminOrStaff);

// 1. Dashboard Tổng quan Vận hành
router.get('/', adminController.getDashboard);

// 2. Quản lý Thiết bị, Danh mục & Kho máy vật lý (theo Mã tài sản & Số Serial)
router.get('/equipment', adminController.getEquipment);
router.post('/categories/create', adminController.createCategory);
router.post('/brands/create', adminController.createBrand);
router.post('/products/create', adminController.createProduct);
router.post('/products/:id/update', adminController.updateProduct);
router.post('/assets/create', adminController.createAsset);
router.post('/assets/:id/status', adminController.updateAssetStatus);
router.post('/assets/:id/update', adminController.updateAssetStatus);
router.get('/assets/:id/history', adminController.getAssetHistory);

// 3. Quản lý Hồ sơ Khách hàng
router.get('/customers', adminController.getCustomers);
router.post('/customers/create', adminController.createCustomer);
router.post('/customers/:id/update', adminController.updateCustomer);
router.get('/customers/:id', adminController.getCustomerDetail);

// 4. Quản lý Phiếu thuê – trả thiết bị
router.get('/bookings', adminController.getBookings);
router.get('/bookings/new', adminController.getNewBooking);
router.post('/bookings/create', adminController.createBooking);
router.get('/bookings/:id', adminController.getBookingDetail);

// 5. Các thao tác Nghiệp vụ trên Phiếu thuê (Duyệt, Đổi máy, Bàn giao, Nhận trả, Quyết toán cọc, Thanh toán, Hủy, In)
router.post('/bookings/:id/approve', adminController.approveBooking);
router.post('/bookings/:id/confirm', adminController.approveBooking);
router.post('/bookings/:id/change-asset', adminController.changeBookingAsset);
router.post('/bookings/:id/handover', adminController.handoverBooking);
router.post('/bookings/:id/return', adminController.returnBooking);
router.post('/bookings/:id/settle', adminController.settleBooking);
router.post('/bookings/:id/payment', adminController.addBookingPayment);
router.post('/bookings/:id/payments', adminController.addBookingPayment);
router.post('/bookings/:id/cancel', adminController.cancelBooking);
router.get('/bookings/:id/print', adminController.printBooking);

// 6. Tra cứu Lịch sử & Báo cáo Thống kê
router.get('/history', adminController.getHistoryReports);

module.exports = router;

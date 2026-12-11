const express = require('express');
const router = express.Router();
const clientController = require('../controllers/clientController');

// 1. Trang chủ & Kho thiết bị
router.get('/', clientController.home);
router.get('/catalog', clientController.catalog);
router.get('/equipment/:slug', clientController.productDetail);
router.get('/product/:slug', clientController.productDetail);

// 2. Giỏ thuê thiết bị
router.get('/cart', clientController.viewCart);
router.post('/cart/add', clientController.addToCart);
router.post('/cart/update', clientController.updateCart);
router.post('/cart/remove', clientController.removeFromCart);
router.post('/cart/dates', clientController.updateCartDates);

// 3. Đặt lịch thuê thiết bị (Checkout)
router.get('/checkout', clientController.checkoutForm);
router.post('/checkout', clientController.submitCheckout);

// 4. Tra cứu lịch sử & Chi tiết phiếu thuê
router.get('/lookup', clientController.lookup);
router.get('/booking-detail/:code', clientController.bookingDetail);

// 5. Chính sách & Quy định cho thuê
router.get('/policies', clientController.policies);

// 6. Xác thực tài khoản (Login / Register / Logout)
router.get('/login', clientController.loginForm);
router.post('/login', clientController.login);
router.get('/register', clientController.registerForm);
router.post('/register', clientController.register);
router.post('/logout', clientController.logout);
router.get('/logout', clientController.logout);

module.exports = router;

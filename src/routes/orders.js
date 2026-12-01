const express = require('express');
const router = express.Router();
const {
  createOrder,
  getUserOrders,
  getOrderById,
  getAllOrdersAdmin,
  updateOrderReceipt,
  updateOrderStatus,
  addOrderItemFeedback,
  cancelOrder,
  requestReturn,
  reorderOrder,
  payhereNotify,
  updateReturnStatus,
} = require('../controllers/ordersController');
const authMiddleware = require('../middlewares/auth');
const { upload } = require('../middlewares/upload');

router.post('/payhere/notify', payhereNotify);

// Create a new order (protected - with optional file upload for bank receipt)
router.post('/', authMiddleware, upload.single('receipt'), createOrder);

// Get all orders for logged-in user (protected)
router.get('/', authMiddleware, getUserOrders);

// Get all orders for admin (protected)
router.get('/admin/all', authMiddleware, getAllOrdersAdmin);

// Get specific order by ID (protected)
router.get('/:orderId', authMiddleware, getOrderById);

// Update bank transfer receipt (protected)
router.put('/:orderId/receipt', authMiddleware, upload.single('receipt'), updateOrderReceipt);

// Add delivered item feedback (protected)
router.post('/:orderId/items/:productId/feedback', authMiddleware, addOrderItemFeedback);
router.post('/:orderId/cancel', authMiddleware, cancelOrder);
router.post('/:orderId/return-request', authMiddleware, requestReturn);
router.put('/:orderId/return-request', authMiddleware, updateReturnStatus);
router.post('/:orderId/reorder', authMiddleware, reorderOrder);

// Update order status (protected)
router.put('/:orderId/status', authMiddleware, updateOrderStatus);

module.exports = router;

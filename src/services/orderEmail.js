const User = require('../models/User');

// Email failures must not undo a successfully saved order or payment.
async function sendOrderEmail(order, subject, message) {
  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) return;
  try {
    const user = await User.findById(order.userId).select('email');
    if (!user?.email) return;
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM,
        to: [user.email],
        subject: `${subject} - order ${order._id}`,
        text: `${message}\n\nOrder: ${order._id}\nTotal: LKR ${Number(order.orderSummary.total).toFixed(2)}\n\nView your order at ${process.env.PUBLIC_CLIENT_URL || ''}/orders`,
      }),
    });
    if (!response.ok) throw new Error(`Email provider returned ${response.status}`);
  } catch (error) {
    console.error('Order email failed:', error.message);
  }
}

module.exports = { sendOrderEmail };

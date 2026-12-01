const crypto = require('crypto');
const md5 = (value) => crypto.createHash('md5').update(value).digest('hex').toUpperCase();
const configured = () => Boolean(process.env.PAYHERE_MERCHANT_ID && process.env.PAYHERE_MERCHANT_SECRET && process.env.PUBLIC_API_URL && process.env.PUBLIC_CLIENT_URL);

function checkout(order, user) {
  const merchantId = process.env.PAYHERE_MERCHANT_ID;
  const amount = Number(order.orderSummary.total).toFixed(2);
  const orderId = String(order._id);
  const [firstName, ...lastName] = order.address.name.trim().split(/\s+/);
  const client = process.env.PUBLIC_CLIENT_URL.replace(/\/$/, '');
  const api = process.env.PUBLIC_API_URL.replace(/\/$/, '');
  return {
    action: process.env.PAYHERE_SANDBOX === 'false' ? 'https://www.payhere.lk/pay/checkout' : 'https://sandbox.payhere.lk/pay/checkout',
    fields: {
      merchant_id: merchantId, return_url: `${client}/orders?payment=return`,
      cancel_url: `${client}/orders?payment=cancel`, notify_url: `${api}/api/orders/payhere/notify`,
      order_id: orderId, items: `ECSTORE order ${orderId}`, currency: 'LKR', amount,
      hash: md5(merchantId + orderId + amount + 'LKR' + md5(process.env.PAYHERE_MERCHANT_SECRET)),
      first_name: firstName, last_name: lastName.join(' ') || firstName, email: user.email,
      phone: order.address.phone, address: order.address.street, city: order.address.city, country: order.address.country,
    },
  };
}

function verifyNotification(body) {
  if (!configured() || body.merchant_id !== process.env.PAYHERE_MERCHANT_ID) return false;
  const expected = md5(body.merchant_id + body.order_id + body.payhere_amount + body.payhere_currency + body.status_code + md5(process.env.PAYHERE_MERCHANT_SECRET));
  const actual = String(body.md5sig || '').toUpperCase();
  return /^[A-F0-9]{32}$/.test(actual) && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(actual));
}

module.exports = { configured, checkout, verifyNotification };

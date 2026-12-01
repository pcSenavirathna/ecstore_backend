const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const payhere = require('../src/services/payhere');

const md5 = (value) => crypto.createHash('md5').update(value).digest('hex').toUpperCase();
process.env.PAYHERE_MERCHANT_ID = '123456';
process.env.PAYHERE_MERCHANT_SECRET = 'test-secret';
process.env.PUBLIC_API_URL = 'https://api.example.com';
process.env.PUBLIC_CLIENT_URL = 'https://shop.example.com';

test('checkout uses server amount and signed sandbox fields', () => {
  const result = payhere.checkout({ _id: 'order1', orderSummary: { total: 1234.5 }, address: { name: 'Test Customer', phone: '0771234567', street: 'Street', city: 'Colombo', country: 'Sri Lanka' } }, { email: 'test@example.com' });
  assert.equal(result.fields.amount, '1234.50');
  assert.equal(result.fields.hash, md5('123456order11234.50LKR' + md5('test-secret')));
  assert.equal(result.fields.notify_url, 'https://api.example.com/api/orders/payhere/notify');
  assert.match(result.action, /^https:\/\/sandbox\.payhere\.lk\//);
});

test('notification accepts a valid signature and rejects changed data', () => {
  const body = { merchant_id: '123456', order_id: 'order1', payhere_amount: '1234.50', payhere_currency: 'LKR', status_code: '2' };
  body.md5sig = md5('123456order11234.50LKR2' + md5('test-secret'));
  assert.equal(payhere.verifyNotification(body), true);
  assert.equal(payhere.verifyNotification({ ...body, payhere_amount: '1.00' }), false);
  assert.equal(payhere.verifyNotification({ ...body, merchant_id: 'other' }), false);
  assert.equal(payhere.verifyNotification({ ...body, md5sig: 'invalid' }), false);
});

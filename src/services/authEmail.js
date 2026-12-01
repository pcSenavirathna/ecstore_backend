const crypto = require('crypto');

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');
const createToken = () => crypto.randomBytes(32).toString('hex');
const emailConfigured = () => Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM && process.env.PUBLIC_CLIENT_URL);

async function sendAuthEmail(email, subject, path, token) {
  const url = new URL(path, process.env.PUBLIC_CLIENT_URL);
  url.searchParams.set('token', token);
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [email], subject, text: `${subject}\n\nOpen this link: ${url.toString()}\n\nIf you did not request this, you can ignore this email.` }),
  });
  if (!response.ok) throw new Error(`Email provider returned ${response.status}`);
}

module.exports = { hashToken, createToken, emailConfigured, sendAuthEmail };

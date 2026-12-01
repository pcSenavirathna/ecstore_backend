# Order integrations

Configure the variables in `.env.example` on the backend without committing credentials. `PUBLIC_API_URL` must be a publicly reachable HTTPS backend URL; `PUBLIC_CLIENT_URL` is the storefront origin. Add the storefront domain to the PayHere merchant integration and use the corresponding merchant ID and secret. `PAYHERE_SANDBOX=true` uses the sandbox; switch it only after successful sandbox tests. PayHere sends payment results to `/api/orders/payhere/notify`; the browser return alone does not confirm a payment.

For order emails, configure a Resend API key and a verified sender in `EMAIL_FROM`. Emails are best effort: provider failures are logged and do not roll back orders. There is no retry queue; monitor logs and arrange retries if delivery guarantees are needed.

New password registrations require the same email configuration. Users must verify their address before signing in; existing accounts remain usable. Verification links expire after 24 hours and password reset links after 30 minutes. Users can request replacement links from the sign-in page. Password reset invalidates existing sessions. Ensure `PUBLIC_CLIENT_URL` is the real HTTPS storefront origin before sending links.

In Admin > Order Management, open order details to save tracking and manage return requests. Recording a refund does not send money: issue the refund separately before marking it refunded. Pending PayHere orders reserve stock and must be reconciled with PayHere before cancellation. Check cancelled orders that later receive a successful notification and arrange a manual refund if required.

Before accepting real orders, test the complete flow with a sandbox merchant, public callback URL, test email provider account and database. Verify delayed, duplicate, failed and cancelled payments, stock, returns, tracking and email delivery. Payment and email integrations require working external accounts and have not been validated merely by configuring these variables.

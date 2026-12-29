# KJR Beauty Parlour Platform

A full-stack MERN salon and beauty parlour management platform.

## Structure

- `frontend/`: React 19 + Vite customer-facing application
- `backend/`: Node.js, Express, Mongoose REST API

## Local setup

```bash
cd backend
npm install
cp .env.example .env
npm run dev
```

In another terminal:

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

Set `MONGODB_URI` and `JWT_SECRET` before starting the backend. MongoDB Atlas and every external provider must be configured with real credentials.

## Core environment variables

| Variable | Purpose |
|---|---|
| `MONGODB_URI` | MongoDB Atlas connection string |
| `JWT_SECRET` | Session signing secret |
| `FRONTEND_URL` | Allowed frontend origin |
| `MSG91_AUTH_KEY` | MSG91 authkey; keep it only in Render |
| `MSG91_OTP_TEMPLATE_ID` | Approved MSG91 OTP template ID containing `##OTP##` |
| `CLOUDINARY_*` | Media upload credentials |
| `PAYMENT_PROVIDER_*` | Real payment gateway credentials |
| `EMAIL_PROVIDER_API_KEY` | Transactional email credential |
| `RESEND_API_KEY` | Resend API key; never expose in source or Git |
| `RESEND_FROM_EMAIL` | Verified Resend sender address |
| `RESEND_FROM_NAME` | Sender name, for example `KJR` |
| `ADMIN_NOTIFICATION_EMAIL` | Email address that receives membership admin alerts |
| `CASHFREE_APP_ID` | Cashfree merchant App ID |
| `CASHFREE_SECRET_KEY` | Cashfree merchant secret key; never expose in frontend |
| `CASHFREE_ENVIRONMENT` | `SANDBOX` or `PRODUCTION` |
| `CASHFREE_WEBHOOK_SECRET` | Reserved for merchant webhook configuration reference |
| `FRONTEND_PAYMENT_RETURN_URL` | Public frontend membership return URL |

## API areas

- Authentication: `/api/auth/*`
- Services: `/api/services`
- Providers: `/api/providers`
- Shops: `/api/shops`
- Bookings: `/api/bookings`
- Memberships: `/api/memberships`
- Reviews: `/api/reviews`
- Media: `/api/media`
- Admin: `/api/admin/dashboard`, `/api/admin/analytics`

## Production

- Deploy `frontend` to Vercel with the project Root Directory set to `frontend`; `frontend/vercel.json` rewrites browser routes to the SPA entry point.
- Set `VITE_API_URL` in Vercel to the HTTPS Render API base including `/api` (for example, `https://<your-render-service>.onrender.com/api`).
- Set `VITE_CASHFREE_ENVIRONMENT` in Vercel if using the membership checkout.
- The One136 dashboard uses the MSG91 OTP Widget Web SDK. Set `VITE_MSG91_WIDGET_ID` and `VITE_MSG91_WIDGET_TOKEN_AUTH` in Vercel from the One136/MSG91 widget settings. The widget-only token is delivered to the browser by design and is visible in the built frontend; never use the MSG91 account authkey as `tokenAuth`. Keep `MSG91_AUTH_KEY` server-side in Render for access-token verification.
- Deploy `backend` to Render with all secrets configured in the Render environment, and set `FRONTEND_URL` to `https://wow-beauty-parlours.vercel.app` so credentialed browser requests are allowed. Additional exact origins can be listed in `FRONTEND_URLS`, comma-separated.
- The frontend normalizes `VITE_API_URL` with or without the `/api` suffix and sends the OTP JWT as a Bearer token from tab-scoped session storage; the HTTP-only cookie remains enabled as a fallback.
- Configure MongoDB Atlas network access and database credentials.
- Configure Cloudinary, MSG91, a payment provider, and transactional email before enabling those features.
- Login uses the MSG91 OTP Widget. Its callback access token is verified by the backend through MSG91's [Verify Access Token API](https://docs.msg91.com/otp-widget/verify-access-token) before the app creates a JWT session. Disable CAPTCHA validations and invisible OTP in the widget settings as required by the [MSG91 widget documentation](https://docs.msg91.com/otp-widget).
- The legacy `/api/auth/send-otp` endpoint still requires `MSG91_AUTH_KEY` and `MSG91_OTP_TEMPLATE_ID` in Render; its approved template must contain `##OTP##`.
- Configure Cashfree with the owner's merchant credentials. Set `CASHFREE_ENVIRONMENT=SANDBOX` for testing or `PRODUCTION` after activation.
- Register `https://<backend-host>/api/memberships/cashfree/webhook` in the Cashfree merchant dashboard.
- Set `FRONTEND_PAYMENT_RETURN_URL` to the public `/memberships` page URL.
- Restart the backend after changing Cashfree credentials.
- Membership payments remain in the owner's registered Cashfree account. Easy Split/provider settlement is not enabled by this implementation.
- Admin dashboard is available at `/admin`; a signed-in `ADMIN` or `SUPER_ADMIN` account is required. Admin OTP login uses the existing phone-auth flow, and the account role must already be assigned in MongoDB by an authorized operator. The dashboard reads live counts from `/api/admin/dashboard`.

No demo, fake, or seeded business records are included.

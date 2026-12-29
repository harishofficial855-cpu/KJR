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
| `GOOGLE_CLIENT_ID` | Google OAuth client ID |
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
- Deploy `backend` to Render with all secrets configured in the Render environment, and set `FRONTEND_URL` to `https://wow-beauty-parlours.vercel.app` so credentialed browser requests are allowed. Additional exact origins can be listed in `FRONTEND_URLS`, comma-separated.
- The frontend normalizes `VITE_API_URL` with or without the `/api` suffix and sends the OTP JWT as a Bearer token from tab-scoped session storage; the HTTP-only cookie remains enabled as a fallback.
- Configure MongoDB Atlas network access and database credentials.
- Configure Cloudinary, MSG91, Google OAuth, a payment provider, and transactional email before enabling those features.
- For SMS OTP, set `MSG91_AUTH_KEY` and `MSG91_OTP_TEMPLATE_ID` in Render. The MSG91 OTP template must be approved for your DLT sender and contain `##OTP##`; the backend sends a six-digit code with a five-minute expiry and verifies it server-side. See MSG91's [SendOTP API documentation](https://docs.msg91.com/otp/sendotp).
- Configure Cashfree with the owner's merchant credentials. Set `CASHFREE_ENVIRONMENT=SANDBOX` for testing or `PRODUCTION` after activation.
- Register `https://<backend-host>/api/memberships/cashfree/webhook` in the Cashfree merchant dashboard.
- Set `FRONTEND_PAYMENT_RETURN_URL` to the public `/memberships` page URL.
- Restart the backend after changing Cashfree credentials.
- Membership payments remain in the owner's registered Cashfree account. Easy Split/provider settlement is not enabled by this implementation.
- Admin dashboard is available at `/admin`; a signed-in `ADMIN` or `SUPER_ADMIN` account is required. Admin OTP login uses the existing phone-auth flow, and the account role must already be assigned in MongoDB by an authorized operator. The dashboard reads live counts from `/api/admin/dashboard`.

No demo, fake, or seeded business records are included.

## Google sign-in

- Create a Google OAuth 2.0 **Web application** client. Add `https://wow-beauty-parlours.vercel.app` and each Vercel preview origin that needs Google sign-in to its authorized JavaScript origins. This ID-token flow does not require an OAuth redirect URI or client secret.
- Set the same public client ID as `GOOGLE_CLIENT_ID` in Render and `VITE_GOOGLE_CLIENT_ID` in Vercel for both Production and Preview, then redeploy/rebuild both services. The frontend variable is public; do not put any client secret in Vercel or frontend code.
- Google sign-in verifies the ID token and verified email on the backend, links only an existing MongoDB user, and preserves that user's database role. It does not create accounts; new customers must register with mobile OTP. An existing account must have the matching email stored in MongoDB.

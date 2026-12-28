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
| `SMS_PROVIDER_URL` | Your SMS provider HTTP endpoint |
| `SMS_PROVIDER_API_KEY` | SMS provider bearer credential |
| `CLOUDINARY_*` | Media upload credentials |
| `GOOGLE_CLIENT_ID` | Google OAuth client ID |
| `PAYMENT_PROVIDER_*` | Real payment gateway credentials |
| `EMAIL_PROVIDER_API_KEY` | Transactional email credential |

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

- Deploy `frontend` to Vercel and set `VITE_API_URL` to the HTTPS Render API base.
- Deploy `backend` to Render with all secrets configured in the Render environment.
- Configure MongoDB Atlas network access and database credentials.
- Configure Cloudinary, an SMS provider, Google OAuth, a payment provider, and transactional email before enabling those features.

No demo, fake, or seeded business records are included.

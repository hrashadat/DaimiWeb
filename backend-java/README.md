# Daimi Java 21 backend

This Spring Boot 3 service is the backend API for Render. It serves the PWA's `/api/` requests and uses Supabase PostgREST for database access.

## API surface

Business operations are available under `/api/{name}`. The service also exposes `GET /health` and the read-only DaimiAi endpoints under `/api/ai/`.

The 27 registered function names are: `add-stamp`, `admin-campaigns`, `admin-customers`, `admin-login`, `admin-report`, `broadcast-push`, `cashier-customer`, `cashier-login`, `cashier-stamp`, `cleanup-expired-campaigns`, `create-campaign`, `customer-account-login`, `customer-account-manage`, `customer-join-restaurant`, `customer-login`, `customer-register`, `customer-restaurants`, `get-card`, `mobile-login`, `public-restaurants`, `push-config`, `push-subscription`, `redeem-bonus`, `super-admin`, `undo-stamp`, `update-restaurant`, and `verify-campaign-code`.

The database integration uses Supabase PostgREST and a backend-only service-role key; it does not connect directly to PostgreSQL or use JPA. Business handlers validate their existing account codes. DaimiAi uses signed customer sessions and venue-scoped admin-code validation. CORS is configured for `FRONTEND_URL`, `ALLOWED_ORIGINS`, and localhost development origins.

## Migration and verification status

All 27 business operations are routed to Java handler code, and the shared API routes, health endpoint, CORS setup, PostgREST client, rate-limit service, account flows, reports, push service, and DaimiAi modules are implemented. Build and run the Java service using the Render configuration below.

Before production changes, verify the deployed Supabase schema, environment values, TLS proxy, and push credentials. Keep the previous deployment available for rollback until verification is complete.

## Environment variables

Set the deployment values in the Render service's Environment settings. No secrets belong in source control:

```dotenv
PORT=8080
FRONTEND_URL=https://your-frontend.example
ALLOWED_ORIGINS=https://your-frontend.example,https://www.your-frontend.example
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=replace-with-server-side-key
SUPER_ADMIN_CODE=replace-with-a-long-random-code
VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=
VAPID_SUBJECT=mailto:admin@example.com
GEMINI_API_KEY=
GEMINI_MODEL=gemini-2.5-flash
GEMINI_TIMEOUT_MS=12000
```

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are required for database calls. The VAPID values are required for web push. `PORT` defaults to 8080; CORS origins and `SUPER_ADMIN_CODE` must match your existing deployment configuration. The root `.env.example` contains placeholders only.

### DaimiAi

Set `GEMINI_API_KEY` on the backend only; `GEMINI_MODEL` defaults to the free-tier-friendly `gemini-2.5-flash`, and `GEMINI_TIMEOUT_MS` defaults to 12000. Without an API key, or when Gemini is rate-limited (HTTP 429), times out, or cannot be reached, the AI endpoints return an Azerbaijani fallback built from the available database context instead of failing. Customer AI sign-in exchanges the customer's existing phone/access code for a 12-hour signed token; the code is not stored. Admin chat validates the current venue admin code and only summarizes that venue. Both AI endpoints are read-only.

To test, start the Java backend with Supabase configured, sign in on the customer page or admin panel, then open the corresponding DaimiAi button and send a prompt. With `GEMINI_API_KEY` unset, verify that chat remains available and returns the fallback response; with a valid key, it calls the configured Gemini model. No customer ID or admin code is sent in the chat message body.

## Deploy on Render

Use the root `render.yaml` Blueprint and `Dockerfile` to deploy the Java 21 web service. Set the environment values above in Render. The service reads Render's `PORT` variable and exposes `/health` for health checks.

After deployment, verify that `/health` returns HTTP 200 on the service URL.

## Docker

From the repository root:

```bash
docker build -f backend-java/Dockerfile -t daimi-api:java21 .
docker run --rm -p 8080:8080 -e PORT=8080 --env-file .env daimi-api:java21
```

Use a server-side environment file containing the deployment values above; never bake secrets into the image.

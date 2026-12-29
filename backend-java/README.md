# Daimi Java 21 backend

This Spring Boot 3 service is the production API for the Oracle Linux server. It serves the PWA's `/api/` requests and uses Supabase PostgREST for database access.

## API surface

Business operations are available under `/api/{name}`. The service also exposes `GET /health` and the read-only DaimiAi endpoints under `/api/ai/`.

The 27 registered function names are: `add-stamp`, `admin-campaigns`, `admin-customers`, `admin-login`, `admin-report`, `broadcast-push`, `cashier-customer`, `cashier-login`, `cashier-stamp`, `cleanup-expired-campaigns`, `create-campaign`, `customer-account-login`, `customer-account-manage`, `customer-join-restaurant`, `customer-login`, `customer-register`, `customer-restaurants`, `get-card`, `mobile-login`, `public-restaurants`, `push-config`, `push-subscription`, `redeem-bonus`, `super-admin`, `undo-stamp`, `update-restaurant`, and `verify-campaign-code`.

The database integration uses Supabase PostgREST and a backend-only service-role key; it does not connect directly to PostgreSQL or use JPA. Business handlers validate their existing account codes. DaimiAi uses signed customer sessions and venue-scoped admin-code validation. CORS is configured for `FRONTEND_URL`, `ALLOWED_ORIGINS`, and localhost development origins.

## Migration and verification status

All 27 business operations are routed to Java handler code, and the shared API routes, health endpoint, CORS setup, PostgREST client, rate-limit service, account flows, reports, push service, and DaimiAi modules are implemented. Build and run the Java service on the Oracle host as described below.

Before production changes, verify the deployed Supabase schema, environment values, TLS proxy, and push credentials. Keep a server-side backup of the current deployment configuration for rollback.

## Environment variables

Create `/etc/daimi/daimi.env` with the values for your deployment. No secrets belong in source control:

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

## Build and run on Oracle Linux 9

Install Java 21 and Maven. For the Oracle Linux Maven module, use:

```bash
sudo dnf install java-21-openjdk-devel
sudo dnf module install maven:3.9
java -version
mvn -version
```

From the repository root, build and run:

```bash
mvn -f backend-java/pom.xml clean package
PORT=8080 java -jar backend-java/target/daimi-api.jar
curl -i http://127.0.0.1:8080/health
```

For the provided systemd unit, install the artifact and environment file:

```bash
sudo useradd --system --create-home --home-dir /home/daimi daimi
sudo install -d -o daimi -g daimi /opt/daimi /var/log/daimi /etc/daimi
sudo install -o daimi -g daimi backend-java/target/daimi-api.jar /opt/daimi/daimi-api.jar
sudo install -o daimi -g daimi -m 600 /dev/null /etc/daimi/daimi.env
sudoedit /etc/daimi/daimi.env
sudo cp backend-java/src/main/resources/systemd/daimi-api.service /etc/systemd/system/daimi-api.service
sudo systemctl daemon-reload
sudo systemctl enable --now daimi-api
sudo systemctl status daimi-api
curl -i http://127.0.0.1:8080/health
```

Point the `api.daimi.cfd` DNS A record to the Oracle server IP and obtain a TLS certificate for that hostname before enabling the Nginx TLS server block. Proxy `/api/` and optionally `/health` to `127.0.0.1:8080`, forwarding `Host`, `X-Forwarded-For`, and `X-Forwarded-Proto`. The sample is `src/main/resources/nginx/daimi-api.conf`.

## Docker

From the repository root:

```bash
docker build -f backend-java/Dockerfile -t daimi-api:java21 .
docker run --rm -p 8080:8080 -e PORT=8080 --env-file .env daimi-api:java21
```

Use a server-side environment file containing the deployment values above; never bake secrets into the image.

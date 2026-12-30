# Daimi Java 21 backend

This is a separate Spring Boot service. The Node.js `server.js`, `package.json`, and all Netlify functions remain in place. Keep the Node service serving production traffic until the Java build and endpoint-by-endpoint compatibility checks pass.

## API surface

The Java controller exposes each function at both `/api/{name}` and `/.netlify/functions/{name}` so existing clients can keep their current function URLs. It also exposes `GET /health`.

The 27 registered function names are: `add-stamp`, `admin-campaigns`, `admin-customers`, `admin-login`, `admin-report`, `broadcast-push`, `cashier-customer`, `cashier-login`, `cashier-stamp`, `cleanup-expired-campaigns`, `create-campaign`, `customer-account-login`, `customer-account-manage`, `customer-join-restaurant`, `customer-login`, `customer-register`, `customer-restaurants`, `get-card`, `mobile-login`, `public-restaurants`, `push-config`, `push-subscription`, `redeem-bonus`, `super-admin`, `undo-stamp`, `update-restaurant`, and `verify-campaign-code`.

The current database integration uses the same Supabase PostgREST API and a backend-only service-role key; it does not connect directly to PostgreSQL or use JPA. Body-based restaurant/customer/admin authorization remains in handler code, while Spring Security permits requests through to those handlers. CORS is configured for `FRONTEND_URL`, `ALLOWED_ORIGINS`, and localhost development origins.

## Migration and verification status

All 27 names are routed to Java handler code, and the shared route prefixes, health endpoint, CORS setup, PostgREST client, rate-limit service, account flows, report, and push service have Java implementations. `mvn -f backend-java/pom.xml clean package` has completed successfully on Java 21 and produced `target/daimi-api.jar`.

This is still a migration draft, not yet a verified drop-in replacement: request-by-request parity for every edge case, error/status response, optional Supabase schema variant, and external push behavior has not been established. Do not deploy or switch frontend traffic to this service until the Node-vs-Java contract checks pass. The original Node implementation is preserved for that comparison and rollback.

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
```

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are required for database calls. The VAPID values are required for web push. `PORT` defaults to 8080; CORS origins and `SUPER_ADMIN_CODE` must match your existing deployment configuration. The root `.env.example` contains placeholders only.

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

Point the `api.daimi.cfd` DNS A record to the server IP and obtain a TLS certificate for that hostname before enabling the Nginx TLS server block. Then proxy `/api/`, `/.netlify/functions/`, and optionally `/health` to `127.0.0.1:8080`, forwarding `Host`, `X-Forwarded-For`, and `X-Forwarded-Proto`. The sample is `src/main/resources/nginx/daimi-api.conf`.

## Docker

From the repository root:

```bash
docker build -f backend-java/Dockerfile -t daimi-api:java21 .
docker run --rm -p 8080:8080 -e PORT=8080 --env-file .env daimi-api:java21
```

Use a server-side environment file containing the deployment values above; never bake secrets into the image.

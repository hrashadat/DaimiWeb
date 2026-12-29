# DaimiWeb

DaimiWeb is a loyalty-card PWA with a Java 21 Spring Boot API. Configure the backend with the existing Supabase service-role settings before starting the API.

## DaimiAi setup

Set these variables in the backend environment (never in browser JavaScript):

```dotenv
GEMINI_API_KEY=
GEMINI_MODEL=gemini-2.5-flash
GEMINI_TIMEOUT_MS=12000
```

`GEMINI_API_KEY` is optional. Without it, or if Gemini is rate-limited or times out, chat uses a short Azerbaijani response built from read-only Supabase data and returns `fallbackUsed: true`. With a valid key, Gemini is called and `fallbackUsed` is false when it returns a response.

Start the API with `mvn -f backend-java/pom.xml spring-boot:run` after configuring Supabase. Customer chat requires a signed DaimiAi session created with the customer's existing phone and access code; admin chat requires the venue slug and admin code:

```sh
# Customer: exchange the existing login details for a short-lived AI token.
curl -u 'PHONE:ACCESS_CODE' -X POST http://localhost:8080/api/ai/customer/session

# Use the returned token for customer chat.
curl -X POST http://localhost:8080/api/ai/customer/chat \
  -H 'Authorization: Bearer AI_TOKEN' -H 'Content-Type: application/json' \
  -d '{"message":"Möhürlərim və bonuslarım","history":[]}'

# Admin: the slug and venue admin code scope all metrics to that venue.
curl -u 'VENUE_SLUG:ADMIN_CODE' -X POST http://localhost:8080/api/ai/admin/chat \
  -H 'Content-Type: application/json' \
  -d '{"message":"Bugünkü statistika xülasəsi","history":[]}'
```

Run `mvn -f backend-java/pom.xml test` to verify the API and DaimiAi fallback behavior.

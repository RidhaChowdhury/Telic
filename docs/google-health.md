# Google Health connection (planned)

## What changed (checked December 2026)

Since Google Health for iOS version 5.05 (August 2026), the app writes Fitbit data **into Apple Health**: steps, resting heart rate, sleep sessions and stages, exercise, heart rate and more. It does **not** write heart rate variability.

Source: Google Health Help, "How do I use Apple Health with the Google Health app?" (support.google.com/googlehealth/answer/17037331), which lists HRV as read-from-Apple-Health only.

So with Google Health's Apple Health sync turned on, a Fitbit Air already feeds Margin's resting HR, sleep, steps and workouts. Margin then scores **partial** (resting HR + sleep) on nights without an Apple Watch. A direct Google Health connection is only needed for Fitbit **HRV**.

Turn it on: Google Health app > connections / partner apps > Apple Health, and allow the categories.

## The direct connection

The Fitbit Web API is being replaced by the **Google Health API** (Google OAuth 2.0, consolidated data types, REST and gRPC). The legacy API's shutdown date has been reported differently in Google's own pages, so check the current migration guide.

Plan:

1. Create a Google Cloud project, enable the Google Health API, set up an OAuth consent screen, add yourself as a test user.
2. In the app: `expo-auth-session` for OAuth, refresh token in `expo-secure-store`.
3. Implement `GoogleHealthSource.fetch()` in `src/data/googleHealth.ts`: pull HRV (and optionally the rest) for the date range, map into `RawHealthData`.
4. `src/data/merge.ts` already handles two sources: per-night sleep keeps one source, steps take the max per day, HRV and resting HR average.

**Constraint:** all Google Health API scopes are *Restricted*. Personal use as a test user on your own project is fine. Shipping it to other people requires Google's OAuth verification and a security assessment, which costs time and money. Decide before building it for anyone but yourself.

Before implementing, re-read the API reference for exact data type names and endpoints; this doc deliberately doesn't guess them.

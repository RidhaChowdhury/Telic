# Google Health connection

A Fitbit reaches Telic by two routes (checked December 2026):

| Data | Route |
|---|---|
| Resting heart rate, sleep, steps, workouts | Google Health app (iOS 5.05 or later) writes them into Apple Health; Telic reads Apple Health |
| Overnight HRV | Google Health does not write it to Apple Health, so Telic reads it from the Google Health API |

Turn on the first route in the Google Health app: Connections, Apps and services, Apple Health. Turn on the second in Telic: You, Account, Google Health.

## How it works

- `src/data/googleAuth.ts`: Google sign-in on the phone with an **iOS OAuth client** (PKCE, no secret, no Telic server). The lasting token is kept in the keychain on that phone only. One scope: `googlehealth.health_metrics_and_measurements.readonly`.
- `src/data/googleHealth.ts`: `GET https://health.googleapis.com/v4/users/me/dataTypes/daily-heart-rate-variability/dataPoints`, one value per night, from wearables only (`dataSourceFamily` `google-wearables`). Anything a phone copied in is dropped. Every request gives up after 10 seconds, so Google cannot hold up Apple Health.
- `src/data/merge.ts`: Fitbit HRV is RMSSD, Apple Watch HRV is SDNN. They are never mixed; the source with more of the last 14 nights supplies all of it.
- Offline or Google down: that load has no Fitbit HRV. Apple Watch HRV is used if there is any, otherwise the score is partial, and You, Account says why. Sign-in ended: You, Account shows "Ended" and "Connect again".

## Google Cloud set-up (owner, once)

1. Create a project at console.cloud.google.com with the Google account the Fitbit uses. It must be a personal account; Workspace accounts are not supported.
2. Enable the **Google Health API**.
3. Google Auth Platform: user type External. Under Audience, add yourself as a test user.
4. Data Access: add the scope above.
5. Clients: create an OAuth client, type **iOS**, bundle ID `com.telic.ios`. Copy the client ID.
6. Put it in `eas.json` as `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` for the build profiles. It is not a secret: every copy of the app contains it. Without it, the row reads "Not in this build".

## Limits

- While the project's status is **Testing**, Google ends each sign-in after **7 days**.
- Every Google Health scope is *Restricted*. Up to 100 people can use an unverified project; more needs Google's verification and a security assessment, which cost time and money.

## Not confirmed yet

- Google's Health guide only shows a web client. The iOS client follows Google's general rules for phone apps, but has not been tried with this API.
- That a night's `date` is the morning you woke up, not the evening you fell asleep. Compare one night with the Google Health app after connecting.

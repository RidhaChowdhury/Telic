-- Who has paid, as RevenueCat last told us. The phone never decides this.
CREATE TABLE entitlements (
  person_id TEXT PRIMARY KEY NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  plan TEXT NOT NULL CHECK (plan IN ('free', 'pro')),
  state TEXT NOT NULL CHECK (state IN ('none', 'active', 'cancelled', 'billing_retry', 'expired', 'pending')),
  product TEXT,
  next_product TEXT,
  store TEXT,
  sandbox INTEGER NOT NULL DEFAULT 0 CHECK (sandbox IN (0, 1)),
  ends_at TEXT,
  grace_ends_at TEXT,
  founder INTEGER NOT NULL DEFAULT 0 CHECK (founder IN (0, 1)),
  checked_at TEXT NOT NULL
);
CREATE INDEX entitlements_ends ON entitlements (ends_at);

-- Webhook ids already handled, so a repeat changes nothing.
CREATE TABLE hook_events (id TEXT PRIMARY KEY NOT NULL, type TEXT NOT NULL, received_at TEXT NOT NULL);

-- What a person used. period: "2026-12-29" for coach messages and photos, "2026-12" for
-- spend, "taste" for the free tries, which never refill.
CREATE TABLE usage (
  person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  what TEXT NOT NULL CHECK (what IN ('coach', 'photo', 'ai_micro_usd')),
  period TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (person_id, what, period)
);

-- Turn and photo ids already counted, so sending one twice costs one. Kept 7 days.
CREATE TABLE counted (person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE, id TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (person_id, id));
CREATE INDEX counted_at ON counted (at);

-- Everyone's AI spend per day, for the daily stop.
CREATE TABLE spend_days (day TEXT PRIMARY KEY NOT NULL, micro_usd INTEGER NOT NULL DEFAULT 0);

-- How often something happened on a day. No person and no phone, so it cannot be traced or joined.
CREATE TABLE counts (day TEXT NOT NULL, name TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', times INTEGER NOT NULL, PRIMARY KEY (day, name, detail));

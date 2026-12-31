-- RevenueCat knows a purchase by the id of the person who was signed in on the phone when it was bought. Joining a phone
-- to an account removes that person, and RevenueCat goes on under the old id. So the id is kept with the account: it is
-- asked about, and it is removed there when the account is deleted.
CREATE TABLE purchase_ids (
  customer_id TEXT PRIMARY KEY NOT NULL,
  person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  added_at TEXT NOT NULL
);
CREATE INDEX purchase_ids_person ON purchase_ids (person_id);

-- The id that the plan was last found under.
ALTER TABLE entitlements ADD COLUMN customer_id TEXT;

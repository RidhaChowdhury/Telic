-- A database of its own, `telic-off`, bound as OFF_DB. Open Food Facts asks that a changed copy be shared
-- under the same licence (ODbL), so it is never joined with, copied to or filled from our other tables,
-- and a full export is posted every month. Used only when a barcode is not in `foods`.
CREATE TABLE products (
  barcode TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  brand TEXT,
  serving_label TEXT NOT NULL,
  serving_g REAL,
  kcal REAL NOT NULL,
  protein_g REAL,
  carbs_g REAL,
  fat_g REAL,
  confirmed INTEGER NOT NULL CHECK (confirmed IN (0, 1)),
  checked_at TEXT NOT NULL
);

-- Packaged and restaurant foods. From food/SPEC.md. Plain foods ship inside the app, so "egg" is found
-- with no signal. Rebuilt whole by the load script; a logged food keeps its own copy of its numbers.
-- Open Food Facts is not in here: its licence wants it kept apart. See db/server/off.
CREATE TABLE foods (
  id TEXT PRIMARY KEY NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('usda', 'maker', 'chain')),
  kind TEXT NOT NULL CHECK (kind IN ('basic', 'brand', 'dish')),
  name TEXT NOT NULL,
  brand TEXT,
  aka TEXT,
  barcode TEXT,
  serving_label TEXT NOT NULL,
  serving_g REAL,
  kcal REAL NOT NULL,
  protein_g REAL,
  carbs_g REAL,
  fat_g REAL,
  confirmed INTEGER NOT NULL CHECK (confirmed IN (0, 1)),
  usual REAL NOT NULL DEFAULT 1,
  popularity REAL NOT NULL DEFAULT 0,
  checked_at TEXT NOT NULL
);
CREATE UNIQUE INDEX foods_barcode ON foods (barcode) WHERE barcode IS NOT NULL;

CREATE VIRTUAL TABLE foods_fts USING fts5 (name, brand, aka, content = 'foods', content_rowid = 'rowid', tokenize = 'porter unicode61 remove_diacritics 2', prefix = '2 3');
CREATE TRIGGER foods_added AFTER INSERT ON foods BEGIN
  INSERT INTO foods_fts (rowid, name, brand, aka) VALUES (new.rowid, new.name, new.brand, new.aka);
END;
CREATE TRIGGER foods_removed AFTER DELETE ON foods BEGIN
  INSERT INTO foods_fts (foods_fts, rowid, name, brand, aka) VALUES ('delete', old.rowid, old.name, old.brand, old.aka);
END;
CREATE TRIGGER foods_changed AFTER UPDATE OF name, brand, aka ON foods BEGIN
  INSERT INTO foods_fts (foods_fts, rowid, name, brand, aka) VALUES ('delete', old.rowid, old.name, old.brand, old.aka);
  INSERT INTO foods_fts (rowid, name, brand, aka) VALUES (new.rowid, new.name, new.brand, new.aka);
END;

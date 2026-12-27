-- Pistes ouvertes, lues sur le site des stations de ski. Une ligne par montagne : la dernière lecture réussie.
CREATE TABLE runs (mountain TEXT PRIMARY KEY, open INTEGER NOT NULL, total INTEGER NOT NULL, t INTEGER NOT NULL) WITHOUT ROWID;

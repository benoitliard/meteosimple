-- Résumés écrits par une IA : un seul par bulletin et par langue, pour tous les visiteurs. `text` est vide tant que rien n'est accepté.
CREATE TABLE summaries (
  station TEXT NOT NULL, lang TEXT NOT NULL, issued INTEGER NOT NULL,
  text TEXT, tries INTEGER NOT NULL, t INTEGER NOT NULL,
  PRIMARY KEY (station, lang, issued)
) WITHOUT ROWID;

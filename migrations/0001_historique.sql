-- Mesures des stations d'Environnement Canada, une par heure. La clé (station, t) sert aussi d'index : aucune écriture de plus.
CREATE TABLE stations (id TEXT PRIMARY KEY, name TEXT NOT NULL, lon REAL NOT NULL, lat REAL NOT NULL) WITHOUT ROWID;
CREATE TABLE hours (
  station TEXT NOT NULL, t INTEGER NOT NULL,
  temp REAL, high REAL, low REAL, humidity REAL, wind REAL, gust REAL, pressure REAL, rain REAL, snow REAL,
  PRIMARY KEY (station, t)
) WITHOUT ROWID;
-- Bilan par jour climatique (de 1 h à 1 h, heure de l'Est), gardé sans limite.
CREATE TABLE days (
  station TEXT NOT NULL, day TEXT NOT NULL,
  high REAL, low REAL, gust REAL, rain REAL, snow REAL, hours INTEGER NOT NULL,
  PRIMARY KEY (station, day)
) WITHOUT ROWID;
-- Heures déjà lues.
CREATE TABLE reads (t INTEGER PRIMARY KEY, stations INTEGER NOT NULL);

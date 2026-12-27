-- Neige tombée en 24 h (cm) et état de la couverture, selon la station. Null : la station ne le dit pas.
ALTER TABLE runs ADD COLUMN snow REAL;
ALTER TABLE runs ADD COLUMN cover TEXT;

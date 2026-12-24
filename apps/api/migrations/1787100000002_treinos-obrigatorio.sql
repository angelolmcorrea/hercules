-- Up Migration
ALTER TABLE rotinas ALTER COLUMN treino_id SET NOT NULL;

-- Down Migration
ALTER TABLE rotinas ALTER COLUMN treino_id DROP NOT NULL;

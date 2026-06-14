-- Up Migration

-- Perfil do Angelo (single-user → uma linha só, id fixo 'unico').
CREATE TABLE perfil (
  id            TEXT PRIMARY KEY DEFAULT 'unico',
  peso_kg       NUMERIC(5,1),
  altura_cm     INTEGER,
  objetivo      TEXT CHECK (objetivo IS NULL OR objetivo IN ('emagrecer','ganhar_massa','manter','condicionamento')),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO perfil (id) VALUES ('unico') ON CONFLICT (id) DO NOTHING;

-- Down Migration

DROP TABLE perfil;

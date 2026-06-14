-- Up Migration

-- Rotinas de treino do Angelo (standalone, sem camada de programa). id = ULID
-- gerado no cliente (offline-first, fatia 3). posicao ordena as rotinas na lista.
CREATE TABLE rotinas (
  id            TEXT PRIMARY KEY,
  nome          TEXT NOT NULL,
  posicao       INTEGER NOT NULL DEFAULT 0,
  criado_em     TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at    TIMESTAMPTZ
);

-- Exercícios dentro de uma rotina, ordenados por posicao. Prescrição estruturada
-- (series_alvo + reps_alvo "8-12"); descanso_seg sobrescreve o padrão do exercício.
CREATE TABLE rotina_exercicios (
  id           TEXT PRIMARY KEY,
  rotina_id    TEXT NOT NULL REFERENCES rotinas(id) ON DELETE CASCADE,
  exercicio_id TEXT NOT NULL REFERENCES exercicios(id) ON DELETE RESTRICT,
  posicao      INTEGER NOT NULL DEFAULT 0,
  series_alvo  INTEGER,
  reps_alvo    TEXT,
  descanso_seg INTEGER CHECK (descanso_seg IS NULL OR descanso_seg BETWEEN 0 AND 3600),
  criado_em    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX ix_rotina_exercicios_rotina    ON rotina_exercicios (rotina_id);
CREATE INDEX ix_rotina_exercicios_exercicio ON rotina_exercicios (exercicio_id);

-- Down Migration

DROP TABLE rotina_exercicios;
DROP TABLE rotinas;

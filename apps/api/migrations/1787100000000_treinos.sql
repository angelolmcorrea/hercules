-- Up Migration
-- Um treino reúne as fichas de uma semana; no máximo um ativo por conta.
CREATE TABLE treinos (
  id            TEXT PRIMARY KEY,
  usuario_id    TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  nome          TEXT NOT NULL,
  posicao       INTEGER NOT NULL DEFAULT 0,
  ativo         BOOLEAN NOT NULL DEFAULT false,
  criado_em     TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at    TIMESTAMPTZ,
  CHECK (NOT (ativo AND deleted_at IS NOT NULL)),
  UNIQUE (id, usuario_id)
);
CREATE INDEX ix_treinos_usuario ON treinos (usuario_id);
CREATE UNIQUE INDEX uq_treino_ativo ON treinos (usuario_id) WHERE ativo;

-- A chave dupla impede ficha de uma conta dentro do treino de outra.
ALTER TABLE rotinas
  ADD COLUMN treino_id TEXT,
  ADD CONSTRAINT rotinas_treino_fk FOREIGN KEY (treino_id, usuario_id) REFERENCES treinos (id, usuario_id) ON DELETE CASCADE;
CREATE INDEX ix_rotinas_treino ON rotinas (treino_id);

-- Down Migration
-- As fichas ficam; só o agrupamento se perde.
ALTER TABLE rotinas DROP COLUMN treino_id;
DROP TABLE treinos;

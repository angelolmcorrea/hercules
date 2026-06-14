-- Up Migration

-- Execução de treino. Single-user: no máximo UMA sessão em andamento por vez
-- (índice parcial). rotina_nome e exercicio_nome são snapshots pra história
-- sobreviver à edição/remoção da rotina/exercício.
CREATE TABLE sessoes (
  id           TEXT PRIMARY KEY,
  rotina_id    TEXT REFERENCES rotinas(id) ON DELETE SET NULL,
  rotina_nome  TEXT NOT NULL DEFAULT '',
  status       TEXT NOT NULL DEFAULT 'em_andamento' CHECK (status IN ('em_andamento','concluida')),
  iniciada_em  TIMESTAMPTZ NOT NULL DEFAULT now(),
  concluida_em TIMESTAMPTZ
);

CREATE UNIQUE INDEX uq_sessao_em_andamento ON sessoes (status) WHERE status = 'em_andamento';
CREATE INDEX ix_sessoes_status ON sessoes (status, concluida_em DESC);

CREATE TABLE series_registradas (
  id                  TEXT PRIMARY KEY,
  sessao_id           TEXT NOT NULL REFERENCES sessoes(id) ON DELETE CASCADE,
  rotina_exercicio_id TEXT REFERENCES rotina_exercicios(id) ON DELETE SET NULL,
  exercicio_id        TEXT NOT NULL REFERENCES exercicios(id) ON DELETE RESTRICT,
  exercicio_nome      TEXT NOT NULL DEFAULT '',
  posicao_ex          SMALLINT NOT NULL DEFAULT 0,
  num_serie           SMALLINT NOT NULL,
  reps_alvo           TEXT NOT NULL DEFAULT '',
  reps                INTEGER,
  peso                NUMERIC(6,2),
  rpe                 NUMERIC(3,1) CHECK (rpe IS NULL OR rpe BETWEEN 1 AND 10),
  aquecimento         BOOLEAN NOT NULL DEFAULT false,
  concluida           BOOLEAN NOT NULL DEFAULT false,
  registrada_em       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX ix_series_sessao    ON series_registradas (sessao_id);
CREATE INDEX ix_series_exercicio ON series_registradas (exercicio_id);

-- Down Migration

DROP TABLE series_registradas;
DROP TABLE sessoes;

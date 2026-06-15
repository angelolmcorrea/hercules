-- Up Migration
-- Corrida com GPS (fatia 5). Single-user: no maximo UMA corrida em andamento.
-- O trajeto vem em lote ao concluir; o backend recalcula distancia/pace (fonte da verdade).
CREATE TABLE corridas (
  id           TEXT PRIMARY KEY,
  status       TEXT NOT NULL DEFAULT 'em_andamento' CHECK (status IN ('em_andamento','concluida')),
  iniciada_em  TIMESTAMPTZ NOT NULL DEFAULT now(),
  concluida_em TIMESTAMPTZ,
  duracao_seg  INTEGER NOT NULL DEFAULT 0,
  distancia_m  NUMERIC(10,2) NOT NULL DEFAULT 0,
  pace_seg_km  INTEGER,            -- pace medio em segundos por km (NULL se distancia insuficiente)
  notas        TEXT
);

-- Garante no maximo uma corrida em andamento por vez (single-user).
CREATE UNIQUE INDEX uq_corrida_em_andamento ON corridas (status) WHERE status = 'em_andamento';
CREATE INDEX ix_corridas_status ON corridas (status, concluida_em DESC);

CREATE TABLE corrida_pontos (
  id         BIGSERIAL PRIMARY KEY,
  corrida_id TEXT NOT NULL REFERENCES corridas(id) ON DELETE CASCADE,
  seq        INTEGER NOT NULL,        -- ordem de captura
  segmento   SMALLINT NOT NULL DEFAULT 0,  -- gaps (tela bloqueada) abrem novo segmento; distancia nao cruza segmento
  lat        DOUBLE PRECISION NOT NULL,
  lng        DOUBLE PRECISION NOT NULL,
  t_ms       INTEGER NOT NULL,        -- ms desde o inicio da corrida
  elevacao   DOUBLE PRECISION,
  accuracy   REAL
);

CREATE INDEX ix_corrida_pontos ON corrida_pontos (corrida_id, seq);

-- Down Migration
DROP TABLE corrida_pontos;
DROP TABLE corridas;

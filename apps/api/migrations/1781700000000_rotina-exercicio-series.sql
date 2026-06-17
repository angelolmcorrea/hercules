-- Up Migration

-- Prescrição por série da ficha (substitui reps/peso únicos por linha por série).
-- 1 linha por série planejada de um rotina_exercicio. num_serie é 1..N contíguo.
CREATE TABLE rotina_exercicio_series (
  id                  TEXT PRIMARY KEY,
  rotina_exercicio_id TEXT NOT NULL REFERENCES rotina_exercicios(id) ON DELETE CASCADE,
  num_serie           SMALLINT NOT NULL,
  reps_alvo           TEXT,
  peso_alvo           NUMERIC(6,2),
  UNIQUE (rotina_exercicio_id, num_serie)
);

CREATE INDEX ix_res_re ON rotina_exercicio_series (rotina_exercicio_id);

-- Popula a partir dos dados atuais (valores únicos -> N séries iguais),
-- preservando todas as fichas existentes. series_alvo null/<=0 vira 3.
INSERT INTO rotina_exercicio_series (id, rotina_exercicio_id, num_serie, reps_alvo, peso_alvo)
SELECT gen_random_uuid()::text, re.id, gs.n, re.reps_alvo, re.peso_alvo
  FROM rotina_exercicios re
  CROSS JOIN LATERAL generate_series(1, GREATEST(COALESCE(re.series_alvo, 3), 1)) AS gs(n);

-- Down Migration

DROP TABLE rotina_exercicio_series;

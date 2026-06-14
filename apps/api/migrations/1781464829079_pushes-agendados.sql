-- Up Migration

-- Descansos agendados pra Web Push. due_at = quando disparar; o worker varre os
-- vencidos não-enviados a cada ~2s. id = ULID gerado no cliente (pra cancelar/reescalar).
CREATE TABLE pushes_agendados (
  id        TEXT PRIMARY KEY,
  due_at    TIMESTAMPTZ NOT NULL,
  titulo    TEXT NOT NULL DEFAULT '',
  corpo     TEXT NOT NULL DEFAULT '',
  enviado   BOOLEAN NOT NULL DEFAULT false,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX ix_pushes_agendados_pendentes ON pushes_agendados (due_at) WHERE enviado = false;

-- Down Migration

DROP TABLE pushes_agendados;

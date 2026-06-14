-- Up Migration

-- Catálogo de exercícios. id = id do free-exercise-db (origem 'catalogo') ou ULID
-- (origem 'proprio', criados pelo Angelo na fatia 2). demo_imagens = par de fotos
-- (inicio/fim) servidas em /exercicios-media/<id>/N.jpg (mídia fora do git).
CREATE TABLE exercicios (
  id                  TEXT PRIMARY KEY,
  nome                TEXT NOT NULL,
  grupo_muscular      TEXT,
  descricao           TEXT NOT NULL DEFAULT '',
  demo_imagens        TEXT[] NOT NULL DEFAULT '{}',
  thumb_url           TEXT,
  descanso_padrao_seg INT NOT NULL DEFAULT 90,
  origem              TEXT NOT NULL DEFAULT 'catalogo' CHECK (origem IN ('catalogo','proprio')),
  deleted_at          TIMESTAMPTZ,
  criado_em           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX ix_exercicios_nome ON exercicios (nome);

-- Down Migration

DROP TABLE exercicios;

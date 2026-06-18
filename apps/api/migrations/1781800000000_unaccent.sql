-- Up Migration

-- Habilita busca de exercícios ignorando acentuação e cedilha (unaccent nos dois
-- lados do ILIKE). Extensão do contrib do Postgres; idempotente.
CREATE EXTENSION IF NOT EXISTS unaccent;

-- Down Migration

-- Mantém a extensão (inócua e potencialmente usada por outras buscas). Sem rollback.

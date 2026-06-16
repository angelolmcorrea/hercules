-- Up Migration
-- Ficha passa a ter MULTIPLOS dias (0=domingo .. 6=sabado), antes era texto livre unico.
ALTER TABLE rotinas ADD COLUMN dias_semana SMALLINT[] NOT NULL DEFAULT '{}';

-- Backfill best-effort: mapeia o prefixo do texto antigo para o indice.
UPDATE rotinas SET dias_semana = ARRAY[d.idx]::smallint[]
FROM (VALUES ('dom',0),('seg',1),('ter',2),('qua',3),('qui',4),('sex',5),('sab',6),('sáb',6)) AS d(prefixo, idx)
WHERE rotinas.dia_semana IS NOT NULL AND lower(rotinas.dia_semana) LIKE d.prefixo || '%';

ALTER TABLE rotinas DROP COLUMN dia_semana;

-- Down Migration
ALTER TABLE rotinas ADD COLUMN dia_semana TEXT;
ALTER TABLE rotinas DROP COLUMN dias_semana;

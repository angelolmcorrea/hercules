-- Up Migration
-- Toda conta com alguma ficha, mesmo apagada, ganha o "Treino 01" ativo com todas elas.
INSERT INTO treinos (id, usuario_id, nome, ativo)
SELECT gen_random_uuid()::text, d.usuario_id, 'Treino 01', true
  FROM (SELECT DISTINCT usuario_id FROM rotinas) d;

UPDATE rotinas r SET treino_id = t.id FROM treinos t WHERE t.usuario_id = r.usuario_id;

-- Down Migration
UPDATE rotinas SET treino_id = NULL;
DELETE FROM treinos;

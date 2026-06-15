-- Up Migration
-- reps_alvo passa a ser sempre um único número (nada de faixa "8-12").
-- Normaliza o legado: qualquer valor não-numérico vira o MAIOR número presente
-- (faixa "8-12" -> "12", "10-12/perna" -> "12"); sem dígito vira NULL.
UPDATE rotina_exercicios
SET reps_alvo = (
  SELECT max(m[1]::int)::text
  FROM regexp_matches(reps_alvo, '[0-9]+', 'g') AS m
)
WHERE reps_alvo IS NOT NULL AND reps_alvo !~ '^[0-9]+$';

-- Backstop no banco: a partir daqui só entra número (ou NULL).
ALTER TABLE rotina_exercicios
  ADD CONSTRAINT reps_alvo_numerico CHECK (reps_alvo IS NULL OR reps_alvo ~ '^[0-9]+$');

-- Down Migration
ALTER TABLE rotina_exercicios DROP CONSTRAINT reps_alvo_numerico;

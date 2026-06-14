-- Up Migration
ALTER TABLE rotina_exercicios ADD COLUMN peso_alvo NUMERIC(6,2);
ALTER TABLE rotinas ADD COLUMN dia_semana TEXT;
-- Down Migration
ALTER TABLE rotinas DROP COLUMN dia_semana;
ALTER TABLE rotina_exercicios DROP COLUMN peso_alvo;

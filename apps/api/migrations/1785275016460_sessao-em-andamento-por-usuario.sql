-- Up Migration

-- uq_sessao_em_andamento era global (status) desde antes do multiusuário — bloqueava
-- iniciar treino sempre que QUALQUER outro usuário tivesse uma sessão em andamento
-- (o app só limpa a própria via usuario_id, então a constraint global rejeitava o insert).
-- Corrige pra "no máximo uma sessão em andamento por usuário".
DROP INDEX uq_sessao_em_andamento;
CREATE UNIQUE INDEX uq_sessao_em_andamento ON sessoes (usuario_id) WHERE status = 'em_andamento';

-- Down Migration

DROP INDEX uq_sessao_em_andamento;
CREATE UNIQUE INDEX uq_sessao_em_andamento ON sessoes (status) WHERE status = 'em_andamento';
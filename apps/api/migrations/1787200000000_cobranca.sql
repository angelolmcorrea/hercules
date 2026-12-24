-- Up Migration
-- Plano da conta. cortesia: acesso completo sem pagar. play_conta_id: identificador
-- aleatório enviado ao Google na compra. ficha_livre_id: a ficha própria escolhida
-- quando a assinatura acaba.
ALTER TABLE usuarios
  ADD COLUMN cortesia       BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN play_conta_id  UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  ADD COLUMN ficha_livre_id TEXT REFERENCES rotinas(id) ON DELETE SET NULL;
CREATE INDEX ix_usuarios_ficha_livre ON usuarios (ficha_livre_id) WHERE ficha_livre_id IS NOT NULL;

-- Ficha criada pela primeira entrada; vira própria quando um assinante a edita.
ALTER TABLE rotinas ADD COLUMN pronta BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE assinaturas (
  token         TEXT PRIMARY KEY,
  usuario_id    TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  plano         TEXT NOT NULL CHECK (plano IN ('mensal','anual')),
  estado        TEXT NOT NULL CHECK (estado IN ('ativa','cancelada','tolerancia','pendente','suspensa','pausada','encerrada')),
  validade      TIMESTAMPTZ,
  renova        BOOLEAN NOT NULL DEFAULT false,
  confirmada    BOOLEAN NOT NULL DEFAULT false,
  consultada_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  criado_em     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_assinaturas_usuario ON assinaturas (usuario_id);
CREATE INDEX ix_assinaturas_consulta ON assinaturas (consultada_em) WHERE estado <> 'encerrada';

-- Down Migration
DROP TABLE assinaturas;
ALTER TABLE rotinas DROP COLUMN pronta;
ALTER TABLE usuarios DROP COLUMN ficha_livre_id, DROP COLUMN play_conta_id, DROP COLUMN cortesia;

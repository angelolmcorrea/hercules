-- Up Migration
-- Multiusuário: contas + sessões; cada tabela de dados ganha dono (usuario_id).
-- Backfill: tudo que existe hoje passa a ser do 'angelo' (admin). Catálogo fica global.
CREATE TABLE usuarios (
  id         TEXT PRIMARY KEY,
  usuario    TEXT NOT NULL UNIQUE,
  senha_hash TEXT NOT NULL,
  admin      BOOLEAN NOT NULL DEFAULT false,
  criado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE sessoes_auth (
  token      TEXT PRIMARY KEY,
  usuario_id TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  criado_em  TIMESTAMPTZ NOT NULL DEFAULT now(),
  expira_em  TIMESTAMPTZ NOT NULL
);
CREATE INDEX ix_sessoes_auth_usuario ON sessoes_auth (usuario_id);

INSERT INTO usuarios (id, usuario, senha_hash, admin)
VALUES ('usr-angelo', 'angelo', 'scrypt$16384$8$1$QjnxkbUMCmJLmRKX6N3ogw==$h/8NWBVngJNcYnGMBmYG5RYo4zgyeNMIhYNy8MEw89g=', true);

ALTER TABLE rotinas            ADD COLUMN usuario_id TEXT;
ALTER TABLE sessoes            ADD COLUMN usuario_id TEXT;
ALTER TABLE corridas           ADD COLUMN usuario_id TEXT;
ALTER TABLE push_subscriptions ADD COLUMN usuario_id TEXT;
ALTER TABLE pushes_agendados   ADD COLUMN usuario_id TEXT;
ALTER TABLE perfil             ADD COLUMN usuario_id TEXT;

UPDATE rotinas            SET usuario_id = 'usr-angelo';
UPDATE sessoes            SET usuario_id = 'usr-angelo';
UPDATE corridas           SET usuario_id = 'usr-angelo';
UPDATE push_subscriptions SET usuario_id = 'usr-angelo';
UPDATE pushes_agendados   SET usuario_id = 'usr-angelo';
UPDATE perfil             SET usuario_id = 'usr-angelo';

ALTER TABLE rotinas            ALTER COLUMN usuario_id SET NOT NULL,
  ADD CONSTRAINT rotinas_usuario_fk   FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE;
ALTER TABLE sessoes            ALTER COLUMN usuario_id SET NOT NULL,
  ADD CONSTRAINT sessoes_usuario_fk   FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE;
ALTER TABLE corridas           ALTER COLUMN usuario_id SET NOT NULL,
  ADD CONSTRAINT corridas_usuario_fk  FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE;
ALTER TABLE push_subscriptions ALTER COLUMN usuario_id SET NOT NULL,
  ADD CONSTRAINT push_subs_usuario_fk FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE;
ALTER TABLE pushes_agendados   ALTER COLUMN usuario_id SET NOT NULL,
  ADD CONSTRAINT pushes_usuario_fk    FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE;

ALTER TABLE perfil ALTER COLUMN usuario_id SET NOT NULL,
  ADD CONSTRAINT perfil_usuario_fk    FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE,
  ADD CONSTRAINT perfil_usuario_unico UNIQUE (usuario_id);
ALTER TABLE perfil ALTER COLUMN id DROP DEFAULT;

ALTER TABLE exercicios ADD COLUMN usuario_id TEXT
  REFERENCES usuarios(id) ON DELETE CASCADE;
UPDATE exercicios SET usuario_id = 'usr-angelo' WHERE origem = 'proprio';

CREATE INDEX ix_rotinas_usuario    ON rotinas (usuario_id);
CREATE INDEX ix_sessoes_usuario    ON sessoes (usuario_id);
CREATE INDEX ix_corridas_usuario   ON corridas (usuario_id);
CREATE INDEX ix_exercicios_usuario ON exercicios (usuario_id);

-- Down Migration
DROP INDEX IF EXISTS ix_exercicios_usuario;
DROP INDEX IF EXISTS ix_corridas_usuario;
DROP INDEX IF EXISTS ix_sessoes_usuario;
DROP INDEX IF EXISTS ix_rotinas_usuario;
ALTER TABLE exercicios DROP COLUMN usuario_id;
ALTER TABLE perfil DROP CONSTRAINT perfil_usuario_unico, DROP CONSTRAINT perfil_usuario_fk, DROP COLUMN usuario_id;
ALTER TABLE pushes_agendados   DROP CONSTRAINT pushes_usuario_fk,    DROP COLUMN usuario_id;
ALTER TABLE push_subscriptions DROP CONSTRAINT push_subs_usuario_fk, DROP COLUMN usuario_id;
ALTER TABLE corridas           DROP CONSTRAINT corridas_usuario_fk,  DROP COLUMN usuario_id;
ALTER TABLE sessoes            DROP CONSTRAINT sessoes_usuario_fk,   DROP COLUMN usuario_id;
ALTER TABLE rotinas            DROP CONSTRAINT rotinas_usuario_fk,   DROP COLUMN usuario_id;
DROP TABLE sessoes_auth;
DROP TABLE usuarios;

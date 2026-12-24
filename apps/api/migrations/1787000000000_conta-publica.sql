-- Up Migration
-- Conta pública: um método de entrada por conta. As contas que já existem ficam 'usuario'.
ALTER TABLE usuarios
  ADD COLUMN metodo           TEXT NOT NULL DEFAULT 'usuario' CHECK (metodo IN ('usuario','email','google')),
  ADD COLUMN nome             TEXT,
  ADD COLUMN email            TEXT UNIQUE CHECK (email = lower(btrim(email))),
  ADD COLUMN google_id        TEXT UNIQUE,
  ADD COLUMN termos_versao    TEXT,
  ADD COLUMN termos_aceitos_em TIMESTAMPTZ,
  ADD COLUMN boas_vindas_em   TIMESTAMPTZ,
  ALTER COLUMN usuario DROP NOT NULL,
  ALTER COLUMN senha_hash DROP NOT NULL;

UPDATE usuarios SET boas_vindas_em = now();

ALTER TABLE usuarios ADD CONSTRAINT usuarios_metodo_campos CHECK (
  (metodo = 'usuario' AND usuario IS NOT NULL AND senha_hash IS NOT NULL AND email IS NULL AND google_id IS NULL) OR
  (metodo = 'email'   AND usuario IS NULL AND senha_hash IS NOT NULL AND email IS NOT NULL AND google_id IS NULL
                      AND nome IS NOT NULL AND termos_aceitos_em IS NOT NULL) OR
  (metodo = 'google'  AND usuario IS NULL AND senha_hash IS NULL AND email IS NOT NULL AND google_id IS NOT NULL
                      AND nome IS NOT NULL AND termos_aceitos_em IS NOT NULL)
);

-- id é o "pedido": aleatório, fica no aparelho, e o código só vale junto dele.
CREATE TABLE codigos_email (
  id            TEXT PRIMARY KEY,
  finalidade    TEXT NOT NULL CHECK (finalidade IN ('cadastro','senha','exclusao')),
  email         TEXT NOT NULL,
  codigo_hash   TEXT NOT NULL,
  tentativas    SMALLINT NOT NULL DEFAULT 0,
  enviado_em    TIMESTAMPTZ NOT NULL DEFAULT now(),
  expira_em     TIMESTAMPTZ NOT NULL,
  nome          TEXT,
  senha_hash    TEXT,
  termos_versao TEXT,
  CHECK (finalidade <> 'cadastro' OR (nome IS NOT NULL AND senha_hash IS NOT NULL AND termos_versao IS NOT NULL))
);
CREATE INDEX ix_codigos_email_expira ON codigos_email (expira_em);

-- Um registro por pedido de código, enviado ou não: é o que sustenta os limites.
CREATE TABLE envios_email (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  finalidade TEXT NOT NULL,
  email      TEXT NOT NULL,
  ip         TEXT NOT NULL,
  enviado    BOOLEAN NOT NULL,
  criado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_envios_email_criado ON envios_email (criado_em);

CREATE TABLE nonces_usados (
  nonce     TEXT PRIMARY KEY,
  expira_em TIMESTAMPTZ NOT NULL
);

-- Down Migration
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM usuarios WHERE metodo <> 'usuario') THEN
    RAISE EXCEPTION 'Existem contas novas; voltar a migration apagaria o acesso delas.';
  END IF;
END $$;
DROP TABLE nonces_usados;
DROP TABLE envios_email;
DROP TABLE codigos_email;
ALTER TABLE usuarios DROP CONSTRAINT usuarios_metodo_campos;
ALTER TABLE usuarios
  DROP COLUMN metodo, DROP COLUMN nome, DROP COLUMN email, DROP COLUMN google_id,
  DROP COLUMN termos_versao, DROP COLUMN termos_aceitos_em, DROP COLUMN boas_vindas_em,
  ALTER COLUMN usuario SET NOT NULL, ALTER COLUMN senha_hash SET NOT NULL;

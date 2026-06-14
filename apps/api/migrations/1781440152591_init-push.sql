-- Up Migration

-- Inscrições Web Push do(s) dispositivo(s) do Angelo. Guardamos endpoint + as
-- duas chaves (p256dh, auth) que o web-push precisa pra cifrar a notificação.
-- endpoint é único: re-subscrever do mesmo device faz upsert (ver db/push.ts).
CREATE TABLE push_subscriptions (
  id         BIGSERIAL PRIMARY KEY,
  endpoint   TEXT NOT NULL UNIQUE,
  p256dh     TEXT NOT NULL,
  auth       TEXT NOT NULL,
  criado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Down Migration

DROP TABLE push_subscriptions;

-- Up Migration
-- Quem já tinha conta antes da cobrança segue sem limite e sem pagar.
UPDATE usuarios SET cortesia = true;

-- Down Migration
UPDATE usuarios SET cortesia = false;

CREATE TABLE IF NOT EXISTS auth_rate_limits (
 chave CHAR(64) PRIMARY KEY,
 expira TIMESTAMPTZ NOT NULL,
 tentativas INTEGER NOT NULL CHECK(tentativas>0)
);
CREATE INDEX IF NOT EXISTS auth_rate_limits_expira ON auth_rate_limits(expira);
CREATE INDEX IF NOT EXISTS cadastro_pendente_expira ON cadastro_pendente(expira);
CREATE TABLE IF NOT EXISTS recuperacao_senha (
 email VARCHAR(254) PRIMARY KEY REFERENCES usuarios(email) ON DELETE CASCADE,
 id UUID UNIQUE NOT NULL,
 codigo_hash CHAR(64) NOT NULL,
 expira TIMESTAMPTZ NOT NULL,
 reenviar_apos TIMESTAMPTZ NOT NULL,
 tentativas INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS recuperacao_senha_expira ON recuperacao_senha(expira);
CREATE INDEX IF NOT EXISTS finance_records_competencia ON finance_records(usuario_id,tipo,(left(payload->>'date',7)));
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS auth_version INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS users (
 id serial PRIMARY KEY, login varchar(24) NOT NULL UNIQUE, password_hash text NOT NULL,
 game jsonb, best integer[] NOT NULL DEFAULT '{0,0,0}', wins integer NOT NULL DEFAULT 0, losses integer NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS sessions (
 id uuid PRIMARY KEY, user_id integer NOT NULL REFERENCES users ON DELETE CASCADE,
 expires timestamptz NOT NULL, active boolean NOT NULL DEFAULT true
);
CREATE INDEX IF NOT EXISTS session_owner ON sessions(user_id);

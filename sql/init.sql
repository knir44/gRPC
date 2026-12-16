-- Run this in pgAdmin (Query Tool) on your database, or use: npm run db:init
CREATE TABLE IF NOT EXISTS todos (
  id    SERIAL PRIMARY KEY,
  title TEXT    NOT NULL,
  done  BOOLEAN NOT NULL DEFAULT FALSE
);

-- added later: safe to run on an existing table
ALTER TABLE todos ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '';

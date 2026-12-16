CREATE UNIQUE INDEX users_normalized_email_idx ON public.users (lower(email));

CREATE TABLE public.auth_sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);

CREATE INDEX auth_sessions_user_id_idx ON public.auth_sessions (user_id);
CREATE INDEX auth_sessions_expires_at_idx ON public.auth_sessions (expires_at);
REVOKE ALL ON public.auth_sessions FROM PUBLIC, anon, authenticated;

ALTER TABLE public.users ADD COLUMN is_demo boolean NOT NULL DEFAULT false;

-- Aviso por notificação ao administrador quando alguém novo pede acesso.
-- signup_notified_at: null = ainda não avisado. Cadastros que já existem são marcados como avisados
-- para você não receber uma enxurrada de notificações antigas.
alter table public.caverna_access add column if not exists signup_notified_at timestamptz;
update public.caverna_access set signup_notified_at = coalesce(requested_at, now()) where signup_notified_at is null;

// Aviso ao administrador quando alguém novo pede acesso (regras puras, testadas em tests/signups.test.mjs).
export type SignupRow = {
  user_id: string;
  email?: string | null;
  status: string;
  signup_notified_at?: string | null;
};

// Cadastros pendentes ainda não avisados. Exige a coluna signup_notified_at (null = não avisado);
// sem a migração a coluna não existe (undefined) e nada é enviado.
export function newSignups(rows: SignupRow[], adminIds: string[]): SignupRow[] {
  return (rows ?? []).filter(
    (r) => r.status === "pending" && r.signup_notified_at === null && !adminIds.includes(r.user_id),
  );
}
export function signupPushText(email?: string | null): string {
  const who = String(email || "").trim().slice(0, 80);
  return who
    ? `${who} pediu acesso ao Nexum Lab. Abra Admin para aprovar ou recusar.`
    : "Alguém pediu acesso ao Nexum Lab. Abra Admin para aprovar ou recusar.";
}

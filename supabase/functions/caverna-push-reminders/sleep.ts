// Horário de dormir da pessoa (payload.profile.sleepTime, "HH:MM"). O resumo do dia sai 30 min antes.
export const DEFAULT_SUMMARY = "23:30";
export function shiftTime(time: unknown, deltaMin: number): string | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(time ?? ""));
  if (!m) return null;
  const t = (((Number(m[1]) * 60 + Number(m[2]) + deltaMin) % 1440) + 1440) % 1440;
  return String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0");
}
export function summaryTime(payload: any): string {
  return shiftTime(payload?.profile?.sleepTime, -30) ?? DEFAULT_SUMMARY;
}

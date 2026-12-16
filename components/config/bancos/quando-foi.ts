/** "hoje, 10:42" / "ontem, 16:05" / "02/12, 09:10" (horário de Brasília) */
export function quandoFoi(iso: string, agora: Date = new Date()): string {
  const fuso = { timeZone: "America/Sao_Paulo" } as const;
  const dia = (d: Date) => d.toLocaleDateString("pt-BR", fuso);
  const d = new Date(iso);
  const hora = d.toLocaleTimeString("pt-BR", { ...fuso, hour: "2-digit", minute: "2-digit" });
  if (dia(d) === dia(agora)) return `hoje, ${hora}`;
  if (dia(d) === dia(new Date(agora.getTime() - 86_400_000))) return `ontem, ${hora}`;
  return `${d.toLocaleDateString("pt-BR", { ...fuso, day: "2-digit", month: "2-digit" })}, ${hora}`;
}

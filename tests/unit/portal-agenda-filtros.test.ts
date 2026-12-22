/**
 * Caçada do portal P-7: a agenda separa "próximas" de "a reagendar" no dia de Brasília, com a previsão gravada como
 * dia civil (meia-noite UTC) ou como instante (a hora marcada).
 */
import { describe, expect, it } from "vitest";
import { filtrosDaAgenda, visitaEhProxima } from "@/lib/portal/agenda-filtros";

// 22/12/2026, 10:00 em Brasília (13:00 UTC)
const AGORA = new Date("2026-12-22T13:00:00Z");

describe("agenda do portal: próximas × a reagendar (dia de Brasília)", () => {
  it("dia civil: hoje e amanhã são próximas; ontem, a reagendar", () => {
    expect(visitaEhProxima(new Date("2026-12-22T00:00:00Z"), AGORA)).toBe(true);
    expect(visitaEhProxima(new Date("2026-12-23T00:00:00Z"), AGORA)).toBe(true);
    expect(visitaEhProxima(new Date("2026-12-21T00:00:00Z"), AGORA)).toBe(false);
  });

  it("instante: ontem às 22h em Brasília (01:00 UTC de hoje) é a reagendar; hoje às 08h já passou mas é de hoje", () => {
    expect(visitaEhProxima(new Date("2026-12-22T01:00:00Z"), AGORA)).toBe(false);
    expect(visitaEhProxima(new Date("2026-12-22T11:00:00Z"), AGORA)).toBe(true);
    expect(visitaEhProxima(new Date("2026-12-23T02:30:00Z"), AGORA)).toBe(true); // hoje às 23h30
  });

  it("à noite em Brasília (já é amanhã em UTC): o dia é o de Brasília", () => {
    const noite = new Date("2026-12-23T01:30:00Z"); // 22/12, 22h30 em Brasília
    expect(visitaEhProxima(new Date("2026-12-22T00:00:00Z"), noite)).toBe(true);
    expect(visitaEhProxima(new Date("2026-12-21T00:00:00Z"), noite)).toBe(false);
  });

  it("os filtros do Prisma seguem a mesma regra", () => {
    const f = filtrosDaAgenda(AGORA);
    expect(f.proximas).toEqual({ OR: [{ previsaoConclusao: new Date("2026-12-22T00:00:00Z") }, { previsaoConclusao: { gte: new Date("2026-12-22T03:00:00Z") } }] });
    expect(f.atrasadas).toEqual({ previsaoConclusao: { lt: new Date("2026-12-22T03:00:00Z") }, NOT: { previsaoConclusao: new Date("2026-12-22T00:00:00Z") } });
  });
});

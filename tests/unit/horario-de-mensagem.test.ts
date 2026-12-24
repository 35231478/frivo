/** O horário do que sai sozinho ao cliente final: segunda a sábado, das 8h às 20h (lib/mensagens/horario). */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { diaDeMensagem, horarioDeMensagem } from "@/lib/mensagens/horario";
import { decidirSemDomingo, REGUA_PADRAO } from "@/lib/financeiro/regua-cobranca";
import { horarioBrasilia } from "@/lib/rotinas/catalogo";

const br = (dia: string, hora: string) => new Date(`${dia}T${hora}:00-03:00`); // 14/11/2026 é sábado
const crons = JSON.parse(readFileSync(path.resolve(__dirname, "../../vercel.json"), "utf8")).crons as { path: string; schedule: string }[];

describe("horário de mensagem", () => {
  it("segunda a sábado, das 8h às 20h de Brasília", () => {
    expect(horarioDeMensagem(br("2026-11-14", "07:59"))).toBe(false);
    expect(horarioDeMensagem(br("2026-11-14", "08:00"))).toBe(true);
    expect(horarioDeMensagem(br("2026-11-14", "19:59"))).toBe(true);
    expect(horarioDeMensagem(br("2026-11-14", "20:00"))).toBe(false);
    expect(horarioDeMensagem(br("2026-11-15", "10:00"))).toBe(false);
    expect(diaDeMensagem(br("2026-11-14", "23:30"))).toBe(true); // em UTC já é domingo
  });

  it("as rotinas que só mandam mensagem ao cliente rodam de segunda a sábado, depois das 8h", () => {
    for (const p of ["/api/email/processar-lembretes", "/api/cron/lembretes-pedido", "/api/cron/regua-cobranca", "/api/cron/relatorios-em-espera"]) {
      const { schedule } = crons.find((c) => c.path === p)!;
      expect(schedule, p).toMatch(/\* \* 1-6$/);
      expect(horarioBrasilia(schedule)! >= "08:00", p).toBe(true);
    }
  });
});

describe("a régua sem o domingo", () => {
  const d = (diaSemana: number, atraso: number, regua: readonly number[] = REGUA_PADRAO, enviadas: number[] = []) =>
    decidirSemDomingo({ regua, maxEnvios: 4, atraso, enviadas, diaSemana });
  it("a parcela que vence no domingo tem o lembrete do dia no sábado, uma vez", () => {
    expect(d(6, -1)).toEqual({ etapa: 0 });
    expect(d(6, -1, REGUA_PADRAO, [0])).toEqual({ motivo: "JA_ENVIADA", etapa: 0 });
    expect(d(6, -1, [0, 3])).toEqual({ etapa: 0 });
  });
  it("com a etapa de um dia antes na régua, é ela que sai no sábado", () => {
    expect(d(6, -1, [-1, 0, 3])).toEqual({ etapa: -1 });
    expect(d(6, -1, [-1, 0, 3], [-1])).toEqual({ motivo: "JA_ENVIADA", etapa: -1 });
  });
  it("na segunda, quem venceu no domingo não recebe cobrança em atraso; as outras etapas seguem", () => {
    expect(d(1, 1)).toEqual({ motivo: "FORA_DA_ETAPA" });
    expect(d(2, 2)).toEqual({ motivo: "FORA_DA_ETAPA" });
    expect(d(3, 3)).toEqual({ etapa: 3 });
  });
  it("vencimento em outro dia: nada muda", () => {
    expect(d(1, 0)).toEqual({ etapa: 0 });
    expect(d(2, 1)).toEqual({ etapa: 0 }); // a rotina que falhou na segunda manda na terça
    expect(d(1, -2)).toEqual({ etapa: -3 }); // o D-3 que caiu no domingo sai na segunda
    expect(d(6, 6)).toEqual({ etapa: 3 });
  });
});

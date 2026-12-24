/** O horário do que sai sozinho ao cliente final: segunda a sábado, das 8h às 20h (lib/mensagens/horario). */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { diaDeMensagem, horarioDeMensagem } from "@/lib/mensagens/horario";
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

/**
 * ROTINAS (docs/rotinas/README.md): o catálogo segue o vercel.json e cada rotina agendada passa pelo registro,
 * menos a conferência dos boletos (caminho do Inter, que fica como está).
 */
import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { cronsDaRotina, horarioBrasilia, horarioDaRotina, MOTIVO_POR_TIPO, ROTINAS, tipoDaFalha, type DefRotina } from "@/lib/rotinas/catalogo";

const RAIZ = path.resolve(__dirname, "../..");
const crons = (JSON.parse(readFileSync(path.join(RAIZ, "vercel.json"), "utf8")).crons ?? []) as { path: string; schedule: string }[];
const defs = Object.entries(ROTINAS) as [string, DefRotina][];

describe("catálogo das rotinas", () => {
  it("cada cron do vercel.json está no catálogo, com o mesmo horário", () => {
    for (const c of crons) {
      const achou = defs.find(([, d]) => d.caminho === c.path);
      expect(achou, c.path).toBeTruthy();
      expect(cronsDaRotina(achou![1]), c.path).toContain(c.schedule);
    }
    // e o catálogo não inventa horário que o vercel.json não tem (a rotina de vários horários tem todos eles lá)
    for (const [id, d] of defs) for (const h of cronsDaRotina(d)) expect(crons.some((c) => c.path === d.caminho && c.schedule === h), `${id} ${h}`).toBe(true);
    expect(horarioDaRotina(ROTINAS["resumo-manha"])).toBe("05:02, 06:02, 07:02, 08:02, 09:02");
  });

  it("cada rota agendada registrada passa por responderRotina; a do Inter, não", () => {
    for (const [id, d] of defs) {
      if (d.origem !== "AGENDADA") continue;
      const arquivo = path.join(RAIZ, "app", d.caminho, "route.ts");
      expect(existsSync(arquivo), arquivo).toBe(true);
      const fonte = readFileSync(arquivo, "utf8");
      if (d.registrada === false) expect(fonte, id).not.toMatch(/responderRotina|responderEmPartes/);
      else expect(fonte, id).toMatch(new RegExp(`responderRotina\\("${id}"|responderEmPartes\\(req, "${id}"`));
    }
  });

  it("horário em Brasília e o tipo da falha com o que fazer", () => {
    expect(horarioBrasilia("31 12 * * *")).toBe("09:31");
    expect(horarioBrasilia("0 2 * * *")).toBe("23:00");
    expect(tipoDaFalha("401 Unauthorized")).toBe("credencial");
    expect(tipoDaFalha("fetch failed: ETIMEDOUT")).toBe("fora-do-ar");
    for (const t of Object.values(MOTIVO_POR_TIPO)) expect(t.split(/\s+/).length).toBeLessThanOrEqual(25);
  });
});

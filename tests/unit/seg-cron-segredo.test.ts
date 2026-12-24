/**
 * SEG-31 (varredura de segurança 18/12) — o `CRON_SECRET` das rotinas agendadas era comparado com `===`.
 *
 * Antes: cada rotina (`/api/cron/*`, `/api/fiscal/reconciliar`, `/api/email/processar-lembretes`) conferia
 * `authorization === "Bearer " + CRON_SECRET`, que para no primeiro caractere diferente. Agora todas passam por
 * `segredoDoCronConfere` (lib/cron/segredo), em tempo constante. O resultado é o mesmo de antes: o segredo certo
 * entra; errado, incompleto, sem cabeçalho ou sem segredo configurado, 401.
 *
 * Fora desta troca: `/api/cron/conferir-boletos` (conferência dos boletos do Inter), que não é mexida (pedido do dono:
 * a emissão de boleto do Inter está em produção). Fica registrada no PR.
 */
import { afterEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";

const RAIZ = path.resolve(__dirname, "../..");
const ROTAS = [
  "app/api/cron/arts/route.ts",
  "app/api/cron/assinaturas/route.ts",
  "app/api/cron/municipios/route.ts",
  "app/api/cron/lembretes-pedido/route.ts",
  "app/api/cron/relatorios-em-espera/route.ts",
  "app/api/cron/regua-cobranca/route.ts",
  "app/api/cron/emails-devolvidos/route.ts",
  "app/api/cron/ocorrencias/route.ts",
  "app/api/cron/notas-recebidas/route.ts",
  "app/api/cron/push/route.ts",
  "app/api/cron/faturar-contratos/route.ts",
  "app/api/cron/orcamentos-a-fazer/route.ts",
  "app/api/cron/resumo-financeiro/route.ts",
  "app/api/cron/relatorios-agendados/route.ts",
  "app/api/cron/compras-recorrentes/route.ts",
  "app/api/cron/ia-autonomia/route.ts",
  "app/api/cron/resumo-manha/route.ts",
  "app/api/cron/encerramentos/route.ts",
  "app/api/cron/boletos-pendentes/route.ts",
  "app/api/fiscal/reconciliar/route.ts",
  "app/api/email/processar-lembretes/route.ts",
];
const FORA = ["app/api/cron/conferir-boletos/route.ts"];
const SEGREDO = "segredo-do-cron-de-teste-0123456789";

/** Todas as rotas do projeto que leem o CRON_SECRET */
function rotasComOSegredo(dir = path.join(RAIZ, "app")): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return rotasComOSegredo(p);
    return e.name === "route.ts" && fs.readFileSync(p, "utf8").includes("CRON_SECRET") ? [path.relative(RAIZ, p)] : [];
  });
}

describe("SEG-31 — CRON_SECRET em tempo constante", () => {
  const antes = process.env.CRON_SECRET;
  afterEach(() => { process.env.CRON_SECRET = antes; });

  it("nenhuma rotina compara o Authorization com === (fora a do Inter, que não é mexida)", () => {
    expect(rotasComOSegredo().sort()).toEqual([...ROTAS, ...FORA].sort());
    for (const r of ROTAS) {
      const fonte = fs.readFileSync(path.join(RAIZ, r), "utf8");
      expect(fonte, r).not.toMatch(/get\("authorization"\)\s*===/);
      expect(fonte, r).toMatch(/segredoDoCronConfere\(req\.headers\.get\("authorization"\), secret\)/);
    }
  });

  it("segredoDoCronConfere: o certo entra; errado, incompleto, maior, sem cabeçalho ou sem segredo, não", async () => {
    const { segredoDoCronConfere } = await import("@/lib/cron/segredo");
    expect(segredoDoCronConfere(`Bearer ${SEGREDO}`, SEGREDO)).toBe(true);
    for (const a of [`Bearer ${SEGREDO.slice(0, -1)}`, `Bearer ${SEGREDO}x`, SEGREDO, `bearer ${SEGREDO}`, "", null, undefined]) {
      expect(segredoDoCronConfere(a, SEGREDO), String(a)).toBe(false);
    }
    expect(segredoDoCronConfere(`Bearer ${SEGREDO}`, "")).toBe(false);
    expect(segredoDoCronConfere("Bearer ", undefined)).toBe(false);
  });

  it("as rotas respondem 401 ao segredo errado ou sem segredo configurado, como antes", async () => {
    for (const r of ROTAS) {
      const mod = await import(/* @vite-ignore */ `@/${r.replace(/\.ts$/, "")}`);
      const metodo = mod.GET ?? mod.POST;
      process.env.CRON_SECRET = SEGREDO;
      const errado = await metodo(new NextRequest("http://localhost/x", { headers: { authorization: `Bearer ${SEGREDO}-errado` } }));
      expect(errado.status, r).toBe(401);
      delete process.env.CRON_SECRET;
      const semSegredo = await metodo(new NextRequest("http://localhost/x", { headers: { authorization: "Bearer " } }));
      expect(semSegredo.status, r).toBe(401);
    }
  }, 120_000);
});

/** Rotina da assinatura: um passo com erro não segura os seguintes (o aviso do fim do teste tem dia certo) */
import { afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const rodou = vi.hoisted(() => [] as string[]);
const passo = (nome: string, erro?: string) => async () => { rodou.push(nome); if (erro) throw new Error(erro); return { [nome]: 1 }; };
vi.mock("@/lib/assinatura/servidor", () => ({ conferirAssinaturas: passo("faturas", "resposta sem lista") }));
vi.mock("@/lib/assinatura/nota-servidor", () => ({ conferirNotas: passo("notas") }));
vi.mock("@/lib/assinatura/avisos-teste", () => ({ avisarFimDoTeste: passo("teste", "banco ocupado") }));
vi.mock("@/lib/assinatura/fim-do-desconto", () => ({ avisarFimDoDesconto: passo("desconto") }));
vi.mock("@/lib/assinatura/reajuste-servidor", () => ({ reajustesDoDia: passo("reajustes") }));
vi.mock("@/lib/prisma", () => ({ prisma: new Proxy({}, { get: () => new Proxy({}, { get: () => async () => ({ id: "x", count: 1 }) }) }) }));
afterEach(() => vi.unstubAllEnvs());

it("todos os passos rodam, e a rodada sai com falha dizendo quais", async () => {
  vi.stubEnv("CRON_SECRET", "segredo-do-teste");
  const { GET } = await import("@/app/api/cron/assinaturas/route");
  const r = await GET(new NextRequest("http://localhost/api/cron/assinaturas", { headers: { authorization: "Bearer segredo-do-teste" } }));
  expect(rodou).toEqual(["faturas", "notas", "teste", "desconto", "reajustes"]);
  expect([r.status, (await r.json()).erro]).toEqual([500, "Passos com erro. faturas: resposta sem lista · fim do teste: banco ocupado"]);
});

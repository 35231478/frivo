/**
 * SEG-25 (varredura de segurança 18/12) — a aprovação pública do relatório não era atômica.
 *
 * Antes: `POST /api/publico/relatorios/[token]/aprovar` lia o status e depois gravava pelo id. Dois envios ao mesmo
 * tempo passavam os dois pela leitura: os dois respondiam "aprovado" e o segundo trocava o nome, o CPF e a assinatura
 * de quem aprovou primeiro. Agora a troca de estado vai no próprio `where` (updateMany): só um envio aprova; o outro
 * recebe o "Relatório já aprovado" de sempre e nada muda.
 *   PG_TESTE_URL=... npx vitest run tests/unit/seg-relatorio-aprovacao-atomica-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 60_000 });

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const banco = bancoDeTeste("teste_seg25");

async function aprovar(token: string, nome: string) {
  const { POST } = await import("@/app/api/publico/relatorios/[token]/aprovar/route");
  const req = new NextRequest("http://localhost/api/x", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome, cpf: "529.982.247-25", assinaturaUrl: PNG }) });
  const r: Response = await POST(req, { params: Promise.resolve({ token }) });
  return { status: r.status, json: await r.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("SEG-25 — aprovação pública do relatório atômica (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    prisma = await banco.subir();
    await import("@/app/api/publico/relatorios/[token]/aprovar/route");
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício Ltda", cnpj: "12.345.678/0001-90", email: "e@exemplo.test" } });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana (fictícia)", email: "a@exemplo.test", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11.222.333/0001-81" } });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-1", clienteId: "c1", criadoPorId: "u1", descricao: "Preventiva", status: "CONCLUIDA" } });
    await prisma.relatorioOs.createMany({ data: [
      { id: "r1", empresaId: "e1", ordemServicoId: "os1", numero: "REL-1", mesReferencia: 12, anoReferencia: 2026, tokenPublico: "tok-rel-1", escopo: "GERAL", status: "ENVIADO" },
      { id: "r2", empresaId: "e1", ordemServicoId: "os1", numero: "REL-2", mesReferencia: 12, anoReferencia: 2026, tokenPublico: "tok-rel-2", escopo: "GERAL", status: "ENVIADO" },
    ] });
  }, 240_000);

  afterAll(() => banco.descer());

  it("dois envios ao mesmo tempo: só um aprova; o outro recebe \"já aprovado\" e não troca quem assinou", async () => {
    const rs = await Promise.all([aprovar("tok-rel-1", "Maria Primeira"), aprovar("tok-rel-1", "João Segundo")]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    const perdedor = rs.find((r) => r.status === 409)!;
    expect(perdedor.json.erro).toBe("Relatório já aprovado");
    const vencedor = rs[0].status === 200 ? "Maria Primeira" : "João Segundo";
    const r = await prisma.relatorioOs.findUnique({ where: { id: "r1" }, select: { status: true, assinadoPor: true } });
    expect(r).toEqual({ status: "APROVADO", assinadoPor: vencedor });
  });

  it("um envio só continua aprovando como antes; o segundo, depois, recebe \"já aprovado\"", async () => {
    expect((await aprovar("tok-rel-2", "Maria Souza")).status).toBe(200);
    const de_novo = await aprovar("tok-rel-2", "Outra Pessoa");
    expect([de_novo.status, de_novo.json.erro]).toEqual([409, "Relatório já aprovado"]);
    expect((await prisma.relatorioOs.findUnique({ where: { id: "r2" }, select: { assinadoPor: true } })).assinadoPor).toBe("Maria Souza");
  });

  it("P6-4: OS marcada como garantia depois que o link saiu: a aprovação vale e não gera fatura nem conta", async () => {
    await prisma.ordemServico.createMany({ data: [
      { id: "osG", empresaId: "e1", numero: "OS-2", clienteId: "c1", criadoPorId: "u1", descricao: "Retorno", status: "CONCLUIDA", emGarantia: true },
      { id: "osN", empresaId: "e1", numero: "OS-3", clienteId: "c1", criadoPorId: "u1", descricao: "Conserto", status: "CONCLUIDA" },
    ] });
    const rel = (id: string, ordemServicoId: string) => ({ id, empresaId: "e1", ordemServicoId, numero: id, mesReferencia: 12, anoReferencia: 2026, tokenPublico: `tok-${id}`, escopo: "MEDICAO_COMPLETA" as const, valorFinanceiro: 350, status: "ENVIADO" as const });
    await prisma.relatorioOs.createMany({ data: [rel("rG", "osG"), rel("rN", "osN")] });
    expect([(await aprovar("tok-rG", "Maria Souza")).status, (await aprovar("tok-rN", "Maria Souza")).status]).toEqual([200, 200]);
    const rs = await prisma.relatorioOs.findMany({ where: { id: { in: ["rG", "rN"] } }, orderBy: { id: "asc" }, select: { status: true, medicaoId: true } });
    expect(rs.map((r: any) => [r.status, !!r.medicaoId])).toEqual([["APROVADO", false], ["APROVADO", true]]);
    expect(await prisma.contaReceber.count({ where: { empresaId: "e1" } })).toBe(1);
  });
});

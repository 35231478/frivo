/**
 * Um mês de quem cobra (A1): o cliente com dois contratos, um com ISS retido e outro sem, era cobrado a mais. As notas
 * saíam separadas e certas, e a conta a receber do contrato que retém saía pelo valor cheio. Rotas e Prisma reais.
 *   PG_TESTE_URL="postgresql://ci:ci@localhost:5432/ci" npx vitest run tests/unit/fatura-retencao-diferente-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_fatura_retencao_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
const email = vi.hoisted(() => ({ enviarMedicao: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
// getEmailsCobranca: a prévia da NFS-e sugere os e-mails do cliente (#1338, lib/nfse/emails-server)
vi.mock("@/lib/email", () => ({ getEmailsCobranca: vi.fn(async () => []), enviarMedicao: email.enviarMedicao, enviarBoleto: vi.fn(async () => ({ ok: true })), enviarConfirmacaoPagamento: vi.fn(async () => {}) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const logar = (empresaId = "e1", permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};

async function chamar(rota: string, metodo: string, corpo?: unknown, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${query}`, {
    method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({}) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json().catch(() => null) : null };
}
const aFaturar = (competencia?: string) => chamar("faturar-mes", "GET", undefined, competencia ? `?competencia=${competencia}` : "");
const gerar = (competencia: string, clientes: { clienteId: string; chaves: string[] }[]) => chamar("faturar-mes", "POST", { competencia, clientes });

vi.setConfig({ testTimeout: 90_000 });
const cent = (v: unknown) => Math.round(Number(v) * 100);

describe.skipIf(!URL_PG)("Faturar o mês: cliente com um contrato que retém ISS e outro que não (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const contrato = async (clienteId: string, valorMensal: number, servicoId: string, extra: Record<string, unknown> = {}) => {
    const r = await chamar("contratos", "POST", {
      numero: `CT-${String(++n).padStart(3, "0")}`, clienteId, tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", valorMensal, servicoId,
      dataInicio: "2026-11-01", dataFim: "2027-10-31", diaFaturamento: 5, ...extra,
    });
    expect(r.status).toBe(201);
    return r.json as { id: string; numero: string };
  };
  const osSolta = async (clienteId: string, valor: number, servicoId: string, dados: Record<string, unknown> = {}) => {
    const os = await prisma.ordemServico.create({ data: {
      empresaId: "e1", numero: `OS-2026-${String(++n).padStart(4, "0")}`, clienteId, criadoPorId: "uA", status: "CONCLUIDA", origem: "MANUAL",
      descricao: "Limpeza", dataConclusao: new Date("2026-11-20T15:00:00Z"), ...dados,
    } });
    await prisma.osItemOrcamento.create({ data: { ordemServicoId: os.id, descricao: "Limpeza", quantidade: 1, valorUnitario: valor, valorTotal: valor, executado: true, servicoId } });
    return os;
  };
  const doCliente = async (clienteId: string) => (await aFaturar("2026-11")).json.clientes.find((c: any) => c.id === clienteId);
  const faturasDe = (clienteId: string) => prisma.medicao.findMany({
    where: { clienteId, status: { not: "CANCELADA" } }, orderBy: { numero: "asc" },
    include: { contasReceber: { select: { valor: true, contratoId: true, status: true } }, itens: { select: { valorTotal: true, ordemServicoId: true } } },
  });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=12`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["faturar-mes", "contratos", "medicoes/gerar-mes"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", issAliquota: 5, faturarEsperaConferencia: false } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" } });
    await prisma.servico.createMany({ data: [
      { id: "sLivre", empresaId: "e1", nome: "Manutenção", codigo: "MANU01", codigoLc116: "14.01", aliquotaISS: 5 },
      { id: "sRetem", empresaId: "e1", nome: "PMOC", codigo: "PMOC01", codigoLc116: "14.01", aliquotaISS: 5, issRetido: true },
    ] });
    await prisma.cliente.createMany({ data: ["c1", "c2", "c3", "c4", "c5"].map((id, i) => ({
      id, empresaId: "e1", nome: `Cliente ${id}`, cpfCnpj: `1122233300${i}181`, diaFaturamento: 10, ...(id === "c5" ? { tipoFaturamento: "FATURA_UNICA" } : {}),
    })) });
    logar();
  }, 180_000);

  afterAll(async () => {
    if (!prisma) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  it("duas faturas: a conta do contrato que retém sai líquida, a do outro sai cheia, e o retido é o que a tela prometeu", async () => {
    const a = await contrato("c1", 1892, "sRetem");
    const b = await contrato("c1", 678, "sLivre");
    const tela = await doCliente("c1");
    const prometido = tela.linhas.reduce((s: number, l: any) => s + cent(l.retencoes), 0);
    expect(prometido).toBe(9460);
    const r = await gerar("2026-11", [{ clienteId: "c1", chaves: tela.linhas.map((l: any) => l.chave) }]);
    expect(r.json.faturas).toHaveLength(2);
    expect(r.json.fora).toEqual([]);
    expect(cent(r.json.total)).toBe(257000);

    const faturas = await faturasDe("c1");
    expect(faturas.map((f: any) => [cent(f.valorLiquido), cent(f.valorRetencoes)])).toEqual([[189200, 9460], [67800, 0]]);
    const conta = (id: string) => faturas.flatMap((f: any) => f.contasReceber).filter((c: any) => c.contratoId === id).map((c: any) => cent(c.valor));
    expect(conta(a.id)).toEqual([179740]);
    expect(conta(b.id)).toEqual([67800]);

    // De novo: nada se cobra duas vezes
    const outra = await gerar("2026-11", [{ clienteId: "c1", chaves: tela.linhas.map((l: any) => l.chave) }]);
    expect(outra.json.faturas).toEqual([]);
    expect(await faturasDe("c1")).toHaveLength(2);
  });

  it("três pedidos ao mesmo tempo: as mesmas duas faturas", async () => {
    await contrato("c2", 500, "sRetem");
    await contrato("c2", 300, "sLivre");
    const chaves = (await doCliente("c2")).linhas.map((l: any) => l.chave);
    await Promise.all([1, 2, 3].map(() => gerar("2026-11", [{ clienteId: "c2", chaves }])));
    const faturas = await faturasDe("c2");
    expect(faturas.map((f: any) => cent(f.valorLiquido)).sort()).toEqual([30000, 50000]);
    expect(faturas.flatMap((f: any) => f.contasReceber).reduce((s: number, c: any) => s + cent(c.valor), 0)).toBe(77500);
  });

  it("contratos iguais: segue uma fatura só, com a retenção sobre o total", async () => {
    await contrato("c3", 1000, "sRetem");
    await contrato("c3", 200, "sRetem");
    const chaves = (await doCliente("c3")).linhas.map((l: any) => l.chave);
    expect((await gerar("2026-11", [{ clienteId: "c3", chaves }])).json.faturas).toHaveLength(1);
    const [f] = await faturasDe("c3");
    expect([cent(f.valorRetencoes), f.contasReceber.reduce((s: number, c: any) => s + cent(c.valor), 0)]).toEqual([6000, 114000]);
  });

  it("a OS que retém sai à parte da mensalidade que não retém, dentro ou fora do contrato", async () => {
    const ct = await contrato("c4", 800, "sLivre", { faturamentoAdicionais: "CONSOLIDADO" });
    const dentro = await osSolta("c4", 100, "sRetem", { contratoId: ct.id });
    const fora = await osSolta("c4", 60, "sRetem");
    const chaves = (await doCliente("c4")).linhas.map((l: any) => l.chave);
    expect((await gerar("2026-11", [{ clienteId: "c4", chaves }])).json.faturas).toHaveLength(2);
    const faturas = await faturasDe("c4");
    expect(faturas.map((f: any) => [cent(f.valorLiquido), cent(f.valorRetencoes)])).toEqual([[80000, 0], [16000, 800]]);
    expect(faturas[1].itens.map((i: any) => i.ordemServicoId).sort()).toEqual([dentro.id, fora.id].sort());
    expect(faturas[0].itens.every((i: any) => !i.ordemServicoId)).toBe(true);
  });

  it("Gerar medições do mês: o mesmo, também no cliente de fatura única", async () => {
    await contrato("c5", 1000, "sRetem");
    await contrato("c5", 400, "sLivre");
    const r = await chamar("medicoes/gerar-mes", "POST", { mes: 11, ano: 2026 });
    expect(r.status).toBe(200);
    expect((await faturasDe("c5")).map((f: any) => [cent(f.valorLiquido), cent(f.valorRetencoes)])).toEqual([[100000, 5000], [40000, 0]]);
    expect((await chamar("medicoes/gerar-mes", "POST", { mes: 11, ano: 2026 })).status).toBe(200);
    expect(await faturasDe("c5")).toHaveLength(2);
  });
});

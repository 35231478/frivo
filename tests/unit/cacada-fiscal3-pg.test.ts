/**
 * Caçada fiscal, 3ª volta (docs/varredura/cacada-fiscal3.md). Rotas e serviços reais, PostgreSQL real.
 *  - FC3-3: o próximo número da série não volta para um número já usado (antes: aceito, e toda emissão dava 500);
 *  - FC3-6: o contrato cuja cobrança virou perda ou foi renegociada não aparece como "Pago" na Situação dos contratos;
 *  - FC3-9: as pendências da emissão levam à aba certa da NF-e de produto (antes: o link perdia a aba);
 *  - FC3-10: valores fora do tamanho da nota são recusados na validação (antes: erro 500 na emissão).
 *   PG_TESTE_URL=… npx vitest run tests/unit/cacada-fiscal3-pg --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { entradaNfeSchema, reenvioNfeSchema } from "@/lib/nfe/entrada-nfe";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cacada_fiscal3_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

vi.setConfig({ testTimeout: 60_000 });

describe("Caçada fiscal 3: FC3-10, limites da NF-e", () => {
  const base = { origem: { tipo: "RECEITA" as const, id: "r1" } };
  const msg = (r: { success: boolean; error?: { issues: { message: string }[] } }) => (r.success ? null : r.error!.issues[0].message);
  it("frete, quantidade, preço, volumes e o total acima da coluna: recusados com a mensagem", () => {
    expect(entradaNfeSchema.safeParse({ ...base, valorFrete: 100, linhas: [{ produtoId: "p", quantidade: 2, valorUnitario: 10 }] }).success).toBe(true);
    expect(msg(entradaNfeSchema.safeParse({ ...base, valorFrete: 1e10 }))).toBe("Valor alto demais para a nota: confira os números.");
    expect(msg(entradaNfeSchema.safeParse({ ...base, linhas: [{ produtoId: "p", quantidade: 1e8, valorUnitario: 1 }] }))).toBe("Valor alto demais para a nota: confira os números.");
    expect(msg(entradaNfeSchema.safeParse({ ...base, linhas: [{ produtoId: "p", quantidade: 2000, valorUnitario: 9_999_999 }] }))).toBe("Valor alto demais para a nota: confira os números.");
    expect(msg(entradaNfeSchema.safeParse({ ...base, transporte: { volumesQuantidade: 3e9 } }))).toBe("Quantidade de volumes: um número inteiro de 0 a 999.999.");
    const metade = { produtoId: "p", quantidade: 1, valorUnitario: 6_000_000_000 };
    expect(msg(reenvioNfeSchema.safeParse({ linhas: [metade, metade] }))).toBe("Valor alto demais para a nota: confira os números.");
  });
});

describe.skipIf(!URL_PG)("Caçada fiscal 3 (PostgreSQL real)", () => {
  let prisma: any;
  let colecao: typeof import("@/app/api/cadastros/[entidade]/route");
  let item: typeof import("@/app/api/cadastros/[entidade]/[id]/route");
  const ctx = (entidade: string, id?: string) => ({ params: Promise.resolve<Record<string, string>>(id ? { entidade, id } : { entidade }) });
  const req = (url: string, method = "GET", corpo?: unknown) =>
    new NextRequest(`http://localhost${url}`, { method, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const editar = async (id: string, corpo: unknown) => {
    const r = await item.PATCH(req(`/api/cadastros/series-nfe/${id}`, "PATCH", corpo), ctx("series-nfe", id));
    return { status: r.status, corpo: await r.json() };
  };
  const criar = async (corpo: unknown) => {
    const r = await colecao.POST(req("/api/cadastros/series-nfe", "POST", corpo), ctx("series-nfe"));
    return { status: r.status, corpo: await r.json() };
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    colecao = await import("@/app/api/cadastros/[entidade]/route");
    item = await import("@/app/api/cadastros/[entidade]/[id]/route");
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total (fictícia)", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital Central", cpfCnpj: "11222333000181" } });
    sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("FC3-3: série 1 já usou 1 e 2; voltar o próximo para 2 é recusado, 3 ou mais passa; série nova não começa num número usado", async () => {
    const lista = (await (await colecao.GET(req("/api/cadastros/series-nfe?ativo=todos"), ctx("series-nfe"))).json()) as any[];
    const s1 = lista[0];
    const nota = {
      empresaId: "e1", clienteId: "c1", origem: "RECEITA", naturezaNome: "Venda", ambiente: "HOMOLOGACAO", serie: 1, status: "CONCLUIDO",
      destNome: "Hospital Central", destCpfCnpj: "11222333000181", destIndicadorIe: 9, destUf: "SP", valorProdutos: 10, valorTotal: 10,
    };
    for (const numero of [1, 2]) await prisma.notaFiscalProduto.create({ data: { ...nota, numero } });
    await prisma.nfeSerie.update({ where: { id: s1.id }, data: { proximoNumero: 3 } });
    const volta = await editar(s1.id, { proximoNumero: 2 });
    expect([volta.status, volta.corpo.erro]).toEqual([422, "A série 1 já usou até o número 2: o próximo precisa ser 3 ou mais."]);
    expect((await prisma.nfeSerie.findUnique({ where: { id: s1.id } })).proximoNumero).toBe(3);
    expect((await editar(s1.id, { proximoNumero: 10 })).status).toBe(200);
    // a série 5 tinha notas de antes (série apagada à mão no banco): a nova não pode começar no 1
    await prisma.notaFiscalProduto.create({ data: { ...nota, serie: 5, numero: 7 } });
    expect((await criar({ serie: 5, proximoNumero: 1 })).status).toBe(422);
    expect((await criar({ serie: 5, proximoNumero: 8 })).status).toBe(201);
  });

  it("FC3-6: cobrança em perda e cobrança renegociada: o contrato fica em \"Perda ou renegociado\", não em Pago", async () => {
    await prisma.contrato.createMany({ data: [
      { id: "k1", empresaId: "e1", clienteId: "c1", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-01-01T12:00:00Z"), valorMensal: 1000 },
      { id: "k2", empresaId: "e1", clienteId: "c1", numero: "CT-2", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-01-01T12:00:00Z"), valorMensal: 800 },
      { id: "k3", empresaId: "e1", clienteId: "c1", numero: "CT-3", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-01-01T12:00:00Z"), valorMensal: 300 },
    ] });
    let n = 0;
    const conta = (contratoId: string | null, valor: number, status: string, extra: object = {}) => prisma.contaReceber.create({ data: {
      empresaId: "e1", clienteId: "c1", contratoId, numero: `CR-${++n}`, descricao: "Mensalidade", valor, status,
      dataVencimento: new Date("2026-10-10T12:00:00Z"), ...extra,
    } });
    await conta("k1", 1000, "PERDA", { valorPerda: 1000 });
    const nova = await conta(null, 820, "A_RECEBER");
    await conta("k2", 800, "RENEGOCIADO", { renegociadaEmId: nova.id });
    await conta("k3", 300, "RECEBIDO", { valorRecebido: 300 });
    const { situacaoContratosDaEmpresa } = await import("@/lib/financeiro/situacao-contratos-server");
    const s = await situacaoContratosDaEmpresa("e1", { periodo: "ano", ref: "2026-06-01" }, new Date("2026-12-22T15:00:00Z"));
    expect(s.linhas.map((l) => [l.numero, l.situacao, l.recebido])).toEqual([["CT-1", "perda", 0], ["CT-2", "perda", 0], ["CT-3", "pago", 300]]);
    expect(s.porSituacao.perda).toEqual({ contratos: 2, valor: 1800 });
    expect(s.porSituacao.pago).toEqual({ contratos: 1, valor: 300 });
  });

  it("FC3-9: sem regra fiscal e sem série, os links das pendências já levam a aba (nfe=regras, nfe=series)", async () => {
    await prisma.produto.create({ data: { id: "pR", empresaId: "e1", nome: "Filtro G4", ncm: "84213990" } });
    await prisma.contaReceber.create({ data: { id: "crN", empresaId: "e1", clienteId: "c1", numero: "CR-NFE", descricao: "Venda", valor: 10, status: "A_RECEBER", dataVencimento: new Date("2026-12-30T12:00:00Z") } });
    await prisma.regraFiscalProduto.deleteMany({ where: { empresaId: "e1" } });
    const { propostaNfe } = await import("@/lib/nfe/emissao-nfe-server");
    const r = await propostaNfe("e1", { origem: { tipo: "RECEITA", id: "crN" }, serieId: "nao-existe", linhas: [{ produtoId: "pR", quantidade: 1, valorUnitario: 10 }] } as any);
    const link = (rotulo: string) => r.pendencias.find((p) => p.rotuloLink === rotulo)?.link;
    expect(link("Abrir as regras fiscais")).toBe("/configuracoes?aba=comercial&secao=nfe-produto&nfe=regras");
    expect(link("Abrir Série e numeração")).toBe("/configuracoes?aba=comercial&secao=nfe-produto&nfe=series");
  });
});

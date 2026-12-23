/**
 * Prova geral dos pacotes (sexta rodada): o que se perdia de um módulo para o outro. Rotas reais, Prisma real, PostgreSQL real:
 *  - fatura avulsa que vence no mês seguinte: a receita fica no mês da fatura (DRE e Margem), não no do vencimento;
 *  - a nota da fatura do orçamento aparece na OS que nasceu dele;
 *  - o equipamento escolhido no chamado vai com a primeira atividade criada pelo escritório;
 *  - a conta da compra recebida sem nota nasce com a competência do recebimento.
 *   PG_TESTE_URL=postgresql://frivo:frivo@localhost:5432/postgres npx vitest run tests/unit/prova-geral-ligacoes-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { hojeDiaCivil } from "@/lib/fuso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_prova_geral_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/eventos", async (orig) => ({ ...(await orig<object>()), agendarPush: () => {} }));
vi.setConfig({ testTimeout: 60_000 });

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${query}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("Prova geral: ligações entre módulos (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@ficticio.test", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictícia", cnpj: "12345678000190", email: "e@ficticio.test" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@ficticio.test", senha: "x" } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Carlos Fictício", cpf: "1", telefone: "1" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Clínica Fictícia", cpfCnpj: "11222333000181" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    await prisma.equipamento.create({ data: { id: "eq1", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "M", nome: "Split da recepção" } });
    await prisma.produto.create({ data: { id: "p1", empresaId: "e1", codigo: 1, nome: "Capacitor (fictício)", unidade: "un" } });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Fornecedor Fictício" } });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("orçamento → OS → fatura que vence no mês seguinte: receita no mês da fatura, e a nota aparece na OS", async () => {
    const hoje = hojeDiaCivil();
    const vencimento = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() + 1, 15));
    const orc = await prisma.orcamento.create({ data: {
      empresaId: "e1", codigo: "ORC-1", nome: "Troca de capacitor", clienteId: "c1", criadoPorId: "uA", status: "APROVADO", tokenPublico: "tok-1", totalGeral: 320, totalServicos: 320,
      servicos: { create: [{ descricao: "Troca", quantidade: 1, valorUnitario: 320, valorTotal: 320, ordem: 0 }] },
    } });
    const os = await prisma.ordemServico.create({ data: { empresaId: "e1", numero: "OS-1", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Do orçamento", orcamentoOrigemId: orc.id } });
    const medicao = await prisma.medicao.create({ data: {
      empresaId: "e1", clienteId: "c1", numero: "MED-1", tipo: "ADICIONAL", mes: hoje.getUTCMonth() + 1, ano: hoje.getUTCFullYear(), descricao: "Fatura do orçamento", status: "NF_EMITIDA",
      valorTotal: 320, valorLiquido: 320, dataVencimento: vencimento, tokenPublico: "tok-m",
      itens: { create: [{ tipo: "SERVICO", descricao: "Troca", quantidade: 1, valorUnitario: 320, valorTotal: 320, ordem: 0, orcamentoId: orc.id }] },
    } });
    const { gerarContaReceberDaMedicao } = await import("@/lib/financeiro-server");
    await gerarContaReceberDaMedicao(medicao.id);
    const conta = await prisma.contaReceber.findFirstOrThrow({ where: { medicaoId: medicao.id } });
    expect(conta).toMatchObject({ dataCompetencia: hoje, refMes: null, refAno: null, dataVencimento: vencimento });

    await prisma.notaFiscal.create({ data: {
      empresaId: "e1", medicaoId: medicao.id, clienteId: "c1", origem: "MEDICAO", ambiente: "HOMOLOGACAO", status: "CONCLUIDO", grupo: "g",
      valorServicos: 320, discriminacao: "Troca", tomadorCpfCnpj: "11222333000181", tomadorNome: "Clínica Fictícia",
    } as any });
    const r = await chamar("fiscal/notas", "GET", {}, undefined, `?osId=${os.id}`);
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.notas.map((n: any) => n.medicao?.numero)).toEqual(["MED-1"]);
  });

  it("chamado com equipamento: a primeira atividade criada pelo escritório leva o equipamento; a segunda, não", async () => {
    const os = await prisma.ordemServico.create({ data: { empresaId: "e1", numero: "OS-2", clienteId: "c1", unidadeId: "un1", equipamentoId: "eq1", criadoPorId: "uA", descricao: "Split pingando" } });
    const criar = () => chamar("ordens/[id]/atividades", "POST", { id: os.id }, { titulo: "Visita", tecnicoId: "t1" });
    expect((await criar()).status).toBe(201);
    const vinculos = () => prisma.atividadeEquipamento.findMany({ where: { atividade: { ordemServicoId: os.id } }, select: { equipamentoId: true } });
    expect(await vinculos()).toEqual([{ equipamentoId: "eq1" }]);
    expect((await criar()).status).toBe(201);
    expect(await vinculos()).toHaveLength(1);
  });

  it("compra recebida sem nota em 2 parcelas: a despesa inteira é do dia do recebimento", async () => {
    const pedido = await prisma.pedidoCompraInterno.create({ data: { empresaId: "e1", numero: "PCI-1", solicitanteId: "uA", fornecedorId: "f1", status: "COTANDO", itens: { create: [{ produtoId: "p1", descricao: "Capacitor", quantidade: 2 }] } } , include: { itens: true } });
    const { receberPedido } = await import("@/lib/compras/recebimento-server");
    await receberPedido({ empresaId: "e1", usuarioId: "uA", pedidoId: pedido.id, corpo: { itens: [{ pedidoItemId: pedido.itens[0].id, quantidade: 2, valorUnitario: 48 }], parcelas: 2, primeiroVencimento: "2099-01-10", intervalo: "mensal" } as any });
    const contas = await prisma.contaPagar.findMany({ where: { empresaId: "e1", recebimentoCompraId: { not: null } }, select: { dataCompetencia: true, valorTotal: true } });
    expect(contas.map((c: any) => [c.dataCompetencia, Number(c.valorTotal)])).toEqual([[hojeDiaCivil(), 48], [hojeDiaCivil(), 48]]);
  });
});

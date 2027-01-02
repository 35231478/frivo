/**
 * ENTRADA NO ORÇAMENTO (01/01) — com PostgreSQL real, pelas rotas de verdade: o orçamento grava a entrada, o documento do
 * cliente diz os vencimentos e a cobrança nasce com os mesmos valores e datas (na aprovação, no Faturar e no Faturar da
 * OS). Sem entrada, a cobrança é a de sempre.
 *   PG_TESTE_URL="postgresql://ci:ci@localhost:5432/ci" npx vitest run tests/unit/orcamento-entrada-pg --fileParallelism=false
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { permissoesTotais } from "@/lib/permissoes";
import { chaveDiaCivil, chaveHojeBR } from "@/lib/fuso";
import { formatarData, formatarMoeda } from "@/lib/utils";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_orcamento_entrada_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => new Map() }));
vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("entrada no orçamento (banco)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  const req = (url: string, metodo: string, corpo?: unknown) =>
    new NextRequest(`http://localhost${url}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
  const plano = (d0 = 0) => [
    { vencimento: chaveHojeBR(d0), valor: 300, entrada: { tipo: "PERCENTUAL", valor: 30 } },
    { vencimento: chaveHojeBR(30), valor: 233.35 }, { vencimento: chaveHojeBR(60), valor: 233.33 }, { vencimento: chaveHojeBR(90), valor: 233.33 },
  ];
  const corpo = (extra: Record<string, unknown> = {}) => ({
    nome: "Instalação de split", clienteId: "c1", tipo: "COMUM",
    servicos: [{ catalogoId: "s1", descricao: "Instalação de split", quantidade: 1, valorUnitario: 1000.01, valorTotal: 1000.01 }],
    produtos: [], ordensServicoIds: [], descontoServicos: 0, tipoDescontoServicos: "VALOR", descontoProdutos: 0, tipoDescontoProdutos: "VALOR", ...extra,
  });
  async function criar(extra: Record<string, unknown> = {}) {
    const { POST } = await import("@/app/api/orcamentos/route");
    const res = await POST(req("/api/orcamentos", "POST", corpo(extra)));
    expect(res.status).toBe(201);
    return (await res.json()).id as string;
  }
  async function aprovar(id: string) {
    const { POST } = await import("@/app/api/orcamentos/[id]/aprovacao-equipe/route");
    const res = await POST(req(`/api/orcamentos/${id}/aprovacao-equipe`, "POST", { nome: "Carlos", canal: "TELEFONE" }), ctx(id));
    expect(res.status).toBe(200);
    return (await res.json()).gerado.cobranca;
  }
  async function cobrado(medicaoId: string) {
    const contas = await prisma.contaReceber.findMany({ where: { empresaId: "e1", lancamento: { medicaoId } }, orderBy: { parcelaNumero: "asc" } });
    return contas.map((c) => ({ vencimento: chaveDiaCivil(c.dataVencimento!), valor: Number(c.valor) }));
  }
  /** O documento que o cliente abre no link e imprime */
  async function documento(id: string) {
    const { OrcamentoDocumento } = await import("@/components/orcamento/orcamento-documento");
    const o = await prisma.orcamento.findUniqueOrThrow({ where: { id }, include: { servicos: true, produtos: true, despesas: true, cliente: true, empresa: true } });
    const html = renderToStaticMarkup(createElement(OrcamentoDocumento as any, { orcamento: o, empresa: o.empresa, cliente: o.cliente, versao: "cliente" }));
    return html.replace(/<[^>]+>/g, "|").replace(/&nbsp;|\u00a0/g, " ");
  }
  const lido = (linhas: { vencimento: string | null; valor: number }[]) =>
    linhas.map((l, i) => `${i === 0 ? "Entrada" : `${i + 1}/${linhas.length}`} · ${formatarData(l.vencimento!)} · ${formatarMoeda(l.valor)}`.replace(/\u00a0/g, " "));

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    vi.resetModules();
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Teste", cnpj: "12345678000190", email: "e1@ficticio.test" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@ficticio.test", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11222333000181", tipoPessoa: "JURIDICA" } });
    await prisma.servico.create({ data: { id: "s1", empresaId: "e1", nome: "Instalação de split", valorPadrao: 1000.01 } });
    sessao.atual = { user: { id: "u1", name: "Ana", email: "ana@ficticio.test", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("o cliente lê a entrada e cada vencimento, e a cobrança nasce igual", async () => {
    const id = await criar({ parcelasPlano: plano(), parcelas: 3 });
    const antes = await documento(id);
    const c = await aprovar(id);
    expect(c.feito).toBe("criada");
    const contas = await cobrado(c.id);
    expect(contas).toEqual(plano().map(({ vencimento, valor }) => ({ vencimento, valor })));
    for (const linha of lido(contas)) { expect(antes).toContain(linha); expect(await documento(id)).toContain(linha); }
    expect(antes).toContain("Entrada de R$ 300,00 (30%) + 3 parcelas");
  });

  it("a data da entrada passou antes da aprovação: vence no dia da aprovação, e o link já diz isso", async () => {
    const id = await criar({ parcelasPlano: plano(-5) });
    const antes = await documento(id);
    const contas = await cobrado((await aprovar(id)).id);
    expect(contas.map((c) => c.vencimento)).toEqual([0, 30, 60, 90].map((d) => chaveHojeBR(d)));
    for (const linha of lido(contas)) expect(antes).toContain(linha);
  });

  it("Faturar manual: sem escolher parcelas, sai como no orçamento; escolhendo à vista, uma conta só", async () => {
    await prisma.configuracao.upsert({ where: { empresaId: "e1" }, update: { aprovacaoGeraCobranca: false }, create: { empresaId: "e1", aprovacaoGeraCobranca: false } });
    try {
      const { POST } = await import("@/app/api/orcamentos/[id]/faturar/route");
      const a = await criar({ parcelasPlano: plano() }), b = await criar({ parcelasPlano: plano() });
      await aprovar(a); await aprovar(b);
      const r = await (await POST(req("/x", "POST"), ctx(a))).json();
      expect(await cobrado(r.id)).toEqual(plano().map(({ vencimento, valor }) => ({ vencimento, valor })));
      const s = await (await POST(req("/x", "POST", { parcelamento: { quantidade: 1 } }), ctx(b))).json();
      expect(await cobrado(s.id)).toEqual([]);
      expect(await prisma.contaReceber.count({ where: { medicaoId: s.id } })).toBe(1);
      // A OS gerada do orçamento diz a mesma condição no Faturar dela
      const os = await prisma.ordemServico.findFirst({ where: { orcamentoOrigemId: a } });
      const { GET } = await import("@/app/api/ordens/[id]/condicao-pagamento/route");
      const condicao = await (await GET(req("/x", "GET"), ctx(os!.id))).json();
      expect({ ...condicao, entrada: condicao.entrada.replace(/\u00a0/g, " ") }).toEqual({ parcelas: 4, entrada: "Entrada de R$ 300,00 (30%) + 3 parcelas" });
    } finally {
      await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { aprovacaoGeraCobranca: true } });
    }
  });

  it("o formulário reabre com 3 parcelas do saldo; os itens mudam e a porcentagem é refeita", async () => {
    const id = await criar({ parcelasPlano: plano() });
    const { PUT } = await import("@/app/api/orcamentos/[id]/route");
    const dobro = corpo({ parcelasPlano: plano(), servicos: [{ catalogoId: "s1", descricao: "Instalação de split", quantidade: 2, valorUnitario: 1000, valorTotal: 2000 }] });
    expect((await PUT(req("/x", "PUT", dobro), ctx(id))).status).toBe(200);
    const o = await prisma.orcamento.findUniqueOrThrow({ where: { id } });
    expect(o.parcelas).toBe(4);
    expect((o.parcelasPlano as any[]).map((p) => p.valor)).toEqual([600, 466.68, 466.66, 466.66]);
    expect((o.parcelasPlano as any[])[0].entrada).toEqual({ tipo: "PERCENTUAL", valor: 30 });
  });

  it("o orçamento com entrada vale o total uma vez; virou proposta com valor combinado, a entrada sai e vale o combinado", async () => {
    const { somaDasNegociacoes } = await import("@/lib/orcamentos/valor-da-negociacao-server"), { valorDaNegociacao } = await import("@/lib/orcamentos/valor-da-negociacao"), { planoQueOClienteLe } = await import("@/lib/orcamentos/venda");
    const { PUT } = await import("@/app/api/orcamentos/[id]/route");
    const a = await criar({ parcelasPlano: plano() }), b = await criar({ parcelasPlano: plano() });
    const soma = async () => (await somaDasNegociacoes("e1", { id: { in: [a, b] } })).valor;
    expect(await soma()).toBe(2000.02);
    // O formulário da proposta manda o plano vazio (a cobrança é a do contrato)
    const r = await PUT(req("/x", "PUT", corpo({ tipo: "PROPOSTA_CONTRATO", parcelasPlano: null, valorMensal: 650, frequenciaContrato: "MENSAL", duracaoMeses: 12 })), ctx(b));
    expect(r.status, JSON.stringify(await r.clone().json())).toBe(200);
    const o = await prisma.orcamento.findUniqueOrThrow({ where: { id: b } });
    expect([o.tipo, planoQueOClienteLe(o), valorDaNegociacao(o)]).toEqual(["PROPOSTA_CONTRATO", null, 650]);
    expect(await soma()).toBe(1650.01);
  });

  it("orçamento feito dentro da OS, com \"Entrada + saldo na entrega\": o cliente lê uma condição só, e a cobrança sai igual", async () => {
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-900", clienteId: "c1", descricao: "Visita", status: "EM_ANDAMENTO", criadoPorId: "u1" } });
    const id = await criar({ ordensServicoIds: ["os1"], formaPagamento: "Entrada + saldo na entrega/conclusão", parcelasPlano: plano() });
    const antes = await documento(id);
    expect(antes).toContain("Entrada de R$ 300,00 (30%) + 3 parcelas");
    expect(antes).not.toContain("saldo na entrega");
    const c = await aprovar(id);
    expect(c.feito, JSON.stringify(c)).toBe("criada");
    const contas = await cobrado(c.id);
    expect(contas).toEqual(plano().map(({ vencimento, valor }) => ({ vencimento, valor })));
    for (const linha of lido(contas)) expect(antes).toContain(linha);
  });

  it("a entrada mudou com o link aberto: a página antiga não aprova, e a fatura mostra a entrada que o cliente leu", async () => {
    const { PUT } = await import("@/app/api/orcamentos/[id]/route"), { POST: enviar } = await import("@/app/api/orcamentos/[id]/enviar/route");
    const { POST: aprovarNoLink } = await import("@/app/api/publico/orcamentos/[token]/aprovar/route"), { versaoDoOrcamento } = await import("@/lib/publico/ja-respondido");
    const ler = (id: string) => prisma.orcamento.findUniqueOrThrow({ where: { id } });
    const id = await criar({ parcelasPlano: plano() });
    expect((await enviar(req("/x", "POST", { canal: "LINK" }), ctx(id))).status).toBe(200);
    const o = await ler(id), lida = versaoDoOrcamento(o);
    const responder = (versao: string) => aprovarNoLink(req("/x", "POST", { nome: "Carlos Lima", cpf: "123.456.789-09", versao, assinaturaUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=" }), { params: Promise.resolve({ token: o.tokenPublico! }) });
    // Mesmo total, entrada de 50%: o valor sozinho não diz que mudou
    const metade = [{ vencimento: chaveHojeBR(0), valor: 500.01, entrada: { tipo: "PERCENTUAL", valor: 50 } }, { vencimento: chaveHojeBR(30), valor: 500 }];
    const r = await PUT(req("/x", "PUT", corpo({ parcelasPlano: metade, parcelas: 1, reabrir: true })), ctx(id));
    expect(r.status, JSON.stringify(await r.clone().json())).toBe(200);
    expect((await responder(lida)).status).toBe(409); // em revisão na empresa
    expect((await enviar(req("/x", "POST", { canal: "LINK" }), ctx(id))).status).toBe(200);
    const novo = await ler(id); expect(Number(novo.totalGeral)).toBe(Number(o.totalGeral));
    const antiga = await responder(lida); expect([antiga.status, (await antiga.json()).versaoNova]).toEqual([409, true]);
    expect((await ler(id)).status).toBe("ENVIADO");
    const lido2 = await documento(id);
    expect((await responder(versaoDoOrcamento(novo))).status).toBe(200);
    const m = await prisma.medicao.findFirstOrThrow({ where: { empresaId: "e1" }, orderBy: { criadoEm: "desc" } });
    const contas = await cobrado(m.id);
    expect(contas.map((c) => c.vencimento)).toEqual([chaveHojeBR(0), chaveHojeBR(30)]);
    for (const linha of lido(contas)) expect(lido2).toContain(linha);
    const { parcelasDaFatura } = await import("@/lib/faturamento/parcelas-da-fatura");
    expect(await parcelasDaFatura(m)).toEqual(contas.map((c, i) => ({ numero: i + 1, total: 2, vencimento: formatarData(c.vencimento), valor: c.valor })));
  });

  it("sem entrada, nada muda: o plano de antes não aparece no link e a cobrança é a de sempre", async () => {
    const semMarca = plano(-5).map(({ vencimento, valor }) => ({ vencimento, valor }));
    const id = await criar({ parcelasPlano: semMarca });
    const doc = await documento(id);
    expect(doc).not.toContain("Entrada");
    expect(doc).not.toContain("Vencimentos");
    const contas = await cobrado((await aprovar(id)).id);
    expect(contas).toHaveLength(4);
    expect(contas[0].valor).toBe(250.01);
  });
});

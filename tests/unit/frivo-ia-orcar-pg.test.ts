/**
 * Frivo IA, "Orçamento pela conversa", no PostgreSQL real: a frase vira o cartão, cada preço diz de onde veio, nada é
 * gravado antes do Confirmar, e o Confirmar grava em rascunho pela rota da tela, com o total que o cartão mostrou.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/frivo-ia-orcar-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { type Permissoes } from "@/lib/permissoes";
import { comOpcao, montarEdicaoOrcar, planoDoCartao, type EdicaoOrcar, type FormularioOrcar } from "@/lib/ia/orcar";
import { AGORA, PESSOAS, ctxDe, semear, type Persona } from "./helpers/prova-ia/semente";
import { semearOrcar } from "./helpers/prova-ia/semente-orcar";
import { modeloSimulado } from "./helpers/prova-ia/modelo-simulado";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ia_orcar_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
const limpa = (s: string) => s.replace(/\u00a0/g, " ");
const FRASE = "instalação de 3 splits de 12 mil na clínica do Dr. João, 5 metros de linha cada";

describe.skipIf(!URL_PG)("Frivo IA: orçamento pela conversa (PostgreSQL real)", () => {
  let prisma: any;
  const segredoAntes = process.env.AUTH_SECRET;
  const entrar = (p: Persona, permissoes: Permissoes = PESSOAS[p].permissoes, role = PESSOAS[p].role, id = PESSOAS[p].usuarioId, empresaId = "e1") => {
    sessao.atual = { user: { id, name: PESSOAS[p].nome, email: "x@x.exemplo", empresaId, role, permissoes } };
  };
  const foto = async () => JSON.stringify(await Promise.all(["orcamento", "servicoOrcamento", "cliente", "servico", "produto", "ordemServico", "contaReceber"].map((t) => prisma[t]?.findMany({ orderBy: { id: "asc" } }))));
  async function pedir(pergunta: string, entrada: Record<string, unknown>, ctx = ctxDe("dono")) {
    const { responderPergunta } = await import("@/lib/ia/assistente");
    const antes = await foto();
    const { cliente, pedidos } = modeloSimulado([{ ferramenta: "preparar_orcamento", entrada }]);
    const r = await responderPergunta({ pergunta, ctx, cliente });
    expect(JSON.stringify([r, pedidos])).not.toContain("SIGILOSO");
    expect(await foto(), "o cartão não grava").toBe(antes);
    return { ...r, texto: limpa(r.resposta), p: r.propostas?.[0], pedidos };
  }
  async function confirmar(token: string, orcar?: EdicaoOrcar | Record<string, unknown>) {
    const mod = await import("@/app/api/ia/acoes/route");
    const res = await mod.POST(new NextRequest("http://localhost/api/ia/acoes", { method: "POST", body: JSON.stringify({ token, orcar }), headers: { "content-type": "application/json" } }));
    const json = await res.json().catch(() => null);
    return { status: res.status, json, texto: limpa(json?.feito?.texto ?? json?.erro ?? ""), linhas: (json?.feito?.linhas ?? []).map(limpa) };
  }
  const itemDe = (f: FormularioOrcar, k = 0) => { const i = f.itens[k]; return [i.nome, i.quantidade, i.preco, i.origem]; };
  const frase = () => pedir(FRASE, { cliente: "clínica do Dr. João", itens: [{ descricao: "instalação de split de 12 mil", quantidade: 3, metros: 5 }] });
  const novo = () => prisma.orcamento.findFirst({ where: { empresaId: "e1" }, orderBy: { criadoEm: "desc" }, include: { servicos: { include: { materiais: true }, orderBy: { ordem: "asc" } }, produtos: { orderBy: { ordem: "asc" } } } });

  beforeAll(async () => {
    process.env.AUTH_SECRET = "segredo-de-teste";
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    prisma = (await import("@/lib/prisma")).prisma;
    await import("@/app/api/ia/acoes/route");
  });
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: AGORA });
    await prisma.$executeRawUnsafe(`TRUNCATE "${SCHEMA}".empresas CASCADE`);
    await semear(prisma);
    await semearOrcar(prisma);
    entrar("dono");
  });
  afterAll(async () => {
    vi.useRealTimers();
    if (segredoAntes === undefined) delete process.env.AUTH_SECRET; else process.env.AUTH_SECRET = segredoAntes;
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  it("a frase do Edione: cliente, item, quantidade, metros e preço do cadastro no cartão", async () => {
    const r = await frase();
    expect(r.texto).toBe("Preparei: Novo orçamento. O cartão está abaixo para conferir e confirmar.");
    const f = r.p!.orcar!;
    expect([f.cliente.nome, f.unidadeId, itemDe(f), f.itens[0].metros]).toEqual(["Clínica do Dr. João", "unj", ["Instalação de split hi-wall 12.000 BTU/h", 3, 650, "CADASTRO"], { linha: 5, padrao: 3, valor: 80 }]);
    expect(r.p!.linhas.map(limpa)).toEqual(["Cliente: Clínica do Dr. João", "Local: Consultórios", "Instalação de split hi-wall 12.000 BTU/h (5 m de linha): 3 x R$ 650,00", "Total: R$ 2.430,00"]);
    // O modelo não recebe o cartão nem o selo
    expect(JSON.stringify(r.pedidos)).not.toMatch(/opcoes|valorVendaUnit/);
    expect(JSON.stringify(r.pedidos)).not.toContain(r.p!.token);
  });

  it("Confirmar grava em rascunho com o que está no cartão, e o total é o que ele mostrou", async () => {
    const { p } = await frase();
    const edicao = montarEdicaoOrcar({ ...p!.orcar!, prazo: "5 dias úteis", garantiaServico: "90 dias", descricao: "Três consultórios" })!;
    const r = await confirmar(p!.token, edicao);
    expect(r.status, r.texto).toBe(200);
    const o = await novo();
    expect([o.status, o.enviadoEm, Number(o.totalGeral), o.clienteId, o.unidadeId, o.prazoExecucao, o.garantiaServico, o.descricao]).toEqual(["RASCUNHO", null, edicao.total, "cj", "unj", "5 dias úteis", "90 dias", "Três consultórios"]);
    const s = o.servicos[0];
    expect([s.descricao, Number(s.quantidade), Number(s.valorTotal), Number(s.metrosLinha), s.materiais.length]).toEqual(["Instalação de split hi-wall 12.000 BTU/h — Inclui vácuo e teste", 3, 2430, 5, 2]);
    expect(Number(s.materiais.find((m: any) => m.produtoId === "ptubo").quantidade)).toBe(15); // 5 m em cada um dos 3
    expect(r.linhas).toEqual(expect.arrayContaining(["Cliente: Clínica do Dr. João", "Total: R$ 2.430,00", "Prazo de execução: 5 dias úteis"]));
    // O selo vale uma vez
    expect((await confirmar(p!.token, edicao)).status).not.toBe(200);
    expect(await prisma.orcamento.count({ where: { empresaId: "e1" } })).toBe(1);
  });

  it("30% de entrada e o resto em 3 vezes: o cartão lista, o orçamento grava e a cobrança nasce igual", async () => {
    const r = await pedir(`${FRASE}, 30% de entrada e o resto em 3 vezes`, { cliente: "clínica do Dr. João", itens: [{ descricao: "instalação de split de 12 mil", quantidade: 3, metros: 5 }] });
    const f = r.p!.orcar!;
    expect(f.entrada).toEqual({ tipo: "PERCENTUAL", valor: 30, vencimento: "2026-12-15", parcelas: 3, primeiro: "2027-01-14" });
    expect(r.p!.linhas.map(limpa).slice(-2)).toEqual(["Total: R$ 2.430,00", "Pagamento: Entrada de R$ 729,00 (30%) + 3 parcelas"]);
    const plano = planoDoCartao(f.entrada, 2430);
    expect(plano.map((p) => p.valor)).toEqual([729, 567, 567, 567]);
    // Entrada adulterada não passa, e nada é gravado
    const e = montarEdicaoOrcar(f)!;
    expect((await confirmar(r.p!.token, { ...e, entrada: { ...e.entrada!, valor: 100 } })).status).toBe(400);
    expect(await prisma.orcamento.count({ where: { empresaId: "e1" } })).toBe(0);
    const c = await confirmar(r.p!.token, e);
    expect([c.status, c.linhas.includes("Pagamento: Entrada de R$ 729,00 (30%) + 3 parcelas")]).toEqual([200, true]);
    const o = await novo();
    expect([o.status, o.parcelas, o.parcelasPlano]).toEqual(["RASCUNHO", 4, plano]);
    const { POST } = await import("@/app/api/orcamentos/[id]/aprovacao-equipe/route");
    const a = await POST(new NextRequest("http://localhost/x", { method: "POST", body: JSON.stringify({ nome: "João", canal: "TELEFONE" }), headers: { "content-type": "application/json" } }), { params: Promise.resolve({ id: o.id }) });
    const medicaoId = (await a.json()).gerado.cobranca.id;
    const contas = await prisma.contaReceber.findMany({ where: { empresaId: "e1", lancamento: { medicaoId } }, orderBy: { parcelaNumero: "asc" } });
    expect(contas.map((x: any) => [x.dataVencimento.toISOString().slice(0, 10), Number(x.valor)])).toEqual(plano.map((p) => [p.vencimento, p.valor]));
  });

  it("entrada com a lista longa de parecidos: o item escolhido depois do 5º refaz a entrada, e o orçamento grava igual", async () => {
    await prisma.servico.createMany({ data: Array.from({ length: 12 }, (_, k) => ({ id: `mais${k}`, empresaId: "e1", nome: `Instalação de split modelo M${k}`, valorPadrao: 1000 + k * 100 })) });
    const r = await pedir("instalação de 2 splits na clínica do Dr. João, 30% de entrada e o resto em 3 vezes", { cliente: "clínica do Dr. João", itens: [{ descricao: "instalação de split", quantidade: 2 }] });
    const f = r.p!.orcar!, i = f.itens[0];
    expect([i.catalogoId, i.opcoes.length > 10, f.entrada]).toEqual([null, true, expect.objectContaining({ tipo: "PERCENTUAL", valor: 30, parcelas: 3 })]);
    const ultimo = i.opcoes.filter((o) => o.id.startsWith("mais")).at(-1)!; expect(i.opcoes.indexOf(ultimo)).toBeGreaterThan(5);
    const e = montarEdicaoOrcar({ ...f, itens: [comOpcao(i, ultimo, true)] })!, c = await confirmar(r.p!.token, e), total = ultimo.preco! * 2;
    expect([c.status, e.total]).toEqual([200, total]);
    const o = await novo(), plano = o.parcelasPlano as { valor: number }[];
    expect([o.servicos[0].catalogoId, Number(o.totalGeral), plano.length, plano[0].valor]).toEqual([ultimo.id, total, 4, total * 0.3]);
    expect(Math.round(plano.reduce((s, p) => s + p.valor, 0) * 100) / 100).toBe(total);
  });

  it("sem entrada na frase, o orçamento sai sem plano, como antes", async () => {
    const { p } = await frase();
    expect([p!.orcar!.entrada, "entrada" in montarEdicaoOrcar(p!.orcar!)!]).toEqual([null, false]);
    expect((await confirmar(p!.token, montarEdicaoOrcar(p!.orcar!)!)).status).toBe(200);
    const o = await novo();
    expect([o.parcelas, o.parcelasPlano]).toEqual([null, null]);
  });

  it("peça cobrada à parte acompanha a quantidade: o total do cartão é o que o orçamento grava", async () => {
    await prisma.servicoMaterial.create({ data: { servicoId: "s9", produtoId: "psup", quantidade: 1, comportamento: "VENDA_A_PARTE" } });
    const r = await pedir("orçamento pro dr. joão de 3 instalações de split de 9 mil, faz um orçamento", { cliente: "clínica do Dr. João", itens: [{ descricao: "instalação de split de 9 mil", quantidade: 3 }] });
    const edicao = montarEdicaoOrcar(r.p!.orcar!)!;
    expect(edicao.total).toBe(1980); // 3 × 600 + 3 suportes × 60
    const c = await confirmar(r.p!.token, edicao);
    expect([c.status, c.texto.includes("mudou")]).toEqual([200, false]);
    const o = await novo();
    expect([Number(o.totalGeral), Number(o.produtos[0].quantidade)]).toEqual([1980, 3]);
    // Outra quantidade no cartão: a peça acompanha
    const r2 = await pedir("faz um orçamento pro dr. joão de 3 instalações de split de 9 mil", { cliente: "clínica do Dr. João", itens: [{ descricao: "instalação de split de 9 mil", quantidade: 3 }] });
    const f = r2.p!.orcar!, e2 = montarEdicaoOrcar({ ...f, itens: [{ ...f.itens[0], quantidade: 2 }] })!;
    expect(e2.total).toBe(1320);
    expect((await confirmar(r2.p!.token, e2)).status).toBe(200);
  });

  it("o preço: dito, da tabela do cliente, do cadastro ou em branco, e cada item diz qual", async () => {
    const r = await pedir("faz um orçamento pro hospital: instalação de split 18 mil por 900, higienização de split, higienização de cassete e pintura da casa de máquinas", {
      cliente: "Hospital Santa Clara", itens: [{ descricao: "instalação de split 18 mil", valor: 900 }, { descricao: "higienização de split" }, { descricao: "higienização de cassete" }, { descricao: "pintura da casa de máquinas" }],
    });
    const f = r.p!.orcar!;
    expect(f.itens.map((_, k) => itemDe(f, k))).toEqual([
      ["Instalação de split hi-wall 18.000 BTU/h", 1, 900, "DITO"], ["Higienização de split hi-wall", 1, 150, "TABELA"], ["Higienização de cassete", 1, null, "SEM"], ["Pintura da casa de máquinas", 1, null, "SEM"],
    ]);
    expect(r.p!.linhas.map(limpa).at(-1)).toBe("Total: R$ 1.050,00, sem os 2 itens sem preço");
    expect(r.p!.avisos).toContain("Sem local: o cliente tem 2. Escolha no cartão.");
    // Em branco não grava, nem sem o cartão nem com zero
    expect((await confirmar(r.p!.token)).status).toBe(400);
    expect(await prisma.orcamento.count({ where: { empresaId: "e1" } })).toBe(0);
  });

  it("sem preço em lugar nenhum: o sugerido da formação de preço, e o que falta quando a conta não fecha", async () => {
    const cassete = async (ctx = ctxDe("dono")) => { const r = await pedir("orçamento pra escola horizonte de 2 higienizações de cassete", { cliente: "escola horizonte", itens: [{ descricao: "higienização de cassete", quantidade: 2 }] }, ctx); return { ...r, i: r.p!.orcar!.itens[0] }; };
    expect((await cassete()).i).toMatchObject({ preco: null, origem: "SEM", faltas: ["Tempo previsto", "Custo da hora por pessoa", "Custo por visita ou por km", "Margem padrão"] });
    // 2 h × 2 pessoas × R$ 40 + 0,5 un × R$ 30 + 1 visita × R$ 25 = R$ 200; margem de 40% e impostos de 10%: R$ 400
    await prisma.servico.update({ where: { id: "sk" }, data: { horasPrevistas: 2, equipePessoas: 2 } });
    await prisma.servicoMaterial.create({ data: { servicoId: "sk", produtoId: "psup", quantidade: 0.5, comportamento: "INCLUSO_NO_SERVICO" } });
    await prisma.orcamentoPrecoCusto.create({ data: { empresaId: "e1", margemPct: 40, impostosPct: 10, custoHora: 40, custoVisita: 25 } });
    expect((await cassete()).i).toMatchObject({ preco: null, origem: "SEM", faltas: ["Custo de Suporte para condensadora"] });
    await prisma.produto.update({ where: { id: "psup" }, data: { custoInformado: 30 } });
    const { formarPreco } = await import("@/lib/servicos/formacao-preco");
    const daTela = formarPreco({ horas: 2, pessoas: 2, visitas: null, materiais: [{ produtoId: "psup", nome: "Suporte", unidade: "un", quantidade: 0.5, comportamento: "INCLUSO_NO_SERVICO", origem: { tipo: "solto" }, inativo: false }], custos: new Map([["psup", 30]]), config: { margemPct: 40, impostosPct: 10, custoKm: null, custoVisita: 25, custoHora: 40, kmVisita: null }, custoHora: 40 });
    const r = await cassete();
    expect([r.i.preco, r.i.origem, r.i.faltas, daTela.preco]).toEqual([400, "SUGERIDO", undefined, 400]);
    expect(r.p!.linhas.map(limpa)).toContain("Higienização de cassete: 2 x R$ 400,00");
    // Quem não vê custo de compra não recebe o sugerido nem o que falta
    const semCusto = (await cassete({ ...ctxDe("gestor"), permissoes: { orcamentos: { visualizar: true, criar: true } } })).i;
    expect([semCusto.preco, semCusto.origem, semCusto.faltas]).toEqual([null, "SEM", undefined]);
    // O preço do cadastro e o de orçamento anterior valem antes; confirmar não muda o cadastro
    const c = await confirmar(r.p!.token, montarEdicaoOrcar(r.p!.orcar!)!);
    expect(c.status, c.texto).toBe(200);
    expect([Number((await novo()).servicos[0].valorUnitario), (await prisma.servico.findUnique({ where: { id: "sk" } })).valorPadrao]).toEqual([400, null]);
    await prisma.servico.update({ where: { id: "sk" }, data: { valorPadrao: 350 } });
    expect((await cassete()).i).toMatchObject({ preco: 350, origem: "CADASTRO" });
  });

  /** Um orçamento que já existe, com itens [servicoId ou texto, preço] */
  async function anterior(id: string, clienteId: string, dia: string, itens: [string, number][], x: Record<string, unknown> = {}, linha: Record<string, unknown> = {}) {
    const quando = new Date(`${dia}T15:00:00Z`);
    const empresaId = (x.empresaId as string) ?? "e1";
    await prisma.orcamento.create({ data: {
      id, codigo: id.toUpperCase(), nome: id, tokenPublico: `t-${id}`, clienteId, criadoPorId: PESSOAS.dono.usuarioId, vendedorId: PESSOAS.dono.usuarioId, status: "ENVIADO", dataOrcamento: new Date(`${dia}T00:00:00Z`), criadoEm: quando, ...x, empresaId,
      servicos: { create: itens.map(([s, v], ordem) => ({ ...(/^s/.test(s) ? { servicoId: s, descricao: `Serviço ${s}` } : { descricao: s }), quantidade: 1, valorUnitario: v, valorTotal: v, ordem, ...linha })) },
    } });
  }
  const origem = async (ctx = ctxDe("dono")) => { const f = (await pedir(FRASE, { cliente: "clínica do Dr. João", itens: [{ descricao: "instalação de split de 12 mil", quantidade: 3, metros: 5 }] }, ctx)).p!.orcar!; return [f.itens[0].preco, f.itens[0].origem, f.itens[0].base?.codigo ?? null]; };

  it("orçamento anterior: o do mesmo cliente vence, depois o mais recente de outro, com prazo e garantia", async () => {
    await anterior("orc-a", "cv1", "2026-06-20", [["s12", 700]], { prazoExecucao: "3 dias úteis" });
    expect(await origem()).toEqual([700, "ORCAMENTO", "ORC-A"]);
    await anterior("orc-b", "cj", "2026-05-10", [["s12", 620], ["pintura da casa de máquinas", 900]], { status: "APROVADO", prazoExecucao: "8 dias úteis", garantiaServico: "120 dias" });
    await anterior("orc-c", "cj", "2026-03-10", [["s12", 590]]);
    const r = await pedir(`${FRASE}, e pintura da casa de máquinas`, { cliente: "clínica do Dr. João", itens: [{ descricao: "instalação de split de 12 mil", quantidade: 3, metros: 5 }, { descricao: "pintura da casa de máquinas" }] });
    const f = r.p!.orcar!;
    expect(f.itens.map((i) => [i.preco, i.origem, i.base])).toEqual([
      [620, "ORCAMENTO", { id: "orc-b", codigo: "ORC-B", data: "2026-05-10", cliente: "", preco: 620 }], [900, "ORCAMENTO", { id: "orc-b", codigo: "ORC-B", data: "2026-05-10", cliente: "", preco: 900 }],
    ]);
    expect([f.prazo, f.garantiaServico, f.condicoes]).toEqual(["8 dias úteis", "120 dias", { id: "orc-b", codigo: "ORC-B", quais: ["prazo", "garantia dos serviços"] }]);
    expect(r.p!.linhas.map(limpa).at(-1)).toBe("Baseado em: ORC-B");
    expect(f.descricao).toBe("3 x Instalação de split hi-wall 12.000 BTU/h, 5 m de linha por unidade; Pintura da casa de máquinas. Local: Consultórios.");
    // Confirmar grava o preço do cartão; o orçamento anterior fica como estava
    const c = await confirmar(r.p!.token);
    expect(c.status, c.texto).toBe(200);
    const o = await prisma.orcamento.findFirst({ where: { status: "RASCUNHO" }, include: { servicos: { orderBy: { ordem: "asc" } } } });
    expect([o.servicos.map((s: any) => Number(s.valorTotal)), o.prazoExecucao, o.garantiaServico]).toEqual([[2340, 900], "8 dias úteis", "120 dias"]);
    // O orçamento feito com metros a mais serve de base pelo valor sem eles: os metros não somam duas vezes
    await prisma.orcamento.update({ where: { id: o.id }, data: { status: "ENVIADO" } });
    expect(await origem()).toEqual([620, "ORCAMENTO", o.codigo]);
  });

  it("o dito e a tabela do cliente vencem o orçamento anterior", async () => {
    await anterior("orc-a", "c1", "2026-06-20", [["sh", 170], ["s18", 700]], { prazoExecucao: "3 dias" });
    const f = (await pedir("faz um orçamento pro hospital: higienização de split e instalação de split 18 mil por 900, prazo de 2 dias", { cliente: "Hospital Santa Clara", prazo: "2 dias", itens: [{ descricao: "higienização de split" }, { descricao: "instalação de split 18 mil", valor: 900 }] })).p!.orcar!;
    expect([f.itens.map((i) => [i.preco, i.origem]), f.prazo]).toEqual([[[150, "TABELA"], [900, "DITO"]], "2 dias"]);
  });

  it.each([
    ["rascunho", "cj", "2026-06-20", { status: "RASCUNHO" }, {}], ["recusado", "cj", "2026-06-20", { status: "REPROVADO" }, {}], ["cancelado", "cj", "2026-06-20", { status: "CANCELADO" }, {}],
    ["de mais de 12 meses", "cj", "2025-11-01", {}, {}], ["de outra regra de materiais", "cj", "2026-06-20", { cobrancaMateriais: "A_PARTE" }, {}], ["com total digitado à mão", "cj", "2026-06-20", {}, { valorManual: true }],
    ["proposta de contrato", "cj", "2026-06-20", { tipo: "PROPOSTA_CONTRATO" }, {}], ["de outro cliente com tabela própria", "c1", "2026-06-20", {}, {}],
  ])("não serve de base: %s", async (_, cliente, dia, x, linha) => {
    await anterior("orc-a", cliente, dia, [["s12", 111]], x, linha);
    expect(await origem()).toEqual([650, "CADASTRO", null]);
  });

  it("não serve de base o que a pessoa não vê: de outra empresa, de outro vendedor ou sem Visualizar", async () => {
    const e2 = await prisma.cliente.findFirst({ where: { empresaId: "e2" } });
    await anterior("orc-x", e2.id, "2026-06-20", [["s12", 111]], { empresaId: "e2" });
    expect(await origem()).toEqual([650, "CADASTRO", null]);
    await anterior("orc-a", "cj", "2026-06-20", [["s12", 620]]);
    const ctx = (acoes: string[]) => ({ ...ctxDe("gestor"), permissoes: { ...PESSOAS.dono.permissoes, orcamentos: Object.fromEntries(acoes.map((a) => [a, true])) } as Permissoes });
    expect(await origem(ctx(["visualizar", "criar"]))).toEqual([620, "ORCAMENTO", "ORC-A"]);
    expect(await origem(ctx(["visualizar", "criar", "verSoProprios"]))).toEqual([650, "CADASTRO", null]);
    expect(await origem(ctx(["criar"]))).toEqual([650, "CADASTRO", null]);
  });

  it("preço zero no cadastro conta como sem preço", async () => {
    const r = await pedir("faz um orçamento pro Bom Preço de carga de fluido refrigerante", { cliente: "Bom Preço", itens: [{ descricao: "carga de fluido refrigerante" }] });
    expect(itemDe(r.p!.orcar!)).toEqual(["Carga de fluido refrigerante", 1, null, "SEM"]);
  });

  /* memória da empresa (docs/frivo-ia/memoria-da-empresa.md) */
  const regra = (valor: string, x = {}) => prisma.iaMemoria.create({ data: { empresaId: "e1", tipo: "produto", gatilho: "caninho", dito: "caninho", valor, situacao: "ATIVA", confirmadoPor: PESSOAS.dono.usuarioId, confirmadoEm: AGORA, ...x } });
  const doCaninho = async (ctx = ctxDe("dono")) => (await pedir("faz um orçamento pro Bom Preço: 10 caninho", { cliente: "Bom Preço", itens: [{ descricao: "caninho", quantidade: 10, produto: true }] }, ctx)).p!;

  it("memória da empresa: o outro nome do produto entra no cartão, que diz qual regra usou, e o uso é contado", async () => {
    await regra("ptubo", { empresaId: "e2" });
    expect(itemDe((await doCaninho()).orcar!)).toEqual(["Caninho", 10, null, "SEM"]);
    await regra("ptubo");
    const p = await doCaninho();
    expect([itemDe(p.orcar!), p.aprendidos]).toEqual([["Tubo de cobre 1/4 e 1/2", 10, 45, "CADASTRO"], ['"caninho" é Tubo de cobre 1/4 e 1/2']]);
    const r = await confirmar(p.token, montarEdicaoOrcar(p.orcar!)!);
    expect(r.status, r.texto).toBe(200);
    expect(await prisma.iaMemoria.findFirst({ where: { empresaId: "e1" }, select: { usos: true } })).toEqual({ usos: 1 });
    // O nome igual ao do cadastro e o serviço identificado ganham da regra
    await prisma.iaMemoria.updateMany({ data: { gatilho: "suporte para condensadora" } });
    const f = (await pedir("faz um orçamento pro Bom Preço: suporte para condensadora", { cliente: "Bom Preço", itens: [{ descricao: "suporte para condensadora", produto: true }] })).p!;
    expect([f.orcar!.itens[0].catalogoId, f.aprendidos]).toEqual(["psup", undefined]);
    await prisma.iaMemoria.updateMany({ data: { gatilho: "higienizacao de split" } });
    expect((await pedir("faz um orçamento pro Bom Preço: higienização de split", { cliente: "Bom Preço", itens: [{ descricao: "higienização de split" }] })).p!.orcar!.itens[0].catalogoId).toBe("sh");
  });

  it("memória da empresa: o mesmo produto escolhido pela terceira vez pergunta, e só o Sim de quem cria orçamento grava", async () => {
    const trocar = async () => {
      const p = (await pedir("faz um orçamento pro Bom Preço: 2 tubo de cobre", { cliente: "Bom Preço", itens: [{ descricao: "tubo de cobre", quantidade: 2, produto: true }] })).p!;
      // Dois tubos servem: a escolha é da pessoa, entre os parecidos do cartão
      const i = p.orcar!.itens[0];
      expect(i.catalogoId).toBeNull();
      const e = montarEdicaoOrcar({ ...p.orcar!, itens: [comOpcao(i, i.opcoes.find((o) => o.id === "ptubo")!, true)] })!;
      const r = await confirmar(p.token, e);
      expect(r.status, r.texto).toBe(200);
      return r.json.feito.pergunta;
    };
    expect([await trocar(), await trocar()]).toEqual([undefined, undefined]);
    const pergunta = await trocar();
    expect(pergunta).toMatchObject({ tipo: "produto", gatilho: "tubo de cobre", opcoes: [{ valor: "ptubo", rotulo: "Sim" }] });
    expect(await prisma.iaMemoria.count()).toBe(0);
    const responder = async (acoes: string[]) => {
      entrar("dono", { orcamentos: Object.fromEntries(acoes.map((a) => [a, true])) } as unknown as Permissoes, "TECNICO_ESCRITORIO");
      const { POST } = await import("@/app/api/ia/memoria/route");
      return (await POST(new NextRequest("http://localhost/api/ia/memoria", { method: "POST", body: JSON.stringify({ tipo: "produto", gatilho: "tubo de cobre", valor: "ptubo" }), headers: { "content-type": "application/json" } }))).status;
    };
    expect(await responder(["visualizar"])).toBe(403);
    expect(await responder(["visualizar", "criar"])).toBe(200);
    expect(await prisma.iaMemoria.findFirst({ select: { valor: true, situacao: true } })).toEqual({ valor: "ptubo", situacao: "ATIVA" });
  });

  it("dois clientes parecidos: pergunta, sem cartão", async () => {
    const r = await pedir("instalação de um split de 12 mil na clínica vida", { cliente: "clínica vida", itens: [{ descricao: "instalação de split de 12 mil" }] });
    expect(r.propostas ?? []).toEqual([]);
    expect(r.opcoes?.map((o) => o.rotulo)).toEqual([expect.stringMatching(/^Clínica Vida Norte/), expect.stringMatching(/^Clínica Vida Sul/)]);
  });

  it("serviço sem a capacidade: os parecidos vão no cartão e o preço fica em branco", async () => {
    const i = (await pedir("instalação de 2 splits na clínica do Dr. João", { cliente: "clínica do Dr. João", itens: [{ descricao: "instalação de split", quantidade: 2 }] })).p!.orcar!.itens[0];
    expect([i.catalogoId, i.preco, i.opcoes.map((o) => o.id).sort()]).toEqual([null, null, ["s12", "s18", "s9"]]);
  });

  it("aparelho à venda é produto", async () => {
    const { p } = await pedir("faz um orçamento pro Bom Preço de 2 splits de 12 mil", { cliente: "Bom Preço", itens: [{ descricao: "split de 12 mil", quantidade: 2, produto: true }] });
    expect(itemDe(p!.orcar!)).toEqual(["Split hi-wall inverter 12.000 BTU/h", 2, 2300, "CADASTRO"]);
    expect((await confirmar(p!.token, montarEdicaoOrcar(p!.orcar!)!)).status).toBe(200);
    const o = await novo();
    expect([o.servicos.length, o.produtos.map((x: any) => [x.produtoId, Number(x.quantidade), Number(x.valorTotal)])]).toEqual([0, [["pap", 2, 4600]]]);
  });

  it("os metros sem kit no serviço não somam: o cartão avisa e a linha guarda", async () => {
    const { p } = await pedir("instalação de um split de 18 mil na clínica do Dr. João com 7 metros de linha", { cliente: "clínica do Dr. João", itens: [{ descricao: "instalação de split de 18 mil", metros: 7 }] });
    expect(p!.avisos[0]).toBe("Instalação de split hi-wall 18.000 BTU/h: metro a mais sem preço no cadastro. Confira o valor para 7 m.");
    expect((await confirmar(p!.token, montarEdicaoOrcar(p!.orcar!)!)).status).toBe(200);
    expect((await novo()).servicos[0].observacao).toBe("Linha de 7 m por unidade.");
  });

  // Soma do Pacote BK. À mão: 3 x 650,00 = 1.950,00; tubo 3 x 5 m x 45,00 = 675,00; suporte 3 x 60,00 = 180,00
  it("material cobrado à parte acompanha a quantidade: o total do cartão é o que se grava", async () => {
    await prisma.configuracao.upsert({ where: { empresaId: "e1" }, create: { empresaId: "e1", orcamentoCobrancaMateriais: "A_PARTE" }, update: { orcamentoCobrancaMateriais: "A_PARTE" } });
    const { p } = await frase();
    expect(limpa(p!.linhas.at(-1)!)).toBe("Total: R$ 2.805,00");
    const r = await confirmar(p!.token, montarEdicaoOrcar(p!.orcar!)!);
    expect(r.status, r.texto).toBe(200);
    const o = await novo();
    expect([Number(o.totalGeral), o.produtos.map((x: any) => [Number(x.quantidade), Number(x.valorTotal)])]).toEqual([2805, [[15, 675], [3, 180]]]);
  });

  it("o cadastro que mudou depois do cartão: nada é gravado", async () => {
    const { p } = await frase();
    const edicao = montarEdicaoOrcar(p!.orcar!)!;
    await prisma.kitMaterial.update({ where: { id: "kit12" }, data: { valorMetroAdicional: 100 } });
    const r = await confirmar(p!.token, edicao);
    expect([r.status, r.texto]).toEqual([409, "O valor mudou depois que o cartão foi preparado. Peça o orçamento de novo."]);
    await prisma.kitMaterial.update({ where: { id: "kit12" }, data: { valorMetroAdicional: 80 } });
    await prisma.servico.update({ where: { id: "s12" }, data: { ativo: false } });
    expect((await confirmar((await frase()).p!.token, edicao)).status).toBe(409);
    expect(await prisma.orcamento.count({ where: { empresaId: "e1" } })).toBe(0);
  });

  it("edição adulterada não passa: item de outra empresa, local de outro cliente, total falso, campo a mais", async () => {
    const { p } = await frase();
    const e = montarEdicaoOrcar(p!.orcar!)!;
    for (const [x, status] of [
      [{ ...e, itens: [{ ...e.itens[0], catalogoId: "sx" }] }, 409], [{ ...e, total: 1 }, 409], [{ ...e, empresaId: "e2" }, 400], [{ ...e, itens: [{ ...e.itens[0], preco: 0 }] }, 400],
    ] as const) expect((await confirmar(p!.token, x)).status).toBe(status);
    expect((await confirmar(p!.token, { ...e, unidadeId: "un1" })).status).toBeGreaterThanOrEqual(400);
    expect(await prisma.orcamento.count({ where: { empresaId: "e1" } })).toBe(0);
  });

  it("tabela do cliente: sem a permissão o preço não muda; com ela, pede o motivo", async () => {
    const semTabela = { ...PESSOAS.gestor.permissoes, orcamentos: { ...(PESSOAS.gestor.permissoes as any).orcamentos, visualizar: true, criar: true, verValores: true } } as Permissoes;
    const ctx = { ...ctxDe("gestor"), permissoes: semTabela, role: "OPERADOR" };
    const entrada = { cliente: "Hospital Santa Clara", local: "Sede", itens: [{ descricao: "higienização de split", valor: 120 }] };
    const fala = "faz um orçamento pro hospital santa clara, sede, higienização de split por 120";
    const r = await pedir(fala, entrada, ctx as any);
    expect([itemDe(r.p!.orcar!), r.p!.orcar!.podeAlterarTabela]).toEqual([["Higienização de split hi-wall", 1, 150, "TABELA"], false]);
    expect(r.p!.avisos[0]).toBe("Higienização de split hi-wall: vale o preço da tabela do cliente. O perfil não altera esse preço.");
    const dono = await pedir(fala, entrada);
    const f = dono.p!.orcar!;
    expect([itemDe(f), montarEdicaoOrcar(f)]).toEqual([["Higienização de split hi-wall", 1, 120, "DITO"], null]);
    expect((await confirmar(dono.p!.token, montarEdicaoOrcar({ ...f, motivoTabela: "Negociado com a direção" })!)).status).toBe(200);
  });

  it("sem a permissão de criar orçamento a ferramenta nem chega, e o Confirmar de quem perdeu não grava", async () => {
    const { FERRAMENTAS } = await import("@/lib/ia/ferramentas");
    expect(FERRAMENTAS.find((x) => x.nome === "preparar_orcamento")!.exige).toEqual([["orcamentos", "criar"]]);
    const { p } = await frase();
    entrar("dono", PESSOAS.tecnico.permissoes, "TECNICO");
    expect((await confirmar(p!.token, montarEdicaoOrcar(p!.orcar!)!)).status).toBe(403);
    expect(await prisma.orcamento.count({ where: { empresaId: "e1" } })).toBe(0);
  });
});

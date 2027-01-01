/**
 * Frivo IA, tarefas pelo chat, grupo 1 (contas a pagar e a receber), no PostgreSQL real. Uma prova por tarefa de
 * docs/frivo-ia/tarefas-pelo-chat.csv, com as três falas (escritório, erro de digitação e voz):
 *  1. a fala entra pelo chat (responderPergunta) com o modelo simulado, que passa o nome do jeito que a pessoa disse;
 *  2. o texto da resposta e o cartão são conferidos contra o banco, e nada foi gravado;
 *  3. o Confirmar (POST /api/ia/acoes) grava pela rota da tela, e o banco é conferido depois.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/frivo-ia-tarefas-contas-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import type { PropostaIA } from "@/lib/ia/proposta";
import { AGORA, PESSOAS, ctxDe, semear, type Persona } from "./helpers/prova-ia/semente";
import { semearFinanceiro } from "./helpers/prova-ia/semente-financeiro";
import { modeloSimulado } from "./helpers/prova-ia/modelo-simulado";
import { numero, tarefasDoCsv, trecho } from "./helpers/prova-ia/falas";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ia_tarefas_contas_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const limpa = (s: string) => s.replace(/\u00a0/g, " ");
const HOJE = "2026-12-15";
const dia = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;
/** "10/01" ou "10 de janeiro" (e "15 de janeiro"), a partir de hoje */
const MESES = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
function data(fala: string, re = /((?:\d{1,2}\/\d{1,2})|(?:\d{1,2} de [a-z]+))/): string {
  const t = trecho(fala, re);
  const [d, m] = t.includes("/") ? t.split("/").map(Number) : [Number(t.split(" ")[0]), MESES.indexOf(t.split(" ")[2]) + 1];
  const k = (a: number) => `${a}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return k(2026) >= HOJE ? k(2026) : k(2027);
}

describe.skipIf(!URL_PG)("Frivo IA, tarefas pelo chat: contas a pagar e a receber (PostgreSQL real)", () => {
  let prisma: any;
  const segredoAntes = process.env.AUTH_SECRET;
  const TAREFAS = new Map(tarefasDoCsv().map((x) => [x.numero, x]));

  const entrar = (p: Persona, permissoes: Permissoes = PESSOAS[p].permissoes, empresaId = "e1", id = PESSOAS[p].usuarioId) => {
    sessao.atual = { user: { id, name: PESSOAS[p].nome, email: "x@x.exemplo", empresaId, role: PESSOAS[p].role, permissoes } };
  };
  const foto = async () => JSON.stringify([
    await prisma.contaPagar.findMany({ orderBy: { id: "asc" } }), await prisma.contaReceber.findMany({ orderBy: { id: "asc" } }),
    await prisma.pagamentoContaPagar.findMany({ orderBy: { id: "asc" } }), await prisma.contaReceberRecebimento.findMany({ orderBy: { id: "asc" } }),
  ]);
  async function perguntar(pergunta: string, ferramenta: string, entrada: Record<string, unknown>, quem: Persona = "financeiro", ctx = ctxDe(quem), antes: string[] = []) {
    const { responderPergunta } = await import("@/lib/ia/assistente");
    const { cliente, pedidos } = modeloSimulado([{ ferramenta, entrada }]);
    const r = await responderPergunta({ pergunta, ctx, cliente, historico: antes.map((texto) => ({ papel: "usuario" as const, texto })) });
    return { ...r, texto: limpa(r.resposta), pedidos };
  }
  async function confirmar(token: string) {
    const mod = await import("@/app/api/ia/acoes/route");
    const res = await mod.POST(new NextRequest("http://localhost/api/ia/acoes", { method: "POST", body: JSON.stringify({ token }), headers: { "content-type": "application/json" } }));
    const json = await res.json().catch(() => null);
    return { status: res.status, json, texto: limpa(json?.feito?.texto ?? json?.error ?? "") };
  }
  /** As três falas têm de dar no MESMO cartão, sem gravar nada. Devolve o cartão da última, para confirmar */
  async function preparar(tarefa: string, ferramenta: string, entrada: (fala: string) => Record<string, unknown>, titulo: string): Promise<PropostaIA> {
    const antes = await foto();
    let ultima: PropostaIA | null = null;
    for (const f of TAREFAS.get(tarefa)!.falas) {
      const r = await perguntar(f.texto, ferramenta, entrada(f.texto));
      expect(r.texto, `${f.jeito}: ${f.texto}`).toBe(`Preparei: ${titulo}. O cartão está abaixo para conferir e confirmar.`);
      expect(r.propostas).toHaveLength(1);
      const p = r.propostas![0];
      // O selo não vai para o modelo, e nada de outra empresa aparece
      expect(JSON.stringify(r.pedidos)).not.toContain(p.token);
      expect(JSON.stringify(r)).not.toContain("SIGILOSO");
      if (ultima) expect(p.linhas, f.jeito).toEqual(ultima.linhas);
      ultima = p;
    }
    expect(await foto()).toBe(antes);
    return { ...ultima!, linhas: ultima!.linhas.map(limpa), avisos: ultima!.avisos.map(limpa) };
  }
  const pagar = (id: string) => prisma.contaPagar.findUnique({ where: { id }, include: { pagamentos: { where: { estornadoEm: null } } } });
  const receber = (id: string) => prisma.contaReceber.findUnique({ where: { id }, include: { recebimentos: { where: { estornadoEm: null } } } });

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
    await semearFinanceiro(prisma);
    entrar("financeiro");
  });
  afterAll(async () => {
    vi.useRealTimers();
    if (segredoAntes === undefined) delete process.env.AUTH_SECRET; else process.env.AUTH_SECRET = segredoAntes;
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  it("01: despesa já paga: a despesa e o pagamento, com a categoria da última do fornecedor", async () => {
    const p = await preparar("01", "preparar_despesa", (f) => ({
      valor: numero(f, /(\d+)/), forma: "PIX", paga: true, dataPagamento: HOJE, descricao: "Gasolina", fornecedor: trecho(f, /(?:pro|para o) (.+?) (?:hoje|hj)/),
    }), "Nova despesa, já paga");
    expect(p.linhas).toEqual([
      "Fornecedor: Posto Shell", "Competência: 15/12/2026", "Descrição: Gasolina", "Valor: R$ 180,00",
      "Categoria: Combustível (a da última despesa do fornecedor)", "Pagamento: 15/12/2026", "Forma: Pix", "Conta de pagamento: Inter PJ",
    ]);
    const r = await confirmar(p.token);
    expect(r.status, r.texto).toBe(200);
    const nova = await prisma.contaPagar.findFirst({ where: { empresaId: "e1", descricao: "Gasolina" }, include: { pagamentos: true } });
    expect(r.texto).toBe(`Despesa ${nova.numero} de R$ 180,00 lançada e paga em 15/12/2026.`);
    expect(nova).toMatchObject({ status: "PAGO_TOTAL", fornecedorId: "f2", categoriaId: "k-comb", contaBancariaId: "b1" });
    expect([Number(nova.valorPago), Number(nova.saldoRestante), nova.pagamentos.length, dia(nova.pagamentos[0].dataPagamento), nova.pagamentos[0].formaPagamento]).toEqual([180, 0, 1, HOJE, "PIX"]);
    // O mesmo cartão não grava duas vezes
    expect((await confirmar(p.token)).status).toBe(409);
    expect(await prisma.contaPagar.count({ where: { descricao: "Gasolina" } })).toBe(1);
  });

  it("02: conta a pagar em 3 parcelas, com a divisão do financeiro", async () => {
    await prisma.centroCusto.create({ data: { id: "cc-oficina", empresaId: "e1", nome: "Oficina" } });
    await prisma.fornecedor.update({ where: { id: "f1" }, data: { centroCustoPadraoId: "cc-oficina" } });
    const p = await preparar("02", "preparar_despesa", (f) => ({
      valor: numero(f, /(\d+)/), fornecedor: trecho(f, /da (.+?) em /), parcelas: numero(f, /em (\d+) ?(?:x|vezes)/), vencimento: data(f),
    }), "Nova despesa");
    expect(p.linhas).toContain("Fornecedor: Refrigeração Polar Peças");
    expect(p.linhas).toContain("Parcelas: 3, R$ 300,00 em 10/01/2027; R$ 300,00 em 10/02/2027; R$ 300,00 em 10/03/2027");
    expect(p.linhas).toContain("Categoria: Peças e materiais (a padrão do fornecedor)");
    expect(p.linhas).toContain("Centro de custo: Oficina (o padrão do fornecedor)");
    const r = await confirmar(p.token);
    expect(r.status, r.texto).toBe(200);
    const novas = await prisma.contaPagar.findMany({ where: { empresaId: "e1", fornecedorId: "f1", id: { not: "p1" } }, orderBy: { dataVencimento: "asc" } });
    expect(novas.map((c: any) => [Number(c.valorTotal), dia(c.dataVencimento), c.status])).toEqual([[300, "2027-01-10", "PENDENTE"], [300, "2027-02-10", "PENDENTE"], [300, "2027-03-10", "PENDENTE"]]);
    expect(novas.map((c: any) => c.centroCustoId)).toEqual(["cc-oficina", "cc-oficina", "cc-oficina"]);
    expect(r.texto).toBe(`3 parcelas lançadas, R$ 900,00 no total, de ${novas[0].numero} a ${novas[2].numero}.`);
  });

  it("03: despesa que se repete todo mês, por 12 meses", async () => {
    const p = await preparar("03", "preparar_despesa", (f) => ({
      valor: numero(f, /de (\d+)/), descricao: "Aluguel", repetirVezes: numero(f, /por (\d+) mes/), vencimento: `2027-01-${numero(f, /dia (\d+)/)}`, categoria: trecho(f, /[oa] (al\S+)/),
    }), "Nova despesa");
    expect(p.linhas).toContain("Repete: 12 vezes, uma por mês, de 20/01/2027 a 20/12/2027");
    expect(p.linhas).toContain("Valor: R$ 4.500,00 em cada conta");
    expect(p.linhas).toContain("Categoria: Aluguel");
    const r = await confirmar(p.token);
    expect(r.status, r.texto).toBe(200);
    const novas = await prisma.contaPagar.findMany({ where: { empresaId: "e1", descricao: { startsWith: "Aluguel" }, id: { not: "p3" } }, orderBy: { dataVencimento: "asc" } });
    expect(novas).toHaveLength(12);
    expect(new Set(novas.map((c: any) => Number(c.valorTotal)))).toEqual(new Set([4500]));
    expect([dia(novas[0].dataVencimento), dia(novas[11].dataVencimento)]).toEqual(["2027-01-20", "2027-12-20"]);
    expect(r.texto).toBe(`12 contas de R$ 4.500,00 lançadas, de ${novas[0].numero} a ${novas[11].numero}.`);
  });

  it("04: cobrança em 3 parcelas", async () => {
    const p = await preparar("04", "preparar_cobranca", (f) => ({
      cliente: trecho(f, /da (.+?) em /), valor: numero(f, /cobra (\d+)/), parcelas: numero(f, /em (\d+)/), vencimento: data(f), descricao: "Instalação",
    }), "Nova cobrança");
    expect(p.linhas).toContain("Cliente: Escola Horizonte");
    expect(p.linhas).toContain("Parcelas: 3, R$ 1.000,00 em 15/01/2027; R$ 1.000,00 em 15/02/2027; R$ 1.000,00 em 15/03/2027");
    const r = await confirmar(p.token);
    expect(r.status, r.texto).toBe(200);
    const parcelas = await prisma.contaReceber.findMany({ where: { empresaId: "e1", clienteId: "c5", descricao: { startsWith: "Instalação" }, status: { not: "PARCELADO" } }, orderBy: { dataVencimento: "asc" } });
    expect(parcelas.map((c: any) => [Number(c.valor), dia(c.dataVencimento)])).toEqual([[1000, "2027-01-15"], [1000, "2027-02-15"], [1000, "2027-03-15"]]);
    expect(r.texto).toContain("em 3 parcelas, a primeira em 15/01/2027");
  });

  it("05: informar o pagamento da conta da Enel", async () => {
    const p = await preparar("05", "preparar_baixa", (f) => ({ lado: "pagar", quem: trecho(f, /d[ao] (\S+) (?:hoje|hj)/) }), "Informar pagamento");
    expect(p.linhas).toEqual(["Conta: CP-p2, Enel Energia", "Descrição: Despesa p2", "Valor: R$ 640,00", "Situação: Paga (antes: Em aberto)", "Data: 15/12/2026", "Conta de pagamento: Inter PJ", "Forma: a definir"]);
    expect(p.registros).toEqual([{ rotulo: "CP-p2", href: "/financeiro/contas-pagar?conta=p2" }]);
    const r = await confirmar(p.token);
    expect([r.status, r.texto]).toEqual([200, "Pagamento de R$ 640,00 na CP-p2."]);
    const c = await pagar("p2");
    expect([c.status, Number(c.saldoRestante), c.pagamentos.length, Number(c.pagamentos[0].valor), dia(c.pagamentos[0].dataPagamento)]).toEqual(["PAGO_TOTAL", 0, 1, 640, HOJE]);
  });

  it("06: o cliente pagou no Pix", async () => {
    const p = await preparar("06", "preparar_baixa", (f) => ({ lado: "receber", quem: trecho(f, /^o (.+?) pagou/), valor: numero(f, /os (\d+)/), forma: "PIX" }), "Informar recebimento");
    expect(p.linhas).toEqual(["Conta: CR-r4, Bom Preço", "Descrição: Mensalidade r4", "Valor: R$ 2.750,00", "Situação: Recebida (antes: Em aberto)", "Data: 15/12/2026", "Conta de recebimento: Inter PJ", "Forma: Pix"]);
    const r = await confirmar(p.token);
    expect([r.status, r.texto]).toEqual([200, "Recebimento de R$ 2.750,00 na CR-r4."]);
    const c = await receber("r4");
    expect([c.status, Number(c.valorRecebido), c.recebimentos.length, c.recebimentos[0].formaPagamento, c.recebimentos[0].contaBancariaId]).toEqual(["RECEBIDO", 2750, 1, "PIX", "b1"]);
  });

  it("07: baixa de três contas a pagar de uma vez", async () => {
    const p = await preparar("07", "preparar_baixa", (f) => ({ lado: "pagar", contas: [...f.toLowerCase().matchAll(/cp[ -]p\d/g)].map((m) => m[0]) }), "Informar pagamento de 3 contas");
    expect(p.linhas).toEqual([
      "CP-p1, Refrigeração Polar Peças: R$ 1.250,00", "CP-p2, Enel Energia: R$ 640,00", "CP-p3, Aluguel do galpão: R$ 4.500,00",
      "Total: R$ 6.390,00", "Data: 15/12/2026", "Conta de pagamento: Inter PJ", "Forma: a definir",
    ]);
    const r = await confirmar(p.token);
    expect([r.status, r.texto]).toEqual([200, "3 contas pagas, R$ 6.390,00."]);
    for (const id of ["p1", "p2", "p3"]) expect((await pagar(id)).status, id).toBe("PAGO_TOTAL");
    expect((await pagar("p6")).status).toBe("PENDENTE");
  });

  it("08: recebimento de três contas de uma vez", async () => {
    const p = await preparar("08", "preparar_baixa", (f) => ({ lado: "receber", contas: [...f.toLowerCase().matchAll(/cr[ -]r\d/g)].map((m) => m[0]) }), "Informar recebimento de 3 contas");
    expect(p.linhas).toContain("Total: R$ 2.630,00");
    const r = await confirmar(p.token);
    expect([r.status, r.texto]).toEqual([200, "3 contas recebidas, R$ 2.630,00."]);
    for (const [id, v] of [["r3", 450], ["r5", 1200], ["r6", 980]] as const) {
      const c = await receber(id);
      expect([c.status, Number(c.valorRecebido)], id).toEqual(["RECEBIDO", v]);
    }
  });

  it("09: pagamento de parte da conta", async () => {
    const p = await preparar("09", "preparar_baixa", (f) => ({ lado: "pagar", quem: trecho(f, /\d+ da (.+?) (?:hoje|hj)/), valor: numero(f, /so (\d+)/) }), "Informar pagamento");
    expect(p.linhas).toContain("Valor: R$ 500,00");
    expect(p.linhas).toContain("Em aberto: R$ 750,00 (antes: R$ 1.250,00)");
    const r = await confirmar(p.token);
    expect([r.status, r.texto]).toEqual([200, "Pagamento de R$ 500,00 na CP-p1. Continua em aberto: R$ 750,00."]);
    const c = await pagar("p1");
    expect([c.status, Number(c.valorPago), Number(c.saldoRestante)]).toEqual(["PAGO_PARCIAL", 500, 750]);
  });

  it("10: estorno do pagamento lançado errado", async () => {
    const p = await preparar("10", "preparar_estorno", (f) => ({ lado: "pagar", quem: trecho(f, /do (posto \S+?),? /), motivo: "Lancei errado" }), "Estornar pagamento");
    expect(p.linhas).toEqual(["Conta: CP-p5, Posto Shell", "Pagamento: R$ 380,00 em 05/12/2026", "Motivo: Lancei errado", "Depois do estorno: R$ 380,00 a pagar outra vez"]);
    const r = await confirmar(p.token);
    expect([r.status, r.texto]).toEqual([200, "Pagamento de R$ 380,00 estornado. A CP-p5 voltou para em aberto."]);
    const c = await pagar("p5");
    expect([Number(c.valorPago), Number(c.saldoRestante), c.pagamentos.length, ["PENDENTE", "VENCIDO"].includes(c.status)]).toEqual([0, 380, 0, true]);
    expect((await prisma.pagamentoContaPagar.findUnique({ where: { id: "pg5" } })).estornadoEm).not.toBeNull();
  });

  it("19: cobrança de um serviço", async () => {
    const p = await preparar("19", "preparar_cobranca", (f) => ({
      cliente: trecho(f, /da (clinica.+?),? (?:pela |limp)/), valor: numero(f, /cobra (\d+)/), vencimento: `2026-12-${numero(f, /dia (\d+)/)}`, descricao: "Limpeza dos splits",
    }), "Nova cobrança");
    const r = await confirmar(p.token);
    expect(r.status, r.texto).toBe(200);
    const c = await prisma.contaReceber.findFirst({ where: { empresaId: "e1", clienteId: "c7", descricao: "Limpeza dos splits" } });
    expect([Number(c.valor), dia(c.dataVencimento)]).toEqual([850, "2026-12-30"]);
    expect(r.texto).toBe(`Cobrança ${c.numero} de R$ 850,00 lançada, vencimento 30/12/2026.`);
  });

  it("22: quem está devendo: os nomes, os valores e o total do banco, com link", async () => {
    for (const f of TAREFAS.get("22")!.falas) {
      const r = await perguntar(f.texto, "contas_receber", { situacao: "vencidas", periodo: "todos" });
      const vencidas = await prisma.contaReceber.findMany({ where: { empresaId: "e1", status: { in: ["A_RECEBER", "ATRASADO"] }, dataVencimento: { lt: new Date(`${HOJE}T00:00:00Z`) } } });
      const total = vencidas.reduce((s: number, c: any) => s + Number(c.valor) - Number(c.valorRecebido ?? 0), 0);
      expect(total).toBe(7400);
      expect(r.texto).toContain("R$ 7.400,00");
      for (const [nome, v] of [["Hospital Santa Clara", "4.200,00"], ["Bom Preço", "2.750,00"], ["Padaria São João", "450,00"]]) { expect(r.texto).toContain(nome); expect(r.texto).toContain(v); }
      expect(r.listas![0].itens.every((i: any) => i.href.startsWith("/"))).toBe(true);
      expect(r.texto).not.toContain("SIGILOSO");
    }
  });

  it("24: alterar o vencimento da conta da Enel", async () => {
    const p = await preparar("24", "preparar_vencimento", (f) => ({ lado: "pagar", quem: trecho(f, /conta d[ao] (\S+)/), data: `2026-12-${numero(f, /dia (\d+)/)}` }), "Alterar vencimento");
    expect(p.linhas).toEqual(["Conta: CP-p2, Enel Energia, R$ 640,00", "Vencimento: 22/12/2026 (antes: 15/12/2026)"]);
    const r = await confirmar(p.token);
    expect([r.status, r.texto]).toEqual([200, "Vencimento da CP-p2 alterado para 22/12/2026."]);
    expect(dia((await pagar("p2")).dataVencimento)).toBe("2026-12-22");
  });

  it("27: que conta é essa de 1250", async () => {
    for (const f of TAREFAS.get("27")!.falas) {
      const r = await perguntar(f.texto, "procurar_lancamento", { valor: numero(f.texto, /de (\d+)/) });
      expect(r.texto).toContain("Refrigeração Polar Peças · CP-p1 · vencida · vence 10/12/2026 · Despesa p1 · R$ 1.250,00");
      expect(r.listas!.flatMap((l: any) => l.itens).map((i: any) => i.href)).toEqual(["/financeiro/contas-pagar?conta=p1"]);
    }
    const nada = await perguntar("que conta é essa de 1251?", "procurar_lancamento", { valor: 1251 });
    expect(nada.texto).toBe("Não encontrei. Nenhum lançamento com R$ 1.251,00.");
  });

  describe("o que não vira cartão", () => {
    const pede = async (fala: string, ferramenta: string, entrada: Record<string, unknown>, quem: Persona = "financeiro", ctx = ctxDe(quem)) => {
      const r = await perguntar(fala, ferramenta, entrada, quem, ctx);
      expect(r.propostas ?? []).toEqual([]);
      expect(r.texto).not.toContain("SIGILOSO");
      return r.texto;
    };

    it("nome com mais de uma conta: pergunta qual, com número, valor e vencimento", async () => {
      expect(await pede("o hospital pagou", "preparar_baixa", { lado: "receber", quem: "hospital" })).toBe(
        "Há mais de uma conta parecida: CR-r1, Hospital Santa Clara, R$ 3.200,00, vence 10/11/2026; CR-r2, Hospital Santa Clara, R$ 1.000,00, vence 05/12/2026; CR-r7, Hospital Santa Clara, R$ 3.200,00, vence 28/12/2026. Qual delas?");
    });
    it("sem dado, diz o que falta ou que não tem", async () => {
      expect(await pede("lança 90 de estacionamento", "preparar_despesa", { valor: 90, descricao: "Estacionamento" })).toBe("Para preparar, falta o vencimento ou se já foi paga. Pode informar?");
      expect(await pede("estorna o posto shell", "preparar_estorno", { lado: "pagar", quem: "Posto Shell" })).toContain("falta o motivo do estorno da CP-p5");
      expect(await pede("paguei a Leroy", "preparar_baixa", { lado: "pagar", quem: "Leroy" })).toContain('Nenhuma conta a pagar em aberto com "Leroy".');
      expect(await pede("paguei a CP-999", "preparar_baixa", { lado: "pagar", contas: ["CP-999"] })).toContain("Conta a pagar CP-999 não encontrada.");
      expect(await pede("paguei a CP-p5", "preparar_baixa", { lado: "pagar", contas: ["CP-p5"] })).toContain("CP-p5:");
    });
    it("valor acima do que falta pagar: pergunta se foi juros; dito que foi, entra como juros", async () => {
      expect(await pede("paguei 655,50 da Enel", "preparar_baixa", { lado: "pagar", quem: "Enel", valor: 655.5 })).toContain("CP-p2 tem R$ 640,00 em aberto, e o valor dito passa R$ 15,50. Foi juros ou multa?");
      const r = await perguntar("foi juros", "preparar_baixa", { lado: "pagar", quem: "Enel", valor: 655.5, juros: 15.5 }, "financeiro", ctxDe("financeiro"), ["paguei 655,50 da Enel"]);
      const c = await confirmar(r.propostas![0].token);
      expect([c.status, c.texto]).toEqual([200, "Pagamento de R$ 655,50 na CP-p2."]);
      expect(Number((await pagar("p2")).pagamentos[0].jurosMulta)).toBe(15.5);
      const r2 = await perguntar("recebi 2800 do Bom Preço, 50 é juros", "preparar_baixa", { lado: "receber", quem: "Bom Preço", valor: 2800, juros: 50 });
      const c2 = await confirmar(r2.propostas![0].token);
      expect([c2.status, c2.texto]).toEqual([200, "Recebimento de R$ 2.800,00 na CR-r4."]);
      const rec = (await receber("r4"));
      expect([rec.status, Number(rec.recebimentos[0].valor), Number(rec.recebimentos[0].jurosMulta)]).toEqual(["RECEBIDO", 2750, 50]);
    });
    it("data que não chegou e boleto emitido", async () => {
      expect(await pede("paguei a Enel dia 20", "preparar_baixa", { lado: "pagar", quem: "Enel", data: "2026-12-20" })).toContain("A data do pagamento ainda não chegou");
      await prisma.contaReceber.update({ where: { id: "r5" }, data: { boletoStatus: "EMITIDO", boletoId: "b" } });
      expect(await pede("joga a CR-r5 pro dia 22", "preparar_vencimento", { lado: "receber", contas: ["CR-r5"], data: "2026-12-22" })).toContain("CR-r5:");
    });
    it("fornecedor fora do cadastro: vai sem fornecedor, com o nome na descrição e o aviso", async () => {
      const r = await perguntar("paguei 90 no estacionamento central", "preparar_despesa", { valor: 90, paga: true, fornecedor: "Estacionamento Central" });
      const p = r.propostas![0];
      expect([p.linhas[0], p.linhas[2]]).toEqual(["Fornecedor: não informado", "Descrição: Estacionamento Central"]);
      expect(p.avisos[0]).toContain('"Estacionamento Central" não está nos fornecedores');
    });
    it("despesa paga que já está em aberto: avisa que talvez seja a mesma", async () => {
      const r = await perguntar("paguei 640 pra enel", "preparar_despesa", { valor: 640, paga: true, fornecedor: "Enel" });
      expect(limpa(r.propostas![0].avisos.join(" "))).toContain("Já existe em aberto: CP-p2, Enel Energia, R$ 640,00, vence 15/12/2026. Se for a mesma, informe o pagamento dela.");
    });
  });

  describe("permissão e empresa", () => {
    it("o técnico e o supervisor não recebem as ferramentas; quem só recebe não mexe no lado a pagar", async () => {
      const { ferramentasDisponiveis } = await import("@/lib/ia/ferramentas");
      const nomes = (ctx: any) => ferramentasDisponiveis(ctx).map((f) => f.nome);
      const novas = ["preparar_despesa", "preparar_baixa", "preparar_estorno", "preparar_vencimento", "procurar_lancamento"];
      expect(nomes(ctxDe("dono"))).toEqual(expect.arrayContaining(novas));
      expect(nomes(ctxDe("tecnico")).filter((n) => novas.includes(n))).toEqual([]);
      const soReceber = { ...permissoesTotais(), financeiro: { ...(permissoesTotais() as any).financeiro, fluxoCaixa: false } } as Permissoes;
      const ctx = { ...ctxDe("financeiro"), permissoes: soReceber };
      expect(nomes(ctx)).not.toContain("preparar_despesa");
      const r = await perguntar("paguei a enel", "preparar_baixa", { lado: "pagar", quem: "Enel" }, "financeiro", ctx);
      expect(r.propostas ?? []).toEqual([]);
      expect(r.texto).toContain("não dá acesso a alterar as contas a pagar");
    });
    it("o cartão não vale para outra empresa, nem para quem perdeu a permissão", async () => {
      const token = (await perguntar("paguei a enel", "preparar_baixa", { lado: "pagar", quem: "Enel" })).propostas![0].token;
      entrar("dono", permissoesTotais(), "e2", "u-e2");
      expect((await confirmar(token)).status).not.toBe(200);
      entrar("financeiro", PRESETS.TECNICO);
      expect((await confirmar(token)).status).not.toBe(200);
      expect((await pagar("p2")).status).toBe("PENDENTE");
    });
    it("conta de outra empresa não é achada pelo valor, pelo nome nem pelo número", async () => {
      for (const busca of [{ valor: 77777 }, { texto: "SIGILOSO" }, { numero: "CP-SIGILOSO" }]) {
        const r = await perguntar("que conta é essa", "procurar_lancamento", busca, "dono");
        expect(r.texto).toMatch(/^Não encontrei\./);
        expect(r.listas ?? []).toEqual([]);
      }
    });
    it("sem a permissão Folha, o salário não aparece nem na busca nem na baixa", async () => {
      await prisma.contaPagar.create({ data: { id: "p-sal", empresaId: "e1", numero: "CP-sal", fornecedor: "Rafael Lima", descricao: "Salário de dezembro", valorTotal: 3333, saldoRestante: 3333, status: "PENDENTE", dataVencimento: new Date("2026-12-20T00:00:00Z"), categoriaId: "k-sal", tecnicoId: "t1" } });
      const t = permissoesTotais() as any;
      const ctx = { ...ctxDe("financeiro"), permissoes: { ...t, financeiro: { ...t.financeiro, folha: false } } as Permissoes };
      const r = await perguntar("que conta é essa de 3333", "procurar_lancamento", { valor: 3333 }, "financeiro", ctx);
      expect(r.texto).toBe("Não encontrei. Nenhum lançamento com R$ 3.333,00.");
      const b = await perguntar("paguei a CP-sal", "preparar_baixa", { lado: "pagar", contas: ["CP-sal"] }, "financeiro", ctx);
      expect(b.propostas ?? []).toEqual([]);
      const dono = await perguntar("que conta é essa de 3333", "procurar_lancamento", { valor: 3333 }, "dono");
      expect(dono.texto).toContain("Rafael Lima");
    });
    it("o saldo mudou depois do cartão de várias contas: não paga outro valor", async () => {
      const token = (await perguntar("paguei as duas", "preparar_baixa", { lado: "pagar", contas: ["CP-p1", "CP-p2"] })).propostas![0].token;
      await prisma.contaPagar.update({ where: { id: "p1" }, data: { valorTotal: 1500, saldoRestante: 1500 } });
      const r = await confirmar(token);
      expect(r.status).toBe(409);
      expect((await pagar("p2")).status).toBe("PENDENTE");
    });
  });
});

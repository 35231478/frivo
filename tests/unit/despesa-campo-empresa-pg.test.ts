/**
 * DESPESA DE CAMPO PAGA PELA EMPRESA → conta a pagar JÁ PAGA (decisão do dono do produto, 12/12) — rotas reais, Prisma
 * real, PostgreSQL real (dados fictícios). O fluxo inteiro:
 *  (a) cartão da empresa: a aprovação (sem escolher nada: o único cartão é sugerido) cria a conta JÁ PAGA no cartão, com
 *      a categoria do mapa, o centro de custo da política, competência e vencimento no dia da despesa, a descrição
 *      "Combustível – OS nº …", o comprovante anexado (o mesmo arquivo do cupom) e o vínculo 1-1 com a despesa; a lista
 *      do escritório mostra a conta e o cartão; a prévia mostrou o cartão sugerido;
 *  (b) a despesa conta UMA vez: o DRE (competência e caixa) vê só a conta, uma linha, no valor da despesa;
 *  (c) dinheiro com dois caixas: sem sugestão, a aprovação pede a conta e NADA muda; escolhendo, passa; o centro de custo
 *      pode ir vazio; conta de outra empresa ou inativa é recusada sem mudar nada;
 *  (d) dois cliques ao mesmo tempo: uma conta só;
 *  (e) em massa: a que tem conta sugerida é aprovada com a conta; a sem sugestão fica de fora, com o porquê;
 *  (f) recusada: nenhuma conta;  (g) do bolso continua igual: reembolso EM ABERTO para o colaborador.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_teste" npx vitest run tests/unit/despesa-campo-empresa-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { chaveHojeBR, diaCivilDeChave } from "@/lib/fuso";
import { MSG_CONTA_INVALIDA, MSG_ESCOLHA_CONTA } from "@/lib/financeiro/despesa-campo-conta";

vi.hoisted(() => {
  const noBrasil = new Date(Date.now() - 3 * 3_600_000);
  vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
  vi.setSystemTime(new Date(Date.UTC(noBrasil.getUTCFullYear(), noBrasil.getUTCMonth(), noBrasil.getUTCDate(), 15)));
});

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_desp_empresa_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 90_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/servidor", async (orig) => ({ ...(await orig<typeof import("@/lib/push/servidor")>()), usuariosComAparelho: vi.fn(async () => []), enviarPush: vi.fn(async () => ({ enviados: 0 })) }));

const comoEscritorio = () => {
  sessao.atual = { user: { id: "uA", name: "Ana", email: "uA@clima.test", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${query}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const FOTO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const HOJE = chaveHojeBR();
const ONTEM = (() => { const d = new Date(`${HOJE}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); })();

describe.skipIf(!URL_PG)("despesa de campo paga pela empresa → conta a pagar já paga (PostgreSQL real)", () => {
  let prisma: any;
  let seq = 0;
  const aprovar = (id: string, corpo: unknown = {}) => chamar("despesas-campo/[id]/aprovar", "POST", { id }, corpo);
  const previa = (id: string) => chamar("despesas-campo/[id]/previa", "GET", { id });
  const nova = async (o: { tecnicoId?: string; valor?: number; categoria?: string; pagamento?: string; meio?: string | null; conta?: string | null; data?: string; foto?: boolean }) => {
    const d = await prisma.despesaCampo.create({
      data: {
        empresaId: "e1", tecnicoId: o.tecnicoId ?? "tA", usuarioId: "uT", categoria: o.categoria ?? "COMBUSTIVEL", valor: o.valor ?? 100,
        data: diaCivilDeChave(o.data ?? ONTEM)!, pagamento: o.pagamento ?? "EMPRESA", pagamentoMeio: o.meio ?? null, contaBancariaId: o.conta ?? null,
        clientId: `emp-${++seq}`, ordemServicoId: "osA", atividadeId: "aA", criadoEm: new Date(),
        ...(o.foto === false ? {} : { foto: { create: { conteudo: FOTO } } }),
      },
      select: { id: true },
    });
    return d.id as string;
  };
  const contaDa = (despesaId: string) => prisma.despesaCampo.findUnique({ where: { id: despesaId }, select: { status: true, contaPagarId: true, contaBancariaId: true } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["despesas-campo", "despesas-campo/[id]/aprovar", "despesas-campo/[id]/previa", "despesas-campo/[id]/recusar", "despesas-campo/lote"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Total (fictícia)", cnpj: "12.345.678/0001-90", email: "e@clima.test" }, { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@outra.test" }] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1", reembolsoConfig: { centroCustoId: "cc1" } }, { empresaId: "e2" }] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Escritório", email: "uA@clima.test", senha: "x" },
      { id: "uT", empresaId: "e1", nome: "Técnico", email: "uT@clima.test", senha: "x", role: "TECNICO" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "tA", empresaId: "e1", nome: "Ana Lima", cpf: "529.982.247-25", telefone: "31988880101", pixTipo: "CPF", pixChave: "52998224725" },
      { id: "tB", empresaId: "e1", nome: "Bruno Reis", cpf: "111.444.777-35", telefone: "31988880102", pixTipo: "EMAIL", pixChave: "bruno@clima.test" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital (fictício)", cpfCnpj: "11222333000181" } });
    await prisma.ordemServico.create({ data: { id: "osA", empresaId: "e1", numero: "OS-E1", clienteId: "c1", criadoPorId: "uA", descricao: "Preventiva" } });
    await prisma.atividadeOs.create({ data: { id: "aA", empresaId: "e1", ordemServicoId: "osA", titulo: "Preventiva", tecnicoId: "tA", status: "EM_ANDAMENTO", iniciadaEm: new Date(Date.now() - 3_600_000) } });
    await prisma.categoriaFinanceira.createMany({ data: [{ id: "cfComb", empresaId: "e1", nome: "Combustível de campo", tipo: "DESPESA" }, { id: "cfAlim", empresaId: "e1", nome: "Refeições", tipo: "DESPESA" }] });
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { despesasCampoCategorias: { COMBUSTIVEL: "cfComb" } } });
    await prisma.centroCusto.createMany({ data: [{ id: "cc1", empresaId: "e1", nome: "Campo" }, { id: "cc2", empresaId: "e1", nome: "Obras" }] });
    await prisma.contaBancaria.createMany({ data: [
      { id: "cbBanco", empresaId: "e1", nome: "Inter PJ", tipo: "CORRENTE", padrao: true },
      { id: "cbCartao", empresaId: "e1", nome: "Visa final 1234", tipo: "CARTAO_CREDITO", contaPagamentoId: null },
      { id: "cbCaixa1", empresaId: "e1", nome: "Caixa da loja", tipo: "CAIXINHA" },
      { id: "cbCaixa2", empresaId: "e1", nome: "Caixa do furgão", tipo: "CAIXINHA" },
      { id: "cbInativa", empresaId: "e1", nome: "Conta encerrada", tipo: "CORRENTE", ativo: false },
      { id: "cbOutra", empresaId: "e2", nome: "Da outra", tipo: "CORRENTE" },
    ] });
    await prisma.contaBancaria.update({ where: { id: "cbCartao" }, data: { contaPagamentoId: "cbBanco" } });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  let dCartao = "";
  it("(a) cartão da empresa: nasce a conta JÁ PAGA no cartão, com categoria, centro, comprovante e o vínculo com a OS", async () => {
    comoEscritorio();
    dCartao = await nova({ valor: 187.4, meio: "CARTAO" });
    const p = await previa(dCartao);
    expect(p.status).toBe(200);
    expect(p.json.empresa).toMatchObject({ dia: ONTEM, meio: "CARTAO", sugerida: "cbCartao", centroPadrao: "cc1" });
    expect(p.json.empresa.contas.map((c: any) => c.id)).not.toContain("cbInativa");
    expect(p.json.empresa.contas.map((c: any) => c.id)).not.toContain("cbOutra");

    const r = await aprovar(dCartao);
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.reembolso).toBeNull();
    expect(r.json.contaEmpresa).toMatchObject({ conta: { id: "cbCartao", nome: "Visa final 1234", cartao: true } });
    const ligada = await contaDa(dCartao);
    expect(ligada).toMatchObject({ status: "APROVADA", contaPagarId: r.json.contaPagarId, contaBancariaId: "cbCartao" });

    const conta = await prisma.contaPagar.findUnique({ where: { id: r.json.contaPagarId }, include: { pagamentos: true, anexos: true } });
    expect(conta).toMatchObject({
      status: "PAGO_TOTAL", descricao: "Combustível – OS nº OS-E1", fornecedor: "Despesa de campo — Ana Lima", tecnicoId: null,
      categoriaId: "cfComb", centroCustoId: "cc1", contaBancariaId: "cbCartao", formaPagamento: "CARTAO", criadoPorId: "uA",
    });
    expect(Number(conta.valorTotal)).toBe(187.4);
    expect(Number(conta.saldoRestante)).toBe(0);
    expect(conta.dataCompetencia.toISOString().slice(0, 10)).toBe(ONTEM);
    expect(conta.dataVencimento.toISOString().slice(0, 10)).toBe(ONTEM);
    expect(conta.observacao).toContain("paga com cartão da empresa");
    // O pagamento sai do CARTÃO (entra na fatura dele e depois é conciliado com o extrato do cartão)
    expect(conta.pagamentos).toHaveLength(1);
    expect(conta.pagamentos[0]).toMatchObject({ contaBancariaId: "cbCartao", banco: "Visa final 1234", formaPagamento: "CARTAO", usuarioId: "uA", estornadoEm: null });
    expect(Number(conta.pagamentos[0].valor)).toBe(187.4);
    expect(conta.pagamentos[0].dataPagamento.toISOString().slice(0, 10)).toBe(ONTEM);
    // O comprovante: o cupom do técnico, anexado à conta
    expect(conta.anexos).toHaveLength(1);
    expect(conta.anexos[0]).toMatchObject({ tipo: "image/png", nome: "comprovante-despesa-de-campo.png", conteudo: FOTO, criadoPorId: "uA" });
    expect(conta.anexos[0].tamanho).toBeGreaterThan(0);

    // A lista do escritório mostra a conta e o cartão
    const l = await chamar("despesas-campo", "GET", {}, undefined, "?status=TODAS");
    const linha = (l.json.despesas ?? l.json).find((x: any) => x.id === dCartao);
    expect(linha).toMatchObject({ meio: "CARTAO", contaQuePagou: "Visa final 1234", contaPagar: { id: r.json.contaPagarId, status: "PAGO_TOTAL" } });
    // Aprovar de novo não cria outra conta
    expect((await aprovar(dCartao)).status).toBe(409);
    expect(await prisma.contaPagar.count({ where: { empresaId: "e1" } })).toBe(1);
  });

  it("(b) a despesa conta UMA vez: o DRE (competência e caixa) vê só a conta, uma linha, no valor da despesa", async () => {
    const { movimentosDoAno } = await import("@/lib/financeiro/dre-server");
    const ano = Number(ONTEM.slice(0, 4));
    for (const base of ["competencia", "caixa"] as const) {
      const ms = (await movimentosDoAno("e1", base, ano, new Date(), prisma)).filter((m: any) => m.categoriaId === "cfComb");
      expect(ms, base).toHaveLength(1);
      expect(ms[0]).toMatchObject({ dia: ONTEM, centroCustoId: "cc1" });
      expect(Math.abs(ms[0].valor)).toBe(187.4);
    }
  });

  it("(c) dinheiro com dois caixas: pede a conta e nada muda; escolhendo, passa; centro vazio; conta de fora ou inativa é recusada", async () => {
    comoEscritorio();
    const d = await nova({ valor: 42, categoria: "ALIMENTACAO", meio: "DINHEIRO" });
    expect((await previa(d)).json.empresa.sugerida).toBeNull();
    const semConta = await aprovar(d);
    expect(semConta.status).toBe(422);
    expect(semConta.json.erro).toBe(MSG_ESCOLHA_CONTA);
    for (const conta of ["cbOutra", "cbInativa", "nao-existe"]) {
      const r = await aprovar(d, { contaBancariaId: conta });
      expect(r.status, conta).toBe(422);
      expect(r.json.erro).toBe(MSG_CONTA_INVALIDA);
    }
    expect(await contaDa(d)).toMatchObject({ status: "PENDENTE", contaPagarId: null });
    expect(await prisma.contaPagar.count({ where: { empresaId: "e1" } })).toBe(1);

    const ok = await aprovar(d, { contaBancariaId: "cbCaixa2", categoriaId: "cfAlim", centroCustoId: null });
    expect(ok.status, JSON.stringify(ok.json)).toBe(200);
    const conta = await prisma.contaPagar.findUnique({ where: { id: ok.json.contaPagarId }, include: { pagamentos: true } });
    expect(conta).toMatchObject({ status: "PAGO_TOTAL", categoriaId: "cfAlim", centroCustoId: null, contaBancariaId: "cbCaixa2", formaPagamento: "DINHEIRO", descricao: "Alimentação – OS nº OS-E1" });
    expect(conta.pagamentos[0]).toMatchObject({ contaBancariaId: "cbCaixa2", formaPagamento: "DINHEIRO" });
  });

  it("(d) dois cliques ao mesmo tempo: uma conta só", async () => {
    comoEscritorio();
    const d = await nova({ valor: 15, categoria: "PEDAGIO", conta: "cbBanco" });
    const rs = await Promise.all([aprovar(d), aprovar(d)]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await prisma.contaPagar.count({ where: { despesaCampo: { id: d } } })).toBe(1);
    const conta = await prisma.contaPagar.findFirst({ where: { despesaCampo: { id: d } }, include: { pagamentos: true } });
    // Conta bancária: a forma fica em aberto (pode ter sido PIX, débito ou transferência)
    expect(conta).toMatchObject({ contaBancariaId: "cbBanco", formaPagamento: null, status: "PAGO_TOTAL" });
  });

  it("(e) em massa: com conta sugerida, aprova com a conta; sem sugestão, fica de fora com o porquê", async () => {
    comoEscritorio();
    const comCartao = await nova({ tecnicoId: "tB", valor: 60, meio: "CARTAO", data: HOJE });
    const semConta = await nova({ tecnicoId: "tB", valor: 70, meio: "DINHEIRO", categoria: "ESTACIONAMENTO", data: HOJE });
    const r = await chamar("despesas-campo/lote", "POST", {}, { ids: [comCartao, semConta], acao: "aprovar" });
    expect(r.status).toBe(200);
    expect(r.json.feitas).toEqual([comCartao]);
    expect(r.json.puladas).toEqual([{ id: semConta, motivo: MSG_ESCOLHA_CONTA }]);
    expect(await contaDa(comCartao)).toMatchObject({ status: "APROVADA", contaBancariaId: "cbCartao" });
    expect(await contaDa(semConta)).toMatchObject({ status: "PENDENTE", contaPagarId: null });
  });

  it("(f) recusada: não gera nada", async () => {
    comoEscritorio();
    const antes = await prisma.contaPagar.count({ where: { empresaId: "e1" } });
    const d = await nova({ valor: 33, meio: "CARTAO" });
    const r = await chamar("despesas-campo/[id]/recusar", "POST", { id: d }, { motivo: "Sem relação com a OS" });
    expect(r.status).toBe(200);
    expect(await contaDa(d)).toMatchObject({ status: "RECUSADA", contaPagarId: null });
    expect(await prisma.contaPagar.count({ where: { empresaId: "e1" } })).toBe(antes);
  });

  it("(g) do bolso continua igual: reembolso EM ABERTO para o colaborador (favorecido), sem pagamento", async () => {
    comoEscritorio();
    const d = await nova({ pagamento: "PROPRIO", valor: 25 });
    const r = await aprovar(d);
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.contaEmpresa).toBeUndefined();
    const conta = await prisma.contaPagar.findUnique({ where: { id: r.json.contaPagarId }, include: { pagamentos: true } });
    expect(conta).toMatchObject({ tecnicoId: "tA", status: "PENDENTE" });
    expect(conta.pagamentos).toHaveLength(0);
  });
});

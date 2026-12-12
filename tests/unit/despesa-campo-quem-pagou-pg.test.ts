/**
 * "QUEM PAGOU" no app e na OS (decisão do dono do produto, 12/12) — Prisma real, PostgreSQL real (dados fictícios).
 * O fluxo inteiro, da escolha do técnico até a conta já paga:
 *  (a) app: "Paguei com cartão da empresa" grava EMPRESA + CARTAO; a aprovação, sem escolher nada, paga no ÚNICO cartão;
 *  (b) app: "Paguei com dinheiro da empresa" com UM caixa: a aprovação paga no caixa;
 *  (c) "Paguei com meu dinheiro": nunca grava meio (mesmo se vier), e vira reembolso em aberto como sempre;
 *  (d) correção: trocar cartão → dinheiro fica na trilha ("Cartão da empresa → Dinheiro da empresa"); a correção do app
 *      de antes (sem o meio) mantém o meio que já estava;
 *  (e) OS, "Quem pagou: Empresa" com a conta escolhida: a despesa guarda a conta e o meio dela, e a aprovação usa essa
 *      conta mesmo havendo dois caixas; conta inativa ou de outra empresa é recusada e nada é gravado;
 *  (f) a lista de contas do formulário da OS: só as ativas desta empresa.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_teste" npx vitest run tests/unit/despesa-campo-quem-pagou-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { chaveHojeBR } from "@/lib/fuso";
import { MSG_CONTA_INVALIDA } from "@/lib/financeiro/despesa-campo-conta";

vi.hoisted(() => {
  const noBrasil = new Date(Date.now() - 3 * 3_600_000);
  vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
  vi.setSystemTime(new Date(Date.UTC(noBrasil.getUTCFullYear(), noBrasil.getUTCMonth(), noBrasil.getUTCDate(), 15)));
});

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_quem_pagou_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 90_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/servidor", async (orig) => ({ ...(await orig<typeof import("@/lib/push/servidor")>()), usuariosComAparelho: vi.fn(async () => []), enviarPush: vi.fn(async () => ({ enviados: 0 })) }));

const comoEscritorio = () => {
  sessao.atual = { user: { id: "uA", name: "Ana", email: "uA@clima.test", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const FOTO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const HOJE = chaveHojeBR();
const TECNICO = { empresaId: "e1", usuarioId: "uT", escopo: { restrito: true, tecnicoId: "tA" } };

describe.skipIf(!URL_PG)("Quem pagou: app (dinheiro da empresa / cartão da empresa / meu dinheiro) e OS (Empresa com a conta / Técnico)", () => {
  let prisma: any;
  let desp: typeof import("@/lib/execucao/despesas");
  let seq = 0;
  const lancarApp = (o: { pagamento: "EMPRESA" | "PROPRIO"; meio?: "DINHEIRO" | "CARTAO"; valor?: number; clientId?: string }) =>
    desp.lancarDespesa(TECNICO as any, { clientId: o.clientId ?? `app-${++seq}`, categoria: "COMBUSTIVEL", valor: o.valor ?? 50, data: HOJE, pagamento: o.pagamento, ...(o.meio && { meio: o.meio }), foto: FOTO }, null, HOJE);
  const linha = (id: string) => prisma.despesaCampo.findUnique({ where: { id }, select: { pagamento: true, pagamentoMeio: true, contaBancariaId: true, contaPagarId: true, status: true } });
  const aprovar = (id: string, corpo: unknown = {}) => chamar("despesas-campo/[id]/aprovar", "POST", { id }, corpo);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    desp = await import("@/lib/execucao/despesas");
    await Promise.all(["despesas-campo/[id]/aprovar", "despesas-campo/contas", "ordens/[id]/despesas-campo"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Total (fictícia)", cnpj: "12.345.678/0001-90", email: "e@clima.test" }, { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@outra.test" }] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1", reembolsoConfig: { exigeFoto: false } }, { empresaId: "e2" }] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Escritório", email: "uA@clima.test", senha: "x" },
      { id: "uT", empresaId: "e1", nome: "Rafael Moura", email: "uT@clima.test", senha: "x", role: "TECNICO" },
    ] });
    await prisma.tecnico.create({ data: { id: "tA", empresaId: "e1", nome: "Rafael Moura", cpf: "529.982.247-25", telefone: "31988880101", pixTipo: "CPF", pixChave: "52998224725" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital (fictício)", cpfCnpj: "11222333000181" } });
    await prisma.ordemServico.create({ data: { id: "osA", empresaId: "e1", numero: "OS-Q1", clienteId: "c1", criadoPorId: "uA", descricao: "Preventiva" } });
    await prisma.atividadeOs.create({ data: { id: "aA", empresaId: "e1", ordemServicoId: "osA", titulo: "Preventiva", tecnicoId: "tA", status: "EM_ANDAMENTO", iniciadaEm: new Date(Date.now() - 3_600_000) } });
    await prisma.contaBancaria.createMany({ data: [
      { id: "cbBanco", empresaId: "e1", nome: "Inter PJ", tipo: "CORRENTE", padrao: true },
      { id: "cbCartao", empresaId: "e1", nome: "Visa final 1234", tipo: "CARTAO_CREDITO" },
      { id: "cbCaixa1", empresaId: "e1", nome: "Caixa da loja", tipo: "CAIXINHA" },
      { id: "cbInativa", empresaId: "e1", nome: "Conta encerrada", tipo: "CORRENTE", ativo: false },
      { id: "cbOutra", empresaId: "e2", nome: "Da outra", tipo: "CAIXINHA" },
    ] });
    await prisma.contaBancaria.update({ where: { id: "cbCartao" }, data: { contaPagamentoId: "cbBanco" } });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("(a) app, cartão da empresa: grava o meio e a aprovação, sem escolher nada, paga no único cartão", async () => {
    const r = await lancarApp({ pagamento: "EMPRESA", meio: "CARTAO", valor: 187.4 });
    expect(r.ok && r.status).toBe(201);
    const id = (r as any).dados.id;
    expect(await linha(id)).toMatchObject({ pagamento: "EMPRESA", pagamentoMeio: "CARTAO", contaBancariaId: null });
    // O app mostra "Cartão da empresa"
    const minhas = await desp.despesasDoColaborador(TECNICO as any);
    expect(minhas?.find((d) => d.id === id)?.meio).toBe("CARTAO");
    comoEscritorio();
    const a = await aprovar(id);
    expect(a.status, JSON.stringify(a.json)).toBe(200);
    expect(a.json.contaEmpresa.conta).toMatchObject({ id: "cbCartao", cartao: true });
    const conta = await prisma.contaPagar.findUnique({ where: { id: a.json.contaPagarId } });
    expect([conta.status, conta.contaBancariaId, conta.formaPagamento, Number(conta.valorTotal)]).toEqual(["PAGO_TOTAL", "cbCartao", "CARTAO", 187.4]);
  });

  it("(b) app, dinheiro da empresa com um caixa só: a aprovação paga no caixa", async () => {
    const r = await lancarApp({ pagamento: "EMPRESA", meio: "DINHEIRO", valor: 30 });
    const id = (r as any).dados.id;
    expect(await linha(id)).toMatchObject({ pagamentoMeio: "DINHEIRO" });
    comoEscritorio();
    const a = await aprovar(id);
    expect(a.status, JSON.stringify(a.json)).toBe(200);
    const conta = await prisma.contaPagar.findUnique({ where: { id: a.json.contaPagarId } });
    expect([conta.status, conta.contaBancariaId, conta.formaPagamento]).toEqual(["PAGO_TOTAL", "cbCaixa1", "DINHEIRO"]);
  });

  it("(c) meu dinheiro: nunca grava meio, e vira reembolso EM ABERTO para o colaborador", async () => {
    const r = await lancarApp({ pagamento: "PROPRIO", meio: "CARTAO", valor: 22 });
    const id = (r as any).dados.id;
    expect(await linha(id)).toMatchObject({ pagamento: "PROPRIO", pagamentoMeio: null });
    comoEscritorio();
    const a = await aprovar(id);
    expect(a.status, JSON.stringify(a.json)).toBe(200);
    const d = await prisma.despesaCampo.findUnique({ where: { id }, select: { reembolsoContaId: true } });
    const conta = await prisma.contaPagar.findUnique({ where: { id: d.reembolsoContaId } });
    expect([conta.status, conta.tecnicoId]).toEqual(["PENDENTE", "tA"]);
  });

  it("(d) correção: cartão → dinheiro fica na trilha; a correção do app de antes (sem o meio) mantém o meio", async () => {
    const clientId = `app-${++seq}`;
    const r = await lancarApp({ pagamento: "EMPRESA", meio: "CARTAO", valor: 40, clientId });
    const id = (r as any).dados.id;
    const base = { clientId, categoria: "COMBUSTIVEL" as const, valor: 40, data: HOJE, pagamento: "EMPRESA" as const, descricao: "" };
    const e1 = await desp.editarDespesa(TECNICO as any, { ...base, meio: "DINHEIRO" }, HOJE);
    expect(e1.ok && (e1 as any).dados.mudou).toBe(true);
    expect(await linha(id)).toMatchObject({ pagamentoMeio: "DINHEIRO" });
    const h = await prisma.despesaCampoHistorico.findFirst({ where: { despesaId: id, acao: "EDITADA" }, orderBy: { criadoEm: "desc" } });
    expect(h.detalhes).toBe("Pagamento: Cartão da empresa → Dinheiro da empresa");
    // App de antes: corrige só o valor, sem mandar o meio — o "dinheiro da empresa" continua
    const e2 = await desp.editarDespesa(TECNICO as any, { ...base, valor: 45 }, HOJE);
    expect(e2.ok).toBe(true);
    expect(await linha(id)).toMatchObject({ pagamento: "EMPRESA", pagamentoMeio: "DINHEIRO" });
    // Virou do bolso: o meio sai
    const e3 = await desp.editarDespesa(TECNICO as any, { ...base, valor: 45, pagamento: "PROPRIO" }, HOJE);
    expect(e3.ok).toBe(true);
    expect(await linha(id)).toMatchObject({ pagamento: "PROPRIO", pagamentoMeio: null });
    const h3 = await prisma.despesaCampoHistorico.findFirst({ where: { despesaId: id, acao: "EDITADA" }, orderBy: { criadoEm: "desc" } });
    expect(h3.detalhes).toBe("Pagamento: Dinheiro da empresa → Do meu bolso");
  });

  it("(e) OS, Quem pagou: Empresa com a conta escolhida — a despesa guarda a conta e a aprovação usa ela", async () => {
    comoEscritorio();
    // Um segundo caixa: sem a conta gravada, o dinheiro não teria sugestão
    await prisma.contaBancaria.create({ data: { id: "cbCaixa2", empresaId: "e1", nome: "Caixa do furgão", tipo: "CAIXINHA" } });
    const corpo = { atividadeId: "aA", tecnicoId: "tA", categoria: "ALIMENTACAO", valor: 64.9, data: HOJE, pagamento: "EMPRESA", foto: FOTO };
    for (const ruim of ["cbInativa", "cbOutra", "nao-existe"]) {
      const r = await chamar("ordens/[id]/despesas-campo", "POST", { id: "osA" }, { ...corpo, contaBancariaId: ruim });
      expect([r.status, r.json.erro]).toEqual([422, MSG_CONTA_INVALIDA]);
    }
    expect(await prisma.despesaCampo.count({ where: { valor: 64.9 } })).toBe(0);
    const r = await chamar("ordens/[id]/despesas-campo", "POST", { id: "osA" }, { ...corpo, contaBancariaId: "cbCaixa2" });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect(await linha(r.json.id)).toMatchObject({ pagamento: "EMPRESA", pagamentoMeio: "DINHEIRO", contaBancariaId: "cbCaixa2" });
    const a = await aprovar(r.json.id);
    expect(a.status, JSON.stringify(a.json)).toBe(200);
    const conta = await prisma.contaPagar.findUnique({ where: { id: a.json.contaPagarId } });
    expect([conta.status, conta.contaBancariaId]).toEqual(["PAGO_TOTAL", "cbCaixa2"]);
    // Técnico (reembolso) com uma conta no corpo: a conta não vale para o bolso (nada gravado)
    const t = await chamar("ordens/[id]/despesas-campo", "POST", { id: "osA" }, { ...corpo, valor: 12, pagamento: "PROPRIO", contaBancariaId: "cbCaixa2" });
    expect(t.status).toBe(201);
    expect(await linha(t.json.id)).toMatchObject({ pagamento: "PROPRIO", pagamentoMeio: null, contaBancariaId: null });
    // Cartão escolhido: o meio gravado é CARTAO
    const c = await chamar("ordens/[id]/despesas-campo", "POST", { id: "osA" }, { ...corpo, valor: 13, contaBancariaId: "cbCartao" });
    expect(await linha(c.json.id)).toMatchObject({ pagamentoMeio: "CARTAO", contaBancariaId: "cbCartao" });
  });

  it("(f) as contas do formulário da OS: só as ativas desta empresa, com o tipo (nada de saldo)", async () => {
    comoEscritorio();
    const r = await chamar("despesas-campo/contas", "GET");
    expect(r.status).toBe(200);
    expect(r.json.contas.map((c: any) => c.id).sort()).toEqual(["cbBanco", "cbCaixa1", "cbCaixa2", "cbCartao"]);
    expect(Object.keys(r.json.contas[0]).sort()).toEqual(["id", "nome", "tipo"]);
  });
});

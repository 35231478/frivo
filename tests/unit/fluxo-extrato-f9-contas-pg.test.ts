/**
 * Fluxo e extrato, F9 (docs/fluxo-extrato/proposta.md, Parte 6), PostgreSQL real: as Contas financeiras.
 *  - o tipo de conta pela rota do cadastro: a conta corrente pede banco, agência, conta e modalidade; o cartão pede os
 *    dados dele e uma conta de pagamento que seja outra conta da empresa e não seja cartão; o saldo até hoje;
 *  - o que não é do tipo vai vazio; o cartão nunca é a padrão;
 *  - o detalhe da conta: o extrato travado nela, a outra empresa = 404, sem o Fluxo de caixa = sem permissão;
 *  - a rota antiga leva à nova; o SQL roda por cima do schema do Prisma sem mudar nada (2x).
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/fluxo-extrato-f9-contas-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_f9_contas_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-10T15:00:00Z");
const dia = (d: string) => new Date(`${d}T00:00:00Z`);
vi.setConfig({ testTimeout: 90_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); },
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }), usePathname: () => "/financeiro/contas-financeiras/k1",
  useSearchParams: () => new URLSearchParams(),
}));
const entrar = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana", email: "a@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string>, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const criar = (corpo: Record<string, unknown>) => chamar("cadastros/[entidade]", "POST", { entidade: "contas-bancarias" }, corpo);
const editar = (id: string, corpo: Record<string, unknown>) => chamar("cadastros/[entidade]/[id]", "PATCH", { entidade: "contas-bancarias", id }, corpo);
const sp = (t: string) => t.replace(/ /g, " ");

const CORRENTE = { tipo: "CORRENTE", nome: "Inter empresa", codigoBanco: "077", agencia: "0001", conta: "1234567-8", modalidade: "PJ", saldoInicial: "1.000,00", saldoInicialEm: "2026-12-01" };
const CARTAO = { tipo: "CARTAO_CREDITO", nome: "Cartão da empresa", cartaoFinal: "4321", cartaoBandeira: "Visa", cartaoEmissor: "Banco Inter", cartaoDiaFechamento: 3, cartaoDiaVencimento: 10, saldoInicial: "0,00", saldoInicialEm: "2026-12-01" };

describe.skipIf(!URL_PG)("F9: as Contas financeiras (PostgreSQL real)", () => {
  let prisma: any;
  const psqlSql = (arquivo: string) => execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "--single-transaction", "-f", path.join(RAIZ, "prisma/sql", arquivo)], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, stdio: "pipe",
  });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["cadastros/[entidade]", "cadastros/[entidade]/[id]"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Frio Norte", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" },
      { id: "u2", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital Santa Clara", cpfCnpj: "11222333000181" } });
    await prisma.contaBancaria.createMany({ data: [
      { id: "k1", empresaId: "e1", nome: "Caixa da loja", saldoInicial: 100, saldoInicialEm: dia("2026-12-01") },
      { id: "k2", empresaId: "e1", nome: "Sicredi", saldoInicial: 0, saldoInicialEm: dia("2026-12-01") },
      { id: "kOutra", empresaId: "e2", nome: "Conta da outra", saldoInicial: 0, saldoInicialEm: dia("2026-12-01") },
    ] });
    const rec = async (id: string, contaBancariaId: string, valor: number, recebido: string) => {
      await prisma.contaReceber.create({ data: {
        id, empresaId: "e1", clienteId: "c1", numero: `CR-${id}`, descricao: `Recebimento ${id}`, valor, status: "RECEBIDO",
        dataVencimento: dia(recebido), dataRecebimento: dia(recebido), valorRecebido: valor, contaBancariaId,
      } });
      await prisma.contaReceberRecebimento.create({ data: { empresaId: "e1", contaReceberId: id, contaBancariaId, valor, data: dia(recebido) } });
    };
    await rec("r1", "k1", 250, "2026-12-04");
    await rec("r2", "k2", 980, "2026-12-05");
  }, 180_000);

  beforeEach(() => entrar());

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("conta corrente: pede banco, agência, conta e modalidade; grava o tipo e deixa os dados de cartão vazios", async () => {
    const semModalidade = await criar({ ...CORRENTE, modalidade: null });
    expect(semModalidade.status).toBe(400);
    expect(JSON.stringify(semModalidade.json)).toContain("modalidade");
    const futura = await criar({ ...CORRENTE, saldoInicialEm: "2026-12-11" });
    expect(futura.status).toBe(400);
    expect(JSON.stringify(futura.json)).toContain("A data vai até hoje.");

    const r = await criar({ ...CORRENTE, cartaoFinal: "9999" });
    expect(r.status).toBeLessThan(300);
    const c = await prisma.contaBancaria.findFirst({ where: { empresaId: "e1", nome: "Inter empresa" } });
    expect(c).toMatchObject({ tipo: "CORRENTE", modalidade: "PJ", codigoBanco: "077", agencia: "0001", cartaoFinal: null });
    expect(c.banco).toBeTruthy();
  });

  it("cartão: a conta de pagamento é outra conta da empresa que não é cartão; o cartão nunca é a padrão", async () => {
    const sem = await criar({ ...CARTAO });
    expect(sem.status).toBe(400);
    expect(JSON.stringify(sem.json)).toContain("cartaoContaPagamentoId");
    const daOutra = await criar({ ...CARTAO, cartaoContaPagamentoId: "kOutra" });
    expect(daOutra.status).toBe(400);
    expect(JSON.stringify(daOutra.json)).toContain("Escolha outra conta da empresa para pagar o cartão.");
    const diaRuim = await criar({ ...CARTAO, cartaoContaPagamentoId: "k1", cartaoDiaVencimento: 32 });
    expect(diaRuim.status).toBe(400);

    const ok = await criar({ ...CARTAO, cartaoContaPagamentoId: "k1", padrao: true, codigoBanco: "077", agencia: "0001" });
    expect(ok.status).toBeLessThan(300);
    const cartao = await prisma.contaBancaria.findFirst({ where: { empresaId: "e1", nome: "Cartão da empresa" } });
    expect(cartao).toMatchObject({
      tipo: "CARTAO_CREDITO", padrao: false, cartaoFinal: "4321", cartaoContaPagamentoId: "k1", cartaoDiaFechamento: 3, cartaoDiaVencimento: 10,
      codigoBanco: null, agencia: null, modalidade: null,
    });

    // Outro cartão pago pelo cartão: não
    const pagoPorCartao = await criar({ ...CARTAO, nome: "Segundo cartão", cartaoContaPagamentoId: cartao.id });
    expect(pagoPorCartao.status).toBe(400);
    // A estrela "tornar padrão" no cartão: não
    const estrela = await editar(cartao.id, { padrao: true });
    expect(estrela.status).toBe(400);
    expect((await prisma.contaBancaria.findUnique({ where: { id: cartao.id } })).padrao).toBe(false);

    // Trocar o cartão para conta caixinha limpa os dados de cartão
    const troca = await editar(cartao.id, { tipo: "CAIXINHA", nome: "Caixinha", saldoInicial: "10,00", saldoInicialEm: "2026-12-01" });
    expect(troca.status).toBeLessThan(300);
    expect(await prisma.contaBancaria.findUnique({ where: { id: cartao.id } })).toMatchObject({ tipo: "CAIXINHA", cartaoFinal: null, cartaoContaPagamentoId: null, cartaoDiaVencimento: null });
  });

  it("detalhe da conta: o extrato só desta conta, com o saldo atual dela", async () => {
    const { default: Detalhe } = await import("@/app/(dashboard)/financeiro/contas-financeiras/[id]/page");
    const html = sp(renderToStaticMarkup(await Detalhe({ params: Promise.resolve({ id: "k1" }), searchParams: Promise.resolve({ mes: "2026-12" }) })));
    expect(html).toContain("Caixa da loja");
    expect(html).toContain("Recebimento r1");
    expect(html).not.toContain("Recebimento r2");
    expect(html).toMatch(/data-saldo-atual[^>]*>[\s\S]*?R\$ 350,00/);
    expect(html).toContain("data-analise-conta");
    expect(html).toContain("contas=k1");
    // Mesmo pedindo outra conta na URL, o extrato fica nesta
    const forcado = sp(renderToStaticMarkup(await Detalhe({ params: Promise.resolve({ id: "k1" }), searchParams: Promise.resolve({ mes: "2026-12", contas: "k2" }) })));
    expect(forcado).toContain("Recebimento r1");
    expect(forcado).not.toContain("Recebimento r2");
  });

  it("detalhe: a conta de outra empresa não abre; sem o Fluxo de caixa, sem permissão", async () => {
    const { default: Detalhe } = await import("@/app/(dashboard)/financeiro/contas-financeiras/[id]/page");
    await expect(Detalhe({ params: Promise.resolve({ id: "kOutra" }), searchParams: Promise.resolve({}) })).rejects.toThrow("404");
    entrar(montarPermissoes({ financeiro: ["visualizar", "contasReceber"] }));
    await expect(Detalhe({ params: Promise.resolve({ id: "k1" }), searchParams: Promise.resolve({}) })).rejects.toThrow("redirect /sem-permissao");
  });

  it("a rota antiga leva às Contas financeiras", async () => {
    const { default: Antiga } = await import("@/app/(dashboard)/financeiro/contas-bancarias/page");
    expect(() => (Antiga as () => unknown)()).toThrow("redirect /financeiro/contas-financeiras");
  });

  it("o SQL roda por cima do schema do Prisma sem mudar nada (2x)", async () => {
    const antes = await prisma.contaBancaria.findMany({ orderBy: { id: "asc" } });
    psqlSql("2027-05-20_contas_financeiras_tipo.sql");
    psqlSql("2027-05-20_contas_financeiras_tipo.sql");
    expect(await prisma.contaBancaria.findMany({ orderBy: { id: "asc" } })).toEqual(antes);
  });
});

/**
 * Recibo do pagamento (Contas a pagar), pela página real com o Prisma real num PostgreSQL real (schema próprio):
 *  - só a conta toda paga tem recibo; a aberta e a paga em parte mostram "Recibo indisponível";
 *  - o texto: quem recebe declara ter recebido da empresa (razão social e CNPJ), com o valor pago por extenso;
 *  - quem assina é o fornecedor (o do cadastro, com o documento; senão o texto gravado na conta);
 *  - conta de outra empresa: 404; sem Financeiro › Visualizar: sem permissão.
 *
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/recibo-pagar-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { motivoNaoReciboPagar, motivoReciboNoPagamento, recebedorDoRecibo } from "@/lib/financeiro/recibo-pagamento";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_recibo_pagar_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const nav = vi.hoisted(() => ({ redirect: vi.fn((u: string) => { throw new Error(`REDIRECT ${u}`); }), notFound: vi.fn(() => { throw new Error("NOT_FOUND"); }) }));
vi.mock("next/navigation", () => ({ redirect: nav.redirect, notFound: nav.notFound, useRouter: () => ({}), usePathname: () => "/" }));

const logar = (permissoes: Permissoes = permissoesTotais(), id = "u1", empresaId = "e1") => {
  sessao.atual = { user: { id, name: "Ana", email: `${id}@x.com`, empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const texto = (html: string) => html.replace(/<style>[^<]*<\/style>/, "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ");

describe("Recibo do pagamento: regras", () => {
  it("só a conta toda paga tem recibo; no painel, só o valor que quita", () => {
    expect(motivoNaoReciboPagar("PAGO_TOTAL")).toBeNull();
    for (const s of ["PENDENTE", "VENCIDO", "PAGO_PARCIAL", "CANCELADO"]) expect(motivoNaoReciboPagar(s)).toMatch(/toda paga/);
    expect(motivoReciboNoPagamento(true)).toBeNull();
    expect(motivoReciboNoPagamento(false)).toMatch(/pagamento parcial/);
  });
  it("quem assina: o cadastro do fornecedor; sem cadastro, o texto da conta", () => {
    expect(recebedorDoRecibo({ fornecedor: "Texto", fornecedorCnpj: "1", fornecedorCadastro: { nome: "João Técnico", documento: "12345678909" } }))
      .toEqual({ nome: "João Técnico", documento: "12345678909" });
    expect(recebedorDoRecibo({ fornecedor: "Posto Exemplo", fornecedorCnpj: null, fornecedorCadastro: null })).toEqual({ nome: "Posto Exemplo", documento: null });
  });
});

describe.skipIf(!URL_PG)("Recibo do pagamento (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  async function conta(dados: Record<string, unknown> = {}) {
    n++;
    return prisma.contaPagar.create({
      data: { id: `cp${n}`, empresaId: "e1", numero: `CP-${n}`, fornecedor: "Texto antigo", descricao: "Instalação de split (mão de obra)", valorTotal: 850, saldoRestante: 850, status: "PENDENTE",
        dataVencimento: new Date("2026-12-20T00:00:00Z"), ...dados },
    });
  }
  const Recibo = async () => (await import("@/app/(impressao)/financeiro/contas-pagar/[id]/recibo/page")).default;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    vi.resetModules();
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total Refrigeração Ltda", nomeFantasia: "Clima Total", cnpj: "12345678000190", email: "e@x.com", cidade: "São Paulo", estado: "SP" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [{ id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" }] });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "João da Silva (técnico autônomo)", documento: "12345678909" } });
    logar();
  }, 120_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`], { stdio: "pipe" });
  });

  it("paga: o fornecedor declara que recebeu da empresa, com o valor pago por extenso, e assina", async () => {
    const paga = await conta({ status: "PAGO_TOTAL", valorPago: 850, saldoRestante: 0, fornecedorId: "f1", formaPagamento: "PIX", dataPagamento: new Date("2026-12-18T15:00:00Z") });
    const html = renderToStaticMarkup(await (await Recibo())({ params: Promise.resolve({ id: paga.id }) }));
    const t = texto(html);
    expect(t).toContain("Recebi de Clima Total Refrigeração Ltda, CNPJ 12.345.678/0001-90, a importância de R$ 850,00 (oitocentos e cinquenta reais), referente a: Instalação de split (mão de obra).");
    expect(t).toContain("18/12/2026");
    expect(t).toContain("São Paulo/SP, 18 de dezembro de 2026.");
    expect(html).toMatch(/data-recibo-assinatura[\s\S]*?>João da Silva \(técnico autônomo\)</);
    expect(t).toContain("CPF/CNPJ 123.456.789-09");
    expect(html).toMatch(/>RECIBO</);
    expect(t).toContain(`Nº ${paga.numero}`);
  });

  it("aberta e paga em parte: recibo indisponível; outra empresa: 404; sem permissão: sem-permissao", async () => {
    const R = await Recibo();
    const aberta = await conta();
    const parcial = await conta({ status: "PAGO_PARCIAL", valorPago: 300, saldoRestante: 550 });
    for (const c of [aberta, parcial]) expect(renderToStaticMarkup(await R({ params: Promise.resolve({ id: c.id }) }))).toContain("data-recibo-indisponivel");
    const daOutra = await prisma.contaPagar.create({ data: { id: "cpX", empresaId: "e2", numero: "CP-X", fornecedor: "X", descricao: "X", valorTotal: 10, valorPago: 10, saldoRestante: 0, status: "PAGO_TOTAL", dataVencimento: new Date() } });
    await expect(R({ params: Promise.resolve({ id: daOutra.id }) })).rejects.toThrow("NOT_FOUND");
    const paga = await conta({ status: "PAGO_TOTAL", valorPago: 850, saldoRestante: 0 });
    logar(montarPermissoes({ financeiro: ["contasReceber"] }));
    try { await expect(R({ params: Promise.resolve({ id: paga.id }) })).rejects.toThrow("REDIRECT /sem-permissao"); } finally { logar(); }
  });
});

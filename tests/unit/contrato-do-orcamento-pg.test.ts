/**
 * OR-07: o orçamento comum aprovado vira contrato, já preenchido. Rotas reais com o Prisma real num PostgreSQL real
 * (schema descartável via `prisma db push`). Dados fictícios.
 *  - o pré-preenchimento (cliente, local, descrição, valor) e o que não serve (não aprovado, proposta, já com contrato,
 *    outra empresa, fora do escopo) abre vazio;
 *  - o contrato salvo guarda o orçamento de origem e o vendedor do orçamento; um orçamento, um contrato;
 *  - recusas no POST: outro cliente, não aprovado, outra empresa, "Ver só os próprios";
 *  - a edição não muda a origem; sem origem, o contrato nasce como antes.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/contrato-do-orcamento-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Acao, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_contrato_orcamento_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (permissoes: Permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id: "uA", name: "Ana (fictícia)", email: "ana@x.exemplo", empresaId: "e1", role: "OPERADOR", permissoes, tecnicoId: null } };
};
const so = (m: Record<string, Acao[]>) => como(montarPermissoes(m));

const req = (corpo: unknown, metodo: string) =>
  new NextRequest("http://localhost/api/contratos/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
async function criarContrato(corpo: unknown) {
  const mod = await import("@/app/api/contratos/route");
  const res: Response = await mod.POST(req(corpo, "POST"));
  return { status: res.status, json: await res.json().catch(() => null) };
}
async function salvarContrato(id: string, corpo: unknown) {
  const mod = await import("@/app/api/contratos/[id]/route");
  const res: Response = await mod.PUT(req(corpo, "PUT"), { params: Promise.resolve({ id }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
let seq = 0;
const corpo = (extra: Record<string, unknown> = {}) => ({
  clienteId: "c1", numero: `CT-${++seq}`, tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", periodicidade: "MENSAL",
  valorMensal: 1200, dataInicio: "2026-12-01", dataFim: "2027-12-01", unidadeIds: ["u1"], ...extra,
});

describe.skipIf(!URL_PG)("OR-07: Gerar contrato do orçamento aprovado (PostgreSQL real)", () => {
  let prisma: any;
  const ANA = { id: "uA", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais() };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/api/contratos/route");
    await import("@/app/api/contratos/[id]/route");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total (fictícia)", cnpj: "12.345.678/0001-90", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana (fictícia)", email: "ana@x.exemplo", senha: "x" },
      { id: "uV", empresaId: "e1", nome: "Vendedor (fictício)", email: "v@x.exemplo", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto (fictício)", email: "b@x.exemplo", senha: "x" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Loja Aurora (fictícia)", cpfCnpj: "1" },
      { id: "c2", empresaId: "e1", nome: "Escritório Delta (fictício)", cpfCnpj: "2" },
      { id: "cE2", empresaId: "e2", nome: "Cliente de outra empresa", cpfCnpj: "3" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "u1", empresaId: "e1", clienteId: "c1", nome: "Loja Centro" },
      { id: "u2", empresaId: "e1", clienteId: "c2", nome: "Delta Matriz" },
    ] });
    const orc = (id: string, extra: Record<string, unknown> = {}) => ({
      id, empresaId: "e1", clienteId: "c1", codigo: `ORC-${id}`, nome: "Manutenção mensal da loja (fictícia)", descricao: "Limpeza e medições.",
      criadoPorId: "uA", status: "APROVADO", tokenPublico: `tok-${id}`, unidadeId: "u1", totalGeral: 1350, ...extra,
    });
    await prisma.orcamento.createMany({ data: [
      orc("oAprovado", { vendedorId: "uV" }),
      orc("oSemVendedor"),
      orc("oEnviado", { status: "ENVIADO" }),
      orc("oProposta", { tipo: "PROPOSTA_CONTRATO" }),
      orc("oDeOutro", { vendedorId: "uV" }),
      orc("oFaturado", { nome: "Instalação de 3 splits (fictícia)", descricao: null }),
      { ...orc("oOutra"), empresaId: "e2", clienteId: "cE2", criadoPorId: "uB", unidadeId: null },
    ] });
    // Orçamento de ponta a ponta (22/12): o orçamento já faturado (a instalação cobrada uma vez)
    await prisma.medicao.create({ data: {
      id: "mFat", empresaId: "e1", clienteId: "c1", numero: "MED-1", tokenPublico: "tok-mFat", avulsa: true, status: "PC_RECEBIDO",
      itens: { create: [{ descricao: "Instalação de 3 splits (fictícia)", valorUnitario: 1350, valorTotal: 1350, orcamentoId: "oFaturado" }] },
    } });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  it("o pré-preenchimento: cliente, local, descrição e valor; o que não serve abre vazio", async () => {
    const { contratoDoOrcamentoNaTela } = await import("@/lib/contratos/do-orcamento-server");
    expect(await contratoDoOrcamentoNaTela("e1", "oAprovado", ANA)).toEqual({
      orcamentoId: "oAprovado", codigo: "ORC-oAprovado", clienteId: "c1", unidadeIds: ["u1"],
      descricaoServicos: "Manutenção mensal da loja (fictícia)\n\nLimpeza e medições.", valorMensal: 1350, vendedorId: "uV", jaFaturado: false,
      // Orçamento sem linhas gravadas: o total numa linha só
      itens: [{ servicoId: null, descricao: "Orçamento ORC-oAprovado", quantidade: 1, valorUnitario: 1350 }], desconto: null,
    });
    // O orçamento já faturado não vira mensalidade sozinho: o valor mensal vem vazio (a instalação não é cobrada de novo)
    expect(await contratoDoOrcamentoNaTela("e1", "oFaturado", ANA)).toMatchObject({ orcamentoId: "oFaturado", valorMensal: null, jaFaturado: true, itens: [], desconto: null });
    // Com linhas: os serviços e os produtos de lá, e o desconto como desconto do contrato
    await prisma.orcamentoServico.create({ data: { orcamentoId: "oSemVendedor", descricao: "Limpeza química", quantidade: 4, valorUnitario: 300, valorTotal: 1200, ordem: 0 } });
    await prisma.orcamentoProduto.create({ data: { orcamentoId: "oSemVendedor", descricao: "Filtro G4", quantidade: 2, valorUnitario: 125, valorTotal: 250, ordem: 1 } });
    expect(await contratoDoOrcamentoNaTela("e1", "oSemVendedor", ANA)).toMatchObject({
      valorMensal: 1350, desconto: 100,
      itens: [{ servicoId: null, descricao: "Limpeza química", quantidade: 4, valorUnitario: 300 }, { servicoId: null, descricao: "Filtro G4", quantidade: 2, valorUnitario: 125 }],
    });
    for (const id of ["oEnviado", "oProposta", "oOutra", "naoExiste"]) expect(await contratoDoOrcamentoNaTela("e1", id, ANA), id).toBeNull();
    expect(await contratoDoOrcamentoNaTela("e1", undefined, ANA)).toBeNull();
    // "Ver só os próprios": o orçamento de outro vendedor não preenche
    const soProprios = { ...ANA, permissoes: montarPermissoes({ contratos: ["visualizar", "criar"], orcamentos: ["visualizar", "verSoProprios"] }) };
    expect(await contratoDoOrcamentoNaTela("e1", "oDeOutro", soProprios)).toBeNull();
  });

  it("o contrato guarda a origem e o vendedor do orçamento; um orçamento, um contrato", async () => {
    como();
    const r = await criarContrato(corpo({ origemOrcamentoId: "oAprovado" }));
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    const c = await prisma.contrato.findUnique({ where: { id: r.json.id }, select: { origemOrcamentoId: true, vendedorId: true } });
    expect(c).toEqual({ origemOrcamentoId: "oAprovado", vendedorId: "uV" });
    // O orçamento continua aprovado (a OS e a fatura dele seguem iguais)
    expect((await prisma.orcamento.findUnique({ where: { id: "oAprovado" }, select: { status: true } })).status).toBe("APROVADO");

    const segundo = await criarContrato(corpo({ origemOrcamentoId: "oAprovado" }));
    expect(segundo.status).toBe(409);
    expect(segundo.json.erro).toBe(`Este orçamento já gerou o contrato ${r.json.numero}.`);
    const { contratoDoOrcamentoNaTela } = await import("@/lib/contratos/do-orcamento-server");
    expect(await contratoDoOrcamentoNaTela("e1", "oAprovado", ANA)).toBeNull();
  });

  it("número só com o prefixo (\"CT-\", como o campo nasce) vira o próximo número da empresa", async () => {
    como();
    const r = await criarContrato(corpo({ numero: "CT-" }));
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect(r.json.numero).toMatch(/^CT-\d+$/);
    const r2 = await criarContrato(corpo({ numero: "CT" }));
    expect(r2.status).toBe(201);
    expect(r2.json.numero).toMatch(/^CT-\d+$/);
    expect(r2.json.numero).not.toBe(r.json.numero);
  });

  it("sem vendedor no orçamento, o vendedor é quem cria", async () => {
    como();
    const r = await criarContrato(corpo({ origemOrcamentoId: "oSemVendedor" }));
    expect(r.status).toBe(201);
    expect((await prisma.contrato.findUnique({ where: { id: r.json.id }, select: { vendedorId: true } })).vendedorId).toBe("uA");
  });

  it("recusa outro cliente, não aprovado, proposta, outra empresa e fora do escopo", async () => {
    como();
    const outroCliente = await criarContrato(corpo({ origemOrcamentoId: "oDeOutro", clienteId: "c2", unidadeIds: ["u2"] }));
    expect(outroCliente).toMatchObject({ status: 400, json: { erro: "O orçamento é de outro cliente." } });
    expect(await criarContrato(corpo({ origemOrcamentoId: "oEnviado" }))).toMatchObject({ status: 409, json: { erro: "Só orçamento aprovado gera contrato." } });
    expect(await criarContrato(corpo({ origemOrcamentoId: "oProposta" }))).toMatchObject({ status: 409, json: { erro: "Só orçamento aprovado gera contrato." } });
    expect(await criarContrato(corpo({ origemOrcamentoId: "oOutra" }))).toMatchObject({ status: 404, json: { erro: "Orçamento não encontrado. Atualize a página." } });
    so({ contratos: ["visualizar", "criar"], orcamentos: ["visualizar", "verSoProprios"] });
    expect((await criarContrato(corpo({ origemOrcamentoId: "oDeOutro" }))).status).toBe(404);
    expect(await prisma.contrato.count({ where: { origemOrcamentoId: { in: ["oDeOutro", "oEnviado", "oProposta", "oOutra"] } } })).toBe(0);
  });

  it("o número sugerido que alguém usou no meio do caminho vira o próximo; o digitado repetido é recusado", async () => {
    como();
    const n = "CT-2099-0001";
    expect((await criarContrato(corpo({ numero: n }))).status).toBe(201);
    const auto = await criarContrato(corpo({ numero: n, numeroAutomatico: true }));
    expect(auto.status).toBe(201);
    expect((await prisma.contrato.findUnique({ where: { id: auto.json.id }, select: { numero: true } })).numero).not.toBe(n);
    const digitado = await criarContrato(corpo({ numero: n }));
    expect([digitado.status, Object.keys(digitado.json.campos)]).toEqual([409, ["numero"]]);
  });

  it("dois salvando no mesmo instante com o mesmo número: um grava, o outro recebe o aviso no campo (nunca erro 500 nem dois contratos)", async () => {
    como();
    const antes = await prisma.contrato.count();
    const r = await Promise.all([1, 2, 3].map(() => criarContrato(corpo({ numero: "CT-2098-0001", valorMensal: 777 }))));
    expect(r.map((x) => x.status).sort()).toEqual([201, 409, 409]);
    for (const x of r.filter((y) => y.status === 409)) expect(Object.keys(x.json.campos)).toEqual(["numero"]);
    expect(await prisma.contrato.count()).toBe(antes + 1);
    // Salvar de novo com o número sugerido pela tela: grava com o próximo
    expect((await criarContrato(corpo({ numero: "CT-2098-0001", numeroAutomatico: true, valorMensal: 777 }))).status).toBe(201);
  });

  it("o vendedor escolhido na criação: pede Trocar vendedor e uma pessoa ativa da empresa", async () => {
    como();
    const r = await criarContrato(corpo({ vendedorId: "uV" }));
    expect(r.status).toBe(201);
    expect((await prisma.contrato.findUnique({ where: { id: r.json.id } })).vendedorId).toBe("uV");
    const outra = await criarContrato(corpo({ vendedorId: "uB" }));
    expect([outra.status, Object.keys(outra.json.campos)]).toEqual([400, ["vendedorId"]]);
    so({ contratos: ["visualizar", "criar"] });
    expect((await criarContrato(corpo({ vendedorId: "uV" }))).status).toBe(403);
    expect((await criarContrato(corpo({ vendedorId: "uA" }))).status).toBe(201);
    como();
  });

  it("a edição não muda a origem; sem origem, como antes", async () => {
    como();
    const r = await criarContrato(corpo());
    expect(r.status).toBe(201);
    expect((await prisma.contrato.findUnique({ where: { id: r.json.id }, select: { origemOrcamentoId: true } })).origemOrcamentoId).toBeNull();
    const ed = await salvarContrato(r.json.id, { ...corpo({ numero: r.json.numero }), origemOrcamentoId: "oDeOutro" });
    expect(ed.status, JSON.stringify(ed.json)).toBe(200);
    expect((await prisma.contrato.findUnique({ where: { id: r.json.id }, select: { origemOrcamentoId: true } })).origemOrcamentoId).toBeNull();
  });
});

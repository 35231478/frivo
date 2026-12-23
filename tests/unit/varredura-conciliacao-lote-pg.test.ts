/**
 * VARREDURA DE PERMISSÃO — conciliação: Buscar lançamento em todas as contas, Revisar valores, trazer de outra conta e o
 * lote com Novo lançamento e Nova transferência. Rotas de verdade com PostgreSQL.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { URL_PG } from "../util/modulos-pg";
import { bancoComDuasEmpresas, daEmpresa, entrar, pedir, type Perfil } from "../util/varredura-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const banco = bancoComDuasEmpresas("teste_varr_conc");
const A = daEmpresa("a", "Empresa"), DIA = new Date("2026-12-10T12:00:00Z");
const conta = (k: "a" | "b") => daEmpresa(k, "ContaBancaria");
let n = 0;
const linha = async (k: "a" | "b", valor: number) => {
  const modelo = await banco.prisma.extratoItem.findUnique({ where: { id: daEmpresa(k, "ExtratoItem") } });
  const id = `li${++n}`;
  await banco.prisma.extratoItem.create({ data: { ...modelo, id, valor, data: DIA, idBanco: id, descricao: `Linha ${id}` } });
  return id;
};
const pagar = (id: string, valor: number, mais: object = {}) => banco.prisma.contaPagar.create({ data: { id, empresaId: A, numero: id, fornecedor: "Colaborador da folha", descricao: "Salário da pessoa", valorTotal: valor, saldoRestante: valor, dataVencimento: DIA, contaBancariaId: conta("a"), categoriaId: "catFolha", ...mais } });
const lote = (pares: unknown[]) => pedir("financeiro/conciliacao/lote", "POST", { corpo: { pares } });
const buscar = (itemId: string, busca = "") => pedir("financeiro/conciliacao/[itemId]/buscar", "GET", { params: { itemId }, busca });
const conciliar = (itemId: string, corpo: unknown) => pedir("financeiro/conciliacao/[itemId]/conciliar", "POST", { params: { itemId }, corpo });

/** Vale a partir da entrada do #1484: antes dele, a parte nova não existe nesta branch */
const chegou = existsSync(path.resolve(__dirname, "../../lib/financeiro/conciliacao-selecao.ts"));
describe.skipIf(!URL_PG || !chegou)("varredura: conciliação em lote", () => {
  beforeAll(async () => {
    await banco.subir();
    const p = banco.prisma;
    await p.categoriaFinanceira.createMany({ data: [{ id: "catFolha", empresaId: A, nome: "Salários", tipo: "DESPESA" }, { id: "catEnergia", empresaId: A, nome: "Energia elétrica", tipo: "DESPESA" }] });
    const c = await p.contaBancaria.findUnique({ where: { id: conta("a") } });
    await p.contaBancaria.create({ data: { ...c, id: "outraDaA", nome: "Outra conta" } });
  }, 180_000);
  afterAll(() => banco.descer());
  beforeEach(async () => { await banco.prisma.contaPagar.deleteMany({ where: { id: { startsWith: "cpv" } } }); });

  it("a empresa B não busca, não concilia e não lança na linha do banco da A", async () => {
    const daA = await linha("a", -90);
    await pagar("cpvA", 90, { categoriaId: "catEnergia" });
    entrar(sessao, "b", "administrador");
    expect((await buscar(daA)).status).toBe(404);
    expect((await conciliar(daA, { chave: "cp:cpvA" })).status).toBe(404);
    const r = await lote([{ itemId: daA, chave: "cp:cpvA" }, { itemId: daA, novo: { descricao: "x", categoriaId: "catEnergia" } }, { itemId: daA, transferencia: { outraContaId: conta("b") } }]);
    expect(r.json.feitos).toEqual([]);
    expect(r.json.falhas).toHaveLength(3);
    // Nem usa o lançamento, a categoria, o fornecedor ou a conta da A numa linha da B
    const daB = await linha("b", -90);
    const s = await lote([
      { itemId: daB, chave: "cp:cpvA" }, { itemId: daB, novo: { descricao: "x", categoriaId: "catEnergia" } }, { itemId: daB, novo: { descricao: "x", categoriaId: daEmpresa("b", "CategoriaFinanceira"), contraparteId: daEmpresa("a", "Fornecedor") } },
      { itemId: daB, transferencia: { outraContaId: conta("a") } },
    ]);
    expect(s.json.feitos).toEqual([]);
    expect((await conciliar(daB, { chaves: ["cp:cpvA"], trazerDeOutraConta: true, revisoes: [{ chave: "cp:cpvA", juros: null, multa: null, desconto: null, tarifa: null, parcial: null }] })).status).toBe(404);
    for (const b of ["", `?conta=${conta("a")}`, "?situacao=ABERTO"]) expect((await buscar(daB, b)).texto).not.toMatch(/CANARIO_A|cpvA|cana0/);
    expect(await banco.prisma.conciliacao.count({ where: { extratoItemId: { in: [daA, daB] } } })).toBe(0);
    expect(Number((await banco.prisma.contaPagar.findUnique({ where: { id: "cpvA" } })).saldoRestante)).toBe(90);
  });

  it("cada perfil: só Financeiro e Administrador conciliam; quem só vê não busca nem grava", async () => {
    const i = await linha("a", -70);
    for (const perfil of ["semNada", "soVe", "tecnico", "supervisor"] as Perfil[]) {
      entrar(sessao, "a", perfil);
      expect([perfil, (await buscar(i)).status, (await conciliar(i, { chave: "cp:x" })).status, (await lote([{ itemId: i, chave: "cp:x" }])).status]).toEqual([perfil, 403, 403, 403]);
    }
    // Ver o extrato sem "Conciliar" abre a busca, mas não grava
    entrar(sessao, "a", "financeiro", { financeiro: { conciliar: false } });
    expect([(await buscar(i)).status, (await lote([{ itemId: i, novo: { descricao: "x", categoriaId: "catEnergia" } }])).status]).toEqual([200, 403]);
  });

  it("sem Contas a receber: não lança receita no lote nem traz o recebimento de outra conta", async () => {
    const i = await linha("a", 55);
    const conc = async () => banco.prisma.conciliacao.count({ where: { extratoItemId: i } });
    const cat = await banco.prisma.categoriaFinanceira.create({ data: { empresaId: A, nome: "Serviços", tipo: "RECEITA" } });
    const cr = await banco.prisma.contaReceber.create({ data: { empresaId: A, numero: "CRV1", clienteId: daEmpresa("a", "Cliente"), descricao: "Serviço", valor: 55, dataVencimento: DIA, contaBancariaId: "outraDaA" } });
    entrar(sessao, "a", "financeiro", { financeiro: { contasReceber: false } });
    expect((await lote([{ itemId: i, novo: { descricao: "x", categoriaId: cat.id } }])).json.feitos).toEqual([]);
    expect((await conciliar(i, { chaves: [`cr:${cr.id}`], trazerDeOutraConta: true })).status).toBe(403);
    const rec = await banco.prisma.contaReceberRecebimento.create({ data: { empresaId: A, contaReceberId: cr.id, valor: 55, data: DIA, contaBancariaId: "outraDaA", origem: "MANUAL" } });
    expect((await conciliar(i, { chaves: [`r:${rec.id}`], trazerDeOutraConta: true })).status).toBe(403);
    expect(await conc()).toBe(0);
    expect((await banco.prisma.contaReceberRecebimento.findUnique({ where: { id: rec.id } })).contaBancariaId).toBe("outraDaA");
  });

  it("folha: a busca não mostra nome, categoria nem outros valores; lote, revisão e trazer pedem a permissão Folha", async () => {
    const i = await linha("a", -3210);
    await pagar("cpvF1", 3210); await pagar("cpvF2", 2222, { contaBancariaId: "outraDaA" });
    entrar(sessao, "a", "financeiro", { financeiro: { folha: false } });
    for (const b of ["", "?situacao=ABERTO", "?conta=outraDaA", "?q=salario", "?q=2222"]) {
      const r = await buscar(i, b);
      expect(r.status).toBe(200);
      expect(r.texto).not.toMatch(/Salário|Colaborador da folha|2222|cpvF2|Salários/);
    }
    expect((await conciliar(i, { chaves: ["cp:cpvF1"], revisoes: [{ chave: "cp:cpvF1", juros: 1, multa: null, desconto: null, tarifa: null, parcial: null }] })).status).toBe(403);
    expect((await conciliar(i, { chave: "cp:cpvF2", trazerDeOutraConta: true })).status).toBe(403);
    const r = await lote([{ itemId: i, novo: { descricao: "x", categoriaId: "catFolha" } }]);
    expect([r.json.feitos.length, r.json.falhas.length]).toEqual([0, 1]);
    expect(await banco.prisma.conciliacao.count({ where: { extratoItemId: i } })).toBe(0);
  });

  it("receita sem cliente: só pela conciliação de quem pode; sem a permissão ou sem a marca, recusa", async () => {
    const corpo = { semCliente: true, descricao: "Rendimento", valor: 10, dataVencimento: "2026-12-10" };
    entrar(sessao, "a", "soVe");
    expect((await pedir("contas-receber", "POST", { corpo })).status).toBe(403);
    entrar(sessao, "a", "financeiro");
    expect((await pedir("contas-receber", "POST", { corpo: { ...corpo, semCliente: undefined } })).status).toBe(400);
    const r = await pedir("contas-receber", "POST", { corpo });
    expect(r.status, r.texto).toBe(201);
    entrar(sessao, "b", "administrador");
    expect((await pedir("contas-receber/[id]", "GET", { params: { id: r.json.id } })).status).toBe(404);
  });
});

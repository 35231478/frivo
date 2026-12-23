/**
 * VARREDURA DE PERMISSÃO — "Pago" e "Recebido" na mesma gravação da conta. Rotas de verdade com PostgreSQL: cada perfil,
 * a empresa vizinha e o sigilo da folha, e nada gravado pela metade quando a baixa é recusada.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG } from "../util/modulos-pg";
import { bancoComDuasEmpresas, daEmpresa, entrar, pedir, type Perfil } from "../util/varredura-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const banco = bancoComDuasEmpresas("teste_varr_baixa");
const A = daEmpresa("a", "Empresa"), DIA = "2026-12-10";
const despesa = (mais: object = {}) => ({ descricao: "Despesa da varredura", valorTotal: 80, dataVencimento: DIA, categoriaId: "catEnergia", contaBancariaId: daEmpresa("a", "ContaBancaria"), baixaEm: DIA, ...mais });
const receita = (mais: object = {}) => ({ clienteId: daEmpresa("a", "Cliente"), descricao: "Receita da varredura", valor: 80, dataVencimento: DIA, contaBancariaId: daEmpresa("a", "ContaBancaria"), baixaEm: DIA, ...mais });
const quantas = async () => [
  await banco.prisma.contaPagar.count({ where: { descricao: "Despesa da varredura" } }), await banco.prisma.pagamentoContaPagar.count({ where: { contaPagar: { descricao: "Despesa da varredura" } } }),
  await banco.prisma.contaReceber.count({ where: { descricao: "Receita da varredura" } }), await banco.prisma.contaReceberRecebimento.count({ where: { contaReceber: { descricao: "Receita da varredura" } } }),
];

/** Vale a partir da entrada do #1487: antes dele, a parte nova não existe nesta branch */
const chegou = existsSync(path.resolve(__dirname, "../../lib/financeiro/baixa-ao-lancar.ts"));
describe.skipIf(!URL_PG || !chegou)("varredura: Pago e Recebido ao lançar", () => {
  beforeAll(async () => {
    await banco.subir();
    await banco.prisma.categoriaFinanceira.createMany({ data: [{ id: "catFolha", empresaId: A, nome: "Salários", tipo: "DESPESA" }, { id: "catEnergia", empresaId: A, nome: "Energia elétrica", tipo: "DESPESA" }] });
  }, 180_000);
  afterAll(() => banco.descer());

  it("sem a permissão, nem a conta nem a baixa nascem", async () => {
    for (const perfil of ["semNada", "soVe", "tecnico", "supervisor"] as Perfil[]) {
      entrar(sessao, "a", perfil);
      expect([perfil, (await pedir("contas-pagar", "POST", { corpo: despesa() })).status, (await pedir("contas-receber", "POST", { corpo: receita() })).status]).toEqual([perfil, 403, 403]);
    }
    // Um lado não abre o outro
    entrar(sessao, "a", "financeiro", { financeiro: { contasReceber: false } });
    expect((await pedir("contas-receber", "POST", { corpo: receita() })).status).toBe(403);
    entrar(sessao, "a", "financeiro", { financeiro: { fluxoCaixa: false } });
    expect((await pedir("contas-pagar", "POST", { corpo: despesa() })).status).toBe(403);
    expect(await quantas()).toEqual([0, 0, 0, 0]);
  });

  it("a folha paga ao lançar pede a permissão Folha", async () => {
    entrar(sessao, "a", "financeiro", { financeiro: { folha: false } });
    expect((await pedir("contas-pagar", "POST", { corpo: despesa({ categoriaId: "catFolha" }) })).status).toBe(403);
    expect((await pedir("contas-pagar", "POST", { corpo: despesa({ tecnicoId: daEmpresa("a", "Tecnico") }) })).status).toBe(403);
    expect(await quantas()).toEqual([0, 0, 0, 0]);
  });

  it("a empresa B não paga nem recebe na conta bancária, no cliente, no fornecedor nem na categoria da A", async () => {
    entrar(sessao, "b", "administrador");
    const daB = { contaBancariaId: daEmpresa("b", "ContaBancaria"), categoriaId: null };
    const pedidos = [
      ["contas-pagar", despesa({ categoriaId: null })], ["contas-pagar", despesa({ ...daB, categoriaId: "catEnergia" })], ["contas-pagar", despesa({ ...daB, fornecedorId: daEmpresa("a", "Fornecedor") })],
      ["contas-receber", receita({ clienteId: daEmpresa("b", "Cliente") })], ["contas-receber", receita(daB)],
    ] as const;
    for (const [rota, corpo] of pedidos) {
      const r = await pedir(rota, "POST", { corpo });
      expect(r.status, `${rota} ${r.texto}`).toBeGreaterThanOrEqual(400);
      expect(r.status).toBeLessThan(500);
      expect(r.texto).not.toContain("CANARIO_A");
    }
    expect(await quantas()).toEqual([0, 0, 0, 0]);
  });

  it("quem pode: a conta nasce quitada, com uma baixa só", async () => {
    entrar(sessao, "a", "financeiro");
    const p = await pedir("contas-pagar", "POST", { corpo: despesa() }), r = await pedir("contas-receber", "POST", { corpo: receita() });
    expect([p.status, r.status], p.texto + r.texto).toEqual([201, 201]);
    expect(await quantas()).toEqual([1, 1, 1, 1]);
    expect((await banco.prisma.contaPagar.findUnique({ where: { id: p.json.id } })).status).toBe("PAGO_TOTAL");
    expect((await banco.prisma.contaReceber.findUnique({ where: { id: r.json.id } })).status).toBe("RECEBIDO");
  });
});

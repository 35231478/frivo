/**
 * Caçada dos cadastros de Configurações (docs/varredura/cacada-config-cadastros.md): rotas reais com PostgreSQL real.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { bancoDeTeste, chamarRota, logarComo, URL_PG } from "../util/modulos-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

describe.skipIf(!URL_PG)("Cadastros de Configurações (PostgreSQL real)", () => {
  const banco = bancoDeTeste("teste_cfg_cad");
  let p: any;
  const criar = (entidade: string, corpo: object) => chamarRota("cadastros/[entidade]", "POST", corpo, { entidade });
  const excluir = (entidade: string, id: string) => chamarRota("cadastros/[entidade]/[id]/excluir", "POST", {}, { entidade, id });
  const impacto = (entidade: string, id: string) => chamarRota("cadastros/[entidade]/[id]/impacto", "GET", undefined, { entidade, id });

  beforeAll(async () => {
    await banco.subir();
    p = banco.prisma;
    await p.empresa.create({ data: { id: "e1", nome: "Clima Modelo", cnpj: "1", email: "a@x.exemplo" } });
    await p.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@x.exemplo", senha: "x" } });
    logarComo(sessao, { empresaId: "e1" });
  }, 180_000);
  afterAll(() => banco.descer());

  it.each([
    ["categorias-produto", {}], ["tabelas-preco", {}], ["kits-material", { itens: [] }], ["tipos-problema", {}], ["termos-referencia", {}],
    ["tipos-equipamento", {}], ["cargos", {}], ["tipos-os", {}], ["modelos-prazo", { etapas: [{ nome: "Análise", prazoHoras: 4, responsavel: "GESTOR", canal: "EMAIL" }] }],
  ])("%s: dois envios juntos do mesmo nome gravam um só, e o outro recebe o 409 no Nome", async (entidade, extra) => {
    const r = await Promise.all([1, 2, 3].map(() => criar(entidade, { nome: "Nome igual", ...extra })));
    expect(r.map((x) => x.status).sort()).toEqual([201, 409, 409]);
    const recusado = r.find((x) => x.status === 409)!;
    expect(recusado.json.campos?.nome).toMatch(/^Já existe/);
    // Outro nome segue entrando
    expect((await criar(entidade, { nome: "Outro nome", ...extra })).status).toBe(201);
  });

  it("centro de custo só no rateio de uma repetição ou nos reembolsos: o aviso diz e o Excluir recusa", async () => {
    await p.centroCusto.createMany({ data: ["rateio", "reemb", "livre"].map((id) => ({ id, empresaId: "e1", nome: `Centro ${id}` })) });
    await p.categoriaFinanceira.create({ data: { id: "cat", empresaId: "e1", nome: "Aluguel", tipo: "DESPESA" } });
    await p.contaPagarRecorrencia.create({ data: {
      empresaId: "e1", descricao: "Aluguel", favorecidoNome: "Imobiliária fictícia", valor: 900, diaVencimento: 10, inicioAno: 2026, inicioMes: 1, categoriaId: "cat",
      rateio: [{ categoriaId: "cat", valor: 900, percentual: 100, centros: [{ centroCustoId: "rateio", valor: 900, percentual: 100 }] }],
    } });
    await p.configuracao.upsert({ where: { empresaId: "e1" }, create: { empresaId: "e1", reembolsoConfig: { centroCustoId: "reemb" } }, update: { reembolsoConfig: { centroCustoId: "reemb" } } });

    expect(JSON.stringify((await impacto("centros-custo", "rateio")).json.avisos)).toContain("1 lançamento que se repete");
    expect(JSON.stringify((await impacto("centros-custo", "reemb")).json.avisos)).toContain("centro de custo dos reembolsos");
    const [a, b, c] = [await excluir("centros-custo", "rateio"), await excluir("centros-custo", "reemb"), await excluir("centros-custo", "livre")];
    expect([a.status, b.status, c.status]).toEqual([409, 409, 200]);
    expect(a.json.erro).toContain("1 rateio que se repete");
    expect(b.json.erro).toContain("a configuração de reembolsos");
  });

  it("centro de custo: a conta parcelada, em perda ou renegociada não conta como em aberto", async () => {
    await p.centroCusto.create({ data: { id: "receb", empresaId: "e1", nome: "Obras" } });
    await p.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital fictício" } });
    await p.contaReceber.createMany({ data: ["A_RECEBER", "PARCELADO", "PERDA", "RENEGOCIADO", "RECEBIDO"].map((status, i) => ({
      empresaId: "e1", clienteId: "c1", numero: `CR-${i}`, descricao: "Obra", valor: 100, status, dataVencimento: new Date("2026-12-10T12:00:00Z"), centroCustoId: "receb",
    })) });
    expect(JSON.stringify((await impacto("centros-custo", "receb")).json.avisos)).toContain("5 contas a receber (1 em aberto)");
  });

  it("tipo de OS escolhido num modelo de checklist e cargo da divisão da comissão não se excluem", async () => {
    await p.tipoOs.create({ data: { id: "t1", empresaId: "e1", nome: "Corretiva" } });
    await p.tipoEquipamentoCustom.create({ data: { id: "te", empresaId: "e1", nome: "Split" } });
    await p.checklistModelo.create({ data: { empresaId: "e1", tipoEquipamentoId: "te", nome: "Corretiva curto", tiposOsIds: ["t1"] } });
    const os = await excluir("tipos-os", "t1");
    expect(os.status).toBe(409);
    expect(os.json.erro).toContain("1 modelo de checklist");

    await p.cargo.create({ data: { id: "cg", empresaId: "e1", nome: "Auxiliar" } });
    await p.comissaoRegra.create({ data: { empresaId: "e1", quemTipo: "TODOS", papel: "EXECUTOR", sobreTipo: "TODOS_SERVICOS", base: "PERC_VENDA", valor: 5, divisao: "POR_CARGO", divisaoCargos: { cg: 40 } } });
    const cargo = await excluir("cargos", "cg");
    expect(cargo.status).toBe(409);
    expect(cargo.json.erro).toContain("1 regra de comissão");
    await p.comissaoRegra.deleteMany({});
    expect((await excluir("cargos", "cg")).status).toBe(200);
  });
});

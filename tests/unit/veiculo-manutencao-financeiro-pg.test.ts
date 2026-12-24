/**
 * D-43 e D-44 (aprovados pelo Edione em 23/12), em PostgreSQL e pelas rotas de verdade. Dados fictícios.
 *  - D-44: "Lançar no financeiro" na manutenção do veículo cria a conta a pagar uma vez só, com o fornecedor, a
 *    categoria e o veículo, mesmo com dois cliques ao mesmo tempo; cancelada, dá para lançar de novo.
 *  - D-43: IPVA e licenciamento com a conta paga param de avisar; o seguro e a data do ano seguinte continuam.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { readFileSync } from "node:fs";
import path from "node:path";
import { bancoDeTeste, URL_PG } from "../util/modulos-pg";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { chaveHojeBR } from "@/lib/fuso";
import { documentoQuitado } from "@/lib/veiculos/despesas";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });
const banco = bancoDeTeste("teste_veic_manut");
const E = "vm-e", V = "vm-v";
const dia = (d: string) => new Date(`${d}T00:00:00.000Z`);
const daqui = (n: number) => { const d = dia(chaveHojeBR()); d.setUTCDate(d.getUTCDate() + n); return d; };

describe("D-43: a conta paga quita o vencimento dela (puro)", () => {
  const doc = { tipo: "IPVA", dataVencimento: dia("2027-01-20") };
  const paga = { status: "PAGO_TOTAL", vencimento: dia("2027-01-20") };
  it("IPVA, licenciamento e a multa ou outro, só paga por inteiro, só o vencimento da conta", () => {
    expect(documentoQuitado(doc, paga)).toBe(true);
    expect(documentoQuitado({ ...doc, tipo: "CRLV" }, paga)).toBe(true);
    expect(documentoQuitado({ ...doc, tipo: "OUTRO" }, paga)).toBe(true);
    expect(documentoQuitado({ ...doc, tipo: "SEGURO" }, paga)).toBe(false);
    expect(documentoQuitado(doc, { ...paga, status: "PAGO_PARCIAL" })).toBe(false);
    expect(documentoQuitado(doc, { ...paga, parcelas: [{ status: "PAGO_TOTAL" }, { status: "PENDENTE" }] })).toBe(false);
    expect(documentoQuitado(doc, { ...paga, parcelas: [{ status: "PAGO_TOTAL" }, { status: "CANCELADO" }] })).toBe(true);
    // A data do ano seguinte: a conta paga é a do ano passado
    expect(documentoQuitado({ ...doc, dataVencimento: dia("2028-01-20") }, paga)).toBe(false);
    expect(documentoQuitado(doc, null)).toBe(false);
  });
});

describe("SQL da manutenção no Financeiro", () => {
  it("só acrescenta colunas, índice e a chave do fornecedor; nenhum dado muda", () => {
    const sql = readFileSync(path.resolve(__dirname, "../../prisma/sql/2027-07-13_manutencao_veiculo_financeiro.sql"), "utf8");
    const comandos = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(comandos).not.toMatch(/\b(DROP|TRUNCATE|INSERT)\b|^\s*(UPDATE|DELETE)\b/im);
    expect(comandos).toContain('ADD COLUMN IF NOT EXISTS "fornecedor_id" TEXT');
    expect(comandos).toContain('ADD COLUMN IF NOT EXISTS "conta_pagar_id" TEXT');
  });
});

describe.skipIf(!URL_PG)("a manutenção e os documentos do veículo no Financeiro (PostgreSQL)", () => {
  let db: any;
  const sessaoDe = (empresaId: string, permissoes: any = permissoesTotais(), role = "ADMIN") => ({ user: { id: `u-${empresaId}`, empresaId, name: "Ana", role, permissoes } });
  const lancar = async (corpo: object) => {
    const { POST } = await import("@/app/api/contas-pagar/route");
    const r = await POST(new NextRequest("http://localhost/api/contas-pagar", { method: "POST", body: JSON.stringify(corpo) }));
    return { status: r.status, json: await r.json().catch(() => null) };
  };
  const campos = async (id: string, empresaId = E) => (await import("@/lib/veiculos/manutencao-financeiro-server")).manutencaoParaLancar(empresaId, id);
  /** O que a Nova despesa manda, a partir do que ela abriu preenchido */
  const corpoDe = async (id: string, extra: object = {}) => {
    const c = (await campos(id))!.campos;
    return { fornecedorId: c.contraparteId || null, descricao: c.descricao, valorTotal: c.valor, dataVencimento: c.vencimento, dataCompetencia: c.competencia, categoriaId: c.categoriaId, veiculoManutencaoId: id, ...extra };
  };
  const contas = () => db.contaPagar.count({ where: { empresaId: E } });

  beforeAll(async () => {
    db = await banco.subir();
    for (const e of [E, "vm-e2"]) {
      await db.empresa.create({ data: { id: e, nome: `Clima ${e} (fictícia)`, cnpj: e === E ? "12.345.678/0001-90" : "12.345.678/0002-70", email: `${e}@ficticio.test` } });
      await db.usuario.create({ data: { id: `u-${e}`, empresaId: e, nome: "Ana", email: `ana-${e}@ficticio.test`, senha: "x" } });
    }
    await db.categoriaFinanceira.create({ data: { id: "vm-cat", empresaId: E, nome: "Veículos", tipo: "DESPESA" } });
    await db.categoriaPadrao.create({ data: { empresaId: E, operacao: "VEICULO", categoriaId: "vm-cat" } });
    await db.fornecedor.create({ data: { id: "vm-f", empresaId: E, nome: "Oficina Central (fictícia)" } });
    await db.fornecedor.create({ data: { id: "vm-f2", empresaId: "vm-e2", nome: "Oficina de outra empresa (fictícia)" } });
    await db.veiculo.create({ data: { id: V, empresaId: E, placa: "ABC1D23", modelo: "Strada" } });
    sessao.atual = sessaoDe(E);
  }, 180_000);
  afterAll(() => banco.descer());

  const registrar = async (corpo: object) => {
    const { POST } = await import("@/app/api/veiculos/[id]/manutencoes/route");
    const r = await POST(new NextRequest(`http://localhost/api/veiculos/${V}/manutencoes`, { method: "POST", body: JSON.stringify({ descricao: "Troca de óleo", dataRealizacao: "2026-12-01", custo: "450,00", ...corpo }) }), { params: Promise.resolve({ id: V }) });
    return { status: r.status, json: await r.json() };
  };

  it("a manutenção guarda o fornecedor da empresa (o de outra é recusado) e a Nova despesa abre preenchida", async () => {
    expect((await registrar({ fornecedorId: "vm-f2" })).status).toBe(400);
    const { status, json } = await registrar({ fornecedorId: "vm-f" });
    expect(status).toBe(201);
    expect(json.fornecedor).toEqual({ id: "vm-f", nome: "Oficina Central (fictícia)" });
    const p = await campos(json.id);
    expect(p).toMatchObject({
      conta: null, veiculo: { id: V, placa: "ABC1D23" },
      campos: { contraparteId: "vm-f", categoriaId: "vm-cat", descricao: "Troca de óleo · veículo ABC1D23 Strada", valor: 450, competencia: "2026-12-01" },
    });
    // O vencimento sugerido nunca nasce no passado
    expect(p!.campos.vencimento! >= chaveHojeBR()).toBe(true);
    expect(await campos(json.id, "vm-e2")).toBeNull();
  });

  it("dois envios ao mesmo tempo criam uma conta só; a origem é Despesa de veículo; cancelada, lança de novo", async () => {
    const m = (await registrar({ fornecedorId: "vm-f", descricao: "Pneus" })).json;
    const antes = await contas(), corpo = await corpoDe(m.id);
    const r = await Promise.all([lancar(corpo), lancar(corpo)]);
    expect(r.map((x) => x.status).sort()).toEqual([201, 409]);
    expect(await contas()).toBe(antes + 1);
    const conta = r.find((x) => x.status === 201)!.json;
    expect(r.find((x) => x.status === 409)!.json.erro).toBe(`Esta manutenção já está no Financeiro, na conta ${conta.numero}.`);
    expect(await db.contaPagar.findUnique({ where: { id: conta.id } })).toMatchObject({ fornecedorId: "vm-f", categoriaId: "vm-cat", descricao: "Pneus · veículo ABC1D23 Strada", status: "PENDENTE" });
    expect((await campos(m.id))!.conta).toEqual({ id: conta.id, numero: conta.numero });

    const { filtroListaPagar } = await import("@/lib/financeiro/lista-pagar-server");
    const achadas = async (origem: string) => (await db.contaPagar.findMany({ where: (await filtroListaPagar(E, { periodo: "todos", origem }, new Date())).where, select: { id: true } })).map((c: any) => c.id);
    expect(await achadas("VEICULO")).toContain(conta.id);
    expect(await achadas("MANUAL")).not.toContain(conta.id);

    await db.contaPagar.update({ where: { id: conta.id }, data: { status: "CANCELADO" } });
    expect((await campos(m.id))!.conta).toBeNull();
    expect((await lancar(await corpoDe(m.id))).status).toBe(201);
    expect((await lancar(await corpoDe(m.id))).status).toBe(409);
  });

  it("parcelada e repetida: a manutenção fica com a primeira conta; a recusa não deixa conta para trás", async () => {
    const a = (await registrar({ descricao: "Motor", custo: "900" })).json;
    const p = await lancar(await corpoDe(a.id, { parcelas: [{ vencimento: "2099-01-10", valor: 450 }, { vencimento: "2099-02-10", valor: 450 }] }));
    expect(p.status).toBe(201);
    expect((await campos(a.id))!.conta!.id).toBe(p.json.parcelas[0].id);
    const antes = await contas();
    expect((await lancar(await corpoDe(a.id, { parcelas: [{ vencimento: "2099-01-10", valor: 450 }, { vencimento: "2099-02-10", valor: 450 }] }))).status).toBe(409);
    expect((await lancar({ ...(await corpoDe(a.id)), veiculoManutencaoId: "nao-existe" })).status).toBe(404);
    expect(await contas()).toBe(antes);
  });

  it("quem não vê veículos e quem não cria conta a pagar não lançam; outra empresa também não", async () => {
    const m = (await registrar({ descricao: "Freios" })).json, corpo = await corpoDe(m.id), antes = await contas();
    sessao.atual = sessaoDe(E, montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa"] }), "OPERADOR");
    expect((await lancar(corpo)).status).toBe(403);
    sessao.atual = sessaoDe(E, montarPermissoes({ financeiro: ["visualizar"], veiculos: ["visualizar", "gerenciar"] }), "OPERADOR");
    expect((await lancar(corpo)).status).toBe(403);
    sessao.atual = sessaoDe("vm-e2");
    expect((await lancar({ ...corpo, fornecedorId: null, categoriaId: null })).status).toBe(404);
    sessao.atual = sessaoDe(E);
    expect(await contas()).toBe(antes);
    expect(await db.contaPagar.count({ where: { empresaId: "vm-e2" } })).toBe(0);
  });

  it("D-43: o IPVA pago sai do sino, da lista e do Painel; o seguro pago e a data nova continuam avisando", async () => {
    const { contarAlertasVeiculos } = await import("@/lib/veiculo-server");
    const { documentosQuitados } = await import("@/lib/veiculos/despesas-server");
    const { montarWhereVeiculos, lerFiltrosVeiculos } = await import("@/lib/veiculo-listagem");
    const conta = (id: string, status: string) => db.contaPagar.create({ data: { id, empresaId: E, numero: id, fornecedor: "IPVA", descricao: "IPVA (fictício)", valorTotal: 800, saldoRestante: 0, valorPago: 800, status, dataVencimento: daqui(10) } });
    await conta("vm-cp1", "PENDENTE");
    const ipva = await db.veiculoDocumento.create({ data: { veiculoId: V, tipo: "IPVA", nome: "IPVA", dataVencimento: daqui(10), valor: 800, contaPagarId: "vm-cp1" } });
    const lista = async () => db.veiculo.count({ where: montarWhereVeiculos(E, lerFiltrosVeiculos({ aviso: "documentos" }), {}, 30, [], await documentosQuitados(E)) });
    const avisos = async () => [(await contarAlertasVeiculos(E)).documentosVencendo, await lista()];
    expect(await avisos()).toEqual([1, 1]);
    await db.contaPagar.update({ where: { id: "vm-cp1" }, data: { status: "PAGO_TOTAL" } });
    expect(await avisos()).toEqual([0, 0]);
    // O seguro com a conta paga continua: a data é o fim da apólice
    await conta("vm-cp2", "PAGO_TOTAL");
    const seguro = await db.veiculoDocumento.create({ data: { veiculoId: V, tipo: "SEGURO", nome: "Apólice", dataVencimento: daqui(10), valor: 800, contaPagarId: "vm-cp2" } });
    expect(await avisos()).toEqual([1, 1]);
    await db.veiculoDocumento.delete({ where: { id: seguro.id } });
    // A conta paga é a do ano passado: a data do documento já é a seguinte
    await db.contaPagar.update({ where: { id: "vm-cp1" }, data: { dataVencimento: daqui(-355) } });
    expect(await avisos()).toEqual([1, 1]);
    await db.veiculoDocumento.delete({ where: { id: ipva.id } });
  });
});

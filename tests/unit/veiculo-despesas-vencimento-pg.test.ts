/**
 * Anotação do Edione (varredura operacional, PR 6): as despesas do veículo com vencimento (seguro, IPVA, licenciamento)
 * geram a conta a pagar pela função do Financeiro e avisam em Pendências X dias antes (padrão 30). Dados fictícios.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/veiculo-despesas-vencimento-pg --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import {
  avisoDoVencimento, contaAcompanhaDocumento, despesaDoDocumento, diasAvisoVeiculo, extrasDoDocumento, lerValorDespesa, rotuloVencendo,
  VEICULO_AVISO_DIAS_PADRAO,
} from "@/lib/veiculos/despesas";
import { PENDENCIAS, itemPendencia, painelDePendencias } from "@/lib/alertas/pendencias";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_veic_despesas_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

describe("a despesa do documento (puro)", () => {
  const veiculo = { placa: "ABC1D23", modelo: "Strada" };
  it("seguro, IPVA, licenciamento (CRLV) e a multa ou outro, com valor e vencimento; a CNH, não", () => {
    expect(despesaDoDocumento({ tipo: "IPVA", nome: "IPVA 2027", valor: 1234.5, dataVencimento: "2027-01-20" }, veiculo)).toEqual({
      descricao: "IPVA 2027 · veículo ABC1D23 Strada", fornecedor: "IPVA", valor: 1234.5, vencimento: new Date("2027-01-20"), inicio: null,
    });
    expect(despesaDoDocumento({ tipo: "CRLV", nome: "", valor: "180,00", dataVencimento: "2027-03-31" }, veiculo)?.fornecedor).toBe("Licenciamento");
    expect(despesaDoDocumento({ tipo: "SEGURO", nome: "Apólice", valor: null, dataVencimento: "2027-03-31" }, veiculo)).toBeNull();
    expect(despesaDoDocumento({ tipo: "SEGURO", nome: "Apólice", valor: 900, dataVencimento: null }, veiculo)).toBeNull();
    expect(despesaDoDocumento({ tipo: "CNH_MOTORISTA", nome: "CNH", valor: 300, dataVencimento: "2027-03-31" }, veiculo)).toBeNull();
    expect(despesaDoDocumento({ tipo: "OUTRO", nome: " Multa ", valor: 195.23, dataVencimento: "2027-03-31" }, veiculo)).toMatchObject({ descricao: "Multa · veículo ABC1D23 Strada", fornecedor: "Multa", valor: 195.23 });
    expect(despesaDoDocumento({ tipo: "OUTRO", nome: "", valor: 80, dataVencimento: "2027-03-31" }, veiculo)).toMatchObject({ descricao: "Despesa de veículo · veículo ABC1D23 Strada", fornecedor: "Despesa de veículo" });
    expect(despesaDoDocumento({ tipo: "OUTRO", nome: "Laudo", valor: null, dataVencimento: "2027-03-31" }, veiculo)).toBeNull(); // sem valor, só o documento
  });

  it("o valor digitado: vírgula, ponto e vazio", () => {
    expect(lerValorDespesa("1.234,56")).toBe(1234.56);
    expect(lerValorDespesa("1234.56")).toBe(1234.56);
    expect(lerValorDespesa("R$ 90")).toBe(90);
    expect(lerValorDespesa("")).toBeNull();
    expect(lerValorDespesa("0")).toBeNull();
    expect(lerValorDespesa("abc")).toBeNull();
  });

  it("o valor só nos tipos de despesa; a conta só se já era deste veículo", () => {
    const doVeiculo = new Set(["cp1"]);
    expect(extrasDoDocumento("IPVA", { valor: "500", contaPagarId: "cp1" }, doVeiculo)).toEqual({ valor: 500, contaPagarId: "cp1", dataInicioValidade: null });
    expect(extrasDoDocumento("IPVA", { valor: "500", contaPagarId: "de-outro" }, doVeiculo)).toEqual({ valor: 500, contaPagarId: null, dataInicioValidade: null });
    expect(extrasDoDocumento("CNH_MOTORISTA", { valor: "500" }, doVeiculo)).toEqual({ valor: null, contaPagarId: null, dataInicioValidade: null });
  });

  it("a conta acompanha o documento só enquanto ninguém pagou nem cancelou", () => {
    expect(contaAcompanhaDocumento({ status: "PENDENTE", valorPago: 0 })).toBe(true);
    expect(contaAcompanhaDocumento({ status: "VENCIDO", valorPago: "0" })).toBe(true);
    expect(contaAcompanhaDocumento({ status: "PAGO_PARCIAL", valorPago: 10 })).toBe(false);
    expect(contaAcompanhaDocumento({ status: "PAGO_TOTAL", valorPago: 500 })).toBe(false);
    expect(contaAcompanhaDocumento({ status: "CANCELADO", valorPago: 0 })).toBe(false);
  });

  it("os dias de aviso: os da empresa, ou o padrão de fábrica 30", () => {
    expect(VEICULO_AVISO_DIAS_PADRAO).toBe(30);
    expect(diasAvisoVeiculo(45)).toBe(45);
    expect(diasAvisoVeiculo(null)).toBe(30);
    expect(diasAvisoVeiculo(-1)).toBe(30);
    expect(avisoDoVencimento("2026-12-01", 30, "2026-12-08")).toBe("vencido");
    expect(avisoDoVencimento("2027-01-07", 30, "2026-12-08")).toBe("vencendo");
    expect(avisoDoVencimento("2027-01-08", 30, "2026-12-08")).toBeNull();
    expect(avisoDoVencimento("2027-01-20", 45, "2026-12-08")).toBe("vencendo");
    expect(rotuloVencendo(45)).toBe("Vence em 45 dias");
  });

  it("Pendências: o item dos documentos do veículo, com o escopo da frota e o destino do sino", () => {
    expect(PENDENCIAS.documentosVencendo.escopo).toBe("veiculos");
    const d: any = { documentosVencendo: 1, documentoVencendoVeiculoId: "v1" };
    expect(itemPendencia("documentosVencendo", d)).toMatchObject({ rotulo: "Documentos de veículo vencendo", valor: 1, href: "/veiculos/v1/editar?aba=documentos" });
    expect(itemPendencia("documentosVencendo", { ...d, documentosVencendo: 3, documentoVencendoVeiculoId: null }).href).toBe("/veiculos?aviso=documentos");
    const escopoSem: any = { veiculos: false };
    expect(painelDePendencias(d, escopoSem)).toEqual([]);
  });
});

describe.skipIf(!URL_PG)("a despesa vira conta a pagar (PostgreSQL real)", () => {
  let prisma: any;
  const sessaoDe = (empresaId: string) => ({ user: { id: `u-${empresaId}`, empresaId, name: "Ana", role: "ADMIN", permissoes: permissoesTotais() } });

  async function salvar(empresaId: string, id: string, documentos: any[]) {
    sessao.atual = sessaoDe(empresaId);
    const mod = await import("@/app/api/veiculos/[id]/route");
    const body = { placa: id === "v1" ? "ABC1D23" : "XYZ9K88", modelo: "Strada", documentos };
    const res = await mod.PUT(new NextRequest(`http://localhost/api/veiculos/${id}`, { method: "PUT", body: JSON.stringify(body) }), { params: Promise.resolve({ id }) });
    return { status: res.status, json: await res.json().catch(() => null) };
  }
  // Os documentos são regravados juntos (o mesmo instante): a ordem é a do tipo
  const ORDEM = ["IPVA", "SEGURO", "CNH_MOTORISTA"];
  const docs = async (veiculoId: string) => (await prisma.veiculoDocumento.findMany({ where: { veiculoId } }))
    .sort((a: any, b: any) => ORDEM.indexOf(a.tipo) - ORDEM.indexOf(b.tipo));

  beforeAll(async () => {
    // O IPVA vence em 20/01/2027: o relógio fica antes dele, senão a conta já nasce atrasada
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-18T15:00:00Z") });
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    vi.resetModules();
    ({ prisma } = await import("@/lib/prisma"));

    for (const e of ["e1", "e2"]) {
      await prisma.empresa.create({ data: { id: e, nome: `Clima Fictícia ${e}`, cnpj: e === "e1" ? "12345678000190" : "12345678000270", email: `${e}@ficticio.test` } });
      await prisma.usuario.create({ data: { id: `u-${e}`, empresaId: e, nome: "Ana", email: `ana-${e}@ficticio.test`, senha: "x" } });
    }
    // A empresa e2 não usa o Financeiro: o documento só avisa, nenhuma conta nasce
    await prisma.empresaModulo.create({ data: { empresaId: "e2", modulo: "financeiro", ativo: false } });
    await prisma.configuracao.create({ data: { empresaId: "e2", veiculoAvisoDias: 45 } });
    await prisma.veiculo.create({ data: { id: "v1", empresaId: "e1", placa: "ABC1D23", modelo: "Strada" } });
    await prisma.veiculo.create({ data: { id: "v2", empresaId: "e2", placa: "XYZ9K88", modelo: "Strada" } });
  });

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("com valor e vencimento nasce a conta a pagar; sem valor, nada", async () => {
    const r = await salvar("e1", "v1", [
      { tipo: "IPVA", nome: "IPVA 2027", dataVencimento: "2027-01-20", valor: "1.234,56" },
      { tipo: "SEGURO", nome: "Apólice", dataVencimento: "2027-03-01", valor: "" },
      { tipo: "CNH_MOTORISTA", nome: "CNH", dataVencimento: "2027-03-01", valor: "99" },
    ]);
    expect(r.status).toBe(200);
    expect(r.json.despesas).toEqual({ criadas: 1, atualizadas: 0 });
    const [ipva, seguro, cnh] = await docs("v1");
    expect(Number(ipva.valor)).toBe(1234.56);
    expect(ipva.contaPagarId).toBeTruthy();
    expect(seguro.contaPagarId).toBeNull();
    expect(cnh.valor).toBeNull();
    const conta = await prisma.contaPagar.findUnique({ where: { id: ipva.contaPagarId } });
    expect(conta).toMatchObject({ empresaId: "e1", fornecedor: "IPVA", descricao: "IPVA 2027 · veículo ABC1D23 Strada", status: "PENDENTE" });
    expect(conta.numero).toMatch(/^CP-/);
    expect(Number(conta.valorTotal)).toBe(1234.56);
    expect(Number(conta.saldoRestante)).toBe(1234.56);
  });

  it("salvar de novo não duplica; mudar o valor ou o vencimento acompanha a conta em aberto", async () => {
    const [ipva] = await docs("v1");
    const contaId = ipva.contaPagarId;
    const igual = await salvar("e1", "v1", [{ tipo: "IPVA", nome: "IPVA 2027", dataVencimento: "2027-01-20", valor: "1234.56", contaPagarId: contaId }]);
    expect(igual.json.despesas).toEqual({ criadas: 0, atualizadas: 0 });
    const mudou = await salvar("e1", "v1", [{ tipo: "IPVA", nome: "IPVA 2027", dataVencimento: "2027-02-10", valor: "1300", contaPagarId: contaId }]);
    expect(mudou.json.despesas).toEqual({ criadas: 0, atualizadas: 1 });
    expect(await prisma.contaPagar.count({ where: { empresaId: "e1" } })).toBe(1);
    const conta = await prisma.contaPagar.findUnique({ where: { id: contaId } });
    expect(Number(conta.valorTotal)).toBe(1300);
    expect(conta.dataVencimento.toISOString().slice(0, 10)).toBe("2027-02-10");
    expect((await docs("v1"))[0].contaPagarId).toBe(contaId);
  });

  it("conta paga ou cancelada: o documento não mexe mais nela nem gera outra", async () => {
    const [ipva] = await docs("v1");
    await prisma.contaPagar.update({ where: { id: ipva.contaPagarId }, data: { status: "CANCELADO" } });
    const r = await salvar("e1", "v1", [{ tipo: "IPVA", nome: "IPVA 2027", dataVencimento: "2027-02-10", valor: "999", contaPagarId: ipva.contaPagarId }]);
    expect(r.json.despesas).toEqual({ criadas: 0, atualizadas: 0 });
    expect(Number((await prisma.contaPagar.findUnique({ where: { id: ipva.contaPagarId } })).valorTotal)).toBe(1300);
    expect(await prisma.contaPagar.count({ where: { empresaId: "e1" } })).toBe(1);
  });

  it("o documento renovado (o vencimento do ano seguinte) gera a conta nova; a paga fica como está", async () => {
    const ipva = (dataVencimento: string, valor: string, contaPagarId: string) => [{ tipo: "IPVA", nome: "IPVA 2027", dataVencimento, valor, contaPagarId }];
    const [antes] = await docs("v1");
    await prisma.contaPagar.update({ where: { id: antes.contaPagarId }, data: { status: "PAGO_TOTAL", valorPago: 1300, saldoRestante: 0 } });
    // Acertar a data em poucos dias não é outra despesa
    const acerto = await salvar("e1", "v1", ipva("2027-02-15", "1300", antes.contaPagarId));
    expect(acerto.json.despesas).toEqual({ criadas: 0, atualizadas: 0 });
    const r = await salvar("e1", "v1", ipva("2028-02-15", "1450", antes.contaPagarId));
    expect(r.json.despesas).toEqual({ criadas: 1, atualizadas: 0 });
    const [agora] = await docs("v1");
    expect(agora.contaPagarId).not.toBe(antes.contaPagarId);
    expect(await prisma.contaPagar.findUnique({ where: { id: agora.contaPagarId } })).toMatchObject({ status: "PENDENTE", dataVencimento: new Date("2028-02-15T00:00:00Z") });
    expect(Number((await prisma.contaPagar.findUnique({ where: { id: antes.contaPagarId } })).valorTotal)).toBe(1300);
    // Dois cliques: a tela ainda manda a conta paga; não nasce outra
    const outra = await salvar("e1", "v1", ipva("2028-02-15", "1450", antes.contaPagarId));
    expect(outra.json.despesas.criadas).toBe(0);
    expect(await prisma.contaPagar.count({ where: { empresaId: "e1" } })).toBe(2);
  });

  it("o que o Financeiro acertou na conta fica quando o veículo é salvo por outro motivo", async () => {
    const [d] = await docs("v1");
    const doc = (extra: object = {}) => [{ tipo: "IPVA", nome: "IPVA 2027", dataVencimento: "2028-02-15", valor: "1450", contaPagarId: d.contaPagarId, ...extra }];
    await prisma.contaPagar.update({ where: { id: d.contaPagarId }, data: { valorTotal: 1400, saldoRestante: 1400, descricao: "IPVA com desconto" } });
    expect((await salvar("e1", "v1", doc())).json.despesas).toEqual({ criadas: 0, atualizadas: 0 });
    const conta = () => prisma.contaPagar.findUnique({ where: { id: d.contaPagarId } });
    expect(Number((await conta()).valorTotal)).toBe(1400);
    // Mudou só o vencimento no documento: só ele muda na conta
    expect((await salvar("e1", "v1", doc({ dataVencimento: "2028-02-20" }))).json.despesas).toEqual({ criadas: 0, atualizadas: 1 });
    expect(await conta()).toMatchObject({ descricao: "IPVA com desconto", dataVencimento: new Date("2028-02-20T00:00:00Z") });
    expect(Number((await conta()).valorTotal)).toBe(1400);
  });

  it("a tela não liga o documento à conta de outro veículo ou empresa", async () => {
    const outra = await prisma.contaPagar.create({ data: { empresaId: "e1", numero: "CP-X-1", fornecedor: "F", descricao: "Outra", valorTotal: 10, saldoRestante: 10 } });
    await salvar("e1", "v1", [{ tipo: "SEGURO", nome: "Apólice 2027", dataVencimento: "2027-05-01", valor: "800", contaPagarId: outra.id }]);
    const [seguro] = await docs("v1");
    expect(seguro.contaPagarId).not.toBe(outra.id);
    expect(Number((await prisma.contaPagar.findUnique({ where: { id: outra.id } })).valorTotal)).toBe(10);
  });

  it("mês da frota: a multa e a tag de pedágio com valor viram conta a pagar; salvar de novo não duplica", async () => {
    await prisma.veiculo.create({ data: { id: "v3", empresaId: "e1", placa: "FRT2B34", modelo: "Strada" } });
    const novos = [
      { tipo: "OUTRO", nome: "Multa por velocidade", dataVencimento: "2027-08-10", valor: "195,23" },
      { tipo: "OUTRO", nome: "Tag de pedágio", dataVencimento: "2027-08-15", valor: "86,80" },
      { tipo: "OUTRO", nome: "Laudo do baú", dataVencimento: "2027-09-15", valor: "" },
    ];
    expect((await salvar("e1", "v3", novos)).status).toBe(200);
    const gravados = await prisma.veiculoDocumento.findMany({ where: { veiculoId: "v3" }, orderBy: { dataVencimento: "asc" } });
    expect(gravados.map((d: any) => [d.nome, d.valor && Number(d.valor), !!d.contaPagarId])).toEqual([["Multa por velocidade", 195.23, true], ["Tag de pedágio", 86.8, true], ["Laudo do baú", null, false]]);
    const contas = () => prisma.contaPagar.findMany({ where: { empresaId: "e1", dataVencimento: { gte: new Date("2027-08-10"), lte: new Date("2027-08-16") } }, orderBy: { dataVencimento: "asc" }, select: { fornecedor: true, valorTotal: true } });
    expect((await contas()).map((c: any) => [c.fornecedor, Number(c.valorTotal)])).toEqual([["Multa por velocidade", 195.23], ["Tag de pedágio", 86.8]]);
    await salvar("e1", "v3", gravados.map((d: any) => ({ tipo: d.tipo, nome: d.nome, dataVencimento: d.dataVencimento.toISOString().slice(0, 10), valor: d.valor && String(d.valor), contaPagarId: d.contaPagarId })));
    expect(await contas()).toHaveLength(2);
  });

  it("empresa sem o Financeiro: o documento guarda o valor, nenhuma conta nasce", async () => {
    const r = await salvar("e2", "v2", [{ tipo: "IPVA", nome: "IPVA 2027", dataVencimento: "2027-01-20", valor: "500" }]);
    expect(r.status).toBe(200);
    expect(r.json.despesas).toEqual({ criadas: 0, atualizadas: 0 });
    expect(await prisma.contaPagar.count({ where: { empresaId: "e2" } })).toBe(0);
  });

  it("o aviso usa os dias da empresa (e2: 45; e1: o padrão 30)", async () => {
    const { contarAlertasVeiculos } = await import("@/lib/veiculo-server");
    const daqui = (dias: number) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + dias); return d.toISOString().slice(0, 10); };
    await salvar("e2", "v2", [{ tipo: "IPVA", nome: "IPVA", dataVencimento: daqui(40), valor: "" }]);
    await salvar("e1", "v1", [{ tipo: "IPVA", nome: "IPVA", dataVencimento: daqui(40), valor: "" }]);
    const e2 = await contarAlertasVeiculos("e2");
    const e1 = await contarAlertasVeiculos("e1");
    expect(e2).toMatchObject({ documentosVencendo: 1, documentoVencendoVeiculoId: "v2", diasAvisoVeiculo: 45 });
    expect(e1).toMatchObject({ documentosVencendo: 0, diasAvisoVeiculo: 30 });
  });

  it("o veículo inativo (vendido) não avisa mais", async () => {
    const { contarAlertasVeiculos } = await import("@/lib/veiculo-server");
    await prisma.veiculo.update({ where: { id: "v2" }, data: { status: "INATIVO", seguroVencimento: new Date("2020-01-01T00:00:00Z") } });
    expect(await contarAlertasVeiculos("e2")).toMatchObject({ documentosVencendo: 0, documentoVencendoVeiculoId: null });
    await prisma.veiculo.update({ where: { id: "v2" }, data: { status: "ATIVO", seguroVencimento: null } });
  });

  it("os dias de aviso têm rota própria; a tela geral de Configurações devolve tudo e não os sobrescreve", async () => {
    sessao.atual = sessaoDe("e2");
    const veiculos = await import("@/app/api/configuracoes/veiculos/route");
    const geral = await import("@/app/api/configuracoes/route");
    const req = (url: string, metodo: string, corpo?: unknown) =>
      new NextRequest(`http://localhost${url}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
    expect(await (await veiculos.GET()).json()).toEqual({ avisoDias: 45 });
    // a tela geral lê a configuração inteira e manda de volta (com o veiculoAvisoDias), até com outro valor
    const lida = await (await geral.GET()).json();
    expect(lida.veiculoAvisoDias).toBe(45);
    const r = await geral.PUT(req("/api/configuracoes", "PUT", { ...lida, veiculoAvisoDias: 10 }));
    expect(r.status, JSON.stringify(await r.clone().json())).toBe(200);
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e2" } })).veiculoAvisoDias).toBe(45);
    // a rota própria grava e valida
    expect((await veiculos.PUT(req("/api/configuracoes/veiculos", "PUT", { avisoDias: 60 }))).status).toBe(200);
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e2" } })).veiculoAvisoDias).toBe(60);
    for (const ruim of [{ avisoDias: -1 }, { avisoDias: 366 }, { avisoDias: 2.5 }, { avisoDias: "30" }, { avisoDias: 30, outro: 1 }, null]) {
      expect((await veiculos.PUT(req("/api/configuracoes/veiculos", "PUT", ruim))).status).toBe(400);
    }
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e2" } })).veiculoAvisoDias).toBe(60);
    // empresa sem configuração: o padrão de fábrica; gravar cria
    sessao.atual = sessaoDe("e1");
    expect(await (await veiculos.GET()).json()).toEqual({ avisoDias: VEICULO_AVISO_DIAS_PADRAO });
  });
});

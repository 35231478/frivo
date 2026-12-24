/**
 * Contratos (itens, 15/12) — o caminho inteiro dos itens de serviço com PostgreSQL real:
 *  - POST com itens e desconto: o valor da cobrança, o serviço da nota e o total da vigência são DERIVADOS (o digitado
 *    não vale); as previsões nascem pelo líquido; serviço de outra empresa ou inativo novo → 400 na célula;
 *  - "Gerar medições do mês": uma linha por item (com o serviço de cada uma), o desconto do contrato no desconto da
 *    medição, líquido = a previsão; a NFS-e não pede serviço;
 *  - PUT da tela antiga (só o valor) no contrato de vários itens não desmancha os itens; o de item único troca o valor;
 *  - reajuste aplicado: cada item sobe, o líquido bate com o sugerido;
 *  - multiempresa: o contrato de outra empresa dá 404.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/contrato-itens-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ctitens_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-11-15T15:00:00.000Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
// getEmailsCobranca: a prévia da NFS-e sugere os e-mails do cliente (#1338, lib/nfse/emails-server)
vi.mock("@/lib/email", () => ({ getEmailsCobranca: vi.fn(async () => []), enviarBoleto: vi.fn(async () => {}), enviarMedicao: vi.fn(async () => {}), enviarConfirmacaoPagamento: vi.fn(async () => {}) }));

const logar = (empresaId = "e1", permissoes: any = permissoesTotais(), role = "ADMIN") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, role, permissoes, tecnicoId: null } };
};

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${query}`, {
    method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json().catch(() => null) : null };
}

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Contratos — itens de serviço (PostgreSQL real)", () => {
  let prisma: any;
  let seq = 0;
  const itensBase = [
    { servicoId: "sRet", descricao: "Manutenção preventiva", quantidade: 1, valorUnitario: 1000 },
    { servicoId: "sSemRet", descricao: "Relatório técnico", quantidade: 2, valorUnitario: 250 },
  ];
  const corpo = (dados: Record<string, unknown> = {}) => ({
    clienteId: "c1", numero: `CT-I${String(++seq).padStart(2, "0")}`, tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO",
    dataInicio: "2026-11-01", dataFim: "2027-10-31", diaFaturamento: 10, itens: itensBase, descontoTipo: "VALOR", desconto: 100, ...dados,
  });
  const criar = async (dados: Record<string, unknown> = {}) => {
    const b = corpo(dados);
    const r = await chamar("contratos", "POST", {}, b);
    return { r, ct: { id: r.json?.id as string, body: b as Record<string, unknown> } };
  };
  const gerarMes = (mes: number, ano = 2026) => chamar("medicoes/gerar-mes", "POST", {}, { mes, ano });
  const medicaoDoCliente = (clienteId: string, mes: number) =>
    prisma.medicao.findFirst({ where: { clienteId, mes, ano: 2026, status: { not: "CANCELADA" } }, include: { itens: { orderBy: { ordem: "asc" } } } });
  const itensDe = async (id: string) =>
    (await prisma.contratoItem.findMany({ where: { contratoId: id }, orderBy: { ordem: "asc" } })).map((i: any) => [i.servicoId, i.descricao, Number(i.quantidade), Number(i.valorUnitario)]);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.configuracao.create({ data: { empresaId: "e1", issAliquota: 3 } });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" },
      { id: "uB", empresaId: "e2", nome: "Bia", email: "bia@x.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital (fictício)", cpfCnpj: "11.111.111/0001-11", diaFaturamento: 10 },
      { id: "c2", empresaId: "e1", nome: "Escola (fictícia)", cpfCnpj: "22.222.222/0001-22", diaFaturamento: 10 },
      { id: "c3", empresaId: "e1", nome: "Padaria (fictícia)", cpfCnpj: "33.333.333/0001-33", diaFaturamento: 10 },
    ] });
    await prisma.servico.createMany({ data: [
      { id: "sRet", empresaId: "e1", nome: "Manutenção preventiva", codigo: "MANU01", codigoLc116: "14.01", issRetido: true, aliquotaISS: 5 },
      { id: "sSemRet", empresaId: "e1", nome: "Relatório técnico", codigo: "RELA01", codigoLc116: "14.01" },
      { id: "sInativo", empresaId: "e1", nome: "Antigo", codigo: "ANTI01", codigoLc116: "14.01", ativo: false },
      { id: "sOutra", empresaId: "e2", nome: "De outra empresa", codigo: "OUTR01", codigoLc116: "14.01" },
    ] });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    logar();
  }, 240_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("Ativo sem item nem valor: 400 no campo Itens, ao criar e ao editar; aguardando assinatura grava; o que já existia vazio fica", async () => {
    const { r } = await criar({ itens: [], descontoTipo: null, desconto: null });
    expect([r.status, Object.keys(r.json.campos)]).toEqual([400, ["itens"]]);
    expect(await prisma.contrato.count({ where: { numero: `CT-I${String(seq).padStart(2, "0")}` } })).toBe(0);
    const espera = await criar({ itens: [], descontoTipo: null, desconto: null, status: "AGUARDANDO_ASSINATURA" });
    expect(espera.r.status).toBe(201);
    // Um contrato vazio de antes: continua como está; salvo pela tela, pede o item; com o item, grava
    await prisma.contrato.update({ where: { id: espera.ct.id }, data: { status: "ATIVO" } });
    const editar = (d: object) => chamar("contratos/[id]", "PUT", { id: espera.ct.id }, { ...espera.ct.body, status: undefined, ...d });
    const vazio = await editar({});
    expect([vazio.status, Object.keys(vazio.json.campos)]).toEqual([400, ["itens"]]);
    expect((await prisma.contrato.findUniqueOrThrow({ where: { id: espera.ct.id } })).status).toBe("ATIVO");
    expect((await editar({ itens: [{ servicoId: null, descricao: "Garantia", quantidade: 1, valorUnitario: 0 }] })).status).toBe(200);
    expect((await editar({ itens: itensBase })).status).toBe(200);
    await prisma.contrato.update({ where: { id: espera.ct.id }, data: { status: "CANCELADO" } });
  });

  it("POST: o valor, o serviço da nota e o total são derivados dos itens (o digitado não vale); previsões pelo líquido", async () => {
    const { r, ct } = await criar({ valorMensal: 99999, valorTotal: 1, servicoId: "sSemRet" });
    expect(r.status).toBe(201);
    const c = await prisma.contrato.findUnique({ where: { id: ct.id } });
    // 1.000 + 2 × 250 = 1.500 − 100 = 1.400; 12 cobranças na vigência
    expect([Number(c.valorMensal), c.servicoId, Number(c.valorTotal), c.descontoTipo, Number(c.desconto)]).toEqual([1400, "sRet", 16800, "VALOR", 100]);
    expect(await itensDe(ct.id)).toEqual([["sRet", "Manutenção preventiva", 1, 1000], ["sSemRet", "Relatório técnico", 2, 250]]);
    const prev = await prisma.contaReceber.findMany({ where: { contratoId: ct.id }, select: { valor: true } });
    expect(prev.length).toBe(12);
    expect(prev.every((p: any) => Number(p.valor) === 1400)).toBe(true);
  });

  it("serviço de outra empresa, inativo novo, quantidade zero e desconto acima da soma: 400 no campo, nada gravado", async () => {
    const antes = await prisma.contrato.count();
    expect((await criar({ itens: [{ ...itensBase[0], servicoId: "sOutra" }] })).r).toMatchObject({ status: 400, json: { erro: "Serviço do item: opção inválida. Escolha de novo." } });
    expect((await criar({ itens: [{ ...itensBase[0], servicoId: "sInativo" }] })).r.status).toBe(400);
    expect((await criar({ itens: [{ ...itensBase[0], quantidade: 0 }] })).r.status).toBe(400);
    const d = await criar({ desconto: 5000 });
    expect(d.r).toMatchObject({ status: 400, json: { campos: { desconto: "O desconto não pode passar da soma dos itens." } } });
    expect(await prisma.contrato.count()).toBe(antes);
  });

  it("gerar-mes: uma linha por item com o serviço dela; o desconto vai para a medição; líquido = previsão; a nota não pede serviço", async () => {
    const { ct } = await criar({ clienteId: "c2" });
    expect((await gerarMes(11)).status).toBe(200);
    const med = await medicaoDoCliente("c2", 11);
    expect(med.itens.map((i: any) => [i.descricao, i.servicoId, Number(i.quantidade), Number(i.valorUnitario), Number(i.valorTotal)])).toEqual([
      ["Manutenção preventiva", "sRet", 1, 1000, 1000],
      ["Relatório técnico", "sSemRet", 2, 250, 500],
    ]);
    expect([Number(med.valorTotal), Number(med.descontoValor), Number(med.valorLiquido)]).toEqual([1500, 100, 1400]);
    const previsao = await prisma.contaReceber.findFirst({ where: { contratoId: ct.id, refMes: 11, refAno: 2026 } });
    expect([previsao.medicaoId, Number(previsao.valor)]).toEqual([med.id, 1400]);
    const { previaEmissao } = await import("@/lib/nfse/emissao-server");
    expect((await previaEmissao("e1", med.id)).itensSemServico).toEqual([]);
  });

  it("PUT da tela antiga (só o valor): com vários itens, os itens ficam; com item único, o valor troca o item", async () => {
    const { ct } = await criar({ clienteId: "c3" });
    const antigo = { ...ct.body, itens: undefined, descontoTipo: undefined, desconto: undefined, valorMensal: 50 };
    expect((await chamar("contratos/[id]", "PUT", { id: ct.id }, antigo)).status).toBe(200);
    expect(Number((await prisma.contrato.findUnique({ where: { id: ct.id } })).valorMensal)).toBe(1400);
    expect((await itensDe(ct.id)).length).toBe(2);
    const unico = await criar({ clienteId: "c3", itens: [itensBase[0]], descontoTipo: null, desconto: null });
    expect((await chamar("contratos/[id]", "PUT", { id: unico.ct.id }, { ...unico.ct.body, itens: undefined, valorMensal: 1200 })).status).toBe(200);
    expect(await itensDe(unico.ct.id)).toEqual([["sRet", "Manutenção preventiva", 1, 1200]]);
    expect(Number((await prisma.contrato.findUnique({ where: { id: unico.ct.id } })).valorMensal)).toBe(1200);
  });

  it("PUT com itens novos: troca os itens e recalcula; o contrato de outra empresa dá 404", async () => {
    const { ct } = await criar({ clienteId: "c3" });
    const novo = { ...ct.body, itens: [{ servicoId: null, descricao: "Visita extra", quantidade: 3, valorUnitario: 100 }], descontoTipo: "PERCENTUAL", desconto: 10 };
    expect((await chamar("contratos/[id]", "PUT", { id: ct.id }, novo)).status).toBe(200);
    const c = await prisma.contrato.findUnique({ where: { id: ct.id } });
    expect([Number(c.valorMensal), c.servicoId, c.descontoTipo, Number(c.desconto)]).toEqual([270, null, "PERCENTUAL", 10]);
    logar("e2");
    expect((await chamar("contratos/[id]", "PUT", { id: ct.id }, novo)).status).toBe(404);
    logar();
  });

  it("reajuste aplicado: cada item sobe o percentual e o líquido bate com o valor sugerido", async () => {
    const ct = await prisma.contrato.create({ data: {
      empresaId: "e1", clienteId: "c1", numero: "CT-REAJ", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", valorMensal: 1400,
      descontoTipo: "VALOR", desconto: 100, dataInicio: new Date("2025-11-01T12:00:00Z"),
      reajusteAtivo: true, reajusteIndice: "PERCENTUAL_FIXO", reajustePercentual: 4.62,
    } });
    const { gravarItensDoContrato } = await import("@/lib/contratos/itens-server");
    await gravarItensDoContrato(prisma, ct.id, itensBase);
    const { decidirReajuste } = await import("@/lib/contratos/reajuste-server");
    const r = await decidirReajuste("e1", ct.id, { acao: "APLICAR", ano: 2026, valorEsperado: 1400 } as any, "uA", AGORA);
    expect(r).toMatchObject({ situacao: "APLICADO", valorAnterior: 1400, valorNovo: 1464.68 });
    const c = await prisma.contrato.findUnique({ where: { id: ct.id } });
    expect(Number(c.valorMensal)).toBe(1464.68);
    const { totaisDoContrato } = await import("@/lib/contratos/itens");
    const itens = (await itensDe(ct.id)).map(([servicoId, descricao, quantidade, valorUnitario]: any) => ({ servicoId, descricao, quantidade, valorUnitario }));
    expect(totaisDoContrato(itens, { tipo: "VALOR", valor: Number(c.desconto) }).liquido).toBe(1464.68);
    expect(itens[1].valorUnitario).toBe(261.55);
  });
});

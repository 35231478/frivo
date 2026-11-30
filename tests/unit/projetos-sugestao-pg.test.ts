/**
 * Projetos / obras (O-5, PR D) — a sugestão de contrato ou PMOC depois da entrega, com Prisma real, PostgreSQL real e as
 * rotas reais: a sugestão só depois da entrega, os equipamentos da obra sem cobertura, os locais e os links; o plano
 * PMOC criado pela sugestão cobre (o expirado, o inativo e o de outro cliente não); o contrato de manutenção do local
 * cobre (instalação, cancelado, vencido e o de outro cliente não); o "Agora não" com a trilha e a volta com equipamento
 * novo; a multiempresa, o cliente e a permissão; a capacidade instalada no local e o PMOC obrigatório por lei (todo
 * equipamento ativo do cliente no local, não só os da obra). Dados fictícios.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/projetos-sugestao-pg
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_projetos_sugestao_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Gabriela (fictícia)", email: "g@x.exemplo", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const br = (dia: string, hora = "12:00") => new Date(`${dia}T${hora}:00-03:00`);
const LOTE = "projetos/[id]/entrega/equipamentos", ENTREGAR = "projetos/[id]/entrega/entregar", DISPENSAR = "projetos/[id]/sugestao/dispensar";
const PMOCS = "pmocs", PMOC_EQUIP = "pmocs/[id]/equipamentos";
const linha = (extra: Record<string, unknown> = {}) => ({ tipoEquipamentoId: "t1", marca: "Marca Polar (fictícia)", modelo: "HW-12", capacidade: "12.000 BTU/h", numeroSerie: "", patrimonio: "", setor: "Bloco B", localizacao: "Sala 1", ...extra });

describe.skipIf(!URL_PG)("Projetos O-5, PR D — a sugestão de contrato ou PMOC (PostgreSQL real)", () => {
  let prisma: any;
  let sugestaoDaObra: typeof import("@/lib/projetos/sugestao-server").sugestaoDaObra;
  let obra: string, numero: string;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ sugestaoDaObra } = await import("@/lib/projetos/sugestao-server"));
    await Promise.all(["projetos", LOTE, ENTREGAR, DISPENSAR, PMOCS, PMOC_EQUIP].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" },
    ] });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Gabriela (fictícia)", email: "g@x.exemplo", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto (fictício)", email: "b@x.exemplo", senha: "x" }] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Condomínio Aurora (fictício)", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e1", nome: "Outro cliente (fictício)", cpfCnpj: "22333444000181" },
      { id: "c3", empresaId: "e2", nome: "Cliente da outra (fictício)", cpfCnpj: "33444555000181" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Torre A" }, { id: "un1b", empresaId: "e1", clienteId: "c1", nome: "Torre B" },
      { id: "un2", empresaId: "e1", clienteId: "c2", nome: "Galpão" }, { id: "un3", empresaId: "e2", clienteId: "c3", nome: "Sede" },
    ] });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "t1", empresaId: "e1", nome: "Split (fictício)", chaveEnum: "AR_CONDICIONADO_SPLIT" } });
  }, 180_000);
  afterAll(async () => { vi.useRealTimers(); await prisma?.$disconnect(); execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });
  afterEach(() => { vi.useRealTimers(); });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(br("2027-03-15", "10:00"));
    await prisma.pmoc.deleteMany({});
    await prisma.contrato.deleteMany({});
    await prisma.qrcode.deleteMany({});
    await prisma.projeto.deleteMany({});
    await prisma.equipamento.deleteMany({});
    await prisma.numeracao.deleteMany({});
    como();
    const p = (await chamar("projetos", "POST", {}, { titulo: "Climatização da Torre A (fictícia)", clienteId: "c1", unidadeId: "un1", dataInicio: "2027-01-04", dataFim: "2027-03-31" })).json;
    obra = p.id; numero = p.numero;
    await prisma.projeto.update({ where: { id: obra }, data: { situacao: "EM_EXECUCAO" } });
  });

  const equipamentosDaObra = async () => (await prisma.equipamento.findMany({ where: { projetoId: obra }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }], select: { id: true } })).map((e: any) => e.id as string);
  /** A obra entregue com dois equipamentos cadastrados pela entrega (no local da obra) */
  async function obraEntregue() {
    expect((await chamar(LOTE, "POST", { id: obra }, { linhas: [linha({ numeroSerie: "SN-1" }), linha({ numeroSerie: "SN-2" })] })).status).toBe(201);
    expect((await chamar(ENTREGAR, "POST", { id: obra }, { garantiaMeses: 12 })).status).toBe(200);
    return equipamentosDaObra();
  }
  const contrato = (id: string, unidadeId: string, extra: Record<string, unknown> = {}) => prisma.contrato.create({ data: {
    id, empresaId: "e1", clienteId: "c1", numero: `CT-${id}`, tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", dataInicio: new Date("2027-01-01"), ...extra,
    unidades: { create: [{ unidadeId }] },
  } });
  const equip = (id: string, unidadeId: string, capacidade: string | null, extra: Record<string, unknown> = {}) => prisma.equipamento.create({ data: {
    id, empresaId: "e1", unidadeId, tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca Polar (fictícia)", modelo: "Y", capacidade, ...extra,
  } });
  const trilha = async () => (await prisma.projetoHistorico.findMany({ where: { projetoId: obra, acao: "SUGESTAO" }, orderBy: { criadoEm: "asc" }, select: { detalhes: true, usuarioNome: true } }));

  it("só depois da entrega: os equipamentos da obra sem cobertura, os locais e os links da tela de criação", async () => {
    // O equipamento do cliente que não é da obra não conta
    await prisma.equipamento.create({ data: { id: "eqAvulso", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "X", modelo: "Y" } });
    await chamar(LOTE, "POST", { id: obra }, { linhas: [linha({ numeroSerie: "SN-1" })] });
    expect(await sugestaoDaObra("e1", obra)).toBeNull();
    expect((await chamar(DISPENSAR, "POST", { id: obra })).status).toBe(409);
    await chamar(LOTE, "POST", { id: obra }, { linhas: [linha({ numeroSerie: "SN-2" })] });
    expect((await chamar(ENTREGAR, "POST", { id: obra }, { garantiaMeses: 12 })).status).toBe(200);
    const ids = await equipamentosDaObra();
    expect(ids).toHaveLength(2);
    const s = await sugestaoDaObra("e1", obra);
    expect(s).toEqual({
      contrato: true, pmoc: true, equipamentos: 2, semCobertura: ids, numero, clienteId: "c1", unidadeIds: ["un1"], unidadeIdPmoc: "un1",
      // O avulso (sem capacidade) não é da obra, mas está no local: conta como sem capacidade
      pmocObrigatorio: false, capacidadeBtuh: 24_000, semCapacidade: 1,
      linkContrato: `/contratos/novo?clienteId=c1&unidadeIds=un1&origemObra=${numero}`,
      linkPmoc: `/pmoc/novo?clienteId=c1&unidadeId=un1&equipamentoIds=${ids.join(",")}&origemObra=${numero}`,
    });
    // Encerrada também; inativa, nada
    await prisma.projeto.update({ where: { id: obra }, data: { situacao: "ENCERRADO" } });
    expect(await sugestaoDaObra("e1", obra)).toMatchObject({ semCobertura: ids });
    await prisma.projeto.update({ where: { id: obra }, data: { ativo: false } });
    expect(await sugestaoDaObra("e1", obra)).toBeNull();
    expect((await chamar(DISPENSAR, "POST", { id: obra })).status).toBe(409);
  });

  it("o equipamento inativo não conta; o de outro local do cliente leva o local ao contrato e entra no PMOC do local da obra", async () => {
    const [e1, e2] = await obraEntregue();
    await prisma.equipamento.update({ where: { id: e2 }, data: { unidadeId: "un1b" } });
    expect(await sugestaoDaObra("e1", obra)).toMatchObject({ equipamentos: 2, semCobertura: [e1, e2], unidadeIds: ["un1", "un1b"], unidadeIdPmoc: "un1" });
    await prisma.equipamento.update({ where: { id: e1 }, data: { ativo: false } });
    const s = await sugestaoDaObra("e1", obra);
    expect(s).toMatchObject({ equipamentos: 1, semCobertura: [e2], unidadeIds: ["un1b"], unidadeIdPmoc: "un1b" });
    expect(s!.linkContrato).toBe(`/contratos/novo?clienteId=c1&unidadeIds=un1b&origemObra=${numero}`);
  });

  it("o plano PMOC criado pela sugestão cobre (o rascunho conta); o expirado, o inativo e o de outro cliente não", async () => {
    const [e1, e2] = await obraEntregue();
    await prisma.pmoc.create({ data: { id: "pmVencido", empresaId: "e1", clienteId: "c1", unidadeId: "un1", nome: "PMOC 2025 (fictício)", status: "PUBLICADO", dataInicio: new Date("2026-03-01"), dataExpiracao: new Date("2027-03-14"), equipamentos: { create: [{ equipamentoId: e1 }] } } });
    await prisma.pmoc.create({ data: { id: "pmInativo", empresaId: "e1", clienteId: "c1", unidadeId: "un1", nome: "PMOC inativo (fictício)", ativo: false, dataInicio: new Date("2027-01-01"), dataExpiracao: new Date("2027-12-31"), equipamentos: { create: [{ equipamentoId: e1 }] } } });
    await prisma.pmoc.create({ data: { id: "pmOutro", empresaId: "e1", clienteId: "c2", unidadeId: "un2", nome: "PMOC de outro cliente (fictício)", dataInicio: new Date("2027-01-01"), dataExpiracao: new Date("2027-12-31"), equipamentos: { create: [{ equipamentoId: e1 }] } } });
    expect(await sugestaoDaObra("e1", obra)).toMatchObject({ semCobertura: [e1, e2] });
    // O caminho da sugestão: criar o plano e, depois, os equipamentos (as rotas de sempre)
    const novo = await chamar(PMOCS, "POST", {}, { nome: "PMOC 2027 — Torre A (fictício)", clienteId: "c1", unidadeId: "un1", dataInicio: "2027-03-15", dataExpiracao: "2028-03-14" });
    expect(novo.status).toBe(201);
    expect((await chamar(PMOC_EQUIP, "POST", { id: novo.json.id }, { equipamentoIds: [e1] })).status).toBe(200);
    expect(await sugestaoDaObra("e1", obra)).toMatchObject({ equipamentos: 2, semCobertura: [e2] });
    expect((await chamar(PMOC_EQUIP, "POST", { id: novo.json.id }, { equipamentoIds: [e2] })).status).toBe(200);
    expect(await sugestaoDaObra("e1", obra)).toBeNull();
    // Expirou: a sugestão volta
    expect(await sugestaoDaObra("e1", obra, br("2028-03-15"))).toMatchObject({ semCobertura: [e1, e2] });
  });

  it("o contrato de manutenção do local cobre; instalação, cancelado, vencido e o de outro cliente não", async () => {
    const [e1, e2] = await obraEntregue();
    await contrato("inst", "un1", { tipo: "INSTALACAO" });
    await contrato("canc", "un1", { status: "CANCELADO" });
    await contrato("venc", "un1", { dataFim: new Date("2027-03-14") });
    await prisma.contrato.create({ data: { id: "outro", empresaId: "e1", clienteId: "c2", numero: "CT-outro", tipo: "MANUTENCAO_COMPLETA", dataInicio: new Date("2027-01-01"), unidades: { create: [{ unidadeId: "un1" }] } } });
    expect(await sugestaoDaObra("e1", obra)).toMatchObject({ contrato: true, semCobertura: [e1, e2] });
    await contrato("manut", "un1", { dataFim: new Date("2027-03-15") });
    expect(await sugestaoDaObra("e1", obra)).toBeNull();
    // O dia seguinte ao fim: a sugestão volta
    expect(await sugestaoDaObra("e1", obra, br("2027-03-16"))).toMatchObject({ semCobertura: [e1, e2] });
  });

  it("'Agora não': a trilha e o cartão some; de novo, 409; o equipamento cadastrado depois traz de volta", async () => {
    const [e1, e2] = await obraEntregue();
    // Outra linha da trilha com a mesma ação, mas que não é a dispensa, não esconde o cartão
    await prisma.projetoHistorico.create({ data: { empresaId: "e1", projetoId: obra, usuarioNome: "Gabriela (fictícia)", acao: "SUGESTAO", detalhes: "Abriu a tela do contrato (fictício)." } });
    expect(await sugestaoDaObra("e1", obra)).toMatchObject({ semCobertura: [e1, e2] });
    await prisma.projetoHistorico.deleteMany({ where: { projetoId: obra, acao: "SUGESTAO" } });
    vi.setSystemTime(br("2027-03-15", "10:05"));
    const r = await chamar(DISPENSAR, "POST", { id: obra });
    expect([r.status, r.json]).toEqual([200, { ok: true }]);
    expect(await trilha()).toEqual([{ detalhes: "Dispensou a sugestão de contrato de manutenção ou plano PMOC (2 equipamentos sem cobertura).", usuarioNome: "Gabriela (fictícia)" }]);
    expect(await sugestaoDaObra("e1", obra)).toBeNull();
    const de = await chamar(DISPENSAR, "POST", { id: obra });
    expect([de.status, de.json.erro]).toEqual([409, "Não há sugestão para esta obra."]);
    vi.setSystemTime(br("2027-03-16", "09:00"));
    expect((await chamar(LOTE, "POST", { id: obra }, { linhas: [linha({ numeroSerie: "SN-3" })] })).status).toBe(201);
    const ids = await equipamentosDaObra();
    expect(await sugestaoDaObra("e1", obra)).toMatchObject({ equipamentos: 3, semCobertura: ids });
    expect(ids.slice(0, 2)).toEqual([e1, e2]);
    expect((await chamar(DISPENSAR, "POST", { id: obra })).status).toBe(200);
    expect((await trilha()).map((t: any) => t.detalhes)).toEqual([
      "Dispensou a sugestão de contrato de manutenção ou plano PMOC (2 equipamentos sem cobertura).",
      "Dispensou a sugestão de contrato de manutenção ou plano PMOC (3 equipamentos sem cobertura).",
    ]);
    expect(await sugestaoDaObra("e1", obra)).toBeNull();
  });

  it("multiempresa, cliente e permissão: a outra empresa não vê nem dispensa; o equipamento de outro cliente ou empresa não entra; sem editar, 403", async () => {
    const [e1, e2] = await obraEntregue();
    await prisma.equipamento.create({ data: { id: "eqOutroCliente", empresaId: "e1", unidadeId: "un2", projetoId: obra, tipo: "AR_CONDICIONADO_SPLIT", marca: "X", modelo: "Y" } });
    await prisma.equipamento.create({ data: { id: "eqOutraEmpresa", empresaId: "e2", unidadeId: "un3", projetoId: obra, tipo: "AR_CONDICIONADO_SPLIT", marca: "X", modelo: "Y" } });
    expect(await sugestaoDaObra("e1", obra)).toMatchObject({ equipamentos: 2, semCobertura: [e1, e2], unidadeIds: ["un1"] });
    await expect(sugestaoDaObra("e2", obra)).rejects.toMatchObject({ status: 404 });
    como(permissoesTotais(), "e2");
    expect((await chamar(DISPENSAR, "POST", { id: obra })).status).toBe(404);
    como(montarPermissoes({ projetos: ["visualizar"], contratos: ["criar"], pmoc: ["criar"] }));
    expect((await chamar(DISPENSAR, "POST", { id: obra })).status).toBe(403);
    expect(await trilha()).toEqual([]);
    expect(await sugestaoDaObra("e1", obra)).not.toBeNull();
  });

  it("a capacidade do local: todo equipamento ativo do cliente no local conta, não só os da obra; o inativo, o de outra empresa e o de outro cliente não", async () => {
    const [e1, e2] = await obraEntregue();
    await equip("eqInativo", "un1", "10 TR", { ativo: false });
    await equip("eqOutraEmpresa", "un1", "10 TR", { empresaId: "e2" });
    await equip("eqOutroCliente", "un2", "10 TR");
    const abaixo = await sugestaoDaObra("e1", obra);
    expect(abaixo).toMatchObject({ pmocObrigatorio: false, capacidadeBtuh: 24_000, semCapacidade: 0, unidadeIdPmoc: "un1" });
    expect(abaixo).not.toHaveProperty("motivoPmoc");
    // Sem capacidade legível: fora da soma, contado
    await equip("eqKw", "un1", "3 kW");
    await equip("eqVazio", "un1", null);
    expect(await sugestaoDaObra("e1", obra)).toMatchObject({ pmocObrigatorio: false, capacidadeBtuh: 24_000, semCapacidade: 2 });
    // O equipamento do cliente instalado antes da obra leva o local ao limite: 24.000 + 3 TR = 60.000 BTU/h
    await equip("eqAntigo", "un1", "3 TR");
    expect(await sugestaoDaObra("e1", obra)).toMatchObject({
      pmocObrigatorio: true, capacidadeBtuh: 60_000, semCapacidade: 2, unidadeIdPmoc: "un1", semCobertura: [e1, e2],
      motivoPmoc: "Lei 13.589/2018 e Portaria 3.523/1998: sistemas a partir de 60.000 BTU/h precisam de PMOC.",
    });
    // Inativado, sai da soma
    await prisma.equipamento.update({ where: { id: "eqAntigo" }, data: { ativo: false } });
    expect(await sugestaoDaObra("e1", obra)).toMatchObject({ pmocObrigatorio: false, capacidadeBtuh: 24_000 });
  });

  it("o local do PMOC vai para o outro local da sugestão que atinge o limite; abaixo, fica o da obra", async () => {
    const [, e2] = await obraEntregue();
    await prisma.equipamento.update({ where: { id: e2 }, data: { unidadeId: "un1b" } });
    await equip("eqTorreB", "un1b", "4 TR");
    const s = await sugestaoDaObra("e1", obra);
    expect(s).toMatchObject({ unidadeIds: ["un1", "un1b"], unidadeIdPmoc: "un1b", pmocObrigatorio: true, capacidadeBtuh: 60_000, semCapacidade: 0 });
    expect(s!.linkPmoc).toContain("unidadeId=un1b&");
    await prisma.equipamento.update({ where: { id: "eqTorreB" }, data: { capacidade: "3 TR" } });
    expect(await sugestaoDaObra("e1", obra)).toMatchObject({ unidadeIdPmoc: "un1", pmocObrigatorio: false, capacidadeBtuh: 12_000 });
  });
});

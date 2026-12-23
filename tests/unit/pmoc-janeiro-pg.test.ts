/**
 * PMOC pronto pra janeiro (PR A) — as correções de baixo risco, nas rotas reais com o Prisma real num PostgreSQL real
 * (schema descartável via `prisma db push`), com o relógio parado em 12/11/2026, 12:00 de Brasília:
 *  - equipamento que MUDOU DE CLIENTE (levado para a unidade de outro cliente) ou foi INATIVADO deixa de contar no
 *    plano: não gera OS, sai do documento, não passa para a renovação nem para a cópia, e não conta para publicar;
 *  - o RELATÓRIO da OS do PMOC: título "PMOC" só na OS que veio de um plano (as outras são "Relatório de manutenção"),
 *    e o RT e a ART do plano no relatório (a OS gerada pelo cronograma não tem contrato);
 *  - ERRO NO CAMPO: criar e salvar o plano respondem `{ erro, campos }`;
 *  - quem só tem PMOC lê o básico de clientes, unidades e equipamentos para montar o plano.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/pmoc-janeiro-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Acao, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_pmoc_janeiro_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-11-12T15:00:00.000Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const so = (modulos: Record<string, Acao[]>) => como(montarPermissoes(modulos));

const ROTAS = {
  planos: "pmocs", plano: "pmocs/[id]", cronograma: "pmocs/[id]/cronograma", renovacao: "pmocs/[id]/renovacao", copia: "pmocs/[id]/copia",
  clientes: "clientes", unidades: "unidades", equipamentos: "equipamentos",
} as const;
async function chamar(rota: keyof typeof ROTAS, metodo: string, op: { id?: string; corpo?: unknown; query?: string } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${ROTAS[rota]}/route`);
  const req = new NextRequest(`http://localhost/api/x${op.query ? `?${op.query}` : ""}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id: op.id ?? "" }) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}

const RT = { rtNome: "Eng. Paula Reis (fictícia)", rtCrea: "SP-5061234567", artNumero: "ART-0001-FICT" };
const corpoPlano = (extra: Record<string, unknown> = {}) => ({ nome: "PMOC 2027 — Clínica", clienteId: "c1", unidadeId: "u1", dataInicio: "2026-11-12", dataExpiracao: "2027-11-11", ...RT, ...extra });

describe.skipIf(!URL_PG)("PMOC pronto pra janeiro — PR A (PostgreSQL real)", () => {
  let prisma: any;
  const rascunho = async (equipamentoIds: string[]) => (await prisma.pmoc.create({ data: {
    empresaId: "e1", clienteId: "c1", unidadeId: "u1", nome: "PMOC 2027 — Clínica", status: "RASCUNHO", ...RT,
    dataInicio: new Date("2026-11-12T00:00:00Z"), dataExpiracao: new Date("2027-11-11T00:00:00Z"),
    equipamentos: { create: equipamentoIds.map((equipamentoId) => ({ equipamentoId })) },
  }, select: { id: true } })).id as string;
  const comItem = async (id: string) => {
    const r = await chamar("cronograma", "POST", { id, corpo: { tipoOsId: "toMensal", dataInicio: "2026-11-12", intervaloMeses: 1, diaExecucao: 25, fimSemana: "MANTER" } });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
  };
  /** Equipamentos das OS geradas pelo plano */
  const equipamentosDasOs = async (id: string) => [...new Set((await prisma.pmocExecucao.findMany({ where: { pmocId: id }, select: { equipamentoId: true } })).map((x: any) => x.equipamentoId))].sort();
  /** Leva o equipamento para a unidade de OUTRO cliente (a tela de equipamentos permite) */
  const mudarDeCliente = (eqId: string) => prisma.equipamento.update({ where: { id: eqId }, data: { unidadeId: "u2" } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(Object.values(ROTAS).map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Gabriela", email: "g@x.exemplo", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "b@x.exemplo", senha: "x" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Clínica Boa Saúde (fictícia)", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e1", nome: "Escritório Delta (fictício)", cpfCnpj: "45723174000110" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "u1", empresaId: "e1", clienteId: "c1", nome: "Sede Centro" },
      { id: "u1b", empresaId: "e1", clienteId: "c1", nome: "Anexo Norte" },
      { id: "u2", empresaId: "e1", clienteId: "c2", nome: "Delta Matriz" },
    ] });
    await prisma.tipoOs.createMany({ data: [{ id: "toMensal", empresaId: "e1", nome: "Manutenção Preventiva" }] });
    await prisma.tipoEquipamentoCustom.createMany({ data: [{ id: "teSplit", empresaId: "e1", nome: "Split", chaveEnum: "AR_CONDICIONADO_SPLIT" }] });
    const eq = (id: string, unidadeId: string, nome: string) => ({ id, empresaId: "e1", unidadeId, tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4", tipoEquipamentoId: "teSplit", nome });
    await prisma.equipamento.createMany({ data: [
      eq("q1", "u1", "Split recepção"), eq("q2", "u1", "Split consultório"), eq("q3", "u1b", "Split sala de espera"),
    ] });
  }, 180_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    await prisma.relatorioOs.deleteMany({});
    await prisma.pmoc.deleteMany({});
    await prisma.ordemServico.deleteMany({});
    await prisma.equipamento.updateMany({ data: { ativo: true } });
    await prisma.equipamento.update({ where: { id: "q3" }, data: { unidadeId: "u1b" } });
    como();
  });

  /* ───────── equipamento que mudou de cliente ou foi inativado ───────── */
  it("mudou de cliente: o plano publicado NÃO gera OS para ele (os do cliente geram normalmente)", async () => {
    const id = await rascunho(["q1", "q2", "q3"]);
    await mudarDeCliente("q3");
    await comItem(id);
    expect((await chamar("plano", "PUT", { id, corpo: corpoPlano({ status: "PUBLICADO" }) })).status).toBe(200);
    expect(await equipamentosDasOs(id)).toEqual(["q1", "q2"]);
    // Nenhuma OS da Clínica com a unidade do outro cliente
    expect(await prisma.ordemServico.count({ where: { unidadeId: "u2" } })).toBe(0);
  });

  it("mudou de cliente DEPOIS de gerar: 'Reagendar atividades' o tira das OS futuras (as do plano ficam só com os da Clínica)", async () => {
    const id = await rascunho(["q1", "q3"]);
    await comItem(id);
    expect((await chamar("plano", "PUT", { id, corpo: corpoPlano({ status: "PUBLICADO" }) })).status).toBe(200);
    const comQ3 = () => prisma.atividadeEquipamento.count({ where: { equipamentoId: "q3", atividade: { status: "AGENDADA", ordemServico: { pmocExecucoes: { some: { pmocId: id } } } } } });
    expect(await comQ3()).toBeGreaterThan(0);
    await mudarDeCliente("q3");
    const mod = await import("@/app/api/pmocs/[id]/cronograma/reagendar/route");
    const r: Response = await mod.POST(new NextRequest("http://localhost/api/x", { method: "POST" }), { params: Promise.resolve({ id }) });
    expect(r.status).toBe(200);
    expect(await comQ3()).toBe(0);
    expect(await prisma.atividadeEquipamento.count({ where: { equipamentoId: "q1", atividade: { status: "AGENDADA" } } })).toBeGreaterThan(0);
  });

  it("mudou de cliente: sai do documento do plano (como o inativo), e a contagem de equipamentos cobertos cai", async () => {
    const { carregarDocumento } = await import("@/lib/pmoc-documento-server");
    const { montarDocumento } = await import("@/lib/pmoc-documento");
    const id = await rascunho(["q1", "q2", "q3"]);
    const modelo = async () => JSON.stringify(montarDocumento((await carregarDocumento({ id, empresaId: "e1" }, AGORA))!.dados));
    const antes = await modelo();
    await mudarDeCliente("q3");
    await prisma.equipamento.update({ where: { id: "q2" }, data: { ativo: false } });
    const depois = await modelo();
    expect(antes).toContain("Split sala de espera");
    expect(depois).not.toContain("Split sala de espera");
    expect(depois).not.toContain("Delta Matriz");
    expect(depois).not.toContain("Split consultório");
    expect(depois).toContain("Split recepção");
    // A conta do documento: "Equipamentos cobertos" de 3 para 1
    expect(antes).toMatch(/"Equipamentos cobertos","valor":"3"/);
    expect(depois).toMatch(/"Equipamentos cobertos","valor":"1"/);
  });

  it("mudou de cliente: a renovação e a cópia levam só o que o plano cobre (nem o de outro cliente, nem o inativo)", async () => {
    const id = await rascunho(["q1", "q2", "q3"]);
    await mudarDeCliente("q3");
    await prisma.equipamento.update({ where: { id: "q2" }, data: { ativo: false } });
    const ren = await chamar("renovacao", "POST", { id, corpo: { nome: "PMOC 2028 — Clínica", dataInicio: "2027-11-12", dataExpiracao: "2028-11-11" } });
    expect(ren.status, JSON.stringify(ren.json)).toBe(201);
    expect(ren.json).toMatchObject({ equipamentos: 1, equipamentosFora: 2 });
    const doRenovado = await prisma.pmocEquipamento.findMany({ where: { pmocId: ren.json.id }, select: { equipamentoId: true } });
    expect(doRenovado.map((x: any) => x.equipamentoId)).toEqual(["q1"]);
    const cop = await chamar("copia", "POST", { id });
    expect(cop.status).toBe(201);
    const daCopia = await prisma.pmocEquipamento.findMany({ where: { pmocId: cop.json.id }, select: { equipamentoId: true } });
    expect(daCopia.map((x: any) => x.equipamentoId)).toEqual(["q1"]);
  });

  it("publicar: o equipamento de outro cliente ou inativo NÃO conta; sem nenhum coberto, recusa", async () => {
    const id = await rascunho(["q2", "q3"]);
    await mudarDeCliente("q3");
    await prisma.equipamento.update({ where: { id: "q2" }, data: { ativo: false } });
    const r = await chamar("plano", "PUT", { id, corpo: corpoPlano({ status: "PUBLICADO" }) });
    expect(r.status).toBe(422);
    expect(r.json.erro).toBe("Para publicar, falta: pelo menos 1 equipamento coberto.");
    await prisma.equipamento.update({ where: { id: "q2" }, data: { ativo: true } });
    expect((await chamar("plano", "PUT", { id, corpo: corpoPlano({ status: "PUBLICADO" }) })).status).toBe(200);
  });

  /* ───────── erro no campo ───────── */
  it("criar vazio: 400 com cada erro no seu campo (e o `erro` de sempre)", async () => {
    const r = await chamar("planos", "POST", { corpo: { nome: "", clienteId: "", unidadeId: "", dataInicio: "2026-11-12", dataExpiracao: "2027-11-11" } });
    expect(r.status).toBe(400);
    expect(r.json.erro).toBe("Informe o nome do PMOC (mín. 3 caracteres).");
    expect(r.json.campos).toMatchObject({ nome: "Informe o nome do PMOC (mín. 3 caracteres).", clienteId: "Selecione o cliente.", unidadeId: "Selecione o local." });
  });

  it("a unidade de outro cliente: cai no campo unidadeId; publicar sem RT: cada pendência no seu campo", async () => {
    const r = await chamar("planos", "POST", { corpo: corpoPlano({ unidadeId: "u2" }) });
    expect(r.status).toBe(400);
    expect(r.json).toEqual({ erro: "A unidade/local não pertence a este cliente.", campos: { unidadeId: "A unidade/local não pertence a este cliente." } });
    const id = await rascunho(["q1"]);
    const pub = await chamar("plano", "PUT", { id, corpo: corpoPlano({ status: "PUBLICADO", rtNome: "", rtCrea: "", artNumero: "" }) });
    expect(pub.status).toBe(422);
    expect(Object.keys(pub.json.campos)).toEqual(["rtNome", "rtCrea", "artNumero"]);
    expect(pub.json.erro).toMatch(/^Para publicar, falta: nome do Responsável Técnico/);
  });

  /* ───────── relatório da OS ───────── */
  it("relatório: a OS do PMOC sai como PMOC, com o RT e a ART DO PLANO; a OS comum sai como Relatório de manutenção", async () => {
    const { gerarRelatoriosDaOs, carregarRelatorioPorToken } = await import("@/lib/relatorio-server");
    const { relatorioPorToken } = await import("@/lib/relatorio-os/dados");
    const id = await rascunho(["q1"]);
    await comItem(id);
    expect((await chamar("plano", "PUT", { id, corpo: corpoPlano({ status: "PUBLICADO" }) })).status).toBe(200);
    const doPlano = await prisma.ordemServico.findFirst({ where: { pmocExecucoes: { some: { pmocId: id } } }, select: { id: true } });
    const comum = await prisma.ordemServico.create({ data: { empresaId: "e1", clienteId: "c1", unidadeId: "u1", numero: "OS-COMUM", criadoPorId: "uA", descricao: "Corretiva", status: "CONCLUIDA" }, select: { id: true } });
    // relatório único (b): o relatório nasce com trabalho feito (a primeira visita concluída, ou a OS concluída)
    await prisma.ordemServico.update({ where: { id: doPlano.id }, data: { status: "CONCLUIDA" } });
    for (const o of [doPlano, comum]) await gerarRelatoriosDaOs(o.id, "e1");
    const geral = (osId: string) => prisma.relatorioOs.findFirst({ where: { ordemServicoId: osId, escopo: "GERAL" } });
    const rPlano = await geral(doPlano.id), rComum = await geral(comum.id);
    expect([rPlano.tipo, rComum.tipo]).toEqual(["PMOC", "MANUTENCAO"]);
    // O RT e a ART do plano chegam ao documento (a OS do cronograma não tem contrato)
    const carregado = await carregarRelatorioPorToken(rPlano.tokenPublico);
    expect(carregado!.os.contrato).toBeNull();
    expect(carregado!.os.pmoc).toEqual({ nome: "PMOC 2027 — Clínica", ...RT });
    const porEquip = await relatorioPorToken(rPlano.tokenPublico);
    expect(porEquip!.dados.assinaturas.responsavel).toEqual({ nome: RT.rtNome, registro: "CREA SP-5061234567", art: RT.artNumero, origem: "PMOC" });
    expect(porEquip!.dados.pmoc).toEqual({ nome: "PMOC 2027 — Clínica" });
    // A OS comum, sem contrato nem plano: sem RT
    expect((await carregarRelatorioPorToken(rComum.tokenPublico))!.os.pmoc).toBeNull();
  });

  /* ───────── quem só tem PMOC monta o plano ───────── */
  it("quem cria/edita PMOC lê clientes, unidades e equipamentos (o básico); quem só vê PMOC lê os equipamentos do plano, não a lista de clientes", async () => {
    so({ pmoc: ["visualizar", "criar", "editar"] });
    const cli = await chamar("clientes", "GET");
    expect(cli.status).toBe(200);
    expect(Object.keys(cli.json[0]).sort()).toEqual(["celular", "cidade", "cpfCnpj", "id", "nome", "nomeFantasia", "telefone"]); // lote 7: o celular, como o telefone
    expect((await chamar("unidades", "GET", { query: "clienteId=c1" })).status).toBe(200);
    const eqs = await chamar("equipamentos", "GET", { query: "clienteId=c1" });
    expect(eqs.status).toBe(200);
    expect(eqs.json.map((e: any) => e.id).sort()).toEqual(["q1", "q2", "q3"]);
    so({ pmoc: ["visualizar"] });
    expect((await chamar("clientes", "GET")).status).toBe(403);
    expect((await chamar("unidades", "GET", { query: "clienteId=c1" })).status).toBe(403);
    expect((await chamar("equipamentos", "GET", { query: "clienteId=c1" })).status).toBe(200);
    // Sem PMOC nem os módulos de sempre: nada
    so({ financeiro: ["visualizar"] } as any);
    for (const r of ["clientes", "equipamentos"] as const) expect((await chamar(r, "GET")).status).toBe(403);
    // Multiempresa: a lista é só da empresa da sessão
    como(permissoesTotais(), "e2");
    expect((await chamar("clientes", "GET")).json).toEqual([]);
  });
});

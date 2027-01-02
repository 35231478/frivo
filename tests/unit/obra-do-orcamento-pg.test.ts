/**
 * PRJ-09: o orçamento aprovado vira obra, já preenchida. Rota real com o Prisma real num PostgreSQL real
 * (schema descartável via `prisma db push`). Dados fictícios.
 *  - a obra nasce ligada ao orçamento, com a trilha do orçamento de origem;
 *  - recusas: orçamento de outra empresa, não aprovado, proposta de contrato, de outro cliente, que já gerou obra;
 *  - "Ver só os próprios": o orçamento de outro vendedor responde 404;
 *  - sem `orcamentoId`, a obra nasce como antes (sem origem);
 *  - a seção da tela: só com o módulo Projetos ligado, o botão só com Projetos › Criar, a obra criada no lugar do botão.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/obra-do-orcamento-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Acao, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_obra_orcamento_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", id = "uA") => {
  sessao.atual = { user: { id, name: "Gabriela (fictícia)", email: "g@x.exemplo", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const so = (m: Record<string, Acao[]>, id = "uA") => como(montarPermissoes(m), "e1", id);

async function criarObra(corpo: Record<string, unknown>) {
  const mod = await import("@/app/api/projetos/route");
  const req = new NextRequest("http://localhost/api/projetos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const res = await mod.POST(req);
  return { status: res.status, json: await res.json() };
}
const corpo = (extra: Record<string, unknown> = {}) => ({
  titulo: "Climatização da loja (fictícia)", clienteId: "c1", unidadeId: "u1", valorFechado: 18500, orcamentoId: "oAprovado", ...extra,
});

describe.skipIf(!URL_PG)("PRJ-09: Gerar obra do orçamento aprovado (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/api/projetos/route");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Gabriela (fictícia)", email: "g@x.exemplo", senha: "x" },
      { id: "uV", empresaId: "e1", nome: "Vendedor (fictício)", email: "v@x.exemplo", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto (fictício)", email: "b@x.exemplo", senha: "x" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Loja Aurora (fictícia)", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e1", nome: "Escritório Delta (fictício)", cpfCnpj: "45723174000110" },
      { id: "cOutra", empresaId: "e2", nome: "Cliente de outra empresa", cpfCnpj: "00000000000191" },
    ] });
    await prisma.unidade.create({ data: { id: "u1", empresaId: "e1", clienteId: "c1", nome: "Loja Centro" } });
    const orc = (id: string, extra: Record<string, unknown> = {}) => ({
      id, empresaId: "e1", clienteId: "c1", codigo: `ORC-${id}`, nome: "Climatização da loja (fictícia)", criadoPorId: "uA", status: "APROVADO",
      tokenPublico: `tok-${id}`, unidadeId: "u1", totalGeral: 18500, ...extra,
    });
    await prisma.orcamento.createMany({ data: [
      orc("oAprovado", { vendedorId: "uA" }),
      orc("oDuplo"),
      orc("oEnviado", { status: "ENVIADO" }),
      orc("oProposta", { tipo: "PROPOSTA_CONTRATO" }),
      orc("oDoVendedor", { vendedorId: "uV" }),
      { ...orc("oOutra"), empresaId: "e2", clienteId: "cOutra", criadoPorId: "uB", unidadeId: null },
    ] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  it("a obra nasce ligada ao orçamento, com a origem na trilha", async () => {
    como();
    const r = await criarObra(corpo());
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    const p = await prisma.projeto.findUnique({ where: { id: r.json.id }, select: { orcamentoId: true, clienteId: true, unidadeId: true, valorFechado: true, situacao: true } });
    expect(p).toMatchObject({ orcamentoId: "oAprovado", clienteId: "c1", unidadeId: "u1", situacao: "EM_ORCAMENTO" });
    expect(Number(p.valorFechado)).toBe(18500);
    const trilha = await prisma.projetoHistorico.findMany({ where: { projetoId: r.json.id }, select: { acao: true, detalhes: true } });
    expect(trilha).toEqual([{ acao: "CRIOU", detalhes: expect.stringContaining("do orçamento ORC-oAprovado") }]);
  });

  it("a OS nascida na aprovação se liga à obra; a cancelada e a de outra obra ficam como estão", async () => {
    como();
    const orc = (id: string) => ({ id, empresaId: "e1", clienteId: "c1", codigo: `ORC-${id}`, nome: "Com OS (fictícia)", criadoPorId: "uA", status: "APROVADO", tokenPublico: `tok-${id}`, unidadeId: "u1", totalGeral: 900 });
    await prisma.orcamento.createMany({ data: [orc("oComOs"), orc("oOsCancelada")] });
    const os = (numero: string, orcamentoOrigemId: string, status: string) => prisma.ordemServico.create({ data: { empresaId: "e1", numero, clienteId: "c1", criadoPorId: "uA", descricao: "x", status, orcamentoOrigemId } });
    const viva = await os("OS-71", "oComOs", "ABERTA");
    const morta = await os("OS-72", "oOsCancelada", "CANCELADA");
    const r = await criarObra(corpo({ orcamentoId: "oComOs" }));
    expect(r).toMatchObject({ status: 201, json: { os: "OS-71" } });
    expect(await prisma.projetoOs.findMany({ where: { projetoId: r.json.id }, select: { ordemServicoId: true, origem: true, etapaId: true } })).toEqual([{ ordemServicoId: viva.id, origem: "VINCULADA", etapaId: null }]);
    expect(await prisma.osHistorico.count({ where: { ordemServicoId: viva.id, acao: "OS ligada à obra" } })).toBe(1);
    expect(await prisma.projetoHistorico.count({ where: { projetoId: r.json.id, acao: "OS_VINCULADA" } })).toBe(1);
    const s = await criarObra(corpo({ orcamentoId: "oOsCancelada" }));
    expect(s.status).toBe(201);
    expect(s.json.os).toBeUndefined();
    expect(await prisma.projetoOs.count({ where: { ordemServicoId: morta.id } })).toBe(0);
    // A obra inativada e refeita: a OS já está na outra e fica lá (o escritório decide)
    await prisma.projeto.update({ where: { id: r.json.id }, data: { ativo: false } });
    const t = await criarObra(corpo({ orcamentoId: "oComOs" }));
    expect(t.status).toBe(201);
    expect(t.json.os).toBeUndefined();
  });

  it("a OS gerada depois de a obra existir também se liga a ela; a refeita também; a que já está em outra obra fica", async () => {
    como();
    const orc = (id: string) => ({ id, empresaId: "e1", clienteId: "c1", codigo: `ORC-${id}`, nome: "Obra antes da OS (fictícia)", criadoPorId: "uA", status: "APROVADO", tokenPublico: `tok-${id}`, unidadeId: "u1", totalGeral: 900 });
    await prisma.orcamento.createMany({ data: [orc("oObraAntes"), orc("oSemObra"), orc("oObraInativa")] });
    const [{ gerarOsDoOrcamento }, { ligarObraDoOrcamento }, { resolverTecnicos }] = await Promise.all([import("@/lib/orcamentos/gerar-os-server"), import("@/lib/projetos/servidor"), import("@/lib/atividade-tecnicos")]);
    const gerar = async (orcamentoId: string): Promise<any> => {
      // Sem técnico, como a OS da aprovação
      const tecnicos = await resolverTecnicos("e1", { tecnicoIds: [], responsavelId: null, equipeId: null }, null, { exigir: false });
      const r: any = await gerarOsDoOrcamento({ empresaId: "e1", usuarioId: "uA", orcamentoId, execucao: { titulo: "Atendimento", tipoOsId: null, prazoExecucaoDias: null, dataAgendada: null, semHorario: false, duracaoMin: null, tecnicos, veiculoId: null } });
      expect(r.tipo).toBe("criada");
      return r.os;
    };
    const obra = (await criarObra(corpo({ orcamentoId: "oObraAntes" }))).json;
    expect(obra.os).toBeUndefined();
    const os = await gerar("oObraAntes");
    expect(os.obra).toBe(obra.numero);
    expect(await prisma.projetoOs.findMany({ where: { ordemServicoId: os.id }, select: { projetoId: true, origem: true, etapaId: true } })).toEqual([{ projetoId: obra.id, origem: "VINCULADA", etapaId: null }]);
    expect(await prisma.osHistorico.count({ where: { ordemServicoId: os.id, acao: "OS ligada à obra" } })).toBe(1);
    expect(await prisma.projetoHistorico.findMany({ where: { projetoId: obra.id, acao: "OS_VINCULADA" }, select: { usuarioNome: true } })).toEqual([{ usuarioNome: "Gabriela (fictícia)" }]);
    // Cancelada e gerada outra: a nova também entra na obra, e a cancelada fica onde estava
    await prisma.ordemServico.update({ where: { id: os.id }, data: { status: "CANCELADA" } });
    const nova = await gerar("oObraAntes");
    expect(nova.obra).toBe(obra.numero);
    expect(await prisma.projetoOs.count({ where: { projetoId: obra.id } })).toBe(2);
    // Sem obra, ou com a obra inativada, a OS nasce avulsa
    expect((await gerar("oSemObra")).obra).toBeUndefined();
    const inativa = (await criarObra(corpo({ orcamentoId: "oObraInativa" }))).json;
    await prisma.projeto.update({ where: { id: inativa.id }, data: { ativo: false } });
    expect((await gerar("oObraInativa")).obra).toBeUndefined();
    // Nunca tira de outra obra
    const outra = (await criarObra(corpo({ orcamentoId: null }))).json;
    await prisma.projetoOs.update({ where: { ordemServicoId: nova.id }, data: { projetoId: outra.id } });
    expect(await prisma.$transaction((tx: any) => ligarObraDoOrcamento(tx, "e1", nova, "oObraAntes", "uA"))).toBeNull();
    expect((await prisma.projetoOs.findUnique({ where: { ordemServicoId: nova.id } })).projetoId).toBe(outra.id);
  });

  it("o mesmo orçamento não gera outra obra", async () => {
    como();
    const primeira = await criarObra(corpo({ orcamentoId: "oDuplo" }));
    expect(primeira.status).toBe(201);
    const segunda = await criarObra(corpo({ orcamentoId: "oDuplo" }));
    expect(segunda.status).toBe(409);
    expect(segunda.json.erro).toBe(`Este orçamento já gerou a obra ${primeira.json.numero}.`);
    // A obra inativada libera o orçamento para gerar outra
    await prisma.projeto.update({ where: { id: primeira.json.id }, data: { ativo: false } });
    expect((await criarObra(corpo({ orcamentoId: "oDuplo" }))).status).toBe(201);
  });

  it("recusa orçamento não aprovado, proposta de contrato, outro cliente e outra empresa", async () => {
    como();
    expect(await criarObra(corpo({ orcamentoId: "oEnviado" }))).toMatchObject({ status: 409, json: { erro: "Só orçamento aprovado gera obra." } });
    expect(await criarObra(corpo({ orcamentoId: "oProposta" }))).toMatchObject({ status: 409, json: { erro: "Só orçamento aprovado gera obra." } });
    expect(await criarObra(corpo({ orcamentoId: "oDoVendedor", clienteId: "c2", unidadeId: null }))).toMatchObject({ status: 400, json: { erro: "O orçamento é de outro cliente." } });
    expect(await criarObra(corpo({ orcamentoId: "oOutra" }))).toMatchObject({ status: 404, json: { erro: "Orçamento não encontrado. Atualize a página." } });
    expect(await prisma.projeto.count({ where: { orcamentoId: { in: ["oEnviado", "oProposta", "oOutra"] } } })).toBe(0);
  });

  it("Ver só os próprios: o orçamento de outro vendedor responde 404", async () => {
    so({ projetos: ["visualizar", "criar"], orcamentos: ["visualizar", "verSoProprios"] });
    expect((await criarObra(corpo({ orcamentoId: "oDoVendedor" }))).status).toBe(404);
    expect(await prisma.projeto.count({ where: { orcamentoId: "oDoVendedor" } })).toBe(0);
  });

  it("sem orcamentoId a obra nasce como antes, sem origem", async () => {
    como();
    const r = await criarObra(corpo({ orcamentoId: undefined }));
    expect(r.status).toBe(201);
    expect((await prisma.projeto.findUnique({ where: { id: r.json.id }, select: { orcamentoId: true } })).orcamentoId).toBeNull();
  });

  it("a seção da tela: módulo Projetos, permissão Criar e a obra no lugar do botão", async () => {
    const { obraDoOrcamentoNaTela } = await import("@/lib/projetos/obra-do-orcamento-server");
    const { esquecerModulos } = await import("@/lib/modulos/servidor");
    const tudo = { permissoes: permissoesTotais(), role: "OPERADOR" };
    const semCriar = { permissoes: montarPermissoes({ projetos: ["visualizar"] }), role: "OPERADOR" };
    const aprovado = { id: "oDoVendedor", tipo: "COMUM", status: "APROVADO" };

    const comBotao = await obraDoOrcamentoNaTela("e1", aprovado, tudo);
    expect(comBotao).toMatchObject({ mostrar: true, obra: null, podeCriar: true });
    expect(comBotao.usuarios.map((u) => u.id)).toEqual(expect.arrayContaining(["uA", "uV"]));
    expect(await obraDoOrcamentoNaTela("e1", aprovado, semCriar)).toMatchObject({ mostrar: false, podeCriar: false });
    expect((await obraDoOrcamentoNaTela("e1", { ...aprovado, status: "ENVIADO" }, tudo)).mostrar).toBe(false);
    expect((await obraDoOrcamentoNaTela("e1", { ...aprovado, tipo: "PROPOSTA_CONTRATO" }, tudo)).mostrar).toBe(false);

    const comObra = await obraDoOrcamentoNaTela("e1", { id: "oAprovado", tipo: "COMUM", status: "APROVADO" }, semCriar);
    expect(comObra).toMatchObject({ mostrar: true, podeCriar: false, usuarios: [] });
    expect(comObra.obra?.numero).toMatch(/^OBR-/);

    // Empresa que não usa obras: o módulo desligado tira a seção
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "projetos", ativo: false } });
    esquecerModulos("e1");
    expect(await obraDoOrcamentoNaTela("e1", aprovado, tudo)).toMatchObject({ mostrar: false });
    await prisma.empresaModulo.deleteMany({ where: { empresaId: "e1", modulo: "projetos" } });
    esquecerModulos("e1");
  });
});

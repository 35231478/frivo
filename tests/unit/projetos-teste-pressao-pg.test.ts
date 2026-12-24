/** D-62 — o teste de pressão e vácuo na OS da obra e no termo de entrega: rotas, Prisma e PostgreSQL reais. Dados fictícios. */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { textoDoPdf, pdfDeTeste, PNG, dataUrl } from "./pmoc-pdf-util";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_projetos_teste_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Gabriela (fictícia)", email: "g@x.exemplo", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
type Resposta = { status: number; tipo: string; json: any; bytes: Uint8Array | null };
async function responder(res: Response): Promise<Resposta> {
  const tipo = res.headers.get("content-type") ?? "";
  return { status: res.status, tipo, json: tipo.includes("json") ? await res.json().catch(() => null) : null, bytes: tipo.includes("json") ? null : new Uint8Array(await res.arrayBuffer()) };
}
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, cabecalhos: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json", ...cabecalhos }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  return responder(await mod[metodo](req, { params: Promise.resolve(params) }));
}
async function chamarForm(rota: string, params: Record<string, string>, campos: Record<string, string | Blob>) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) f.set(k, v as never);
  return responder(await mod.POST(new NextRequest("http://localhost/api/x", { method: "POST", body: f }), { params: Promise.resolve(params) }));
}
const br = (dia: string, hora = "12:00") => new Date(`${dia}T${hora}:00-03:00`);
const ENTREGA = "projetos/[id]/entrega", LOTE = "projetos/[id]/entrega/equipamentos", STARTUP = "projetos/[id]/entrega/startup";
const PENDENCIAS = "projetos/[id]/entrega/pendencias", PENDENCIA = "projetos/[id]/entrega/pendencias/[pendenciaId]", ENTREGAR = "projetos/[id]/entrega/entregar";
const TERMO = "projetos/[id]/entrega/termo", ENVIAR = "projetos/[id]/entrega/termo/enviar", ANEXAR = "projetos/[id]/entrega/termo/anexar", PDF = "projetos/[id]/entrega/termo/pdf";
const ASSINAR = "publico/obras/termos/[token]/assinar", SITUACAO = "projetos/[id]/situacao";
const ASSINATURA = dataUrl(PNG, "image/png");
const linha = (extra: Record<string, unknown> = {}) => ({ tipoEquipamentoId: "t1", marca: "Marca Polar (fictícia)", modelo: "HW-12", capacidade: "12.000 BTU/h", numeroSerie: "", patrimonio: "", setor: "Bloco B", localizacao: "Sala 1", ...extra });

describe.skipIf(!URL_PG)("Projetos O-5, PR C — a entrega da obra (PostgreSQL real)", () => {
  let prisma: any;
  let obra: string, osCampo: string, atvCampo: string;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["projetos", ENTREGA, LOTE, STARTUP, PENDENCIAS, PENDENCIA, ENTREGAR, TERMO, ENVIAR, ANEXAR, PDF, ASSINAR, SITUACAO].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" },
    ] });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Gabriela (fictícia)", email: "g@x.exemplo", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto (fictício)", email: "b@x.exemplo", senha: "x" }] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Condomínio Aurora (fictício)", cpfCnpj: "11222333000181", celular: "62999990000", email: "sindico@aurora.exemplo" },
      { id: "c2", empresaId: "e1", nome: "Outro cliente (fictício)", cpfCnpj: "22333444000181" },
      { id: "c3", empresaId: "e2", nome: "Cliente da outra (fictício)", cpfCnpj: "33444555000181" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Torre A" }, { id: "un2", empresaId: "e1", clienteId: "c2", nome: "Galpão" }, { id: "un3", empresaId: "e2", clienteId: "c3", nome: "Sede" },
    ] });
    await prisma.tipoEquipamentoCustom.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "Split (fictício)", chaveEnum: "AR_CONDICIONADO_SPLIT" }, { id: "tInativo", empresaId: "e1", nome: "Antigo", ativo: false },
      { id: "t3", empresaId: "e2", nome: "Split da outra" },
    ] });
    await prisma.tipoOs.createMany({ data: [{ id: "to1", empresaId: "e1", nome: "Start-up (fictício)" }, { id: "to3", empresaId: "e2", nome: "Outro tipo" }] });
    await prisma.tecnico.create({ data: { id: "rita", empresaId: "e1", nome: "Rita Campos (fictícia)", cpf: "00000000191", telefone: "62999990001", competencias: { connect: [{ id: "to1" }] } } });
  }, 180_000);
  afterAll(async () => { vi.useRealTimers(); await prisma?.$disconnect(); execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });
  afterEach(() => { vi.useRealTimers(); });

  beforeEach(async () => {
    await prisma.qrcode.deleteMany({});
    await prisma.projeto.deleteMany({});
    await prisma.ordemServico.deleteMany({});
    await prisma.equipamento.deleteMany({});
    await prisma.numeracao.deleteMany({});
    await prisma.empresaModulo.deleteMany({});
    (await import("@/lib/modulos/servidor")).esquecerModulos();
    como();
    obra = (await chamar("projetos", "POST", {}, { titulo: "Climatização da Torre A (fictícia)", clienteId: "c1", unidadeId: "un1", dataInicio: "2027-01-04", dataFim: "2027-03-31" })).json.id;
    await prisma.projeto.update({ where: { id: obra }, data: { situacao: "EM_EXECUCAO" } });
    // O equipamento cadastrado em campo numa OS da obra
    await prisma.equipamento.create({ data: { id: "eqCampo", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "t1", marca: "Marca Polar (fictícia)", modelo: "HW-18", numeroSerie: "SN-CAMPO-1", localizacao: "Recepção" } });
    osCampo = (await prisma.ordemServico.create({ data: { empresaId: "e1", numero: "OS-501", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Instalação (fictícia)", status: "EM_ANDAMENTO" } })).id;
    await prisma.projetoOs.create({ data: { empresaId: "e1", projetoId: obra, ordemServicoId: osCampo, origem: "VINCULADA" } });
    atvCampo = (await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: osCampo, titulo: "Instalação", status: "EM_ANDAMENTO", dataAgendada: br("2027-02-10") } })).id;
    await prisma.atividadeEquipamento.create({ data: { atividadeId: atvCampo, equipamentoId: "eqCampo" } });
  });

  const equipamentosDoCliente = () => prisma.equipamento.findMany({ where: { unidade: { clienteId: "c1" } }, orderBy: { criadoEm: "asc" }, select: { id: true, projetoId: true, unidadeId: true, tipo: true, tipoEquipamentoId: true, marca: true, modelo: true, numeroSerie: true, garantiaInicio: true, garantiaAte: true } });
  const trilha = async (acao: string) => (await prisma.projetoHistorico.findMany({ where: { projetoId: obra, acao }, orderBy: { criadoEm: "asc" }, select: { detalhes: true, usuarioNome: true } })).map((h: any) => h.detalhes);

  const TESTE = "projetos/[id]/os/[vinculoId]/teste";
  const vinculo = async () => (await prisma.projetoOs.findFirst({ where: { projetoId: obra }, select: { id: true } })).id;
  const naObra = () => prisma.equipamento.update({ where: { id: "eqCampo" }, data: { projetoId: obra, patrimonio: "UC-01" } });
  const novoEquipamento = (id: string, extra: Record<string, unknown> = {}) => prisma.equipamento.create({ data: { id, empresaId: "e1", unidadeId: "un1", projetoId: obra, tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "t1", marca: "Polar", modelo: id, ...extra } });
  const execucao = async () => (await import("@/lib/execucao/dados")).carregarExecucao("e1", osCampo, atvCampo);
  const responder = async (equipamentoId: string, pergunta: RegExp, resposta: string) => {
    const [{ carregarContexto }, { responderFormulario }] = await Promise.all([import("@/lib/execucao/contexto"), import("@/lib/execucao/acoes")]);
    const f = (await execucao())!.equipamentos.find((e) => e.equipamento.id === equipamentoId)!.formulario!;
    const ctx = await carregarContexto({ empresaId: "e1", usuarioId: "uA", escopo: { restrito: false } } as never, atvCampo, { osId: osCampo, equipamentoId, canal: "escritorio" });
    return responderFormulario(ctx as never, { formularioId: f.id, campoId: f.campos.find((c) => pergunta.test(c.label))!.id, resposta });
  };

  it("a OS recebe os equipamentos com o formulário do teste, sem a rotina da preventiva; as medidas saem no termo; não conta como start-up", async () => {
    await prisma.formularioTemplate.deleteMany({});
    await prisma.checklistTipoItem.create({ data: { empresaId: "e1", tipoEquipamentoId: "t1", texto: "Limpeza do filtro", ordem: 1 } });
    await prisma.atividadeOs.update({ where: { id: atvCampo }, data: { tipoOsId: "to1", status: "AGENDADA" } });
    await naObra(); await novoEquipamento("eq2"); await novoEquipamento("eqSemTipo", { tipoEquipamentoId: null });
    const v = await vinculo(), url = { id: obra, vinculoId: v };
    expect((await execucao())!.equipamentos[0].itens.map((i) => i.texto)).toContain("Limpeza do filtro");

    const g = await chamar(TESTE, "GET", url);
    expect(g.status).toBe(200);
    expect(g.json.equipamentos.map((e: any) => [e.id, e.naOs, e.tipoId])).toEqual([["eqCampo", true, "t1"], ["eq2", false, "t1"], ["eqSemTipo", false, null]]);
    expect(g.json.formularios.tipos).toEqual([{ id: "t1", nome: "Split (fictício)", sugestao: "b:split/teste" }]);

    const formularios = { t1: "b:split/teste" };
    expect((await chamar(TESTE, "POST", url, { equipamentoIds: ["eqCampo", "eq2", "eqSemTipo"], formularios })).json).toEqual({ numero: "OS-501", incluidos: 2 });
    // de novo: não duplica o equipamento nem a cópia do formulário
    expect((await chamar(TESTE, "POST", url, { equipamentoIds: ["eqCampo", "eq2"], formularios })).json).toEqual({ numero: "OS-501", incluidos: 0 });
    expect(await prisma.atividadeEquipamento.count({ where: { atividadeId: atvCampo } })).toBe(3);
    expect(await prisma.formularioTemplate.count({ where: { empresaId: "e1" } })).toBe(1);
    expect((await chamar(TESTE, "GET", url)).json.formularios.tipos[0].sugestao).toMatch(/^f:/);

    const ex = (await execucao())!;
    expect(ex.equipamentos.map((e) => [e.equipamento.id, e.formulario?.nome ?? null, e.itens.length]).sort()).toEqual([["eq2", "Split hi-wall: Teste de pressão e vácuo", 0], ["eqCampo", "Split hi-wall: Teste de pressão e vácuo", 0], ["eqSemTipo", null, 0]]);

    expect((await responder("eqCampo", /^Pressão do teste/, "550")).status).toBe(200);
    expect((await responder("eqCampo", /^Vácuo com a bomba ligada/, "320")).status).toBe(200);
    const { osDaObra } = await import("@/lib/projetos/os-server");
    expect((await osDaObra("e1", obra)).map((o) => [o.numero, o.teste])).toEqual([["OS-501", 3]]);
    const { carregarTermo, carregarEntrega } = await import("@/lib/projetos/entrega-server");
    const termo = (await carregarTermo({ empresaId: "e1", projetoId: obra }))!;
    expect(termo.testes).toEqual([{ nome: expect.any(String), tag: "UC-01", dia: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), medidas: { PRESSAO: "550 psi", VACUO: "320 µmHg" } }]);
    expect((await carregarEntrega("e1", obra)).equipamentos.map((e: any) => e.startup.estado)).toEqual(["SEM", "SEM", "SEM"]);
    const texto = await textoDoPdf((await (await import("@/lib/projetos/termo-pdf")).gerarPdfTermo(termo)).bytes);
    expect(texto).toMatch(/Teste de pressão e vácuo/i);
    expect(texto).toContain("550 psi");
    expect(texto).toContain("320 µmHg");
    expect(await trilha("TESTE_PRESSAO")).toHaveLength(2);
  });

  it("sem teste respondido, o termo segue como antes", async () => {
    await naObra();
    const termo = (await (await import("@/lib/projetos/entrega-server")).carregarTermo({ empresaId: "e1", projetoId: obra }))!;
    expect(termo.testes).toEqual([]);
    expect(await textoDoPdf((await (await import("@/lib/projetos/termo-pdf")).gerarPdfTermo(termo)).bytes)).not.toMatch(/vácuo/i);
  });

  it("recusas: sem permissão, outra empresa, equipamento de fora, formulário de fora, OS concluída", async () => {
    await naObra();
    const v = await vinculo(), url = { id: obra, vinculoId: v }, corpo = { equipamentoIds: ["eqCampo"], formularios: { t1: "b:split/teste" } };
    como(montarPermissoes({ projetos: ["visualizar"], ordens: ["visualizar", "editar"] } as never));
    expect((await chamar(TESTE, "POST", url, corpo)).status).toBe(403);
    como(permissoesTotais(), "e2");
    expect((await chamar(TESTE, "GET", url)).status).toBe(404);
    expect((await chamar(TESTE, "POST", url, corpo)).status).toBe(404);
    como();
    expect((await chamar(TESTE, "POST", url, { ...corpo, equipamentoIds: [] })).status).toBe(400);
    expect((await chamar(TESTE, "POST", url, { ...corpo, equipamentoIds: ["nada"] })).status).toBe(404);
    for (const valor of ["f:nada", "b:split/instalacao", "b:nada/teste"]) expect((await chamar(TESTE, "POST", url, { ...corpo, formularios: { t1: valor } })).status, valor).toBe(409);
    expect(await prisma.atividadeFormulario.count()).toBe(0);
    await prisma.atividadeOs.update({ where: { id: atvCampo }, data: { status: "CONCLUIDA" } });
    expect((await chamar(TESTE, "POST", url, corpo)).status).toBe(409);
  });
});

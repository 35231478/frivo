/** D-63: a OS de start-up com o formulário Instalação com start-up: rotas, Prisma e PostgreSQL reais. Dados fictícios. */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { textoDoPdf, pdfDeTeste, PNG, dataUrl } from "./pmoc-pdf-util";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_projetos_startup_${process.pid}`;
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

  const pedir = (extra: Record<string, unknown> = {}) => chamar(STARTUP, "POST", { id: obra }, { tipoOsId: "to1", tecnicoId: "rita", dataAgendada: "2027-03-10", equipamentoIds: ["eqCampo"], formularios: { t1: "b:split/instalacao" }, ...extra });
  const execucaoDe = async (osId: string) => {
    const a = await prisma.atividadeOs.findFirst({ where: { ordemServicoId: osId }, select: { id: true } });
    return (await (await import("@/lib/execucao/dados")).carregarExecucao("e1", osId, a.id))!;
  };
  beforeEach(async () => {
    await prisma.formularioTemplate.deleteMany({});
    await prisma.checklistTipoItem.deleteMany({});
    await prisma.checklistTipoItem.create({ data: { empresaId: "e1", tipoEquipamentoId: "t1", texto: "Limpeza do filtro", ordem: 1 } });
    await prisma.equipamento.update({ where: { id: "eqCampo" }, data: { projetoId: obra } });
  });

  it("a OS abre com o formulário de instalação com start-up, sem a rotina da preventiva; a segunda OS usa a mesma cópia", async () => {
    const g = await chamar(STARTUP, "GET", { id: obra });
    expect(g.status).toBe(200);
    expect(g.json).toMatchObject({ tipos: [{ id: "t1", nome: "Split (fictício)", sugestao: "b:split/instalacao" }], tipoDe: { eqCampo: "t1" } });
    const r = await pedir();
    expect(r.status).toBe(201);
    const e = (await execucaoDe(r.json.id)).equipamentos[0];
    expect(e.formulario?.nome).toBe("Split hi-wall: Instalação com start-up");
    expect(e.formulario?.campos.map((c) => c.label)).toEqual(expect.arrayContaining(["Pressão do teste de estanqueidade", "Vácuo com a bomba ligada"]));
    expect(e.itens).toEqual([]);
    expect((await pedir()).status).toBe(201);
    expect(await prisma.formularioTemplate.count({ where: { empresaId: "e1" } })).toBe(1);
    expect((await chamar(STARTUP, "GET", { id: obra })).json.tipos[0].sugestao).toMatch(/^f:/);
  });

  it("o formulário da empresa pode ser escolhido; o de outra empresa, o arquivado e o de outro serviço não, e nenhuma OS nasce", async () => {
    const novo = (dados: Record<string, unknown>) => prisma.formularioTemplate.create({ data: { empresaId: "e1", nome: "Partida da casa", ...dados } });
    const meu = await novo({}), deFora = await novo({ empresaId: "e2" }), arquivado = await novo({ arquivadoEm: new Date() });
    const antes = await prisma.ordemServico.count();
    for (const valor of [`f:${deFora.id}`, `f:${arquivado.id}`, "b:split/teste", "b:split/preventiva-mensal"]) expect((await pedir({ formularios: { t1: valor } })).status, valor).toBe(409);
    expect(await prisma.ordemServico.count()).toBe(antes);
    const r = await pedir({ formularios: { t1: `f:${meu.id}` } });
    expect((await execucaoDe(r.json.id)).equipamentos[0].formulario?.nome).toBe("Partida da casa");
  });

  it("sem escolha, a OS segue a configuração do tipo de OS, como antes", async () => {
    const r = await pedir({ formularios: undefined });
    const e = (await execucaoDe(r.json.id)).equipamentos[0];
    expect(e.formulario).toBeNull();
    expect(e.itens.map((i) => i.texto)).toEqual(["Limpeza do filtro"]);
  });

  it("a lista de formulários pede Projetos › Editar e OS › Criar, e só da própria empresa", async () => {
    como(montarPermissoes({ projetos: ["visualizar", "editar"], ordens: ["visualizar"] } as never));
    expect((await chamar(STARTUP, "GET", { id: obra })).status).toBe(403);
    como(permissoesTotais(), "e2");
    expect((await chamar(STARTUP, "GET", { id: obra })).status).toBe(404);
  });
});

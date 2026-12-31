/**
 * PORTAL – RODADA 2 (B+C) — as rotas reais com o Prisma real num PostgreSQL real (schema descartável, dados fictícios):
 *  - a lista padrão de tipos nasce UMA vez para quem não tem nenhum; quem já tem (3 cadastrados) não recebe nada sozinho;
 *    "Completar com a lista padrão" cria só o que falta, depois dos existentes, sem mexer neles (e pede Configurações);
 *  - os motivos padrão nascem uma vez; o cadastro do tipo recusa tipo de OS de outra empresa;
 *  - o chamado do portal grava o tipo, a urgência e o motivo do cliente; tipo/motivo de outra empresa ou de outro nível
 *    são ignorados sem travar; a lista de Solicitações mostra "Urgente: motivo";
 *  - o prazo do contrato aparece só no local de contrato único;
 *  - o aceite que muda a prioridade registra "Urgência reclassificada" com quem mudou; manter não registra.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/portal-rodada2-bc-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { TIPOS_PROBLEMA_PADRAO, MOTIVOS_URGENCIA_PADRAO } from "@/lib/portal/chamado-urgencia";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_r2bc_pg_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const portal = vi.hoisted(() => ({ sessao: null as any }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => portal.sessao) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<object>()), after: (fn: () => void) => { void fn; } }));
vi.mock("@/lib/push/eventos", async (orig) => ({ ...(await orig<object>()), agendarPush: () => {} }));
vi.setConfig({ testTimeout: 90_000 });

const logar = (empresaId = "e1", id = "u1", permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id, name: "Ana", email: `${id}@ficticio.test`, empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
async function chamar(carregar: () => Promise<any>, metodo: string, params: Record<string, string> | null, corpo?: unknown, url = "http://localhost/api/x") {
  const mod = await carregar();
  const req = new NextRequest(url, { method: metodo, headers: { "Content-Type": "application/json", "x-forwarded-for": `10.9.0.${Math.floor(Math.random() * 250)}` }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = params ? await mod[metodo](req, { params: Promise.resolve(params) }) : await mod[metodo](req);
  return { status: res.status, json: await res.json().catch(() => null) };
}
const cadastro = (entidade: string, metodo = "GET", corpo?: unknown) =>
  chamar(() => import("@/app/api/cadastros/[entidade]/route"), metodo, { entidade }, corpo, `http://localhost/api/cadastros/${entidade}`);
const abrirChamado = (corpo: Record<string, unknown>) => chamar(() => import("@/app/api/portal/chamados/route"), "POST", null, { descricao: "Split da recepção pingando água", ...corpo });
/** Cada aceite na sua hora: o colaborador não fica com duas visitas no mesmo horário */
let aceites = 0;
const aceitar = (id: string, corpo: Record<string, unknown>) => chamar(() => import("@/app/api/solicitacoes/[id]/aceitar/route"), "POST", { id }, {
  dataHora: `2027-05-10T${String(8 + aceites++).padStart(2, "0")}:00`, descricao: "Atender o chamado do cliente", tecnicoIds: ["t1"], responsavelId: "t1", ...corpo,
});

describe.skipIf(!URL_PG)("Portal rodada 2 — tipo do problema e urgência (PostgreSQL real)", () => {
  let prisma: any;
  const osDe = async (r: { status: number; json: any }) => {
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return prisma.ordemServico.findFirst({ where: r.json.id ? { id: r.json.id } : { chamadoNumero: r.json.chamadoNumero } });
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictícia", cnpj: "12.345.678/0001-90", email: "e1@ficticio.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "e2@ficticio.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "u1@ficticio.test", senha: "x", role: "ADMIN" },
      { id: "u2", empresaId: "e2", nome: "Beto", email: "u2@ficticio.test", senha: "x", role: "ADMIN" },
    ] });
    await prisma.tipoOs.createMany({ data: [
      { id: "to-corr", empresaId: "e1", nome: "Manutenção Corretiva" }, { id: "to-hig", empresaId: "e1", nome: "Higienização" },
      { id: "to-e2", empresaId: "e2", nome: "Corretiva" },
    ] });
    // e2 já tem a sua lista (3 tipos, como a empresa real de hoje): nada nasce sozinho
    await prisma.tipoProblema.createMany({ data: [
      { id: "tpB1", empresaId: "e2", nome: "Não gela" }, { id: "tpB2", empresaId: "e2", nome: "Não liga" }, { id: "tpB3", empresaId: "e2", nome: "Outro", ativo: false, ordem: 7 },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Secretaria Fictícia", cpfCnpj: "11222333000181", portalAtivo: true } });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" }, { id: "un2", empresaId: "e1", clienteId: "c1", nome: "Anexo" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Caio", cpf: "52998224725", telefone: "11999990000" } });
    await prisma.contatoCliente.create({ data: { id: "k1", empresaId: "e1", clienteId: "c1", nome: "Rita", email: "rita@ficticio.test", principal: true } });
    // Contratos: CT-SEDE só da Sede, com prazo para Alta; CT-GERAL cobre o cliente todo. Na Sede valem os dois (o portal não promete);
    // no Anexo só o geral (o portal mostra o prazo do geral)
    await prisma.contrato.createMany({ data: [
      { id: "ctS", empresaId: "e1", clienteId: "c1", numero: "CT-SEDE", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-01-01"), dataFim: new Date("2030-12-31") },
      { id: "ctG", empresaId: "e1", clienteId: "c1", numero: "CT-GERAL", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-01-01") },
    ] });
    await prisma.contratoUnidade.create({ data: { contratoId: "ctS", unidadeId: "un1" } });
    await prisma.contratoPrazoAtendimento.createMany({ data: [
      { empresaId: "e1", contratoId: "ctS", prioridade: "ALTA", comparecerHoras: 4 },
      { empresaId: "e1", contratoId: "ctG", prioridade: "ALTA", comparecerHoras: 6 },
      { empresaId: "e1", contratoId: "ctG", prioridade: "CRITICO", comparecerHoras: 2 },
    ] });
    portal.sessao = { user: { id: "k1", name: "Rita", clienteId: "c1", clienteNome: "Secretaria", empresaId: "e1", permissoes: { verOS: true, abrirChamados: true } } };
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("a lista padrão nasce uma vez para quem não tem nenhum tipo, com a sugestão de tipo de OS achada pelo nome", async () => {
    const { tiposProblemaDaEmpresa } = await import("@/lib/portal/chamado-urgencia-server");
    const lista = await tiposProblemaDaEmpresa("e1");
    expect(lista.map((t) => t.nome)).toEqual(TIPOS_PROBLEMA_PADRAO.map((t) => t.nome));
    await tiposProblemaDaEmpresa("e1");
    expect(await prisma.tipoProblema.count({ where: { empresaId: "e1" } })).toBe(13);
    const vaz = await prisma.tipoProblema.findFirst({ where: { empresaId: "e1", nome: "Vazando água / pingando" } });
    expect([vaz.tipoOsId, vaz.urgenciaSugerida]).toEqual(["to-corr", "URGENTE"]);
    expect((await prisma.tipoProblema.findFirst({ where: { empresaId: "e1", nome: "Solicitar limpeza / higienização" } })).tipoOsId).toBe("to-hig");
  });

  it("quem já tem tipos não recebe nada sozinho; 'Completar' cria só os que faltam, depois dos existentes, e pede Configurações", async () => {
    const { tiposProblemaDaEmpresa } = await import("@/lib/portal/chamado-urgencia-server");
    expect((await tiposProblemaDaEmpresa("e2")).map((t) => t.id)).toEqual(["tpB1", "tpB2"]);
    logar("e2", "u2");
    expect((await cadastro("tipos-problema")).status).toBe(200);
    expect(await prisma.tipoProblema.count({ where: { empresaId: "e2" } })).toBe(3);

    const semConfig = permissoesTotais(); (semConfig as any).configuracoes.gerenciar = false;
    logar("e2", "u2", semConfig);
    expect((await chamar(() => import("@/app/api/tipos-problema/padrao/route"), "POST", null, {})).status).toBe(403);

    logar("e2", "u2");
    const r = await chamar(() => import("@/app/api/tipos-problema/padrao/route"), "POST", null, {});
    expect(r).toMatchObject({ status: 200, json: { criados: 12 } }); // só "Não liga" bate pelo nome ("Não gela" e "Outro" são outros nomes)
    const e2 = await prisma.tipoProblema.findMany({ where: { empresaId: "e2" }, orderBy: [{ ordem: "asc" }, { nome: "asc" }] });
    expect(e2.filter((t: any) => t.id.startsWith("tpB")).map((t: any) => [t.id, t.nome, t.ordem, t.ativo, t.urgenciaSugerida])).toEqual([
      ["tpB1", "Não gela", 0, true, null], ["tpB2", "Não liga", 0, true, null], ["tpB3", "Outro", 7, false, null],
    ]);
    expect(Math.min(...e2.filter((t: any) => !t.id.startsWith("tpB")).map((t: any) => t.ordem))).toBe(8);
    expect(e2.find((t: any) => t.nome === "Não gela / gela pouco").tipoOsId).toBe("to-e2");
    // de novo: nada a criar
    expect((await chamar(() => import("@/app/api/tipos-problema/padrao/route"), "POST", null, {})).json).toEqual({ criados: 0 });
  });

  it("excluir todos os tipos ou motivos deixa a lista vazia, na tela e no portal; a lista padrão só volta pelo botão", async () => {
    const { tiposProblemaDaEmpresa, motivosUrgenciaDaEmpresa } = await import("@/lib/portal/chamado-urgencia-server");
    await prisma.empresa.create({ data: { id: "e3", nome: "Terceira Fictícia", cnpj: "11.444.777/0001-61", email: "e3@ficticio.test" } });
    await prisma.usuario.create({ data: { id: "u3", empresaId: "e3", nome: "Caio", email: "u3@ficticio.test", senha: "x", role: "ADMIN" } });
    logar("e3", "u3");
    for (const [entidade, ler, padrao] of [
      ["tipos-problema", tiposProblemaDaEmpresa, TIPOS_PROBLEMA_PADRAO.length], ["motivos-urgencia", motivosUrgenciaDaEmpresa, MOTIVOS_URGENCIA_PADRAO.length],
    ] as const) {
      const itens = await ler("e3");
      expect(itens).toHaveLength(padrao);
      for (const { id } of itens) {
        const r = await chamar(() => import("@/app/api/cadastros/[entidade]/[id]/excluir/route"), "POST", { entidade, id });
        expect(r.status, JSON.stringify(r.json)).toBe(200);
      }
      expect((await cadastro(entidade)).status).toBe(200);
      expect(await ler("e3")).toEqual([]);
    }
    expect(await prisma.tipoProblema.count({ where: { empresaId: "e3" } })).toBe(0);
    expect(await prisma.motivoUrgencia.count({ where: { empresaId: "e3" } })).toBe(0);
    expect((await chamar(() => import("@/app/api/tipos-problema/padrao/route"), "POST", null, {})).json).toEqual({ criados: TIPOS_PROBLEMA_PADRAO.length });
  });

  it("o cadastro do tipo recusa tipo de OS de outra empresa; os motivos padrão nascem uma vez", async () => {
    logar("e1");
    const ruim = await cadastro("tipos-problema", "POST", { nome: "Ruído no dreno", tipoOsId: "to-e2", urgenciaSugerida: "NORMAL", ordem: 20 });
    expect(ruim.status).toBeGreaterThanOrEqual(400);
    const bom = await cadastro("tipos-problema", "POST", { nome: "Ruído no dreno", tipoOsId: "to-corr", urgenciaSugerida: "NORMAL", ordem: 20 });
    expect(bom.status, JSON.stringify(bom.json)).toBe(201);
    expect(bom.json.tipoOs?.nome).toBe("Manutenção Corretiva");

    expect((await cadastro("motivos-urgencia")).status).toBe(200);
    expect((await cadastro("motivos-urgencia")).status).toBe(200);
    expect(await prisma.motivoUrgencia.count({ where: { empresaId: "e1" } })).toBe(MOTIVOS_URGENCIA_PADRAO.length);
  });

  it("o chamado grava tipo, urgência e motivo do cliente; o escritório vê 'Urgente: motivo'", async () => {
    const tipo = await prisma.tipoProblema.findFirst({ where: { empresaId: "e1", nome: "Vazando água / pingando" } });
    const motivo = await prisma.motivoUrgencia.findFirst({ where: { empresaId: "e1", nome: "Equipamento parado" } });
    const os = await osDe(await abrirChamado({ unidadeId: "un1", tipoProblemaId: tipo.id, urgencia: "URGENTE", motivoUrgenciaId: motivo.id }));
    expect([os.tipoProblemaId, os.urgenciaCliente, os.motivoUrgenciaCliente, os.prioridade]).toEqual([tipo.id, "URGENTE", "Equipamento parado", "ALTA"]);
    expect(os.descricao).toContain("[Vazando água / pingando]");

    logar("e1");
    const { GET } = await import("@/app/api/solicitacoes/route");
    const lista = await (await GET()).json();
    expect(lista.find((s: any) => s.id === os.id).urgenciaCliente).toBe("Urgente: Equipamento parado");
  });

  it("tipo de outra empresa, motivo de outro nível ou motivo em Normal: ignorados, o chamado entra do mesmo jeito", async () => {
    const critico = await prisma.motivoUrgencia.findFirst({ where: { empresaId: "e1", nivel: "CRITICO" } });
    const a = await osDe(await abrirChamado({ tipoProblemaId: "tpB1", urgencia: "URGENTE", motivoUrgenciaId: critico.id }));
    expect([a.tipoProblemaId, a.urgenciaCliente, a.motivoUrgenciaCliente]).toEqual([null, "URGENTE", null]);
    const b = await osDe(await abrirChamado({ urgencia: "NORMAL", motivoUrgenciaId: critico.id }));
    expect([b.urgenciaCliente, b.motivoUrgenciaCliente, b.prioridade]).toEqual(["NORMAL", null, "NORMAL"]);
  });

  it("o prazo do contrato só aparece no local de contrato único (no local com dois, o escritório decide)", async () => {
    const { prazosDoChamadoPortal } = await import("@/lib/portal/chamado-urgencia-server");
    const p = await prazosDoChamadoPortal("e1", "c1", ["un1", "un2"]);
    expect(Object.keys(p).sort()).toEqual(["un2"]);
    expect(p.un2.contrato).toBe("CT-GERAL");
    expect(p.un2.prazos.URGENTE).toMatch(/6 ?h/);
    expect(p.un2.prazos.CRITICO).toMatch(/2 ?h/);
    expect(p.un2.prazos.NORMAL).toBeUndefined();
  });

  it("aceitar mudando a prioridade registra quem reclassificou; mantendo, não registra", async () => {
    const motivo = await prisma.motivoUrgencia.findFirst({ where: { empresaId: "e1", nome: "Sala sem condição de uso" } });
    const muda = await osDe(await abrirChamado({ unidadeId: "un2", urgencia: "URGENTE", motivoUrgenciaId: motivo.id }));
    const mantem = await osDe(await abrirChamado({ unidadeId: "un2", urgencia: "URGENTE" }));
    logar("e1", "u1");
    const r1 = await aceitar(muda.id, { prioridade: "NORMAL" });
    expect(r1.status, JSON.stringify(r1.json)).toBeLessThan(300);
    const r2 = await aceitar(mantem.id, { prioridade: "ALTA" });
    expect(r2.status, JSON.stringify(r2.json)).toBeLessThan(300);

    const hist = (osId: string) => prisma.osHistorico.findMany({ where: { ordemServicoId: osId, acao: "Urgência reclassificada" } });
    const h = await hist(muda.id);
    expect(h).toHaveLength(1);
    expect(h[0].usuarioId).toBe("u1");
    expect(h[0].detalhes).toBe("Cliente informou Urgente: Sala sem condição de uso; escritório classificou como Normal.");
    expect(await hist(mantem.id)).toHaveLength(0);
    expect((await prisma.ordemServico.findUnique({ where: { id: muda.id } })).urgenciaCliente).toBe("URGENTE"); // o que o cliente disse fica
  });
});

/**
 * PORTAL – RODADA 2 (D) — as rotas do aceite na gaveta com o Prisma real num PostgreSQL real (schema descartável, dados fictícios):
 *  - GET /api/solicitacoes/[id]/aceite abre preenchido: prioridade da urgência, "Urgente: motivo", tipo de OS sugerido pelo
 *    tipo do problema (só se ativo), equipamento do cliente e o contrato pela regra (travado / escolher com sugestão);
 *    depois de aceita: 409; de outra empresa: 404; sem Ordens › editar: 403;
 *  - GET /api/contratos/atendimento: a mesma regra para a Nova OS; cliente ou local de outra empresa: 404;
 *  - POST ./aceitar grava o tipo de OS na atividade; tipo de OS de outra empresa: 400 no campo.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/portal-rodada2-d-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_r2d_pg_${process.pid}`;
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
  const req = new NextRequest(url, { method: metodo, headers: { "Content-Type": "application/json", "x-forwarded-for": `10.9.1.${Math.floor(Math.random() * 250)}` }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = params ? await mod[metodo](req, { params: Promise.resolve(params) }) : await mod[metodo](req);
  return { status: res.status, json: await res.json().catch(() => null) };
}
const abrirChamado = (corpo: Record<string, unknown>) => chamar(() => import("@/app/api/portal/chamados/route"), "POST", null, { descricao: "Split da recepção pingando água", ...corpo });
const aceite = (id: string) => chamar(() => import("@/app/api/solicitacoes/[id]/aceite/route"), "GET", { id });
/** Cada aceite na sua hora: o colaborador não fica com duas visitas no mesmo horário */
let aceites = 0;
const aceitar = (id: string, corpo: Record<string, unknown>) => chamar(() => import("@/app/api/solicitacoes/[id]/aceitar/route"), "POST", { id }, {
  dataHora: `2027-05-10T${String(8 + aceites++).padStart(2, "0")}:00`, descricao: "Atender o chamado do cliente", tecnicoIds: ["t1"], responsavelId: "t1", ...corpo,
});
const atendimento = (qs: string) => chamar(() => import("@/app/api/contratos/atendimento/route"), "GET", null, undefined, `http://localhost/api/contratos/atendimento?${qs}`);

describe.skipIf(!URL_PG)("Portal rodada 2 — aceitar na gaveta (PostgreSQL real)", () => {
  let prisma: any;
  const chamadoId = async (corpo: Record<string, unknown>) => {
    const r = await abrirChamado(corpo);
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return (await prisma.ordemServico.findFirst({ where: r.json.id ? { id: r.json.id } : { chamadoNumero: r.json.chamadoNumero } })).id as string;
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
      { id: "to-corr", empresaId: "e1", nome: "Manutenção Corretiva" }, { id: "to-velho", empresaId: "e1", nome: "Antigo", ativo: false },
      { id: "to-e2", empresaId: "e2", nome: "Corretiva" },
    ] });
    await prisma.tipoProblema.createMany({ data: [
      { id: "tp-vaz", empresaId: "e1", nome: "Vazando água / pingando", tipoOsId: "to-corr", urgenciaSugerida: "URGENTE" },
      { id: "tp-velho", empresaId: "e1", nome: "Barulho", tipoOsId: "to-velho" },
    ] });
    await prisma.motivoUrgencia.create({ data: { id: "mu1", empresaId: "e1", nome: "Equipamento parado", nivel: "URGENTE" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Secretaria Fictícia", cpfCnpj: "11222333000181", portalAtivo: true },
      { id: "c3", empresaId: "e1", nome: "Loja Fictícia", cpfCnpj: "33444555000162" },
      { id: "c2", empresaId: "e2", nome: "Cliente da Outra", cpfCnpj: "44555666000107" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" }, { id: "un2", empresaId: "e1", clienteId: "c1", nome: "Anexo" },
      { id: "un3", empresaId: "e1", clienteId: "c3", nome: "Loja" }, { id: "un9", empresaId: "e2", clienteId: "c2", nome: "Outra" },
    ] });
    await prisma.equipamento.createMany({ data: [
      { id: "eqA", empresaId: "e1", unidadeId: "un1", nome: "Split recepção", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca X", modelo: "M1" }, { id: "eqB", empresaId: "e1", unidadeId: "un1", nome: "Split sala 2", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca X", modelo: "M1" },
      { id: "eqC", empresaId: "e1", unidadeId: "un2", nome: "Split anexo", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca X", modelo: "M1" }, { id: "eqX", empresaId: "e1", unidadeId: "un1", nome: "Desativado", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca X", modelo: "M1", ativo: false },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Caio", cpf: "52998224725", telefone: "11999990000" } });
    await prisma.contatoCliente.create({ data: { id: "k1", empresaId: "e1", clienteId: "c1", nome: "Rita", email: "rita@ficticio.test", principal: true } });
    // Sede: CT-SEDE (só dela) + CT-GERAL (cliente todo) → escolher, sugerido o do local; Anexo: só o geral → travado; c3: nenhum
    await prisma.contrato.createMany({ data: [
      { id: "ctS", empresaId: "e1", clienteId: "c1", numero: "CT-SEDE", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-01-01"), dataFim: new Date("2030-12-31") },
      { id: "ctG", empresaId: "e1", clienteId: "c1", numero: "CT-GERAL", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-01-01") },
      { id: "ctV", empresaId: "e1", clienteId: "c3", numero: "CT-VENCIDO", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2020-01-01"), dataFim: new Date("2021-01-01") },
    ] });
    await prisma.contratoUnidade.create({ data: { contratoId: "ctS", unidadeId: "un1" } });
    portal.sessao = { user: { id: "k1", name: "Rita", clienteId: "c1", clienteNome: "Secretaria", empresaId: "e1", permissoes: { verOS: true, abrirChamados: true } } };
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("o aceite abre preenchido: prioridade, urgência com motivo, tipo de OS sugerido, equipamento do cliente e contrato a escolher com sugestão", async () => {
    const id = await chamadoId({ unidadeId: "un1", equipamentoId: "eqA", tipoProblemaId: "tp-vaz", urgencia: "URGENTE", motivoUrgenciaId: "mu1" });
    logar("e1");
    const r = await aceite(id);
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json).toMatchObject({
      id, cliente: "Secretaria Fictícia", unidadeId: "un1", unidade: "Sede", prioridade: "ALTA",
      urgenciaCliente: "Urgente: Equipamento parado", tipoProblema: "Vazando água / pingando", tipoOsSugeridoId: "to-corr", equipamentoId: "eqA",
      contrato: { modo: "escolher", contratoId: "ctS" },
    });
    expect(r.json.descricaoOriginal).toContain("[Vazando água / pingando]");
    expect(r.json.equipamentos.map((e: any) => e.id).sort()).toEqual(["eqA", "eqB"]); // só os ativos do local
    expect(r.json.contrato.opcoes.map((o: any) => o.id).sort()).toEqual(["ctG", "ctS"]);
  });

  it("local com um só contrato: travado; tipo do problema com tipo de OS inativo: sem sugestão", async () => {
    const id = await chamadoId({ unidadeId: "un2", tipoProblemaId: "tp-velho" });
    logar("e1");
    const r = await aceite(id);
    expect(r.json).toMatchObject({ tipoOsSugeridoId: null, equipamentoId: null, contrato: { modo: "travado", contratoId: "ctG" } });
    expect(r.json.equipamentos.map((e: any) => e.id)).toEqual(["eqC"]);
  });

  it("o tipo que o escritório pôs na OS antes do aceite vale mais que o do problema; inativo, volta o do problema", async () => {
    const id = await chamadoId({ unidadeId: "un1", tipoProblemaId: "tp-vaz" });
    await prisma.tipoOs.create({ data: { id: "to-escolhido", empresaId: "e1", nome: "Limpeza avulsa" } });
    await prisma.ordemServico.update({ where: { id }, data: { tipoOsId: "to-escolhido" } });
    logar("e1");
    expect((await aceite(id)).json).toMatchObject({ tipoOsSugeridoId: "to-escolhido", tipoOsDoProblema: false });
    await prisma.tipoOs.update({ where: { id: "to-escolhido" }, data: { ativo: false } });
    expect((await aceite(id)).json).toMatchObject({ tipoOsSugeridoId: "to-corr", tipoOsDoProblema: true });
  });

  it("de outra empresa: 404; sem Ordens › editar: 403; depois de aceita: 409", async () => {
    const id = await chamadoId({ unidadeId: "un2" });
    logar("e2", "u2");
    expect((await aceite(id)).status).toBe(404);
    const semEditar = permissoesTotais(); (semEditar as any).ordens.editar = false;
    logar("e1", "u1", semEditar);
    expect((await aceite(id)).status).toBe(403);
    logar("e1");
    expect((await aceitar(id, { prioridade: "NORMAL" })).status).toBeLessThan(300);
    expect((await aceite(id)).status).toBe(409);
  });

  it("aceitar grava o tipo de OS na atividade; tipo de OS de outra empresa ou inativo: 400 no campo", async () => {
    const id = await chamadoId({ unidadeId: "un2" });
    logar("e1");
    for (const tipoOsId of ["to-e2", "to-velho"]) {
      const ruim = await aceitar(id, { prioridade: "NORMAL", tipoOsId });
      expect(ruim.status).toBe(400);
      expect(JSON.stringify(ruim.json)).toContain("Tipo de OS inválido.");
    }
    const bom = await aceitar(id, { prioridade: "NORMAL", tipoOsId: "to-corr", contratoId: "ctG" });
    expect(bom.status, JSON.stringify(bom.json)).toBeLessThan(300);
    const atv = await prisma.atividadeOs.findFirst({ where: { ordemServicoId: id } });
    expect(atv.tipoOsId).toBe("to-corr");
    // sem tipo: segue como antes
    const id2 = await chamadoId({ unidadeId: "un2" });
    expect((await aceitar(id2, { prioridade: "NORMAL" })).status).toBeLessThan(300);
    expect((await prisma.atividadeOs.findFirst({ where: { ordemServicoId: id2 } })).tipoOsId).toBeNull();
  });

  it("a mesma regra para a Nova OS: escolher / travado / sem contrato (vencido não conta); outra empresa: 404", async () => {
    logar("e1");
    expect((await atendimento("clienteId=c1&unidadeId=un1")).json).toMatchObject({ modo: "escolher", contratoId: "ctS" });
    expect((await atendimento("clienteId=c1&unidadeId=un2")).json).toMatchObject({ modo: "travado", contratoId: "ctG", opcoes: [{ id: "ctG", numero: "CT-GERAL" }] });
    expect((await atendimento("clienteId=c3&unidadeId=un3")).json).toEqual({ modo: "sem-contrato", contratoId: null, opcoes: [] });
    expect((await atendimento("clienteId=c2")).status).toBe(404);
    expect((await atendimento("clienteId=c1&unidadeId=un3")).status).toBe(404); // local de outro cliente
    expect((await atendimento("")).status).toBe(404);
    logar("e2", "u2");
    expect((await atendimento("clienteId=c1")).status).toBe(404);
    const semOrdens = permissoesTotais(); (semOrdens as any).ordens.criar = false; (semOrdens as any).ordens.editar = false;
    logar("e1", "u1", semOrdens);
    expect((await atendimento("clienteId=c1")).status).toBe(403);
  });
  it("Loja de Módulos: com Contratos desligado, o aceite não oferece contrato e a regra da Nova OS responde 403", async () => {
    const { esquecerModulos } = await import("@/lib/modulos/servidor");
    const id = await chamadoId({ unidadeId: "un2" });
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "contratos", ativo: false } }); esquecerModulos();
    try {
      logar("e1");
      const r = await aceite(id);
      expect(r.status).toBe(200);
      expect(r.json.contrato).toBeNull();
      expect((await atendimento("clienteId=c1&unidadeId=un2")).status).toBe(403);
    } finally {
      await prisma.empresaModulo.deleteMany({ where: { empresaId: "e1", modulo: "contratos" } }); esquecerModulos();
    }
    expect((await aceite(id)).json.contrato).toMatchObject({ modo: "travado", contratoId: "ctG" });
  });
  it("Loja de Módulos: com o Portal do cliente desligado, o escritório ainda abre e aceita a solicitação (o gate é só do portal)", async () => {
    const { esquecerModulos } = await import("@/lib/modulos/servidor");
    const id = await chamadoId({ unidadeId: "un2", tipoProblemaId: "tp-vaz", urgencia: "URGENTE", motivoUrgenciaId: "mu1" });
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "portal", ativo: false } }); esquecerModulos();
    try {
      logar("e1");
      const r = await aceite(id);
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect(r.json).toMatchObject({ urgenciaCliente: "Urgente: Equipamento parado", tipoOsSugeridoId: "to-corr", contrato: { modo: "travado" } });
      expect((await atendimento("clienteId=c1&unidadeId=un2")).status).toBe(200);
      expect((await aceitar(id, { prioridade: "ALTA", tipoOsId: "to-corr" })).status).toBeLessThan(300);
    } finally {
      await prisma.empresaModulo.deleteMany({ where: { empresaId: "e1", modulo: "portal" } }); esquecerModulos();
    }
  });
});

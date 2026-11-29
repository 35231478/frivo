/**
 * VARREDURA DO CHAT — as correções do servidor, no PostgreSQL REAL e pelas rotas reais (dados fictícios):
 *  - a busca da visão por OS não apaga o "Ver só os próprios" (nem a lista, nem "Outra OS");
 *  - o ✓✓ é do outro lado: outra pessoa do escritório abrir a conversa não marca a mensagem do colega como lida pelo
 *    técnico; o técnico A, escrevendo na OS, não marca a mensagem do escritório "para B";
 *  - o técnico não vê, dentro da OS, a mensagem do escritório "para outro técnico";
 *  - a foto de uma conversa de SETOR nunca vai para equipamento nem relatório (a rota recusa; o relatório não traz);
 *  - pela OS, o escritório não cita mensagem de setor;
 *  - o sino "mensagens do campo" segue o "Ver só os próprios";
 *  - os avisos de transferência trazem os mais novos (com mais de 100);
 *  - setor com o nome de outro que já existe é recusado;
 *  - a mensagem do chat não espera a atividade travada por outra recusa.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/chat-varredura-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, PRESETS, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_chatv_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/servidor", async (orig) => ({
  ...(await orig<typeof import("@/lib/push/servidor")>()),
  usuariosComAparelho: vi.fn(async () => []),
  enviarPush: vi.fn(async (p: any) => ({ enviados: p.usuarios.length })),
}));

const TOTAIS = permissoesTotais();
const VENDEDOR = montarPermissoes({ ordens: ["visualizar", "editar", "verSoProprios"], conversas: ["visualizar", "enviar"], clientes: ["visualizar"] });
const como = (u: Record<string, unknown>) => { sessao.atual = { user: u }; };
const escritorio = (id: string, role = "OPERADOR", permissoes = TOTAIS) => () => como({ id, name: id, email: `${id.toLowerCase()}@exemplo.test`, empresaId: "e1", role, permissoes, tecnicoId: null });
const comoAdmin = escritorio("uA", "ADMIN");
const comoO1 = escritorio("uO1");
const comoO2 = escritorio("uO2");
const comoVend = escritorio("uVend", "OPERADOR", VENDEDOR);
const comoTec = (u: string, t: string) => como({ id: u, name: u, email: `${u.toLowerCase()}@exemplo.test`, empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: t });
const comoDiego = () => comoTec("uDiego", "tDiego");
const comoEduardo = () => comoTec("uEduardo", "tEduardo");

async function chamar(rota: string, metodo = "GET", params: Record<string, string> = {}, corpo?: unknown, qs = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${qs}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const sync = async (operacoes: unknown[]) => (await chamar("tecnico/sync", "POST", {}, { operacoes })).json.resultados as any[];
const msg = (atividadeId: string, dados: Record<string, unknown>) => ({ id: randomUUID(), tipo: "comentario", atividadeId, em: new Date().toISOString(), dados });
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

describe.skipIf(!URL_PG)("Varredura do chat: as correções do servidor (PostgreSQL real)", () => {
  let prisma: any;
  const agora = new Date();
  const horas = (h: number) => new Date(agora.getTime() + h * 3_600_000);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["tecnico/conversas", "tecnico/sync", "tecnico/atividades/[atividadeId]", "conversas", "conversas/[osId]", "conversas/pessoas/[usuarioId]",
      "conversas/mensagens/[comentarioId]/foto", "configuracoes/conversa/setores"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.create({ data: { id: "e1", nome: "Empresa Exemplo", cnpj: "12.345.678/0001-90", email: "contato@exemplo.test" } });
    const usuario = (id: string, role = "OPERADOR") => ({ id, empresaId: "e1", nome: id, email: `${id.toLowerCase()}@exemplo.test`, senha: "x", role });
    await prisma.usuario.createMany({ data: [usuario("uA", "ADMIN"), usuario("uO1"), usuario("uO2"), usuario("uVend"), usuario("uFin"), usuario("uDiego", "TECNICO"), usuario("uEduardo", "TECNICO")] });
    const tecnico = (id: string, u: string, nome: string) => ({ id, empresaId: "e1", nome, cpf: id, telefone: "1", email: `${u.toLowerCase()}@exemplo.test` });
    await prisma.tecnico.createMany({ data: [tecnico("tDiego", "uDiego", "Diego Exemplo"), tecnico("tEduardo", "uEduardo", "Eduardo Exemplo")] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Mercado Exemplo", cpfCnpj: "1" },
      { id: "c2", empresaId: "e1", nome: "Mercado Vizinho", cpfCnpj: "2" },
    ] });
    // os1: do admin, com o Diego e o Eduardo; os2: do vendedor (a única que ele vê)
    await prisma.ordemServico.createMany({ data: [
      { id: "os1", empresaId: "e1", numero: "OS-0001", clienteId: "c1", criadoPorId: "uA", descricao: "Manutenção", status: "EM_ANDAMENTO" },
      { id: "os2", empresaId: "e1", numero: "OS-0002", clienteId: "c2", criadoPorId: "uVend", descricao: "Instalação", status: "EM_ANDAMENTO" },
    ] });
    const atividade = (id: string, tecnicoId: string, os = "os1") => ({ id, empresaId: "e1", ordemServicoId: os, titulo: "Corretiva", tecnicoId, status: "EM_ANDAMENTO", iniciadaEm: horas(-1), dataAgendada: horas(-1) });
    await prisma.atividadeOs.createMany({ data: [atividade("aDiego", "tDiego"), atividade("aEduardo", "tEduardo"), atividade("aDiego2", "tDiego", "os2")] });
    comoAdmin();
    const r = await chamar("configuracoes/conversa/setores", "PUT", {}, { setores: [{ nome: "Financeiro", ativo: true, atendentes: ["uFin"] }] });
    expect(r.status).toBe(200);
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("a busca não apaga o 'Ver só os próprios': o vendedor acha só a OS dele (antes, a busca trazia as dos outros)", async () => {
    comoAdmin();
    expect((await chamar("conversas/[osId]", "POST", { osId: "os1" }, { clientId: "b-1", texto: "Mensagem da OS do admin" })).status).toBe(201);
    expect((await chamar("conversas/[osId]", "POST", { osId: "os2" }, { clientId: "b-2", texto: "Mensagem da OS do vendedor" })).status).toBe(201);
    comoVend();
    const numeros = async (qs: string) => (await chamar("conversas", "GET", {}, undefined, qs)).json.conversas.map((c: any) => c.osNumero);
    expect(await numeros("")).toEqual(["OS-0002"]);
    expect(await numeros("?busca=OS")).toEqual(["OS-0002"]);
    expect(await numeros("?busca=Mercado")).toEqual(["OS-0002"]);
    expect((await chamar("conversas", "GET", {}, undefined, "?busca=OS-0001")).json).toMatchObject({ conversas: [], semConversa: [] });
    comoAdmin();
    expect((await numeros("?busca=OS")).sort()).toEqual(["OS-0001", "OS-0002"]);
  });

  it("o ✓✓ é do outro lado: O2 abrir a conversa do Diego não marca a mensagem de O1 como lida; o Diego abrir, sim", async () => {
    comoO1();
    expect((await chamar("conversas/pessoas/[usuarioId]", "POST", { usuarioId: "uDiego" }, { clientId: "o1-1", texto: "Diego, confirma o horário?" })).status).toBe(201);
    comoO2();
    expect((await chamar("conversas/pessoas/[usuarioId]", "GET", { usuarioId: "uDiego" })).status).toBe(200);
    expect((await prisma.osComentario.findFirst({ where: { clientId: "o1-1" } })).lidaEm).toBeNull();
    comoDiego();
    expect((await chamar("tecnico/conversas")).status).toBe(200);
    expect(await prisma.osComentario.findFirst({ where: { clientId: "o1-1" }, select: { lidaPorId: true } })).toEqual({ lidaPorId: "uDiego" });
    // e o escritório lê o que veio do app
    await sync([msg("aDiego", { clientId: "d-1", texto: "Confirmo, 14h." })]);
    comoO2();
    await chamar("conversas/pessoas/[usuarioId]", "GET", { usuarioId: "uDiego" });
    expect(await prisma.osComentario.findFirst({ where: { clientId: "d-1" }, select: { lidaPorId: true } })).toEqual({ lidaPorId: "uO2" });
  });

  it("na OS: a mensagem do escritório 'para o Eduardo' — o Diego não vê, e escrever na OS não a marca como lida", async () => {
    comoO1();
    const r = await chamar("conversas/pessoas/[usuarioId]", "POST", { usuarioId: "uEduardo" }, { clientId: "para-ed", texto: "Eduardo, leve a escada", osId: "os1" });
    expect(r.status).toBe(201);
    comoDiego();
    await sync([msg("aDiego", { clientId: "d-os1", texto: "Cheguei na OS-0001" })]);
    expect((await prisma.osComentario.findFirst({ where: { clientId: "para-ed" } })).lidaEm).toBeNull();
    const ativ = await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: "aDiego" });
    expect(ativ.status).toBe(200);
    const vistas = (ativ.json.execucao.comentarios ?? []).map((c: any) => c.clientId);
    expect(vistas).toContain("d-os1");
    expect(vistas).not.toContain("para-ed");
    // e o Diego também não a cita (a citação pelo app segue o que ele vê)
    const paraEd = await prisma.osComentario.findFirst({ where: { clientId: "para-ed" }, select: { id: true } });
    const [cita] = await sync([msg("aDiego", { clientId: "d-cita", texto: "Sobre a escada", respostaA: { id: paraEd.id } })]);
    expect(cita).toMatchObject({ ok: false, status: 404 });
    comoEduardo();
    const doEd = await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: "aEduardo" });
    expect((doEd.json.execucao.comentarios ?? []).map((c: any) => c.clientId)).toContain("para-ed");
  });

  it("a foto de uma conversa de SETOR nunca vai para equipamento nem relatório; pela OS, o escritório não a cita", async () => {
    const setor = await prisma.conversaSetor.findFirst({ where: { empresaId: "e1", nome: "Financeiro" } });
    comoDiego();
    const [res] = await sync([msg("aDiego", { clientId: "foto-fin", texto: "Nota do combustível", canal: "SETOR", setorId: setor.id, foto: PNG, miniatura: PNG })]);
    expect(res.ok, JSON.stringify(res)).toBe(true);
    const m = await prisma.osComentario.findFirst({ where: { clientId: "foto-fin" }, include: { foto: true } });
    expect(m.canal).toBe("SETOR");
    expect(m.foto).toBeTruthy();
    comoAdmin();
    const p = await chamar("conversas/mensagens/[comentarioId]/foto", "PATCH", { comentarioId: m.id }, { noRelatorio: true });
    expect(p.status).toBe(404);
    expect((await prisma.osComentarioFoto.findUnique({ where: { comentarioId: m.id } })).noRelatorio).toBe(false);
    // mesmo marcada por fora, o relatório não traz a foto do setor
    await prisma.osComentarioFoto.update({ where: { comentarioId: m.id }, data: { noRelatorio: true } });
    const { SELECT_FOTOS_CHAT } = await import("@/lib/relatorio-os/dados");
    const a = await prisma.atividadeOs.findUnique({ where: { id: "aDiego" }, select: { comentarios: SELECT_FOTOS_CHAT } });
    expect(a.comentarios).toEqual([]);
    // pela OS, citar a mensagem do setor é recusado (ela não é da conversa principal)
    const c = await chamar("conversas/[osId]", "POST", { osId: "os1" }, { clientId: "cita-fin", texto: "Respondendo", respostaA: { id: m.id } });
    expect(c.status).toBe(404);
  });

  it("o sino 'mensagens do campo' segue o 'Ver só os próprios'", async () => {
    const { contarComentariosNovos } = await import("@/lib/execucao/comentarios");
    const { filtroOrdens } = await import("@/lib/escopo/proprios");
    comoDiego();
    await sync([msg("aDiego2", { clientId: "d-os2", texto: "Na OS do vendedor" })]);
    const vend = { id: "uVend", role: "OPERADOR", permissoes: VENDEDOR };
    const comEscopo = await contarComentariosNovos("e1", "uVend", new Date(), { ordens: filtroOrdens(vend) });
    expect(comEscopo).toEqual({ comentariosCampo: 1, comentarioCampoOsId: "os2" });
    expect((await contarComentariosNovos("e1", "uVend")).comentariosCampo).toBe(2); // sem escopo (o admin), as duas
  });

  it("os avisos de transferência trazem os 100 mais novos, em ordem (antes, os 100 mais antigos)", async () => {
    const { avisosDaConversa } = await import("@/lib/chat/setores-servidor");
    const setor = await prisma.conversaSetor.findFirst({ where: { empresaId: "e1", nome: "Financeiro" } });
    await prisma.conversaTransferencia.createMany({ data: Array.from({ length: 105 }, (_, i) => ({
      id: `tr-${String(i).padStart(3, "0")}`, empresaId: "e1", conversaUsuarioId: "uEduardo", deCanal: "PRINCIPAL", deSetorId: null, paraCanal: "SETOR", paraSetorId: setor.id,
      porUsuarioId: "uA", porNome: "Admin", motivo: `motivo ${i}`, criadoEm: new Date(agora.getTime() - (105 - i) * 60_000),
    })) });
    const avisos = await avisosDaConversa("e1", "uEduardo", null, "Escritório", true);
    expect(avisos).toHaveLength(100);
    expect(avisos.at(-1)!.id).toBe("tr-104");
    expect(avisos[0].id).toBe("tr-005");
  });

  it("setor com o nome de outro que já existe (salvar duas vezes) é recusado; o mesmo setor com o id, não", async () => {
    comoAdmin();
    const dup = await chamar("configuracoes/conversa/setores", "PUT", {}, { setores: [{ nome: "financeiro", ativo: true, atendentes: [] }] });
    expect(dup.status).toBe(400);
    expect(dup.json.erro).toBe("Já existe um setor com este nome. Atualize a página e confira a lista.");
    expect(await prisma.conversaSetor.count({ where: { empresaId: "e1" } })).toBe(1);
    const setor = await prisma.conversaSetor.findFirst({ where: { empresaId: "e1" } });
    const ok = await chamar("configuracoes/conversa/setores", "PUT", {}, { setores: [{ id: setor.id, nome: "Financeiro", ativo: true, atendentes: ["uFin"] }, { nome: "RH", ativo: true, atendentes: [] }] });
    expect(ok.status).toBe(200);
  });

  it("a mensagem do chat não espera a atividade travada por outra recusa (antes, 'Enviando…' para sempre)", async () => {
    comoDiego();
    const ruim = { id: randomUUID(), tipo: "material", atividadeId: "aDiego", em: new Date().toISOString(), dados: {} };
    const [r1, r2] = await sync([ruim, msg("aDiego", { clientId: "depois-da-recusa", texto: "Não consegui registrar o material" })]);
    expect(r1.ok).toBe(false);
    expect(r1.adiada).toBeFalsy();
    expect(r2).toMatchObject({ ok: true });
    expect(await prisma.osComentario.count({ where: { clientId: "depois-da-recusa" } })).toBe(1);
    // o resto do serviço segue esperando (a regra de sempre)
    const outra = { id: randomUUID(), tipo: "material", atividadeId: "aDiego", em: new Date().toISOString(), dados: {} };
    const [, r3] = await sync([ruim, outra]);
    expect(r3).toMatchObject({ ok: false });
  });
});

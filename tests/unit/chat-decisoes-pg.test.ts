/**
 * DECISÕES DA VARREDURA DO CHAT (PostgreSQL real; dados fictícios):
 *  - D1: o push do chat segue o critério da TELA — no escritório, só quem vê a mensagem (com OS: OS › Visualizar e o
 *    "Ver só os próprios"; sem OS: Conversas; de setor: quem atende, com Conversas, mesmo sem OS); sem Conversas, o toque
 *    abre a conversa da OS (não a da pessoa, que ele não abriria);
 *  - D5: os contadores contam CONVERSAS (a barra do app também); o admin conta só os setores que atende de fato;
 *  - D6: a transferência é idempotente (clique duplo grava uma só; passado o tempo, outra é outra).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_chatd_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
const push = vi.hoisted(() => ({ envios: [] as any[], comAparelho: [] as string[] }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/servidor", async (orig) => ({
  ...(await orig<typeof import("@/lib/push/servidor")>()),
  usuariosComAparelho: vi.fn(async () => push.comAparelho),
  enviarPush: vi.fn(async (p: any) => { push.envios.push(p); return { enviados: p.usuarios.length }; }),
}));

const TOTAIS = permissoesTotais();
const SO_OS = montarPermissoes({ ordens: ["visualizar"] });
const VENDEDOR = montarPermissoes({ ordens: ["visualizar", "verSoProprios"], conversas: ["visualizar", "enviar"] });
const SO_CONVERSAS = montarPermissoes({ conversas: ["visualizar", "enviar"] });
const NADA = montarPermissoes({ clientes: ["visualizar"] });
const como = (u: Record<string, unknown>) => { sessao.atual = { user: u }; };
const comoAdmin = () => como({ id: "uA", name: "Ana Admin", email: "ua@exemplo.test", empresaId: "e1", role: "ADMIN", permissoes: TOTAIS, tecnicoId: null });
// quem recebe (o que o push recebe de quemSao), para ler a mensagem de cada um
const q = (permissoes: unknown, role = "OPERADOR") => ({ restrito: false, role, permissoes });

async function chamar(rota: string, metodo = "GET", params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("Decisões da varredura do chat (PostgreSQL real)", () => {
  let prisma: any;
  let FIN = "";
  let n = 0;
  const mensagem = (d: Record<string, unknown>) => prisma.osComentario.create({ data: { id: `m${++n}`, empresaId: "e1", autorNome: "x", canal: "PRINCIPAL", ...d } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["conversas/pessoas/[usuarioId]/transferir", "configuracoes/conversa/setores"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.create({ data: { id: "e1", nome: "Empresa Exemplo", cnpj: "12.345.678/0001-90", email: "contato@exemplo.test" } });
    await prisma.perfilAcesso.createMany({ data: [
      { id: "pOS", empresaId: "e1", nome: "Só OS", permissoes: SO_OS },
      { id: "pVend", empresaId: "e1", nome: "Vendas", permissoes: VENDEDOR },
      { id: "pConv", empresaId: "e1", nome: "Atendimento", permissoes: SO_CONVERSAS },
      { id: "pNada", empresaId: "e1", nome: "Cadastro", permissoes: NADA },
    ] });
    const usuario = (id: string, nome: string, role: string, perfilAcessoId?: string) => ({ id, empresaId: "e1", nome, email: `${id.toLowerCase()}@exemplo.test`, senha: "x", role, perfilAcessoId });
    await prisma.usuario.createMany({ data: [
      usuario("uA", "Ana Admin", "ADMIN"), usuario("uOS", "Olga Ordens", "OPERADOR", "pOS"), usuario("uVend", "Vitor Vendas", "OPERADOR", "pVend"),
      usuario("uFin", "Fábio Financeiro", "OPERADOR", "pConv"), usuario("uNada", "Nair Cadastro", "OPERADOR", "pNada"), usuario("uDiego", "Diego Exemplo", "TECNICO"),
      // um técnico (modo técnico) com o perfil de atendimento, posto como quem atende: a tela do escritório não é dele
      usuario("uEdu", "Eduardo Exemplo", "TECNICO", "pConv"),
    ] });
    await prisma.tecnico.create({ data: { id: "tDiego", empresaId: "e1", nome: "Diego Exemplo", cpf: "1", telefone: "1", email: "udiego@exemplo.test" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Mercado Exemplo", cpfCnpj: "1" } });
    // os1: aberta por quem não vê OS (ninguém "ligado" com aparelho que veja: vale o escritório que vê); os2: do vendedor
    await prisma.ordemServico.createMany({ data: [
      { id: "os1", empresaId: "e1", numero: "OS-0001", clienteId: "c1", criadoPorId: "uNada", descricao: "Manutenção", status: "EM_ANDAMENTO" },
      { id: "os2", empresaId: "e1", numero: "OS-0002", clienteId: "c1", criadoPorId: "uVend", descricao: "Instalação", status: "EM_ANDAMENTO" },
    ] });
    await prisma.atividadeOs.create({ data: { id: "aDiego", empresaId: "e1", ordemServicoId: "os1", titulo: "Corretiva", tecnicoId: "tDiego", status: "EM_ANDAMENTO", iniciadaEm: new Date(), dataAgendada: new Date() } });
    const s = await prisma.conversaSetor.create({ data: { empresaId: "e1", nome: "Financeiro", ativo: true, ordem: 0 } });
    FIN = s.id;
    await prisma.conversaSetorAtendente.createMany({ data: [{ setorId: FIN, usuarioId: "uFin" }, { setorId: FIN, usuarioId: "uNada" }, { setorId: FIN, usuarioId: "uEdu" }] });
    push.comAparelho = ["uA", "uOS", "uVend", "uFin", "uNada", "uDiego", "uEdu"];
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(() => { push.envios.length = 0; });

  it("D1: a do técnico COM OS vai a quem vê a OS (o admin e quem só vê OS); sem Conversas, o toque abre a conversa da OS", async () => {
    const { notificarMensagem } = await import("@/lib/push/eventos");
    const m = await mensagem({ ordemServicoId: "os1", atividadeId: "aDiego", usuarioId: "uDiego", origem: "APP", texto: "Cheguei." });
    await notificarMensagem({ empresaId: "e1", comentarioId: m.id, osId: "os1", autorId: "uDiego", paraUsuarioId: null, origem: "APP", texto: m.texto });
    const escritorio = push.envios.find((p) => p.alcance === "escritorio");
    // o vendedor (Ver só os próprios: a os1 não é dele), o atendente sem OS e quem não tem nada ficam de fora
    expect([...escritorio.usuarios].sort()).toEqual(["uA", "uOS"]);
    expect(escritorio.mensagem(q(TOTAIS, "ADMIN")).url).toBe("/conversas?pessoa=uDiego");
    expect(escritorio.mensagem(q(SO_OS)).url).toBe("/conversas?os=os1");
  });

  it("D1: a do técnico SEM OS vai a quem tem Conversas (o vendedor e o atendente, sim; quem só vê OS, não)", async () => {
    const { notificarMensagem } = await import("@/lib/push/eventos");
    const m = await mensagem({ usuarioId: "uDiego", origem: "APP", texto: "Chego em 10." });
    await notificarMensagem({ empresaId: "e1", comentarioId: m.id, osId: null, autorId: "uDiego", paraUsuarioId: null, origem: "APP", texto: m.texto });
    expect([...push.envios[0].usuarios].sort()).toEqual(["uA", "uFin", "uVend"]);
  });

  it("D1: a do SETOR vai a quem atende com Conversas, mesmo sem OS › Visualizar (o técnico no modo técnico, não); a transferência também", async () => {
    const { notificarMensagem, notificarTransferencia } = await import("@/lib/push/eventos");
    const m = await mensagem({ usuarioId: "uDiego", origem: "APP", texto: "O holerite veio errado.", canal: "SETOR", setorId: FIN });
    await notificarMensagem({ empresaId: "e1", comentarioId: m.id, osId: null, autorId: "uDiego", paraUsuarioId: null, origem: "APP", texto: m.texto, canal: "SETOR", setorId: FIN });
    expect(push.envios.map((p) => p.usuarios)).toEqual([["uFin"]]);
    push.envios.length = 0;
    await notificarTransferencia({ empresaId: "e1", autorId: "uA", dono: "uDiego", tecnico: "Diego Exemplo", setorId: FIN });
    expect(push.envios.map((p) => p.usuarios)).toEqual([["uFin"]]);
  });

  it("D5: o admin vê o setor, mas o contador conta só os setores que ele atende; quem atende conta a conversa", async () => {
    const { naoLidasNosSetores, pessoasNaoLidas } = await import("@/lib/chat/pessoas-servidor");
    const u = (id: string, role: string, permissoes: unknown) => ({ id, empresaId: "e1", role, permissoes }) as any;
    await mensagem({ usuarioId: "uDiego", origem: "APP", texto: "Mais uma do holerite.", canal: "SETOR", setorId: FIN });
    expect((await naoLidasNosSetores(u("uFin", "OPERADOR", SO_CONVERSAS))).get(FIN)).toBe(1);
    expect((await naoLidasNosSetores(u("uA", "ADMIN", TOTAIS))).get(FIN) ?? 0).toBe(0);
    // o ícone do topo do admin: a conversa principal do Diego, não a do setor que ele não atende
    expect(await pessoasNaoLidas(u("uA", "ADMIN", TOTAIS))).toBe(1);
  });

  it("D5: a barra do app conta CONVERSAS por ler (3 mensagens do escritório + 2 do setor = 2 conversas)", async () => {
    const { naoLidasTotais } = await import("@/lib/chat/encarregado-conversa");
    await prisma.osComentario.deleteMany({ where: { usuarioId: { not: "uDiego" } } });
    for (const t of ["Bom dia.", "Tudo certo?", "Confirma o horário."]) await mensagem({ usuarioId: "uA", origem: "ESCRITORIO", paraUsuarioId: "uDiego", texto: t });
    for (const t of ["Recebemos.", "Corrigimos na próxima folha."]) await mensagem({ usuarioId: "uFin", origem: "ESCRITORIO", paraUsuarioId: "uDiego", texto: t, canal: "SETOR", setorId: FIN });
    expect(await naoLidasTotais("e1", "uDiego", "tDiego", ["uDiego"])).toBe(2);
  });

  it("D6: clique duplo em Transferir grava UMA transferência; passado o tempo, outra é outra", async () => {
    comoAdmin();
    const corpo = { deSetorId: null, paraSetorId: FIN, motivo: "Assunto do holerite." };
    const [a, b] = await Promise.all([1, 2].map(() => chamar("conversas/pessoas/[usuarioId]/transferir", "POST", { usuarioId: "uDiego" }, corpo)));
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    expect(a.json.aviso.id).toBe(b.json.aviso.id);
    expect(await prisma.conversaTransferencia.count({ where: { conversaUsuarioId: "uDiego" } })).toBe(1);
    // a mesma, de novo, 2 minutos depois: é outra transferência
    await prisma.conversaTransferencia.updateMany({ data: { criadoEm: new Date(Date.now() - 120_000) } });
    expect((await chamar("conversas/pessoas/[usuarioId]/transferir", "POST", { usuarioId: "uDiego" }, corpo)).status).toBe(201);
    expect(await prisma.conversaTransferencia.count({ where: { conversaUsuarioId: "uDiego" } })).toBe(2);
  });
});

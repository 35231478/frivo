/**
 * CHAT-2 (PR B) — os SETORES e a TRANSFERÊNCIA no PostgreSQL REAL e pelas rotas reais (dados fictícios):
 *  - Configurações: criar, ordenar, inativar, quem atende (só pessoa do escritório); só quem gerencia Configurações;
 *  - o app: a lista curta com os setores ativos (o inativo só com conversa, só leitura); sem setores, como antes;
 *  - quem vê: o técnico dono, quem atende AQUELE setor e o admin — nem o líder, nem o resto do escritório (403);
 *  - escrever: pelo app e por quem atende; setor inativo recusa (só leitura); push só para quem atende / só o técnico;
 *  - privacidade na OS: a de setor com OS só para quem atende (e o admin); nem contador para os demais;
 *  - transferir: registra de/para/quem/quando; o aviso nas duas conversas (o motivo só no escritório); push para quem
 *    atende o destino; destino inativo, o mesmo canal ou setor que não atende: recusados;
 *  - o ✓✓ é do outro lado (quem atende não marca a mensagem de outro atendente);
 *  - o ícone do topo conta as conversas de setor; outra empresa nunca vê.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/chat-2b-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";
import { MSG_NAO_ATENDE, MSG_SETOR_INATIVO } from "@/lib/chat/canais";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_chat2b_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
const push = vi.hoisted(() => ({ envios: [] as any[] }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/servidor", async (orig) => ({
  ...(await orig<typeof import("@/lib/push/servidor")>()),
  usuariosComAparelho: vi.fn(async () => []),
  enviarPush: vi.fn(async (p: any) => { push.envios.push({ ...p, mensagem: typeof p.mensagem === "function" ? p.mensagem({ restrito: true }) : p.mensagem }); return { enviados: p.usuarios.length }; }),
}));

const TOTAIS = permissoesTotais();
const como = (u: Record<string, unknown>) => { sessao.atual = { user: u }; };
const escritorio = (id: string, role = "OPERADOR", empresaId = "e1") => () => como({ id, name: id, email: `${id.toLowerCase()}@exemplo.test`, empresaId, role, permissoes: TOTAIS, tecnicoId: null });
const comoAdmin = escritorio("uA", "ADMIN");
const comoFin = escritorio("uFin");
const comoFin2 = escritorio("uFin2");
const comoRH = escritorio("uRH");
const comoOp = escritorio("uOp");
const comoTec = (u: string, t: string, empresaId = "e1") => como({ id: u, name: u, email: `${u.toLowerCase()}@exemplo.test`, empresaId, role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: t });
const comoDiego = () => comoTec("uDiego", "tDiego");

async function chamar(rota: string, metodo = "GET", params: Record<string, string> = {}, corpo?: unknown, qs = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${qs}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const lista = async () => (await chamar("tecnico/conversas", "GET", {}, undefined, "?lista=1")).json.conversas as any[];
const conversaApp = (c?: string) => chamar("tecnico/conversas", "GET", {}, undefined, c ? `?c=${encodeURIComponent(c)}` : "");
const sync = async (operacoes: unknown[]) => (await chamar("tecnico/sync", "POST", {}, { operacoes })).json.resultados as any[];
const msg = (atividadeId: string, dados: Record<string, unknown>) => ({ id: randomUUID(), tipo: "comentario", atividadeId, em: new Date().toISOString(), dados });
const textos = (ms: any[]) => ms.map((m) => m.texto);
const pessoaSetor = (u: string, setor: string) => chamar("conversas/pessoas/[usuarioId]", "GET", { usuarioId: u }, undefined, `?setor=${setor}`);
const transferir = (u: string, corpo: unknown) => chamar("conversas/pessoas/[usuarioId]/transferir", "POST", { usuarioId: u }, corpo);

describe.skipIf(!URL_PG)("CHAT-2B: setores e transferência (PostgreSQL real)", () => {
  let prisma: any;
  const consultas: string[] = [];
  const agora = new Date();
  const horas = (h: number) => new Date(agora.getTime() + h * 3_600_000);
  const S: Record<string, string> = {};

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    const { PrismaClient } = await import("@prisma/client");
    prisma = new PrismaClient({ datasources: { db: { url } }, log: [{ emit: "event", level: "query" }] });
    prisma.$on("query", (e: { query: string }) => consultas.push(e.query));
    (globalThis as any).prisma = prisma;
    await Promise.all(["tecnico/conversas", "tecnico/conversas/novidades", "tecnico/sync", "tecnico/atividades/[atividadeId]", "conversas/pessoas", "conversas/pessoas/[usuarioId]",
      "conversas/pessoas/[usuarioId]/transferir", "conversas/[osId]", "ordens/[id]/comentarios", "configuracoes/conversa/setores", "publico/setor-imagem/[setorId]"]
      .map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Empresa Exemplo", cnpj: "12.345.678/0001-90", email: "contato@exemplo.test" },
      { id: "e2", nome: "Outra Empresa", cnpj: "98.765.432/0001-10", email: "outra@exemplo.test" },
    ] });
    const usuario = (id: string, role = "OPERADOR", empresaId = "e1") => ({ id, empresaId, nome: id, email: `${id.toLowerCase()}@exemplo.test`, senha: "x", role, ...(role === "OPERADOR" ? { perfilAcessoId: "pTotal" } : {}) });
    // D1 (decisões da varredura): o push confere a permissão gravada no perfil — o do escritório, completo (como a sessão)
    await prisma.perfilAcesso.createMany({ data: [{ id: "pTotal", empresaId: "e1", nome: "Escritório", permissoes: TOTAIS }] });
    await prisma.usuario.createMany({ data: [usuario("uA", "ADMIN"), usuario("uFin"), usuario("uFin2"), usuario("uRH"), usuario("uOp"),
      usuario("uDiego", "TECNICO"), usuario("uEduardo", "TECNICO"), usuario("uBruna", "TECNICO"), usuario("uX", "ADMIN", "e2"), usuario("uXavier", "TECNICO", "e2")] });
    const tecnico = (id: string, u: string, nome: string, empresaId = "e1") => ({ id, empresaId, nome, cpf: id, telefone: "1", email: `${u.toLowerCase()}@exemplo.test` });
    await prisma.tecnico.createMany({ data: [tecnico("tDiego", "uDiego", "Diego Membro"), tecnico("tEduardo", "uEduardo", "Eduardo Colega"), tecnico("tBruna", "uBruna", "Bruna Líder"),
      tecnico("tXavier", "uXavier", "Xavier Outra", "e2")] });
    // A Bruna lidera o Diego: o líder NÃO vê a conversa de setor
    await prisma.equipe.create({ data: { id: "eqA", empresaId: "e1", nome: "Equipe Norte", liderId: "tBruna", membros: { connect: [{ id: "tBruna" }, { id: "tDiego" }] } } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Mercado Exemplo", cpfCnpj: "1" } });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-0001", clienteId: "c1", criadoPorId: "uA", descricao: "Manutenção", status: "EM_ANDAMENTO" } });
    const atividade = (id: string, tecnicoId: string) => ({ id, empresaId: "e1", ordemServicoId: "os1", titulo: "Corretiva", tecnicoId, status: "EM_ANDAMENTO", iniciadaEm: horas(-1), dataAgendada: horas(-1) });
    await prisma.atividadeOs.createMany({ data: [atividade("aDiego", "tDiego"), atividade("aEduardo", "tEduardo"), atividade("aBruna", "tBruna")] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(() => { push.envios.length = 0; });

  it("Configurações: só quem gerencia Configurações; cria na ordem, com quem atende (só pessoa do escritório); nada se apaga", async () => {
    comoDiego();
    expect((await chamar("configuracoes/conversa/setores", "PUT", {}, { setores: [] })).status).toBe(403);
    comoAdmin();
    // técnico não atende setor
    expect((await chamar("configuracoes/conversa/setores", "PUT", {}, { setores: [{ nome: "Financeiro", ativo: true, atendentes: ["uDiego"] }] })).status).toBe(400);
    expect((await chamar("configuracoes/conversa/setores", "PUT", {}, { setores: [{ nome: "RH", ativo: true, atendentes: [] }, { nome: "rh", ativo: true, atendentes: [] }] })).json.erro).toBe("Dois setores com o mesmo nome.");
    const r = await chamar("configuracoes/conversa/setores", "PUT", {}, { setores: [
      { nome: "  Financeiro ", ativo: true, atendentes: ["uFin", "uFin2"] },
      { nome: "RH", ativo: true, atendentes: ["uRH"] },
      { nome: "Compras", ativo: false, atendentes: [] },
    ] });
    expect(r.status).toBe(200);
    expect(r.json.setores.map((s: any) => [s.nome, s.ativo, s.atendentes.sort()])).toEqual([["Financeiro", true, ["uFin", "uFin2"]], ["RH", true, ["uRH"]], ["Compras", false, []]]);
    expect(r.json.pessoas.map((p: any) => p.id)).not.toContain("uDiego");
    for (const s of r.json.setores) S[s.nome] = s.id;
    // reordenar e trocar quem atende; o setor que não vem na lista continua lá (nada se apaga)
    const r2 = await chamar("configuracoes/conversa/setores", "PUT", {}, { setores: [
      { id: S.RH, nome: "RH", ativo: true, atendentes: ["uRH"] }, { id: S.Financeiro, nome: "Financeiro", ativo: true, atendentes: ["uFin", "uFin2"] },
    ] });
    expect(r2.json.setores.map((s: any) => s.nome)).toEqual(["RH", "Financeiro", "Compras"]);
    await chamar("configuracoes/conversa/setores", "PUT", {}, { setores: [
      { id: S.Financeiro, nome: "Financeiro", ativo: true, atendentes: ["uFin", "uFin2"] }, { id: S.RH, nome: "RH", ativo: true, atendentes: ["uRH"] },
      { id: S.Compras, nome: "Compras", ativo: false, atendentes: [] },
    ] });
    // outra empresa não mexe nos setores daqui
    escritorio("uX", "ADMIN", "e2")();
    expect((await chamar("configuracoes/conversa/setores", "PUT", {}, { setores: [{ id: S.RH, nome: "Invadido", ativo: true, atendentes: [] }] })).status).toBe(400);
    expect((await chamar("configuracoes/conversa/setores")).json.setores).toEqual([]);
  });

  it("o app: a lista curta com os setores ativos na ordem (o inativo sem conversa não aparece); sem setores, só a principal", async () => {
    comoDiego();
    expect((await lista()).map((c) => [c.chave, c.nome])).toEqual([
      ["principal", "Escritório"], [`setor:${S.Financeiro}`, "Financeiro"], [`setor:${S.RH}`, "RH"], ["encarregado", "Meu encarregado"],
    ]);
    comoTec("uXavier", "tXavier", "e2");
    expect((await lista()).map((c) => c.chave)).toEqual(["principal"]);
    expect((await conversaApp(`setor:${S.Financeiro}`)).status).toBe(404);
  });

  it("o técnico escreve ao Financeiro: só quem atende vê (o RH, o operador e o líder não); quem atende responde; push só de um lado para o outro", async () => {
    comoDiego();
    expect((await sync([msg("sem-os", { clientId: "d-1", texto: "Meu holerite veio errado.", canal: "SETOR", setorId: S.Financeiro })]))[0]).toMatchObject({ ok: true, status: 201 });
    expect(textos((await conversaApp(`setor:${S.Financeiro}`)).json.mensagens)).toEqual(["Meu holerite veio errado."]);
    expect(textos((await conversaApp()).json.mensagens)).not.toContain("Meu holerite veio errado.");
    expect(textos((await conversaApp(`setor:${S.RH}`)).json.mensagens)).toEqual([]);
    // setor sem o canal: o formato recusa
    expect((await sync([msg("sem-os", { clientId: "d-x", texto: "x", canal: "SETOR" })]))[0]).toMatchObject({ ok: false, status: 400 });

    comoFin();
    const l = (await chamar("conversas/pessoas", "GET", {}, undefined, `?setor=${S.Financeiro}`)).json;
    expect(l.setores.map((s: any) => [s.nome, s.naoLidas])).toEqual([["Financeiro", 1]]);
    expect(l.pessoas.find((p: any) => p.usuarioId === "uDiego")).toMatchObject({ naoLidas: 1, ultima: { texto: "Meu holerite veio errado." } });
    // a lista principal não traz a mensagem de setor
    expect((await chamar("conversas/pessoas")).json.pessoas.find((p: any) => p.usuarioId === "uDiego").ultima?.texto ?? null).not.toBe("Meu holerite veio errado.");
    const c = await pessoaSetor("uDiego", S.Financeiro);
    expect(c.json).toMatchObject({ setor: { nome: "Financeiro", ativo: true }, somenteLeitura: false });
    expect(textos(c.json.mensagens)).toEqual(["Meu holerite veio errado."]);
    expect(await prisma.osComentario.findFirst({ where: { clientId: "d-1" }, select: { lidaPorId: true } })).toEqual({ lidaPorId: "uFin" });
    for (const quem of [comoRH, comoOp]) {
      quem();
      expect(await pessoaSetor("uDiego", S.Financeiro)).toMatchObject({ status: 403, json: { erro: MSG_NAO_ATENDE } });
      expect((await chamar("conversas/pessoas", "GET", {}, undefined, `?setor=${S.Financeiro}`)).status).toBe(403);
    }
    // o líder do Diego não tem a conversa de setor dele
    comoTec("uBruna", "tBruna");
    expect((await lista()).map((c) => c.chave)).not.toContain(`setor-${S.Financeiro}`);
    expect(textos((await conversaApp("equipe:uDiego")).json.mensagens)).not.toContain("Meu holerite veio errado.");

    // quem atende responde; o RH não escreve no Financeiro
    comoFin();
    const resp = await chamar("conversas/pessoas/[usuarioId]", "POST", { usuarioId: "uDiego" }, { texto: "Vamos corrigir na próxima folha.", setorId: S.Financeiro });
    expect(resp.status).toBe(201);
    comoRH();
    expect((await chamar("conversas/pessoas/[usuarioId]", "POST", { usuarioId: "uDiego" }, { texto: "x", setorId: S.Financeiro })).status).toBe(403);
    comoDiego();
    const ms = (await conversaApp(`setor:${S.Financeiro}`)).json;
    expect(ms.conversa).toMatchObject({ id: S.Financeiro, nome: "Financeiro" });
    expect(ms.mensagens.map((m: any) => [m.texto, m.autor, m.para ?? null])).toEqual([["Meu holerite veio errado.", "uDiego", null], ["Vamos corrigir na próxima folha.", "uFin", null]]);

    const { notificarMensagem } = await import("@/lib/push/eventos");
    const doDiego = await prisma.osComentario.findFirst({ where: { clientId: "d-1" } });
    await notificarMensagem({ empresaId: "e1", comentarioId: doDiego.id, osId: null, autorId: "uDiego", paraUsuarioId: null, origem: "APP", texto: doDiego.texto, canal: "SETOR", setorId: S.Financeiro });
    const doFin = await prisma.osComentario.findFirst({ where: { texto: "Vamos corrigir na próxima folha." } });
    await notificarMensagem({ empresaId: "e1", comentarioId: doFin.id, osId: null, autorId: "uFin", paraUsuarioId: "uDiego", origem: "ESCRITORIO", texto: doFin.texto, canal: "SETOR", setorId: S.Financeiro });
    expect(push.envios.map((p) => [p.usuarios.sort(), p.mensagem.url])).toEqual([
      [["uFin", "uFin2"], `/conversas?pessoa=uDiego&setor=${S.Financeiro}`],
      [["uDiego"], `/tecnico?ver=chat&c=setor%3A${S.Financeiro}`],
    ]);
    expect(push.envios[1].mensagem.titulo).toBe("Financeiro");
  });

  it("o ✓✓ é do outro lado: outro atendente (ou o admin) abrir a conversa não marca como lida a resposta de quem atende", async () => {
    comoFin2();
    await pessoaSetor("uDiego", S.Financeiro);
    comoAdmin();
    await pessoaSetor("uDiego", S.Financeiro);
    expect(await prisma.osComentario.findFirst({ where: { texto: "Vamos corrigir na próxima folha." }, select: { lidaEm: true } })).toEqual({ lidaEm: expect.any(Date) });
    // (já lida pelo Diego no teste anterior); uma nova do uFin, aberta só pelo uFin2: continua sem ✓✓
    comoFin();
    await chamar("conversas/pessoas/[usuarioId]", "POST", { usuarioId: "uDiego" }, { texto: "Confirme a conta bancária.", setorId: S.Financeiro });
    comoFin2();
    // a mensagem de outro atendente não conta como "por ler" para quem atende (só o que o técnico escreveu)
    const lista2 = (await chamar("conversas/pessoas", "GET", {}, undefined, `?setor=${S.Financeiro}`)).json;
    expect(lista2.pessoas.find((p: any) => p.usuarioId === "uDiego").naoLidas).toBe(0);
    expect(lista2.setores.find((s: any) => s.id === S.Financeiro).naoLidas).toBe(0);
    await pessoaSetor("uDiego", S.Financeiro);
    expect(await prisma.osComentario.findFirst({ where: { texto: "Confirme a conta bancária." }, select: { lidaEm: true } })).toEqual({ lidaEm: null });
  });

  it("setor inativo: ninguém escreve (409); a conversa com histórico aparece no app só para leitura", async () => {
    await prisma.osComentario.create({ data: { id: "m-velho", clientId: "k-velho", empresaId: "e1", usuarioId: "uDiego", autorNome: "uDiego", origem: "APP", texto: "Pedido de botas.", canal: "SETOR", setorId: S.Compras } });
    comoDiego();
    expect((await sync([msg("sem-os", { clientId: "d-c", texto: "E as botas?", canal: "SETOR", setorId: S.Compras })]))[0]).toMatchObject({ ok: false, status: 409, erro: MSG_SETOR_INATIVO });
    const compras = (await lista()).find((c) => c.chave === `setor:${S.Compras}`);
    expect(compras).toMatchObject({ nome: "Compras", detalhe: "Inativo", somenteLeitura: true });
    const c = await conversaApp(`setor:${S.Compras}`);
    expect(c.json).toMatchObject({ somenteLeitura: true });
    expect(textos(c.json.mensagens)).toEqual(["Pedido de botas."]);
    comoAdmin();
    expect((await chamar("conversas/pessoas/[usuarioId]", "POST", { usuarioId: "uDiego" }, { texto: "x", setorId: S.Compras })).json.erro).toBe(MSG_SETOR_INATIVO);
    expect((await pessoaSetor("uDiego", S.Compras)).json).toMatchObject({ somenteLeitura: true, setor: { ativo: false } });
  });

  it("privacidade na OS: a de setor com OS só para o técnico, quem atende e o admin (o colega da OS, o líder e o operador não; nem no contador)", async () => {
    comoDiego();
    expect((await sync([msg("aDiego", { clientId: "d-os", texto: "Adiantamento para a peça da OS-0001.", canal: "SETOR", setorId: S.Financeiro })]))[0]).toMatchObject({ ok: true, status: 201 });
    const naOs = async (u: string, t: string, a: string) => { comoTec(u, t); return textos((await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: a })).json.execucao.comentarios); };
    const T = "Adiantamento para a peça da OS-0001.";
    expect(await naOs("uDiego", "tDiego", "aDiego")).toContain(T);
    expect(await naOs("uEduardo", "tEduardo", "aEduardo")).not.toContain(T);
    expect(await naOs("uBruna", "tBruna", "aBruna")).not.toContain(T);
    for (const [quem, ve] of [[comoAdmin, true], [comoFin, true], [comoRH, false], [comoOp, false]] as const) {
      quem();
      expect(textos((await chamar("conversas/[osId]", "GET", { osId: "os1" })).json.mensagens).includes(T)).toBe(ve);
      expect(textos((await chamar("ordens/[id]/comentarios", "GET", { id: "os1" })).json.comentarios).includes(T)).toBe(ve);
    }
    const { contarComentariosNovos } = await import("@/lib/execucao/comentarios");
    expect((await contarComentariosNovos("e1", "uOp")).comentariosCampo).toBe(0);
    // a foto de setor nunca se vincula a equipamento: a mensagem também não aparece no histórico
    expect(await prisma.osComentario.findFirst({ where: { clientId: "d-os" }, select: { canal: true, setorId: true } })).toEqual({ canal: "SETOR", setorId: S.Financeiro });
  });

  it("transferir: registra de/para/quem/quando; o aviso nas duas conversas (o motivo só no escritório); push para quem atende o destino", async () => {
    comoOp();
    const r = await transferir("uDiego", { deSetorId: null, paraSetorId: S.RH, motivo: "Assunto de férias." });
    expect(r.status).toBe(201);
    expect(await prisma.conversaTransferencia.findFirst({ select: { conversaUsuarioId: true, deCanal: true, deSetorId: true, paraCanal: true, paraSetorId: true, porUsuarioId: true, porNome: true, motivo: true } }))
      .toEqual({ conversaUsuarioId: "uDiego", deCanal: "PRINCIPAL", deSetorId: null, paraCanal: "SETOR", paraSetorId: S.RH, porUsuarioId: "uOp", porNome: "uOp", motivo: "Assunto de férias." });
    // o aviso no celular de quem atende o destino (a rota agenda depois da resposta; aqui, direto)
    const { notificarTransferencia } = await import("@/lib/push/eventos");
    await notificarTransferencia({ empresaId: "e1", autorId: "uOp", dono: "uDiego", tecnico: "Diego Membro", setorId: S.RH });
    expect(push.envios.map((p) => [p.usuarios, p.mensagem.url, p.mensagem.corpo])).toEqual([[["uRH"], `/conversas?pessoa=uDiego&setor=${S.RH}`, "uOp: Conversa de Diego Membro passada para RH."]]);
    comoDiego();
    expect((await conversaApp()).json.avisos).toEqual([expect.objectContaining({ de: "Escritório", para: "RH", motivo: null, destino: `setor:${S.RH}` })]);
    expect((await conversaApp(`setor:${S.RH}`)).json.avisos).toEqual([expect.objectContaining({ de: "Escritório", para: "RH", motivo: null })]);
    comoRH();
    expect((await pessoaSetor("uDiego", S.RH)).json.avisos).toEqual([expect.objectContaining({ por: "uOp", motivo: "Assunto de férias." })]);
    // recusas: o mesmo canal, destino inativo, de um setor que não atende
    comoOp();
    expect((await transferir("uDiego", { deSetorId: null, paraSetorId: null })).status).toBe(400);
    expect((await transferir("uDiego", { deSetorId: null, paraSetorId: S.Compras })).json.erro).toBe(MSG_SETOR_INATIVO);
    expect((await transferir("uDiego", { deSetorId: S.Financeiro, paraSetorId: null })).status).toBe(403);
    // quem atende devolve do setor para a principal
    comoRH();
    expect((await transferir("uDiego", { deSetorId: S.RH, paraSetorId: null })).status).toBe(201);
    expect(await prisma.conversaTransferencia.count()).toBe(2);
    // outra empresa: a pessoa não existe
    escritorio("uX", "ADMIN", "e2")();
    expect((await transferir("uDiego", { deSetorId: null, paraSetorId: S.RH })).status).toBe(404);
    expect((await chamar("conversas/pessoas", "GET", {}, undefined, `?setor=${S.Financeiro}`)).status).toBe(403);
  });

  it("o ícone do topo conta as conversas de setor de quem atende; a barra do app soma os setores", async () => {
    const { pessoasNaoLidas } = await import("@/lib/chat/pessoas-servidor");
    comoDiego();
    await sync([msg("sem-os", { clientId: "d-2", texto: "Recebeu o comprovante?", canal: "SETOR", setorId: S.Financeiro })]);
    expect(await pessoasNaoLidas({ id: "uFin", empresaId: "e1", role: "OPERADOR", permissoes: TOTAIS } as any)).toBe(1);
    expect(await pessoasNaoLidas({ id: "uRH", empresaId: "e1", role: "OPERADOR", permissoes: TOTAIS } as any)).toBe(0);
    comoFin();
    await chamar("conversas/pessoas/[usuarioId]", "POST", { usuarioId: "uDiego" }, { texto: "Recebi, obrigado.", setorId: S.Financeiro });
    comoDiego();
    const fin = (await lista()).find((c) => c.chave === `setor:${S.Financeiro}`).naoLidas;
    expect(fin).toBe(1);
    const antes = (await chamar("tecnico/conversas/novidades")).json.naoLidas;
    await conversaApp(`setor:${S.Financeiro}`);
    expect((await chamar("tecnico/conversas/novidades")).json.naoLidas).toBe(antes - fin);
  });

  it("a lista do app sem N+1: o mesmo número de consultas com 3 ou 4 setores", async () => {
    const medir = async (f: () => Promise<unknown>) => {
      await f();
      await new Promise((r) => setTimeout(r, 100));
      consultas.length = 0;
      await f();
      await new Promise((r) => setTimeout(r, 100));
      return consultas.length;
    };
    comoDiego();
    const com3 = await medir(() => lista());
    await prisma.conversaSetor.create({ data: { empresaId: "e1", nome: "Diretoria", ordem: 9 } });
    expect((await lista()).map((c) => c.nome)).toContain("Diretoria");
    expect(await medir(() => lista())).toBe(com3);
    console.log(`CHAT-2B consultas: lista do app ${com3}`);
  });
});

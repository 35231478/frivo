/**
 * CHAT-2 (PR A) "Meu encarregado" no PostgreSQL REAL e pelas rotas reais (dados fictícios):
 *  - quem tem a conversa: técnico sem equipe ou equipe sem líder NÃO tem (nada de conversa órfã); o líder não tem a
 *    dele e vê a de cada membro; equipe inativa não conta; outra empresa nunca;
 *  - a conversa é separada: a mensagem do encarregado não aparece na principal, nem no escritório (lista, pessoa, OS);
 *  - quem escreve para quem: o técnico na dele; o líder na de um membro dele; fora disso, 403;
 *  - troca de líder: o novo vê o histórico e responde; o antigo deixa de ver;
 *  - privacidade na OS: a do encarregado com OS só para o técnico, o líder e o admin (nem contador para os demais);
 *  - push: só o líder (o técnico escreveu) / só o técnico (o líder escreveu), com o endereço da conversa certa;
 *  - o contador da barra do app soma a principal e as do encarregado; a lista sem N+1 (consultas medidas).
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/chat-2a-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";
import { MSG_FORA_DA_EQUIPE, MSG_SEM_ENCARREGADO } from "@/lib/chat/canais";
import { JPEG, dataUrl } from "./arquivos-exemplo";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_chat2a_${process.pid}`;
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
const comoAdmin = () => como({ id: "uA", name: "uA", email: "ua@exemplo.test", empresaId: "e1", role: "ADMIN", permissoes: TOTAIS, tecnicoId: null });
// Escritório com tudo, menos admin
const comoOperador = () => como({ id: "uO", name: "uO", email: "uo@exemplo.test", empresaId: "e1", role: "OPERADOR", permissoes: TOTAIS, tecnicoId: null });
const TEC: Record<string, [string, string]> = {
  bruna: ["uBruna", "tBruna"], diego: ["uDiego", "tDiego"], eduardo: ["uEduardo", "tEduardo"], fabio: ["uFabio", "tFabio"],
  gil: ["uGil", "tGil"], helena: ["uHelena", "tHelena"], ivo: ["uIvo", "tIvo"],
};
const comoTec = (quem: keyof typeof TEC | "xavier") => {
  const [id, tecnicoId] = quem === "xavier" ? ["uXavier", "tXavier"] : TEC[quem];
  como({ id, name: id, email: `${id.toLowerCase()}@exemplo.test`, empresaId: quem === "xavier" ? "e2" : "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId });
};

async function chamar(rota: string, metodo = "GET", params: Record<string, string> = {}, corpo?: unknown, qs = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${qs}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const conversa = (c?: string) => chamar("tecnico/conversas", "GET", {}, undefined, c ? `?c=${encodeURIComponent(c)}` : "");
const lista = async () => (await chamar("tecnico/conversas", "GET", {}, undefined, "?lista=1")).json.conversas as any[];
const sync = async (operacoes: unknown[]) => (await chamar("tecnico/sync", "POST", {}, { operacoes })).json.resultados as any[];
const msg = (atividadeId: string, dados: Record<string, unknown>) => ({ id: randomUUID(), tipo: "comentario", atividadeId, em: new Date().toISOString(), dados });
const textos = (ms: any[]) => ms.map((m) => m.texto);

describe.skipIf(!URL_PG)("CHAT-2A: Meu encarregado (PostgreSQL real)", () => {
  let prisma: any;
  const consultas: string[] = [];
  const agora = new Date();
  const horas = (h: number) => new Date(agora.getTime() + h * 3_600_000);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    const { PrismaClient } = await import("@prisma/client");
    prisma = new PrismaClient({ datasources: { db: { url } }, log: [{ emit: "event", level: "query" }] });
    prisma.$on("query", (e: { query: string }) => consultas.push(e.query));
    (globalThis as any).prisma = prisma;
    await Promise.all(["tecnico/conversas", "tecnico/conversas/novidades", "tecnico/sync", "tecnico/atividades/[atividadeId]", "conversas/pessoas", "conversas/pessoas/[usuarioId]", "conversas/[osId]", "ordens/[id]/comentarios", "tecnico/conversas/fotos/[fotoId]", "conversas/fotos/[fotoId]"]
      .map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Empresa Exemplo", cnpj: "12.345.678/0001-90", email: "contato@exemplo.test" },
      { id: "e2", nome: "Outra Empresa", cnpj: "98.765.432/0001-10", email: "outra@exemplo.test" },
    ] });
    const usuario = (id: string, empresaId = "e1", role = "TECNICO") => ({ id, empresaId, nome: id, email: `${id.toLowerCase()}@exemplo.test`, senha: "x", role });
    await prisma.usuario.createMany({ data: [usuario("uA", "e1", "ADMIN"), usuario("uO", "e1", "OPERADOR"),
      ...Object.values(TEC).map(([u]) => usuario(u)), usuario("uXavier", "e2")] });
    const nomes: Record<string, string> = { tBruna: "Bruna Líder", tDiego: "Diego Membro", tEduardo: "Eduardo Membro", tFabio: "Fábio Sem Equipe", tGil: "Gil Sem Líder", tHelena: "Helena Líder Nova", tIvo: "Ivo Novato" };
    await prisma.tecnico.createMany({ data: [
      ...Object.values(TEC).map(([u, t]) => ({ id: t, empresaId: "e1", nome: nomes[t], cpf: t, telefone: "1", email: `${u.toLowerCase()}@exemplo.test` })),
      { id: "tXavier", empresaId: "e2", nome: "Xavier Outra", cpf: "x", telefone: "1", email: "uxavier@exemplo.test" },
    ] });
    // A equipe da Bruna (ela mesma é membro); a do Gil sem líder; uma inativa da Helena com o Diego (não conta)
    await prisma.equipe.create({ data: { id: "eqA", empresaId: "e1", nome: "Equipe Norte", liderId: "tBruna", membros: { connect: [{ id: "tBruna" }, { id: "tDiego" }, { id: "tEduardo" }] } } });
    await prisma.equipe.create({ data: { id: "eqB", empresaId: "e1", nome: "Equipe Sem Líder", membros: { connect: [{ id: "tGil" }] } } });
    await prisma.equipe.create({ data: { id: "eqC", empresaId: "e1", nome: "Equipe Antiga", liderId: "tHelena", status: "INATIVA", membros: { connect: [{ id: "tDiego" }] } } });
    await prisma.equipe.create({ data: { id: "eqX", empresaId: "e2", nome: "Equipe Outra", liderId: "tXavier", membros: { connect: [{ id: "tXavier" }] } } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Mercado Exemplo", cpfCnpj: "1" } });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-0001", clienteId: "c1", criadoPorId: "uA", descricao: "Manutenção", status: "EM_ANDAMENTO" } });
    const atividade = (id: string, tecnicoId: string) => ({ id, empresaId: "e1", ordemServicoId: "os1", titulo: "Corretiva", tecnicoId, status: "EM_ANDAMENTO", iniciadaEm: horas(-1), dataAgendada: horas(-1) });
    await prisma.atividadeOs.createMany({ data: [atividade("aBruna", "tBruna"), atividade("aDiego", "tDiego"), atividade("aEduardo", "tEduardo")] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(() => { push.envios.length = 0; });

  it("quem tem a conversa: sem equipe ou equipe sem líder, só a principal (a tela de sempre); o membro tem 'Meu encarregado'; o líder vê a equipe e não tem a dele", async () => {
    comoTec("fabio");
    expect((await lista()).map((c) => c.chave)).toEqual(["principal"]);
    expect(await conversa("encarregado")).toMatchObject({ status: 403, json: { erro: MSG_SEM_ENCARREGADO } });
    comoTec("gil");
    expect((await lista()).map((c) => c.chave)).toEqual(["principal"]);
    // a conversa principal já traz a lista (só ela): o app fica na tela de sempre
    expect((await conversa()).json.conversas.map((c: any) => c.chave)).toEqual(["principal"]);

    comoTec("diego");
    // a equipe inativa (líder Helena) não conta
    expect(await lista()).toEqual([
      { chave: "principal", nome: "Escritório", detalhe: null, imagem: null, naoLidas: 0 },
      { chave: "encarregado", nome: "Meu encarregado", detalhe: "Bruna Líder", imagem: null, naoLidas: 0 },
    ]);
    // a líder da equipe INATIVA não atende ninguém por ela
    comoTec("helena");
    expect((await lista()).map((c) => c.chave)).toEqual(["principal"]);
    comoTec("bruna");
    expect((await lista()).map((c) => [c.chave, c.nome, c.detalhe])).toEqual([
      ["principal", "Escritório", null], ["equipe:uDiego", "Diego Membro", "Equipe"], ["equipe:uEduardo", "Eduardo Membro", "Equipe"],
    ]);
    expect(await conversa("encarregado")).toMatchObject({ status: 403, json: { erro: MSG_SEM_ENCARREGADO } });
    expect(await conversa("equipe:uFabio")).toMatchObject({ status: 403, json: { erro: MSG_FORA_DA_EQUIPE } });
    // outra empresa: o líder de lá não enxerga ninguém daqui
    comoTec("xavier");
    expect((await lista()).map((c) => c.chave)).toEqual(["principal"]);
    expect((await conversa("equipe:uDiego")).status).toBe(403);
  });

  it("o técnico escreve ao encarregado (sem OS): só nessa conversa — nem na principal, nem no escritório; o líder vê não lida, lê e o técnico ganha o ✓✓", async () => {
    comoTec("diego");
    const r = await sync([msg("sem-os", { clientId: "d-1", texto: "Preciso de folga na sexta.", canal: "ENCARREGADO" })]);
    expect(r[0]).toMatchObject({ ok: true, status: 201 });
    // reenviar a mesma gravação não duplica
    await sync([msg("sem-os", { clientId: "d-1", texto: "Preciso de folga na sexta.", canal: "ENCARREGADO" })]);
    expect(await prisma.osComentario.count({ where: { clientId: "d-1" } })).toBe(1);
    expect(await prisma.osComentario.findFirst({ where: { clientId: "d-1" }, select: { canal: true, paraUsuarioId: true } })).toEqual({ canal: "ENCARREGADO", paraUsuarioId: null });

    expect(textos((await conversa("encarregado")).json.mensagens)).toEqual(["Preciso de folga na sexta."]);
    expect(textos((await conversa()).json.mensagens)).not.toContain("Preciso de folga na sexta.");
    // o escritório (até o admin) não vê na lista por pessoa nem na conversa da pessoa
    comoAdmin();
    const pessoa = (await chamar("conversas/pessoas")).json.pessoas.find((p: any) => p.usuarioId === "uDiego");
    expect(pessoa?.ultima?.texto ?? null).not.toBe("Preciso de folga na sexta.");
    expect(pessoa?.naoLidas ?? 0).toBe(0);
    expect(textos((await chamar("conversas/pessoas/[usuarioId]", "GET", { usuarioId: "uDiego" })).json.mensagens)).not.toContain("Preciso de folga na sexta.");
    // o Eduardo (mesma equipe) não vê a do Diego
    comoTec("eduardo");
    expect(textos((await conversa("encarregado")).json.mensagens)).toEqual([]);

    comoTec("bruna");
    expect((await lista()).find((c) => c.chave === "equipe:uDiego").naoLidas).toBe(1);
    const lida = await conversa("equipe:uDiego");
    expect(lida.json.mensagens).toMatchObject([{ texto: "Preciso de folga na sexta.", autor: "uDiego", papel: "tecnico", canal: "ENCARREGADO" }]);
    expect(lida.json.conversa).toMatchObject({ id: "equipe:uDiego", nome: "Diego Membro" });
    expect((await lista()).find((c) => c.chave === "equipe:uDiego").naoLidas).toBe(0);
    expect(await prisma.osComentario.findFirst({ where: { clientId: "d-1" }, select: { lidaPorId: true } })).toEqual({ lidaPorId: "uBruna" });
  });

  it("quem escreve para quem: o líder responde na conversa do membro; fora da equipe dele (ou um membro 'para' outro), recusado", async () => {
    comoTec("bruna");
    const r = await sync([msg("sem-os", { clientId: "b-1", texto: "Pode, combinado.", canal: "ENCARREGADO", paraUsuarioId: "uDiego" })]);
    expect(r[0]).toMatchObject({ ok: true, status: 201 });
    expect((await sync([msg("sem-os", { clientId: "b-2", texto: "Oi", canal: "ENCARREGADO", paraUsuarioId: "uFabio" })]))[0]).toMatchObject({ ok: false, status: 403, erro: MSG_FORA_DA_EQUIPE });
    // a líder escrevendo para si mesma (sem destinatário): ela não tem encarregado
    expect((await sync([msg("sem-os", { clientId: "b-3", texto: "Oi", canal: "ENCARREGADO" })]))[0]).toMatchObject({ ok: false, status: 403, erro: MSG_SEM_ENCARREGADO });
    comoTec("diego");
    expect((await sync([msg("sem-os", { clientId: "d-x", texto: "Oi", canal: "ENCARREGADO", paraUsuarioId: "uEduardo" })]))[0]).toMatchObject({ ok: false, status: 403, erro: MSG_FORA_DA_EQUIPE });
    // destinatário fora da conversa do encarregado: o formato recusa
    expect((await sync([msg("sem-os", { clientId: "d-y", texto: "Oi", paraUsuarioId: "uEduardo" })]))[0]).toMatchObject({ ok: false, status: 400 });
    expect(await prisma.osComentario.count({ where: { clientId: { in: ["b-2", "b-3", "d-x", "d-y"] } } })).toBe(0);

    const ms = (await conversa("encarregado")).json.mensagens;
    expect(ms.map((m: any) => [m.texto, m.autor, m.papel ?? null, m.meu])).toEqual([
      ["Preciso de folga na sexta.", "uDiego", "tecnico", true], ["Pode, combinado.", "uBruna", "encarregado", false],
    ]);
    // a do líder não aparece "para Diego" (a conversa já é dele)
    expect(ms[1].para ?? null).toBeNull();
    comoTec("eduardo");
    expect(textos((await conversa("encarregado")).json.mensagens)).toEqual([]);
  });

  it("privacidade na OS: a do encarregado com OS só aparece para o técnico, o líder e o admin (o colega da OS e o escritório não; nem no contador)", async () => {
    // o tempo real do colega da mesma OS não sente a mensagem (nem acorda a tela dele)
    comoTec("eduardo");
    const marcaDoColega = (await chamar("tecnico/conversas/novidades")).json.marca;
    comoTec("diego");
    expect((await sync([msg("aDiego", { clientId: "d-os", texto: "Na OS-0001 falta a peça.", canal: "ENCARREGADO" })]))[0]).toMatchObject({ ok: true, status: 201 });
    comoTec("eduardo");
    expect((await chamar("tecnico/conversas/novidades")).json.marca).toBe(marcaDoColega);
    comoTec("diego");
    expect(await prisma.osComentario.findFirst({ where: { clientId: "d-os" }, select: { ordemServicoId: true, canal: true } })).toEqual({ ordemServicoId: "os1", canal: "ENCARREGADO" });
    const naOs = async (quem: keyof typeof TEC, atividadeId: string) => { comoTec(quem); return textos((await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId })).json.execucao.comentarios); };
    expect(await naOs("diego", "aDiego")).toContain("Na OS-0001 falta a peça.");
    expect(await naOs("bruna", "aBruna")).toContain("Na OS-0001 falta a peça.");
    expect(await naOs("eduardo", "aEduardo")).not.toContain("Na OS-0001 falta a peça.");
    // a conversa principal do Diego não a traz (é da do encarregado)
    comoTec("diego");
    expect(textos((await conversa()).json.mensagens)).not.toContain("Na OS-0001 falta a peça.");

    comoAdmin();
    expect(textos((await chamar("conversas/[osId]", "GET", { osId: "os1" })).json.mensagens)).toContain("Na OS-0001 falta a peça.");
    expect(textos((await chamar("ordens/[id]/comentarios", "GET", { id: "os1" })).json.comentarios)).toContain("Na OS-0001 falta a peça.");
    comoOperador();
    expect(textos((await chamar("conversas/[osId]", "GET", { osId: "os1" })).json.mensagens)).not.toContain("Na OS-0001 falta a peça.");
    expect(textos((await chamar("ordens/[id]/comentarios", "GET", { id: "os1" })).json.comentarios)).not.toContain("Na OS-0001 falta a peça.");
    // nem contador: o sino do escritório e a lista de conversas por OS não contam a do encarregado
    // a foto inteira (ampliar) da mensagem do encarregado com OS: o técnico, a líder e o admin; o colega da OS e o operador não
    comoTec("diego");
    const FOTO = dataUrl("image/jpeg", JPEG);
    expect((await sync([msg("aDiego", { clientId: "d-foto", texto: "Foto da peça", foto: FOTO, miniatura: FOTO, canal: "ENCARREGADO" })]))[0]).toMatchObject({ ok: true, status: 201 });
    const foto = await prisma.osComentarioFoto.findFirst({ where: { comentario: { clientId: "d-foto" } } });
    expect(foto.equipamentoId).toBeNull(); // nunca vinculada a equipamento
    const verFoto = async (quem: keyof typeof TEC) => { comoTec(quem); return (await chamar("tecnico/conversas/fotos/[fotoId]", "GET", { fotoId: foto.id })).status; };
    expect([await verFoto("diego"), await verFoto("bruna")]).toEqual([200, 200]);
    expect(await verFoto("eduardo")).not.toBe(200);
    comoAdmin();
    expect((await chamar("conversas/fotos/[fotoId]", "GET", { fotoId: foto.id })).status).toBe(200);
    comoOperador();
    expect((await chamar("conversas/fotos/[fotoId]", "GET", { fotoId: foto.id })).status).not.toBe(200);
    const { contarComentariosNovos } = await import("@/lib/execucao/comentarios");
    expect((await contarComentariosNovos("e1", "uO")).comentariosCampo).toBe(0);
    const os = (await chamar("conversas")).json.conversas.find((c: any) => c.osId === "os1");
    expect(os?.naoLidas ?? 0).toBe(0);
  });

  it("push: o técnico escreveu → só os líderes dele (abre a conversa do membro); o líder escreveu → só o técnico (abre 'Meu encarregado')", async () => {
    const { notificarMensagem } = await import("@/lib/push/eventos");
    const m = (clientId: string) => prisma.osComentario.findFirst({ where: { clientId } });
    const doDiego = await m("d-1");
    await notificarMensagem({ empresaId: "e1", comentarioId: doDiego.id, osId: null, autorId: "uDiego", paraUsuarioId: null, origem: "APP", texto: doDiego.texto, canal: "ENCARREGADO" });
    const daBruna = await m("b-1");
    await notificarMensagem({ empresaId: "e1", comentarioId: daBruna.id, osId: null, autorId: "uBruna", paraUsuarioId: "uDiego", origem: "APP", texto: daBruna.texto, canal: "ENCARREGADO" });
    const comOs = await m("d-os");
    await notificarMensagem({ empresaId: "e1", comentarioId: comOs.id, osId: "os1", autorId: "uDiego", paraUsuarioId: null, origem: "APP", texto: comOs.texto, canal: "ENCARREGADO" });
    expect(push.envios.map((p) => [p.usuarios, p.alcance, p.mensagem.url, p.mensagem.tag])).toEqual([
      [["uBruna"], "pessoal", "/tecnico?ver=chat&c=equipe%3AuDiego", "conversa-encarregado-uDiego"],
      [["uDiego"], "pessoal", "/tecnico?ver=chat&c=encarregado", "conversa-encarregado"],
      // com OS: também só a líder (nunca o colega da OS nem o escritório)
      [["uBruna"], "pessoal", "/tecnico?ver=chat&c=equipe%3AuDiego", "conversa-encarregado-uDiego"],
    ]);
    expect(push.envios[1].mensagem.titulo).toContain("Meu encarregado");
    // sem líder: nenhum aviso
    push.envios.length = 0;
    await notificarMensagem({ empresaId: "e1", comentarioId: doDiego.id, osId: null, autorId: "uGil", paraUsuarioId: null, origem: "APP", texto: "x", canal: "ENCARREGADO" });
    expect(push.envios).toEqual([]);
  });

  it("o contador da barra do app soma a principal e as do encarregado", async () => {
    // uma do escritório para o Diego, não lida; e uma nova da líder
    await prisma.osComentario.create({ data: { id: "m-esc", clientId: "k-esc", empresaId: "e1", usuarioId: "uA", autorNome: "Ana Escritório", origem: "ESCRITORIO", paraUsuarioId: "uDiego", texto: "Confirma o horário?" } });
    comoTec("bruna");
    await sync([msg("sem-os", { clientId: "b-4", texto: "Amanhã às 8h.", canal: "ENCARREGADO", paraUsuarioId: "uDiego" })]);
    comoTec("diego");
    const n = (await chamar("tecnico/conversas/novidades")).json.naoLidas;
    const l = await lista();
    expect(l.map((c) => [c.chave, c.naoLidas])).toEqual([["principal", 1], ["encarregado", 1]]);
    expect(n).toBe(2);
    // com dois líderes, o outro pode ter lido antes (o ✓✓ já está gravado): ler aqui não muda o ✓✓, só a leitura dele
    await prisma.osComentario.updateMany({ where: { clientId: "b-4" }, data: { lidaEm: new Date(), lidaPorId: "uHelena" } });
    const antes = (await chamar("tecnico/conversas/novidades")).json.marca;
    await conversa("encarregado");
    // ler a do encarregado muda a marca do tempo real: a barra se atualiza sem esperar outra mensagem
    const depois = await chamar("tecnico/conversas/novidades", "GET", {}, undefined, `?desde=${encodeURIComponent(antes)}`);
    expect(depois.json).toMatchObject({ mudou: true, naoLidas: 1 });
  });

  it("saiu da equipe: a conversa some da lista e as não lidas dela não contam na barra (nada órfão)", async () => {
    comoTec("bruna");
    await sync([msg("sem-os", { clientId: "b-5", texto: "Confirme a escala de sábado.", canal: "ENCARREGADO", paraUsuarioId: "uDiego" })]);
    comoTec("diego");
    expect((await chamar("tecnico/conversas/novidades")).json.naoLidas).toBe(2);
    await prisma.equipe.update({ where: { id: "eqA" }, data: { membros: { disconnect: [{ id: "tDiego" }] } } });
    try {
      expect((await lista()).map((c) => c.chave)).toEqual(["principal"]);
      expect((await chamar("tecnico/conversas/novidades")).json.naoLidas).toBe(1);
      expect(await conversa("encarregado")).toMatchObject({ status: 403, json: { erro: MSG_SEM_ENCARREGADO } });
    } finally {
      await prisma.equipe.update({ where: { id: "eqA" }, data: { membros: { connect: [{ id: "tDiego" }] } } });
    }
    await conversa("encarregado");
  });

  it("troca de líder: a líder nova vê o histórico e responde; a antiga deixa de ver", async () => {
    await prisma.equipe.update({ where: { id: "eqA" }, data: { liderId: "tHelena", membros: { connect: [{ id: "tHelena" }] } } });
    try {
      comoTec("helena");
      expect((await lista()).map((c) => c.chave)).toEqual(["principal", "equipe:uBruna", "equipe:uDiego", "equipe:uEduardo"]);
      const h = await conversa("equipe:uDiego");
      expect(textos(h.json.mensagens)).toEqual(expect.arrayContaining(["Preciso de folga na sexta.", "Pode, combinado.", "Na OS-0001 falta a peça."]));
      // o balão sempre diz quem falou: a resposta antiga continua da Bruna
      expect(h.json.mensagens.find((m: any) => m.texto === "Pode, combinado.")).toMatchObject({ autor: "uBruna", papel: "encarregado" });
      expect((await sync([msg("sem-os", { clientId: "h-1", texto: "Assumi a equipe.", canal: "ENCARREGADO", paraUsuarioId: "uDiego" })]))[0]).toMatchObject({ ok: true });
      comoTec("bruna");
      // agora a Bruna é membro: tem "Meu encarregado" e não vê mais a do Diego
      expect((await lista()).map((c) => c.chave)).toEqual(["principal", "encarregado"]);
      expect((await conversa("equipe:uDiego")).status).toBe(403);
      expect(textos((await conversa("encarregado")).json.mensagens)).toEqual([]);
      comoTec("diego");
      expect((await lista()).find((c) => c.chave === "encarregado").detalhe).toBe("Helena Líder Nova");
      expect(textos((await conversa("encarregado")).json.mensagens)).toContain("Assumi a equipe.");
    } finally {
      await prisma.equipe.update({ where: { id: "eqA" }, data: { liderId: "tBruna", membros: { disconnect: [{ id: "tHelena" }] } } });
    }
  });

  it("a lista e o tempo real sem N+1: o mesmo número de consultas com 2 ou 3 membros na equipe", async () => {
    const medir = async (f: () => Promise<unknown>) => {
      await f(); // aquece (imports, conexões)
      await new Promise((r) => setTimeout(r, 100));
      consultas.length = 0;
      await f();
      await new Promise((r) => setTimeout(r, 100));
      return consultas.length;
    };
    comoTec("bruna");
    const listaCom2 = await medir(() => lista());
    const novidadesCom2 = await medir(() => chamar("tecnico/conversas/novidades"));
    await prisma.equipe.update({ where: { id: "eqA" }, data: { membros: { connect: [{ id: "tIvo" }] } } });
    try {
      expect((await lista()).map((c) => c.chave)).toContain("equipe:uIvo");
      expect(await medir(() => lista())).toBe(listaCom2);
      expect(await medir(() => chamar("tecnico/conversas/novidades"))).toBe(novidadesCom2);
    } finally {
      await prisma.equipe.update({ where: { id: "eqA" }, data: { membros: { disconnect: [{ id: "tIvo" }] } } });
    }
    console.log(`CHAT-2A consultas: lista ${listaCom2}, tempo real ${novidadesCom2}`);
  });
});

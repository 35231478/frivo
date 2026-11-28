/**
 * NOTIFICAÇÕES DO COLABORADOR DEFINIDAS PELA GESTÃO — PostgreSQL real, pelas rotas e pelo envio de verdade (o serviço
 * de push é simulado: `web-push`; as chaves são fictícias):
 *  - os 3 estados no ENVIO: obrigatório envia mesmo com a preferência antiga desligada; desligado nunca; opcional, a
 *    preferência; o escritório segue com a dele; cada empresa com a sua regra;
 *  - Perfil › Notificações (a rota): obrigatório ligado e travado, desligado some, o técnico só muda o opcional;
 *  - quem configura: Configurações › Gerenciar (o técnico não); só os avisos do app e só os 3 estados;
 *  - a detecção: com aviso obrigatório e sem inscrição que receba (nunca ativou, recusada de vez) aparece, com os dias;
 *    no Painel de Pendências (quem vê Equipes) e no filtro da lista de colaboradores; outra empresa não entra.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/notificacoes-gestao-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_notif_gestao_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const h = vi.hoisted(() => ({ sessao: null as any, enviados: [] as { endpoint: string; tipo?: string }[] }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => h.sessao) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("web-push", () => ({
  default: { setVapidDetails: vi.fn(), sendNotification: vi.fn(async (sub: { endpoint: string }) => { h.enviados.push({ endpoint: sub.endpoint }); }) },
}));
const CHAVES = { VAPID_PUBLIC_KEY: "BPublicaFicticia", VAPID_PRIVATE_KEY: "privadaFicticia", VAPID_SUBJECT: "mailto:contato@exemplo.com" };
const ligar = () => Object.assign(process.env, CHAVES);
const desligar = () => { for (const k of Object.keys(CHAVES)) delete process.env[k]; };

const como = (id: string, empresaId = "e1", role = "TECNICO", tecnicoId: string | null = null) => {
  h.sessao = { user: { id, empresaId, role, tecnicoId, permissoes: role === "TECNICO" ? PRESETS.TECNICO : permissoesTotais() } };
};
async function rota(mod: string, metodo: string, corpo?: unknown) {
  const m = await import(/* @vite-ignore */ `@/app/api/${mod}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const r: Response = await m[metodo](req);
  return { status: r.status, json: await r.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("notificações do colaborador definidas pela gestão (PostgreSQL real)", () => {
  let prisma: any;
  let enviarPush: typeof import("@/lib/push/servidor").enviarPush;
  let colaboradoresSemNotificacao: typeof import("@/lib/push/sem-notificacoes-server").colaboradoresSemNotificacao;
  const regras = (empresaId: string, appPushRegras: unknown) => prisma.configuracao.update({ where: { empresaId }, data: { appPushRegras } });
  const pref = (usuarioId: string, valor: Record<string, boolean>) => prisma.preferenciaUsuario.upsert({
    where: { usuarioId_chave: { usuarioId, chave: "push:tipos" } }, create: { usuarioId, chave: "push:tipos", valor }, update: { valor },
  });
  const quemRecebe = async (tipo: string, usuarios: string[], empresaId = "e1") => {
    h.enviados.length = 0;
    await enviarPush({ empresaId, tipo: tipo as never, alcance: "pessoal", usuarios, chave: `${tipo}:${Math.random()}`, mensagem: { titulo: "t", corpo: "c", url: "/" } as never });
    return [...new Set(h.enviados.map((e) => e.endpoint.replace("https://push.exemplo/", "")))].sort();
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ enviarPush } = await import("@/lib/push/servidor"));
    ({ colaboradoresSemNotificacao } = await import("@/lib/push/sem-notificacoes-server"));
    await Promise.all(["push/preferencias", "configuracoes"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima", cnpj: "1", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "2", email: "o@x.com" }] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    const dezDiasAtras = new Date(Date.now() - 10 * 86_400_000);
    await prisma.usuario.createMany({ data: [
      { id: "uJoao", empresaId: "e1", nome: "João", email: "joao@x.com", senha: "x", role: "TECNICO", criadoEm: dezDiasAtras },   // ativou
      { id: "uMaria", empresaId: "e1", nome: "Maria", email: "maria@x.com", senha: "x", role: "TECNICO", criadoEm: dezDiasAtras }, // nunca ativou
      { id: "uPedro", empresaId: "e1", nome: "Pedro", email: "pedro@x.com", senha: "x", role: "TECNICO", criadoEm: dezDiasAtras }, // recusada de vez
      { id: "uAna", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" },                                   // escritório
      { id: "uOutro", empresaId: "e2", nome: "Outro", email: "outro@x.com", senha: "x", role: "TECNICO", criadoEm: dezDiasAtras },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "tJoao", empresaId: "e1", nome: "João", cpf: "1", telefone: "1", email: "joao@x.com" },
      { id: "tMaria", empresaId: "e1", nome: "Maria", cpf: "2", telefone: "2", email: "maria@x.com" },
      { id: "tPedro", empresaId: "e1", nome: "Pedro", cpf: "3", telefone: "3", email: "pedro@x.com" },
      { id: "tOutro", empresaId: "e2", nome: "Outro", cpf: "4", telefone: "4", email: "outro@x.com" },
    ] });
    const sub = (id: string, userId: string, empresaId: string, extra: Record<string, unknown> = {}) => ({ id, userId, empresaId, endpoint: `https://push.exemplo/${id}`, p256dh: "p", auth: "a", ...extra });
    await prisma.pushSubscription.createMany({ data: [
      sub("joao", "uJoao", "e1"), sub("pedro", "uPedro", "e1", { ultimoStatus: 410 }), sub("ana", "uAna", "e1"),
    ] });
  }, 180_000);
  afterAll(async () => {
    desligar();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(async () => { ligar(); await regras("e1", null); await regras("e2", null); await prisma.preferenciaUsuario.deleteMany({}); });

  it("ENVIO: obrigatório vai mesmo com a preferência antiga desligada; opcional segue a preferência; desligado nunca vai", async () => {
    await pref("uJoao", { OS_NOVA: false, DESPESA: false, ACEITE: true });
    // padrão: Nova OS obrigatória, Despesa e Aceite opcionais
    expect(await quemRecebe("OS_NOVA", ["uJoao"])).toEqual(["joao"]);
    expect(await quemRecebe("DESPESA", ["uJoao"])).toEqual([]);
    expect(await quemRecebe("ACEITE", ["uJoao"])).toEqual(["joao"]);
    await regras("e1", { ACEITE: "DESLIGADO", DESPESA: "OBRIGATORIO", OS_NOVA: "OPCIONAL" });
    expect(await quemRecebe("ACEITE", ["uJoao"])).toEqual([]);
    expect(await quemRecebe("DESPESA", ["uJoao"])).toEqual(["joao"]);
    expect(await quemRecebe("OS_NOVA", ["uJoao"])).toEqual([]); // agora opcional: vale o "desligado" dele
  });

  it("ENVIO: o escritório segue com as preferências dele; cada empresa com a sua regra", async () => {
    await pref("uAna", { OS_COMENTARIO: false });
    expect(await quemRecebe("OS_COMENTARIO", ["uAna"])).toEqual([]); // obrigatório é do app, não do escritório
    await pref("uAna", { DESPESA: true });
    await regras("e1", { DESPESA: "DESLIGADO" });
    expect(await quemRecebe("DESPESA", ["uAna"])).toEqual(["ana"]); // "desligado" também não toca no escritório
    // A regra da OUTRA empresa não vale aqui
    await regras("e2", { OS_NOVA: "DESLIGADO" });
    expect(await quemRecebe("OS_NOVA", ["uJoao"])).toEqual(["joao"]);
  });

  it("Perfil › Notificações (rota): obrigatório ligado e travado; desligado some; o técnico só muda o opcional", async () => {
    await pref("uJoao", { OS_NOVA: false, ACEITE: true });
    await regras("e1", { DESPESA: "DESLIGADO" });
    como("uJoao", "e1", "TECNICO", "tJoao");
    const g = (await rota("push/preferencias", "GET")).json as any[];
    const por = Object.fromEntries(g.map((t) => [t.id, [t.ligado, t.travado]]));
    expect(por).toEqual({ OS_NOVA: [true, true], OS_REAGENDADA: [true, true], OS_CANCELADA: [true, true], ATIVIDADE_ESQUECIDA: [true, true], OS_COMENTARIO: [true, true], ACEITE: [true, false] });
    expect(g.find((t) => t.id === "OS_COMENTARIO").rotulo).toBe("Mensagem nova no chat");
    expect((await rota("push/preferencias", "PUT", { OS_NOVA: false, ACEITE: false, DESPESA: true })).status).toBe(200);
    const salvo = (await prisma.preferenciaUsuario.findUnique({ where: { usuarioId_chave: { usuarioId: "uJoao", chave: "push:tipos" } } })).valor;
    expect(salvo).toEqual({ OS_NOVA: false, ACEITE: false }); // nem o obrigatório nem o desligado mudaram
    // o escritório: tudo como antes (nada travado)
    como("uAna", "e1", "ADMIN");
    expect(((await rota("push/preferencias", "GET")).json as any[]).every((t) => !t.travado)).toBe(true);
  });

  it("quem configura: Configurações › Gerenciar; o técnico não; só os avisos do app e os 3 estados; a outra empresa não muda", async () => {
    como("uJoao", "e1", "TECNICO", "tJoao");
    expect((await rota("configuracoes", "PUT", { appPushRegras: { OS_NOVA: "DESLIGADO" } })).status).toBe(403);
    como("uAna", "e1", "ADMIN");
    expect((await rota("configuracoes", "PUT", { appPushRegras: { OS_NOVA: "TALVEZ" } })).status).toBe(400);
    expect((await rota("configuracoes", "PUT", { appPushRegras: { ESTOQUE_NEGATIVO: "OBRIGATORIO" } })).status).toBe(400);
    expect((await rota("configuracoes", "PUT", { appPushRegras: { OS_NOVA: "DESLIGADO", DESPESA: "OBRIGATORIO" } })).status).toBe(200);
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e1" } })).appPushRegras).toEqual({ OS_NOVA: "DESLIGADO", DESPESA: "OBRIGATORIO" });
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e2" } })).appPushRegras).toBeNull();
    // a tela geral de Configurações manda a configuração INTEIRA de volta (com a coluna ainda nula): continua salvando
    como("uAna", "e2", "ADMIN");
    expect((await rota("configuracoes", "PUT", { appPushRegras: null, osExigirFoto: true })).status).toBe(200);
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e2" } })).appPushRegras).toBeNull();
    como("uAna", "e1", "ADMIN");
    const { carregarConfigApp } = await import("@/lib/tecnico/config-app-server");
    expect((await carregarConfigApp("e1")).pushRegras).toMatchObject({ OS_NOVA: "DESLIGADO", DESPESA: "OBRIGATORIO", OS_CANCELADA: "OBRIGATORIO", ACEITE: "OPCIONAL" });
    expect((await carregarConfigApp("e2")).pushRegras.OS_NOVA).toBe("OBRIGATORIO"); // nunca configurou: o padrão
  });

  it("DETECÇÃO: com aviso obrigatório, quem não tem inscrição que receba aparece, com os dias; sem obrigatório ou sem chaves, ninguém", async () => {
    // a Ana (escritório) também tem cadastro de colaborador: não está no modo técnico, então não conta
    await prisma.tecnico.create({ data: { id: "tAna", empresaId: "e1", nome: "Ana", cpf: "9", telefone: "9", email: "ana@x.com" } });
    await prisma.pushSubscription.delete({ where: { id: "ana" } });
    const l = await colaboradoresSemNotificacao("e1");
    expect(l.map((x) => [x.tecnicoId, x.dias])).toEqual([["tMaria", 10], ["tPedro", 10]]); // João recebe; Ana é escritório
    await prisma.tecnico.delete({ where: { id: "tAna" } });
    await prisma.pushSubscription.create({ data: { id: "ana", userId: "uAna", empresaId: "e1", endpoint: "https://push.exemplo/ana", p256dh: "p", auth: "a" } });
    // a última notificação que chegou conta (Pedro recebeu há 3 dias e depois a inscrição caiu)
    await prisma.pushEnvio.create({ data: { empresaId: "e1", usuarioId: "uPedro", tipo: "OS_NOVA", chave: "x", titulo: "t", aparelhos: 1, criadoEm: new Date(Date.now() - 3 * 86_400_000) } });
    await prisma.pushEnvio.create({ data: { empresaId: "e1", usuarioId: "uMaria", tipo: "OS_NOVA", chave: "y", titulo: "t", aparelhos: 0 } }); // não chegou: não conta
    expect((await colaboradoresSemNotificacao("e1")).map((x) => [x.tecnicoId, x.dias])).toEqual([["tMaria", 10], ["tPedro", 3]]);
    // a Maria ativa: sai
    await prisma.pushSubscription.create({ data: { id: "maria", userId: "uMaria", empresaId: "e1", endpoint: "https://push.exemplo/maria", p256dh: "p", auth: "a" } });
    expect((await colaboradoresSemNotificacao("e1")).map((x) => x.tecnicoId)).toEqual(["tPedro"]);
    await prisma.pushSubscription.update({ where: { id: "maria" }, data: { falhas: 5 } }); // falhando sempre: não vale mais
    expect((await colaboradoresSemNotificacao("e1")).map((x) => x.tecnicoId)).toEqual(["tMaria", "tPedro"]);
    await prisma.pushSubscription.delete({ where: { id: "maria" } });
    // nenhum obrigatório: não há o que cobrar
    await regras("e1", { OS_NOVA: "OPCIONAL", OS_REAGENDADA: "OPCIONAL", OS_CANCELADA: "DESLIGADO", ATIVIDADE_ESQUECIDA: "OPCIONAL", OS_COMENTARIO: "OPCIONAL" });
    expect(await colaboradoresSemNotificacao("e1")).toEqual([]);
    await regras("e1", null);
    // servidor sem as chaves: ninguém recebe nada, então ninguém é apontado
    desligar();
    expect(await colaboradoresSemNotificacao("e1")).toEqual([]);
    ligar();
    // a outra empresa só vê o dela
    expect((await colaboradoresSemNotificacao("e2")).map((x) => x.tecnicoId)).toEqual(["tOutro"]);
  });

  it("Pendências (quem vê Equipes) e o filtro da lista de colaboradores", async () => {
    const { contarSino } = await import("@/lib/alertas/sino-server");
    const { escopoDoSino } = await import("@/lib/alertas/sino");
    const { painelDePendencias } = await import("@/lib/alertas/pendencias");
    const escopo = escopoDoSino({ permissoes: permissoesTotais(), role: "ADMIN", restrito: false });
    expect(escopo.semNotificacoes).toBe(true);
    const c = await contarSino({ empresaId: "e1", usuarioId: "uAna", escopo, filtroTecnico: {} as never });
    expect(c.foraDoNumero).toMatchObject({ semNotificacoes: 2, semNotificacaoTecnicoId: null });
    const item = painelDePendencias(c, escopo).flatMap((a) => a.itens).find((i) => i.id === "semNotificacoes")!;
    expect(item).toMatchObject({ rotulo: "Colaboradores sem notificações no celular", valor: 2, href: "/colaboradores?aviso=sem_notificacoes" });
    // fora do número do sino (é um estado, não a tarefa do dia)
    expect(c.total).toBe((await contarSino({ empresaId: "e1", usuarioId: "uAna", escopo: { ...escopo, semNotificacoes: false }, filtroTecnico: {} as never })).total);
    // quem não vê Equipes não recebe a conta
    const semEquipes = escopoDoSino({ permissoes: { ...permissoesTotais(), equipes: [] } as never, role: "OPERADOR", restrito: false });
    expect(semEquipes.semNotificacoes).toBe(false);
    // um só: abre a ficha dele
    await prisma.pushSubscription.create({ data: { id: "maria2", userId: "uMaria", empresaId: "e1", endpoint: "https://push.exemplo/maria2", p256dh: "p", auth: "a" } });
    const c1 = await contarSino({ empresaId: "e1", usuarioId: "uAna", escopo, filtroTecnico: {} as never });
    expect(painelDePendencias(c1, escopo).flatMap((a) => a.itens).find((i) => i.id === "semNotificacoes")!.href).toBe("/colaboradores/tPedro/editar");
    // a lista de colaboradores: o filtro acha só ele
    const { montarWhereColaboradores, lerFiltrosColaboradores } = await import("@/lib/colaborador-listagem");
    const ids = (await colaboradoresSemNotificacao("e1")).map((x) => x.tecnicoId);
    const w = montarWhereColaboradores("e1", lerFiltrosColaboradores({ aviso: "sem_notificacoes" }), {}, ids);
    expect((await prisma.tecnico.findMany({ where: w, select: { id: true } })).map((t: any) => t.id)).toEqual(["tPedro"]);
    await prisma.pushSubscription.delete({ where: { id: "maria2" } });
  });
});

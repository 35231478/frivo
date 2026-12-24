/**
 * ATENDIMENTO WHATSAPP (Fase 1, PR 5) — com o Prisma num PostgreSQL real (dados fictícios) e a Meta simulada no `fetch`:
 *  - ALARMES no horário comercial: o sino e as Pendências (rota /api/alertas), o filtro "Em alarme" da lista, quem vê
 *    o quê (RBAC), multiempresa, o módulo desligado, alarme desligado, e o aviso no celular (dono / sem dono = fila);
 *  - RESPOSTA AUTOMÁTICA pelo webhook: só fora do expediente, uma vez por período, não conta como resposta;
 *  - PREFERÊNCIAS (Configurações › WhatsApp): só quem gerencia; grava na config da conta;
 *  - MODELOS: cadastro (RBAC, repetido, outra empresa) e envio pela conversa com a janela de 24 h fechada;
 *  - EMBEDDED SIGNUP: sem o app do Frivo o botão não existe; com ele, o code vira token CIFRADO e a conta nasce.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/whatsapp-pr5-pg
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";
import { assinar } from "@/lib/whatsapp/assinatura";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_wa_pr5_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const APP = "https://app.frivo.test";
const br = (s: string) => new Date(`${s}-03:00`);

const T1 = "EAAG-token-ficticio-pr5-empresa-1-000000AAAA";
const T2 = "EAAG-token-ficticio-pr5-empresa-2-000000BBBB";
const T_ES = "EAAG-token-ficticio-embedded-signup-0000CCCC";
const P1 = "310000000000001"; const W1 = "410000000000001";
const P2 = "310000000000002"; const W2 = "410000000000002";
const P_ES = "310000000000003"; const W_ES = "410000000000003";
const S1 = "segredodoappdaempresaficticia01";
const CHAVE1 = "a".repeat(32);

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const depois = vi.hoisted(() => ({ fila: [] as (() => unknown)[] }));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: (fn: () => unknown) => { depois.fila.push(fn); } }));
const rodarDepois = async () => { const f = depois.fila.splice(0); for (const fn of f) await fn(); };
// O push: guarda quem seria avisado (as regras de entrega têm teste próprio: push-pg)
const push = vi.hoisted(() => ({ envios: [] as any[], aparelhos: [] as string[] }));
vi.mock("@/lib/push/servidor", async (original) => ({
  ...(await original<typeof import("@/lib/push/servidor")>()),
  enviarPush: vi.fn(async (p: any) => { push.envios.push(p); return { enviados: p.usuarios.length }; }),
  usuariosDaEmpresa: vi.fn(async () => push.aparelhos),
}));

const NOMES: Record<string, string> = { uDona: "Gabi Dona", uAna: "Ana Lima", uBia: "Bia Souza", uSup: "Sara Vê", uB: "Beto Dono" };
const logar = (id: string, permissoes: Permissoes, o: { empresaId?: string; role?: string } = {}) => {
  sessao.atual = { user: { id, name: NOMES[id] ?? id, email: `${id}@x.test`, empresaId: o.empresaId ?? "e1", role: o.role ?? "OPERADOR", permissoes, tecnicoId: null } };
};
const P_ATENDE = montarPermissoes({ atendimento: ["atender"] });
const P_VE = montarPermissoes({ atendimento: ["verTodas"] });
const comoAna = () => logar("uAna", P_ATENDE);
const comoBia = () => logar("uBia", P_ATENDE);
const comoSara = () => logar("uSup", P_VE);
const comoDona = () => logar("uDona", montarPermissoes({}), { role: "ADMIN" });
const comoBeto = () => logar("uB", montarPermissoes({}), { empresaId: "e2", role: "ADMIN" });

/* ───────── a Meta simulada ───────── */
const meta = vi.hoisted(() => ({ chamadas: [] as { metodo: string; url: string; auth: string | null; corpo: any; bruto: string | null }[], seq: 0, recusarCodigo: false }));
const resp = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
const TOKENS: Record<string, { pnid: string; waba: string }> = { [T1]: { pnid: P1, waba: W1 }, [T2]: { pnid: P2, waba: W2 }, [T_ES]: { pnid: P_ES, waba: W_ES } };
async function fetchFalso(entrada: string | URL | Request, init?: RequestInit) {
  const url = new URL(String(entrada));
  const metodo = init?.method ?? "GET";
  const auth = new Headers(init?.headers).get("authorization");
  const bruto = typeof init?.body === "string" ? init.body : null;
  let corpo: any = null;
  try { corpo = bruto ? JSON.parse(bruto) : null; } catch { corpo = bruto; }
  meta.chamadas.push({ metodo, url: url.pathname + url.search, auth, corpo, bruto });
  if (url.host !== "graph.facebook.com") return resp(404, {});
  const [, , alvo, recurso] = url.pathname.split("/");
  if (alvo === "oauth" && recurso === "access_token") {
    const f = new URLSearchParams(bruto ?? "");
    if (meta.recusarCodigo || f.get("code") !== "codigo-ficticio" || f.get("client_secret") !== "segredodoappdofrivo0000000000999") return resp(400, { error: { message: "Invalid verification code format.", code: 100 } });
    return resp(200, { access_token: T_ES, token_type: "bearer" });
  }
  const dono = TOKENS[auth?.replace(/^Bearer /, "") ?? ""];
  if (!dono) return resp(401, { error: { message: "Invalid OAuth access token", code: 190 } });
  if (metodo === "GET" && alvo === dono.pnid && !recurso) return resp(200, { display_phone_number: "+55 62 3000-0003", verified_name: "Empresa Conectada", id: dono.pnid });
  if (metodo === "GET" && alvo === dono.waba && recurso === "phone_numbers") return resp(200, { data: [{ id: dono.pnid }] });
  if (metodo === "POST" && alvo === dono.waba && recurso === "subscribed_apps") return resp(200, { success: true });
  if (metodo === "POST" && alvo === dono.pnid && recurso === "register") return resp(200, { success: true });
  if (metodo === "POST" && alvo === dono.pnid && recurso === "messages") return resp(200, { messaging_product: "whatsapp", messages: [{ id: `wamid.PR5OUT${++meta.seq}` }] });
  return resp(400, { error: { message: "Unsupported request", code: 100 } });
}
const enviosMeta = () => meta.chamadas.filter((c) => c.url.endsWith("/messages"));

/* ───────── as rotas ───────── */
async function chamar(rota: string, metodo: string, o: { corpo?: unknown; bruto?: string; headers?: Record<string, string>; busca?: string; params?: Record<string, string> } = {}) {
  const { NextRequest } = await import("next/server");
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const body = o.bruto ?? (o.corpo === undefined ? undefined : JSON.stringify(o.corpo));
  const req = new NextRequest(`${APP}/api/${rota}${o.busca ?? ""}`, { method: metodo, headers: { "Content-Type": "application/json", ...o.headers }, body });
  const res: Response = await (mod as any)[metodo](req, { params: Promise.resolve(o.params ?? {}) });
  const t = await res.text();
  let json: any = null;
  try { json = JSON.parse(t); } catch { /* texto */ }
  return { status: res.status, json };
}
const avisar = (corpo: unknown) => {
  const bruto = JSON.stringify(corpo);
  return chamar("webhooks/whatsapp", "POST", { bruto, busca: `?c=${CHAVE1}`, headers: { "X-Hub-Signature-256": assinar(bruto, S1) } });
};
const avisoTexto = (id: string, de: string, texto: string, quando: Date) => ({
  object: "whatsapp_business_account",
  entry: [{ id: W1, changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { display_phone_number: "556230000001", phone_number_id: P1 },
    contacts: [{ profile: { name: "Cliente Fictício" }, wa_id: de }],
    messages: [{ id, from: de, timestamp: String(Math.floor(quando.getTime() / 1000)), type: "text", text: { body: texto } }] } }] }],
});

describe.skipIf(!URL_PG)("Atendimento WhatsApp — PR 5: alarmes, resposta automática, modelos e Embedded Signup (PostgreSQL real)", () => {
  let prisma: any;
  let modulos: typeof import("@/lib/modulos/servidor");
  let alarmes: typeof import("@/lib/whatsapp/alarmes-server");
  let eventos: typeof import("@/lib/push/eventos");
  const conta: Record<string, string> = {};
  let seq = 0;

  /** Uma conversa FICTÍCIA aberta às `abertaEm`, com a última mensagem do cliente e a última resposta */
  async function conversa(id: string, o: { empresa?: string; abertaEm: Date; entrada?: Date | null; saida?: Date | null; atendenteId?: string | null; situacao?: string; nome?: string }) {
    const empresaId = o.empresa ?? "e1";
    await prisma.whatsappConversa.create({ data: {
      id, empresaId, contaId: conta[empresaId], telefone: `55628${String(++seq).padStart(8, "0")}`, nomePerfil: o.nome ?? `Pessoa ${id}`,
      abertaEm: o.abertaEm, ultimaEntradaEm: o.entrada === undefined ? o.abertaEm : o.entrada, ultimaSaidaEm: o.saida ?? null,
      ultimaMensagemEm: o.entrada ?? o.abertaEm, atendenteId: o.atendenteId ?? null, situacao: o.situacao ?? "ABERTA",
    } });
  }
  const prefs = (empresaId: string, config: unknown) => prisma.whatsappConta.update({ where: { id: conta[empresaId] }, data: { config } });
  const AGORA = br("2027-04-07T15:00:00"); // quarta-feira, 15h de Brasília

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    delete process.env.NEXTAUTH_URL;
    delete process.env.META_APP_SECRET; delete process.env.META_APP_ID; delete process.env.META_ES_CONFIG_ID;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    modulos = await import("@/lib/modulos/servidor");
    alarmes = await import("@/lib/whatsapp/alarmes-server");
    eventos = await import("@/lib/push/eventos");
    const { criptografar } = await import("@/lib/crypto");
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(fetchFalso));
    await Promise.all(["alertas", "atendimento/conversas", "atendimento/conversas/[id]/mensagens", "atendimento/modelos", "configuracoes/whatsapp",
      "configuracoes/whatsapp/preferencias", "configuracoes/whatsapp/modelos", "configuracoes/whatsapp/modelos/[id]", "configuracoes/whatsapp/conectar", "webhooks/whatsapp",
    ].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício", cnpj: "12345678000190", email: "e1@x.test" },
      { id: "e2", nome: "Frio Exemplo", cnpj: "98765432000110", email: "e2@x.test" },
      { id: "e3", nome: "Sem Número", cnpj: "11222333000144", email: "e3@x.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uDona", empresaId: "e1", nome: NOMES.uDona, email: "d@x.test", senha: "x", role: "ADMIN" },
      { id: "uAna", empresaId: "e1", nome: NOMES.uAna, email: "a@x.test", senha: "x", role: "OPERADOR" },
      { id: "uBia", empresaId: "e1", nome: NOMES.uBia, email: "b@x.test", senha: "x", role: "OPERADOR" },
      { id: "uSup", empresaId: "e1", nome: NOMES.uSup, email: "s@x.test", senha: "x", role: "OPERADOR" },
      { id: "uB", empresaId: "e2", nome: NOMES.uB, email: "bb@x.test", senha: "x", role: "ADMIN" },
      { id: "uC", empresaId: "e3", nome: "Caio", email: "cc@x.test", senha: "x", role: "ADMIN" },
    ] });
    for (const e of ["e1", "e2", "e3"]) await modulos.definirModulo(e, "whatsapp", true, null);
    modulos.esquecerModulos();
    conta.e1 = (await prisma.whatsappConta.create({ data: { empresaId: "e1", phoneNumberId: P1, wabaId: W1, tokenCifrado: criptografar(T1), appSecretCifrado: criptografar(S1), chaveWebhook: CHAVE1 } })).id;
    conta.e2 = (await prisma.whatsappConta.create({ data: { empresaId: "e2", phoneNumberId: P2, wabaId: W2, tokenCifrado: criptografar(T2), chaveWebhook: "b".repeat(32) } })).id;
    await prisma.cliente.create({ data: { id: "clAlfa", empresaId: "e1", cpfCnpj: "00000000000101", nome: "Refrigeração Alfa Ltda", nomeFantasia: "Alfa Frio" } });
    await prisma.ordemServico.create({ data: { id: "osAlfa", empresaId: "e1", numero: "OS-0001", clienteId: "clAlfa", criadoPorId: "uDona", descricao: "Fictícia", status: "ABERTA" } });

    // Quarta 07/04/2027 (jornada padrão, 8h às 18h; alarmes padrão 30 e 120 min)
    await conversa("cvFila", { abertaEm: br("2027-04-07T10:00:00") }); // sem dono, cliente sem resposta desde 10h: os dois
    await conversa("cvDaBia", { abertaEm: br("2027-04-07T10:00:00"), entrada: br("2027-04-07T14:50:00"), saida: br("2027-04-07T14:00:00"), atendenteId: "uBia" }); // só sem OS
    await conversa("cvDaAna", { abertaEm: br("2027-04-07T09:00:00"), saida: br("2027-04-07T09:05:00"), atendenteId: "uAna" }); // respondida, com OS: nada
    await prisma.whatsappVinculo.create({ data: { empresaId: "e1", conversaId: "cvDaAna", ordemServicoId: "osAlfa", como: "VINCULOU", criadoEm: br("2027-04-07T09:10:00") } });
    await conversa("cvVelhaOs", { abertaEm: br("2027-04-07T11:00:00"), saida: br("2027-04-07T11:02:00"), atendenteId: "uAna" }); // OS de um atendimento ANTIGO: sem OS
    await prisma.whatsappVinculo.create({ data: { empresaId: "e1", conversaId: "cvVelhaOs", ordemServicoId: "osAlfa", como: "VINCULOU", criadoEm: br("2027-03-01T10:00:00") } });
    await conversa("cvEncerrada", { abertaEm: br("2027-04-07T08:00:00"), situacao: "ENCERRADA" });
    await conversa("cvSexta", { abertaEm: br("2027-04-09T20:00:00"), saida: null }); // sexta 20h (não conta para "hoje")
    await conversa("cvOutra", { empresa: "e2", abertaEm: br("2027-04-07T08:00:00") });
  }, 180_000);

  beforeEach(() => { comoAna(); push.envios = []; meta.chamadas = []; });
  afterEach(() => { vi.useRealTimers(); });
  afterAll(async () => {
    vi.restoreAllMocks(); vi.unstubAllGlobals();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  /* ═════════ alarmes ═════════ */
  describe("alarmes", () => {
    const tipos = async (agora: Date, papel?: any) => (await alarmes.alarmesAbertos("e1", agora, papel)).map((a) => `${a.conversaId}:${a.tipo}`).sort();

    it("na quarta às 15h: quem está em alarme, e por quê (OS de um atendimento antigo não conta; encerrada não entra)", async () => {
      expect(await tipos(AGORA)).toEqual(["cvDaBia:SEM_OS", "cvFila:SEM_OS", "cvFila:SEM_RESPOSTA", "cvVelhaOs:SEM_OS"]);
    });

    it("a mensagem de sexta às 20h vira alarme na segunda às 8h30 (o fim de semana não conta)", async () => {
      const daSexta = async (agora: Date) => (await tipos(agora)).filter((t) => t.startsWith("cvSexta"));
      expect(await daSexta(br("2027-04-11T22:00:00"))).toEqual([]);
      expect(await daSexta(br("2027-04-12T08:29:00"))).toEqual([]);
      expect(await daSexta(br("2027-04-12T08:30:00"))).toEqual(["cvSexta:SEM_RESPOSTA"]);
      expect(await daSexta(br("2027-04-12T10:00:00"))).toEqual(["cvSexta:SEM_OS", "cvSexta:SEM_RESPOSTA"]);
    });

    it("quem vê: quem atende, as sem dono e as suas; quem vê todas, todas; outra empresa, só as dela", async () => {
      const { papelNoAtendimento } = await import("@/lib/whatsapp/atendimento");
      const ana = papelNoAtendimento({ id: "uAna", permissoes: P_ATENDE, role: "OPERADOR" });
      const sara = papelNoAtendimento({ id: "uSup", permissoes: P_VE, role: "OPERADOR" });
      expect(await tipos(AGORA, ana)).toEqual(["cvFila:SEM_OS", "cvFila:SEM_RESPOSTA", "cvVelhaOs:SEM_OS"]);
      expect(await alarmes.contarAlarmesWhatsapp("e1", sara, AGORA)).toMatchObject({ whatsappSemResposta: 1, whatsappSemOs: 3 });
      expect((await alarmes.alarmesAbertos("e2", AGORA)).map((a) => a.conversaId)).toEqual(["cvOutra", "cvOutra"]);
      expect(await alarmes.alarmesAbertos("e3", AGORA)).toEqual([]); // sem número
    });

    it("o sino e as Pendências (rota /api/alertas): os números de quem pergunta, e o id para abrir a conversa", async () => {
      vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(AGORA);
      comoAna();
      const r = await chamar("alertas", "GET");
      expect(r.status).toBe(200);
      expect(r.json).toMatchObject({ whatsappSemResposta: 1, whatsappSemRespostaId: "cvFila", whatsappSemOs: 2 });
      comoBia();
      expect((await chamar("alertas", "GET")).json).toMatchObject({ whatsappSemResposta: 1, whatsappSemOs: 2 }); // a fila e a dela
      comoDona();
      expect((await chamar("alertas", "GET")).json).toMatchObject({ whatsappSemResposta: 1, whatsappSemOs: 3 });
      // sem permissão do atendimento: nada (nem o campo conta)
      logar("uSup", montarPermissoes({ ordens: ["visualizar"] }));
      expect((await chamar("alertas", "GET")).json.whatsappSemResposta ?? 0).toBe(0);
      depois.fila.splice(0);
    });

    it("a lista: o filtro 'Em alarme', a contagem do chip e os alarmes de cada conversa", async () => {
      vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(AGORA);
      comoAna();
      const r = await chamar("atendimento/conversas", "GET", { busca: "?filtro=alarmes" });
      expect(r.status).toBe(200);
      expect(r.json.conversas.map((c: any) => c.id).sort()).toEqual(["cvFila", "cvVelhaOs"]);
      expect(r.json.contagens.alarmes).toBe(2);
      expect(r.json.conversas.find((c: any) => c.id === "cvFila").alarmes.map((a: any) => a.tipo).sort()).toEqual(["SEM_OS", "SEM_RESPOSTA"]);
      const todas = await chamar("atendimento/conversas", "GET", { busca: "?filtro=abertas" });
      expect(todas.json.conversas.find((c: any) => c.id === "cvSexta").alarmes).toEqual([]);
    });

    it("alarme desligado (null) não conta; o outro continua", async () => {
      await prefs("e1", { alarmes: { semRespostaMin: null, semOsMin: 120 } });
      expect(await tipos(AGORA)).toEqual(["cvDaBia:SEM_OS", "cvFila:SEM_OS", "cvVelhaOs:SEM_OS"]);
      await prefs("e1", { alarmes: { semRespostaMin: 30, semOsMin: null } });
      expect(await tipos(AGORA)).toEqual(["cvFila:SEM_RESPOSTA"]);
      await prefs("e1", {});
    });

    it("módulo desligado ou número desconectado: nenhum alarme", async () => {
      await modulos.definirModulo("e1", "whatsapp", false, null); modulos.esquecerModulos();
      expect(await tipos(AGORA)).toEqual([]);
      await modulos.definirModulo("e1", "whatsapp", true, null); modulos.esquecerModulos();
      await prisma.whatsappConta.update({ where: { id: conta.e1 }, data: { ativo: false } });
      expect(await tipos(AGORA)).toEqual([]);
      await prisma.whatsappConta.update({ where: { id: conta.e1 }, data: { ativo: true } });
    });

    it("o aviso no celular: o dono da conversa; sem dono, a fila (o sino de todos; o aparelho, de quem tem); a chave não deixa repetir", async () => {
      push.aparelhos = ["uAna", "uBia", "uDona"];
      expect(await eventos.verificarAlarmesWhatsapp("e1", AGORA)).toBe(4);
      const por = Object.fromEntries(push.envios.map((p) => [p.chave, p.usuarios]));
      expect(por).toEqual({
        [`whatsapp-sem-resposta:cvFila:${br("2027-04-07T10:00:00").toISOString()}`]: ["uAna", "uBia", "uDona"],
        [`whatsapp-sem-os:cvFila:${br("2027-04-07T10:00:00").toISOString()}`]: ["uAna", "uBia", "uDona"],
        [`whatsapp-sem-os:cvDaBia:${br("2027-04-07T10:00:00").toISOString()}`]: ["uBia"],
        [`whatsapp-sem-os:cvVelhaOs:${br("2027-04-07T11:00:00").toISOString()}`]: ["uAna"],
      });
      expect(push.envios.every((p) => p.tipo === "WHATSAPP_ALARME" && p.empresaId === "e1")).toBe(true);
      const msg = push.envios.find((p) => p.chave.startsWith("whatsapp-sem-resposta")).mensagem;
      expect(msg.url).toBe("/atendimento?c=cvFila");
      // o sino puxa a conferência no máximo uma vez a cada 5 minutos por empresa
      // (a rota do sino, chamada nos testes acima, já conferiu no relógio simulado: parte de um instante bem à frente)
      const bemDepois = Date.UTC(2100, 0, 1);
      expect(eventos.conferirAlarmesWhatsappPeloSino("e1", bemDepois)).toBe(true);
      expect(eventos.conferirAlarmesWhatsappPeloSino("e1", bemDepois + 60_000)).toBe(false);
      depois.fila.splice(0);
    });
  });

  /* ═════════ preferências ═════════ */
  describe("preferências (Configurações › WhatsApp)", () => {
    const rota = "configuracoes/whatsapp/preferencias";
    it("só quem gerencia; sem número, 404", async () => {
      comoAna();
      expect((await chamar(rota, "GET")).status).toBe(403);
      logar("uC", montarPermissoes({}), { empresaId: "e3", role: "ADMIN" });
      expect((await chamar(rota, "GET")).status).toBe(404);
    });
    it("GET: os padrões, o texto sugerido com a hora da empresa e o horário comercial", async () => {
      comoDona();
      await prisma.configuracao.upsert({ where: { empresaId: "e1" }, create: { empresaId: "e1", horarioComercial: { dias: [1, 2, 3, 4, 5].map((dia) => ({ dia, inicio: "07:30", fim: "17:30" })) } }, update: { horarioComercial: { dias: [1, 2, 3, 4, 5].map((dia) => ({ dia, inicio: "07:30", fim: "17:30" })) } } });
      const r = await chamar(rota, "GET");
      expect(r.json).toEqual({
        preferencias: { alarmes: { semRespostaMin: 30, semOsMin: 120 }, respostaAutomatica: { ativa: false, texto: null } },
        textoSugerido: "Mensagem recebida. O atendimento retorna a partir das 7h30.",
        horario: "segunda a sexta, das 7h30 às 17h30",
      });
      await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { horarioComercial: null } });
    });
    it("PUT: inválido diz o campo; válido grava na config da conta (sem apagar outras chaves)", async () => {
      comoDona();
      await prefs("e1", { outraChave: 1 });
      const ruim = await chamar(rota, "PUT", { corpo: { alarmes: { semRespostaMin: 1, semOsMin: null }, respostaAutomatica: { ativa: false, texto: "" } } });
      expect(ruim).toMatchObject({ status: 400, json: { campo: "alarmes.semRespostaMin" } });
      const ok = await chamar(rota, "PUT", { corpo: { alarmes: { semRespostaMin: 45, semOsMin: "" }, respostaAutomatica: { ativa: true, texto: "" } } });
      expect(ok.status).toBe(200);
      expect((await prisma.whatsappConta.findUnique({ where: { id: conta.e1 } })).config).toEqual({
        outraChave: 1, alarmes: { semRespostaMin: 45, semOsMin: null }, respostaAutomatica: { ativa: true, texto: null },
      });
      await prefs("e1", {});
    });
  });

  /* ═════════ resposta automática ═════════ */
  describe("resposta automática fora do expediente (pelo webhook)", () => {
    const CLI = "5562988887777";
    const saidas = () => prisma.whatsappMensagem.findMany({ where: { empresaId: "e1", direcao: "SAIDA", conversa: { telefone: CLI } }, orderBy: { enviadaEm: "asc" } });
    const receber = async (id: string, quando: Date) => {
      vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(quando);
      expect((await avisar(avisoTexto(id, CLI, "Oi, o ar parou", quando))).status).toBe(200);
      await rodarDepois();
      vi.useRealTimers();
    };

    it("desligada (o padrão): nada sai", async () => {
      await receber("wamid.AUTO0", br("2027-04-07T21:00:00"));
      expect(await saidas()).toEqual([]);
    });

    it("ligada: sai uma vez na noite; a 2ª mensagem da mesma noite não recebe outra; de dia, nada", async () => {
      await prefs("e1", { respostaAutomatica: { ativa: true, texto: null } });
      await receber("wamid.AUTO1", br("2027-04-07T21:10:00"));
      let s = await saidas();
      expect(s.map((m: any) => [m.texto, m.autorId, m.status])).toEqual([["Mensagem recebida. O atendimento retorna a partir das 8h.", null, "ENVIADA"]]);
      expect(enviosMeta().at(-1)).toMatchObject({ auth: `Bearer ${T1}`, corpo: { to: CLI, type: "text", text: { body: "Mensagem recebida. O atendimento retorna a partir das 8h." } } });
      await receber("wamid.AUTO2", br("2027-04-08T06:30:00")); // madrugada: a mesma noite
      expect(await saidas()).toHaveLength(1);
      await receber("wamid.AUTO3", br("2027-04-08T10:00:00")); // de dia
      expect(await saidas()).toHaveLength(1);
      // A automática não é resposta: a conversa continua "sem resposta" (e o alarme vale)
      const c = await prisma.whatsappConversa.findFirst({ where: { empresaId: "e1", telefone: CLI } });
      expect(c.ultimaSaidaEm).toBeNull();
      // outra noite: sai de novo, com o texto da empresa
      await prefs("e1", { respostaAutomatica: { ativa: true, texto: "Volto amanhã cedo." } });
      await receber("wamid.AUTO4", br("2027-04-08T19:00:00"));
      s = await saidas();
      expect(s.map((m: any) => m.texto)).toEqual(["Mensagem recebida. O atendimento retorna a partir das 8h.", "Volto amanhã cedo."]);
    });

    it("três mensagens seguidas, em avisos ao mesmo tempo: uma resposta", async () => {
      const antes = (await saidas()).length;
      vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(br("2027-04-10T21:00:00"));
      for (const i of [1, 2, 3]) await avisar(avisoTexto(`wamid.JUNTAS${i}`, CLI, "Oi", br("2027-04-10T21:00:00")));
      await Promise.all(depois.fila.splice(0).map((fn) => fn()));
      vi.useRealTimers();
      const agora3 = await saidas();
      expect(agora3.length - antes).toBe(1);
      await prisma.whatsappMensagem.delete({ where: { id: agora3.at(-1).id } }); // os casos seguintes contam as deles
    });

    it("a Meta aceitou e só a gravação falhou: conta como enviada (a rotina não manda de novo)", async () => {
      const { enviarNaConversa } = await import("@/lib/whatsapp/enviar-server");
      const agora = new Date();
      await conversa("cvFalha", { abertaEm: agora, entrada: agora });
      await prisma.$executeRawUnsafe(`ALTER TABLE "whatsapp_conversas" ADD CONSTRAINT "falha_ficticia" CHECK ("ultima_previa" IS DISTINCT FROM 'Mensagem de teste')`);
      const r = await enviarNaConversa({ empresaId: "e1", conversaId: "cvFalha", autorId: null, conteudo: { tipo: "texto", texto: "Mensagem de teste" }, agora });
      await prisma.$executeRawUnsafe(`ALTER TABLE "whatsapp_conversas" DROP CONSTRAINT "falha_ficticia"`);
      expect(r).toMatchObject({ ok: true });
      expect(await prisma.whatsappMensagem.findFirst({ where: { conversaId: "cvFalha" }, select: { status: true } })).toEqual({ status: "ENVIADA" });
      await prisma.whatsappConversa.delete({ where: { id: "cvFalha" } });
    });

    it("não sai se uma pessoa da equipe já respondeu nesta noite", async () => {
      const c = await prisma.whatsappConversa.findFirst({ where: { empresaId: "e1", telefone: CLI } });
      await prisma.whatsappConversa.update({ where: { id: c.id }, data: { ultimaSaidaEm: br("2027-04-09T19:30:00") } });
      await receber("wamid.AUTO5", br("2027-04-09T20:00:00"));
      expect(await saidas()).toHaveLength(2);
      await prefs("e1", {});
    });
  });

  /* ═════════ modelos ═════════ */
  describe("modelos de mensagem", () => {
    const rota = "configuracoes/whatsapp/modelos";
    let mRetorno = "";

    it("cadastro: só quem gerencia; inválido diz o campo; repetido (nome + idioma) é 409", async () => {
      comoAna();
      expect((await chamar(rota, "GET")).status).toBe(403);
      expect((await chamar(rota, "POST", { corpo: { nome: "x", corpo: "y" } })).status).toBe(403);
      comoDona();
      expect(await chamar(rota, "GET")).toMatchObject({ status: 200, json: { modelos: [] } });
      expect(await chamar(rota, "POST", { corpo: { nome: "Retorno Atendimento", corpo: "Oi" } })).toMatchObject({ status: 400, json: { campo: "nome" } });
      expect(await chamar(rota, "POST", { corpo: { nome: "retorno", corpo: "Oi {{2}}" } })).toMatchObject({ status: 400, json: { campo: "corpo" } });
      const r = await chamar(rota, "POST", { corpo: { nome: "retorno_atendimento", corpo: "Olá {{1}}, seu chamado {{2}} foi registrado." } });
      expect(r.status).toBe(201);
      expect(r.json.modelo).toMatchObject({ nome: "retorno_atendimento", idioma: "pt_BR", categoria: "UTILITY", variaveis: 2, ativo: true });
      mRetorno = r.json.modelo.id;
      expect((await chamar(rota, "POST", { corpo: { nome: "retorno_atendimento", corpo: "Outro" } })).status).toBe(409);
      expect((await chamar(rota, "POST", { corpo: { nome: "retorno_atendimento", idioma: "en_US", corpo: "Hi {{1}}" } })).status).toBe(201);
      expect((await prisma.whatsappModelo.findUnique({ where: { id: mRetorno } })).criadoPorId).toBe("uDona");
    });

    it("multiempresa: a outra empresa não vê, não edita e não exclui; o mesmo nome lá é outro modelo", async () => {
      comoBeto();
      expect((await chamar(rota, "GET")).json.modelos).toEqual([]);
      expect((await chamar(`${rota}/[id]`, "PUT", { params: { id: mRetorno }, corpo: { ativo: false } })).status).toBe(404);
      expect((await chamar(`${rota}/[id]`, "DELETE", { params: { id: mRetorno } })).status).toBe(404);
      expect((await chamar(rota, "POST", { corpo: { nome: "retorno_atendimento", corpo: "Da e2" } })).status).toBe(201);
      expect((await prisma.whatsappModelo.findUnique({ where: { id: mRetorno } })).corpo).toMatch(/^Olá/);
    });

    it("o texto aprovado pela Meta só pode ser visto: o servidor recusa mudar o corpo, o nome, o idioma e a categoria", async () => {
      comoDona();
      for (const corpo of [{ corpo: "Outro texto" }, { nome: "outro" }, { idioma: "en_US" }, { categoria: "MARKETING" }, { ativo: true, corpo: "Junto" }, {}]) {
        const r = await chamar(`${rota}/[id]`, "PUT", { params: { id: mRetorno }, corpo });
        expect([r.status, r.json.erro]).toEqual([400, expect.stringContaining("não muda por aqui")]);
      }
      expect(await prisma.whatsappModelo.findUnique({ where: { id: mRetorno } })).toMatchObject({ corpo: "Olá {{1}}, seu chamado {{2}} foi registrado.", nome: "retorno_atendimento", categoria: "UTILITY", ativo: true });
    });

    it("quem atende vê só os ativos da empresa (para enviar)", async () => {
      comoDona();
      const en = (await chamar(rota, "GET")).json.modelos.find((m: any) => m.idioma === "en_US");
      expect((await chamar(`${rota}/[id]`, "PUT", { params: { id: en.id }, corpo: { ativo: false } })).json.modelo.ativo).toBe(false);
      comoAna();
      expect((await chamar("atendimento/modelos", "GET")).json.modelos.map((m: any) => `${m.nome}:${m.idioma}`)).toEqual(["retorno_atendimento:pt_BR"]);
      comoBeto();
      expect((await chamar("atendimento/modelos", "GET")).json.modelos.map((m: any) => m.corpo)).toEqual(["Da e2"]);
    });

    it("envio com a janela de 24 h FECHADA: o modelo sai (texto não); a conversa guarda o texto preenchido e o nome", async () => {
      await conversa("cvJanela", { abertaEm: br("2027-03-01T10:00:00"), atendenteId: "uAna" });
      vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(AGORA); // o cliente escreveu há mais de 24 h
      comoAna();
      const rotaMsg = "atendimento/conversas/[id]/mensagens";
      expect((await chamar(rotaMsg, "POST", { params: { id: "cvJanela" }, corpo: { texto: "Oi" } })).status).toBe(409);
      expect(await chamar(rotaMsg, "POST", { params: { id: "cvJanela" }, corpo: { modeloId: mRetorno, variaveis: ["Rita"] } })).toMatchObject({ status: 400, json: { erro: "Preencha todas as variáveis do modelo." } });
      const r = await chamar(rotaMsg, "POST", { params: { id: "cvJanela" }, corpo: { modeloId: mRetorno, variaveis: ["Rita", "CH-0042\n"] } });
      expect(r.status).toBe(200);
      const m = await prisma.whatsappMensagem.findUnique({ where: { id: r.json.mensagemId } });
      expect([m.tipo, m.modeloNome, m.texto, m.autorId, m.status]).toEqual(["modelo", "retorno_atendimento", "Olá Rita, seu chamado CH-0042 foi registrado.", "uAna", "ENVIADA"]);
      expect(enviosMeta().at(-1)!.corpo).toMatchObject({ type: "template", template: { name: "retorno_atendimento", language: { code: "pt_BR" } } });
      expect(JSON.stringify(enviosMeta().at(-1)!.corpo)).toContain("CH-0042");
      // modelo desativado ou de outra empresa: não sai
      const en = await prisma.whatsappModelo.findFirst({ where: { empresaId: "e1", idioma: "en_US" } });
      expect((await chamar(rotaMsg, "POST", { params: { id: "cvJanela" }, corpo: { modeloId: en.id, variaveis: ["x"] } })).status).toBe(404);
      const daE2 = await prisma.whatsappModelo.findFirst({ where: { empresaId: "e2" } });
      expect((await chamar(rotaMsg, "POST", { params: { id: "cvJanela" }, corpo: { modeloId: daE2.id, variaveis: [] } })).status).toBe(404);
      // quem só acompanha não envia
      comoSara();
      const sara = await chamar(rotaMsg, "POST", { params: { id: "cvJanela" }, corpo: { modeloId: mRetorno, variaveis: ["a", "b"] } });
      expect([sara.status, sara.json.erro]).toEqual([409, "Acompanha as conversas, mas não atende: falta a permissão Atendimento pelo WhatsApp › Atender."]);
      expect(await prisma.whatsappMensagem.count({ where: { conversaId: "cvJanela" } })).toBe(1);
    });

    it("excluir tira do cadastro; a mensagem que já saiu fica na conversa", async () => {
      comoDona();
      expect((await chamar(`${rota}/[id]`, "DELETE", { params: { id: mRetorno } })).status).toBe(200);
      expect(await prisma.whatsappModelo.findUnique({ where: { id: mRetorno } })).toBeNull();
      expect(await prisma.whatsappMensagem.count({ where: { conversaId: "cvJanela", modeloNome: "retorno_atendimento" } })).toBe(1);
    });
  });

  /* ═════════ Embedded Signup ═════════ */
  describe("Embedded Signup (botão Conectar WhatsApp)", () => {
    const conectar = (corpo: unknown) => chamar("configuracoes/whatsapp/conectar", "POST", { corpo });
    const PEDIDO = { code: "codigo-ficticio", phoneNumberId: P_ES, wabaId: W_ES };
    const comoCaio = () => logar("uC", montarPermissoes({}), { empresaId: "e3", role: "ADMIN" });

    it("sem o app do Frivo no ambiente: o botão não existe (null) e a rota responde 404; a configuração manual segue", async () => {
      comoCaio();
      expect((await chamar("configuracoes/whatsapp", "GET")).json).toMatchObject({ conta: null, embeddedSignup: null });
      expect((await conectar(PEDIDO)).status).toBe(404);
      process.env.META_APP_SECRET = "segredodoappdofrivo0000000000999";
      process.env.META_APP_ID = "1234567890";
      expect((await chamar("configuracoes/whatsapp", "GET")).json.embeddedSignup).toBeNull(); // falta o id da configuração
      process.env.META_ES_CONFIG_ID = "9876543210";
      expect((await chamar("configuracoes/whatsapp", "GET")).json.embeddedSignup).toEqual({ appId: "1234567890", configId: "9876543210" });
    });

    it("só quem gerencia; código recusado pela Meta: nada é gravado", async () => {
      comoAna();
      expect((await conectar(PEDIDO)).status).toBe(403);
      comoCaio();
      expect((await conectar({ ...PEDIDO, pin: "12" })).json).toMatchObject({ campo: "pin" });
      meta.recusarCodigo = true;
      expect((await conectar(PEDIDO)).status).toBe(502);
      meta.recusarCodigo = false;
      expect(await prisma.whatsappConta.count({ where: { empresaId: "e3" } })).toBe(0);
    });

    it("conecta: o code vira token (segredo no corpo, nunca na URL), cifrado; origem EMBEDDED_SIGNUP; avisos ligados e número registrado", async () => {
      comoCaio();
      const r = await conectar({ ...PEDIDO, pin: "123456" });
      expect(r.status).toBe(200);
      expect(r.json.avisos).toEqual([]);
      expect(r.json.conta).toMatchObject({ phoneNumberId: P_ES, wabaId: W_ES, origem: "EMBEDDED_SIGNUP", ativo: true, numeroExibicao: "+55 62 3000-0003", appProprio: false });
      expect(JSON.stringify(r.json)).not.toContain(T_ES);
      const troca = meta.chamadas.find((c) => c.url.includes("oauth/access_token"))!;
      expect(troca.metodo).toBe("POST");
      expect(troca.url).not.toContain("segredo");
      expect(troca.url).not.toContain("codigo");
      expect(meta.chamadas.some((c) => c.url.endsWith(`/${W_ES}/subscribed_apps`) && c.auth === `Bearer ${T_ES}`)).toBe(true);
      expect(meta.chamadas.find((c) => c.url.endsWith(`/${P_ES}/register`))!.corpo).toEqual({ messaging_product: "whatsapp", pin: "123456" });
      const salvo = await prisma.whatsappConta.findFirst({ where: { empresaId: "e3" } });
      expect(salvo.tokenCifrado).not.toContain(T_ES);
      const { descriptografar } = await import("@/lib/crypto");
      expect(descriptografar(salvo.tokenCifrado)).toBe(T_ES);
      expect(salvo.criadoPorId).toBe("uC");
    });

    it("o mesmo número em outra empresa: 409, e a conta da outra não muda", async () => {
      comoBeto();
      const antes = await prisma.whatsappConta.findUnique({ where: { id: conta.e2 } });
      expect((await conectar(PEDIDO)).status).toBe(409);
      expect((await prisma.whatsappConta.findUnique({ where: { id: conta.e2 } })).phoneNumberId).toBe(antes.phoneNumberId);
      delete process.env.META_APP_SECRET; delete process.env.META_APP_ID; delete process.env.META_ES_CONFIG_ID;
    });
  });
});

/**
 * ATENDIMENTO WHATSAPP (Fase 1, PR 1) — pelas rotas REAIS, com o Prisma num PostgreSQL real e a Meta (Graph API)
 * simulada no `fetch`. Prova:
 *  - MÓDULO: nasce desligado para todas as empresas (nem o administrador entra); ligado numa, a outra segue sem;
 *  - CONFIGURAÇÃO: token e segredo do app CIFRADOS no banco; nenhum segredo volta em resposta nenhuma; o verify token
 *    aparece UMA vez (no banco só o hash); número de outra empresa = 409; "Testar conexão" passo a passo;
 *  - RBAC: só "Atendimento pelo WhatsApp › Gerenciar" configura (quem só atende, não);
 *  - WEBHOOK: a verificação (GET) só com o verify token certo; o aviso (POST) só com a assinatura certa do corpo cru;
 *    IDEMPOTENTE pelo id da mensagem; status só avançam; conversa encerrada reabre;
 *  - MULTIEMPRESA: o app de uma empresa não grava na outra, nem conhecendo o número dela; o app do Frivo só alcança as
 *    contas sem app próprio;
 *  - MÍDIA: baixada depois da resposta e guardada no Blob privado da empresa (ou no banco, se pequena e o Blob off);
 *    grande demais ou corrompida = FALHOU com o motivo;
 *  - ENVIO: texto e mídia só com a janela de 24 h aberta (fechada = recusa sem chamar a Meta); modelo fora dela; erro
 *    da Meta vira FALHOU em português; conversa de outra empresa não existe;
 *  - nenhum token aparece em resposta nem em log.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/whatsapp-pg
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import path from "node:path";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { assinar, hashVerifyToken } from "@/lib/whatsapp/assinatura";
import { definirArmazenamento } from "@/lib/arquivos/armazenamento";
import { armazenamentoEmMemoria } from "@/lib/arquivos/memoria";
import { JANELA_MS } from "@/lib/whatsapp/janela";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_whatsapp_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const APP = "https://app.frivo.test";

// Credenciais FICTÍCIAS de teste (nenhuma é real)
const T1 = "EAAG-token-ficticio-empresa-1-0000000000AAAA";
const S1 = "segredoapp1ficticio0000000000001";
const P1 = "100000000000001"; const W1 = "200000000000001";
const T2 = "EAAG-token-ficticio-empresa-2-0000000000BBBB";
const S2 = "segredoapp2ficticio0000000000002";
const P2 = "100000000000002"; const W2 = "200000000000002";
const T3 = "EAAG-token-ficticio-empresa-3-0000000000CCCC";
const P3 = "100000000000003"; const W3 = "200000000000003";
const SEGREDO_FRIVO = "segredodoappdofrivo0000000000999";
const CLIENTE = "5562999990000";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (o: { id?: string; empresaId?: string; role?: string; permissoes?: Permissoes } = {}) => {
  const id = o.id ?? "uA1";
  sessao.atual = { user: { id, name: id, email: `${id}@x.com`, empresaId: o.empresaId ?? "e1", role: o.role ?? "ADMIN", permissoes: o.permissoes ?? permissoesTotais(), tecnicoId: null } };
};
// after() do Next só existe dentro de uma requisição de verdade: aqui guarda e roda quando o teste mandar
const depois = vi.hoisted(() => ({ fila: [] as (() => unknown)[] }));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: (fn: () => unknown) => { depois.fila.push(fn); } }));
const rodarDepois = async () => { const f = depois.fila.splice(0); for (const fn of f) await fn(); };

/* ───────── a Meta simulada ───────── */
const meta = vi.hoisted(() => ({
  chamadas: [] as { metodo: string; url: string; auth: string | null; corpo: any }[],
  seq: 0,
  /** Próximo envio falha com este código da Meta */
  falharEnvio: null as number | null,
  midias: new Map<string, { bytes: Uint8Array; mime: string; tamanhoInformado?: number; shaErrado?: boolean }>(),
}));
const TOKENS: Record<string, { pnid: string; waba: string }> = { [T1]: { pnid: P1, waba: W1 }, [T2]: { pnid: P2, waba: W2 }, [T3]: { pnid: P3, waba: W3 } };
const resp = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });

async function fetchFalso(entrada: string | URL | Request, init?: RequestInit) {
  const url = new URL(String(entrada));
  const metodo = init?.method ?? "GET";
  const auth = new Headers(init?.headers).get("authorization");
  let corpo: any = null;
  if (typeof init?.body === "string") corpo = JSON.parse(init.body);
  else if (init?.body instanceof FormData) corpo = Object.fromEntries([...init.body.entries()].map(([k, v]) => [k, typeof v === "string" ? v : `arquivo:${(v as File).name}`]));
  meta.chamadas.push({ metodo, url: url.pathname + url.search, auth, corpo });

  if (url.host === "lookaside.fbsbx.test") {
    const m = meta.midias.get(url.pathname.slice(1));
    return m ? new Response(new Uint8Array(m.bytes), { status: 200 }) : resp(404, {});
  }
  if (url.host !== "graph.facebook.com") return resp(404, {});
  const token = auth?.replace(/^Bearer /, "") ?? "";
  const dono = TOKENS[token];
  if (!dono) return resp(401, { error: { message: "Invalid OAuth access token", code: 190 } });
  const [, , alvo, recurso] = url.pathname.split("/");
  if (metodo === "GET" && alvo === dono.pnid && !recurso) return resp(200, { display_phone_number: "+55 62 3000-0000", verified_name: "Empresa Fictícia", quality_rating: "GREEN", id: dono.pnid });
  if (metodo === "GET" && alvo === dono.waba && recurso === "phone_numbers") return resp(200, { data: [{ id: dono.pnid }] });
  if (metodo === "POST" && alvo === dono.waba && recurso === "subscribed_apps") return resp(200, { success: true });
  if (metodo === "POST" && alvo === dono.pnid && recurso === "media") return resp(200, { id: `MEDIA_OUT_${++meta.seq}` });
  if (metodo === "POST" && alvo === dono.pnid && recurso === "messages") {
    if (meta.falharEnvio) { const code = meta.falharEnvio; meta.falharEnvio = null; return resp(400, { error: { message: "(#x) erro", code } }); }
    return resp(200, { messaging_product: "whatsapp", contacts: [{ input: corpo.to, wa_id: corpo.to }], messages: [{ id: `wamid.OUT${++meta.seq}` }] });
  }
  if (metodo === "GET" && meta.midias.has(alvo)) {
    const m = meta.midias.get(alvo)!;
    const sha = createHash("sha256").update(m.bytes).digest("hex");
    return resp(200, { url: `https://lookaside.fbsbx.test/${alvo}`, mime_type: m.mime, sha256: m.shaErrado ? "0".repeat(64) : sha, file_size: m.tamanhoInformado ?? m.bytes.length, id: alvo });
  }
  return resp(400, { error: { message: "Unsupported request", code: 100 } });
}

/* ───────── chamadas às rotas ───────── */
async function chamar(rota: string, metodo: string, o: { corpo?: unknown; bruto?: string; headers?: Record<string, string>; busca?: string } = {}) {
  const { NextRequest } = await import("next/server");
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const body = o.bruto ?? (o.corpo === undefined ? undefined : JSON.stringify(o.corpo));
  const req = new NextRequest(`${APP}/api/${rota}${o.busca ?? ""}`, { method: metodo, headers: { "Content-Type": "application/json", ...o.headers }, body });
  const res: Response = await (mod as any)[metodo](req, { params: Promise.resolve({}) });
  const texto = await res.text();
  let json: any = null;
  try { json = JSON.parse(texto); } catch { /* texto puro (challenge) */ }
  return { status: res.status, json, texto };
}
const config = (metodo: string, corpo?: unknown) => chamar("configuracoes/whatsapp", metodo, { corpo });

/** Um aviso da Meta no formato real */
function avisoMeta(phoneNumberId: string, o: { messages?: unknown[]; statuses?: unknown[]; contacts?: unknown[] } = {}) {
  return { object: "whatsapp_business_account", entry: [{ id: "WABA", changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { display_phone_number: "556230000000", phone_number_id: phoneNumberId }, ...o } }] }] };
}
const texto = (id: string, corpo: string, de = CLIENTE, ts = Math.floor(Date.now() / 1000)) => ({ id, from: de, timestamp: String(ts), type: "text", text: { body: corpo } });
/** Manda o aviso ao webhook: assinado com `segredo` (null = sem assinatura), na URL da conta `chave` (null = app do Frivo) */
const avisar = (corpo: unknown, segredo: string | null, chave: string | null) => {
  const bruto = JSON.stringify(corpo);
  return chamar("webhooks/whatsapp", "POST", { bruto, busca: chave ? `?c=${chave}` : "", headers: segredo ? { "X-Hub-Signature-256": assinar(bruto, segredo) } : {} });
};

describe.skipIf(!URL_PG)("Atendimento WhatsApp — fundação (PostgreSQL real, Meta simulada)", () => {
  let prisma: any;
  let modulos: typeof import("@/lib/modulos/servidor");
  let envio: typeof import("@/lib/whatsapp/enviar-server");
  const chaves: Record<string, string> = {};
  const logs: string[] = [];

  const ligar = async (empresaId: string, ativo = true) => { await modulos.definirModulo(empresaId, "whatsapp", ativo, null); modulos.esquecerModulos(); };
  const contaDe = (empresaId: string) => prisma.whatsappConta.findFirst({ where: { empresaId } });
  const conversaDe = (empresaId: string, telefone = CLIENTE) => prisma.whatsappConversa.findFirst({ where: { empresaId, telefone } });
  const mensagens = (empresaId: string) => prisma.whatsappMensagem.findMany({ where: { empresaId }, orderBy: { criadoEm: "asc" } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    delete process.env.NEXTAUTH_URL;
    delete process.env.META_APP_SECRET;
    delete process.env.WHATSAPP_VERIFY_TOKEN;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    modulos = await import("@/lib/modulos/servidor");
    envio = await import("@/lib/whatsapp/enviar-server");
    vi.stubGlobal("fetch", vi.fn(fetchFalso));
    for (const nivel of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, nivel).mockImplementation((...a: unknown[]) => { logs.push(a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" ")); });
    }

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício", cnpj: "12345678000190", email: "e1@x.test" },
      { id: "e2", nome: "Frio Exemplo", cnpj: "98765432000110", email: "e2@x.test" },
      { id: "e3", nome: "Ar Modelo", cnpj: "11111111000191", email: "e3@x.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA1", empresaId: "e1", nome: "Gabi Dona", email: "g@x.test", senha: "x", role: "ADMIN" },
      { id: "uAt", empresaId: "e1", nome: "Ana Atendente", email: "a@x.test", senha: "x", role: "OPERADOR" },
      { id: "uB", empresaId: "e2", nome: "Beto Dono", email: "b@x.test", senha: "x", role: "ADMIN" },
      { id: "uC", empresaId: "e3", nome: "Cris Dona", email: "c@x.test", senha: "x", role: "ADMIN" },
    ] });
    definirArmazenamento(null);
    logar();
  }, 180_000);

  beforeEach(() => { meta.chamadas.length = 0; meta.falharEnvio = null; depois.fila.length = 0; logar(); });

  afterAll(async () => {
    definirArmazenamento(undefined);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  /* ═════════ módulo e configuração ═════════ */

  describe("O módulo nasce DESLIGADO e a configuração guarda os segredos cifrados", () => {
    it("sem ligar o módulo, nem o administrador configura (403 com o aviso do módulo)", async () => {
      expect(await prisma.empresaModulo.count()).toBe(0);
      const r = await config("GET");
      expect(r.status).toBe(403);
      expect(r.json).toMatchObject({ modulo: "whatsapp", erro: expect.stringMatching(/Atendimento pelo WhatsApp está desligado/) });
      expect((await config("PUT", { phoneNumberId: P1, wabaId: W1, token: T1, appSecret: S1 })).status).toBe(403);
      expect(await prisma.whatsappConta.count()).toBe(0);
    });

    it("ligado na e1: o RBAC vale — quem só atende não configura; sem nada, também não", async () => {
      await ligar("e1");
      logar({ id: "uAt", role: "OPERADOR", permissoes: montarPermissoes({ atendimento: ["atender", "verTodas"] }) });
      expect((await config("GET")).status).toBe(403);
      expect((await config("PUT", { phoneNumberId: P1, wabaId: W1, token: T1, appSecret: S1 })).status).toBe(403);
      logar({ id: "uAt", role: "OPERADOR", permissoes: montarPermissoes({}) });
      expect((await config("GET")).status).toBe(403);
      logar({ id: "uAt", role: "OPERADOR", permissoes: montarPermissoes({ atendimento: ["gerenciar"] }) });
      expect(await config("GET")).toMatchObject({ status: 200, json: { conta: null, appDoFrivo: false } });
      // e a e2 continua sem o módulo
      logar({ id: "uB", empresaId: "e2" });
      expect((await config("GET")).status).toBe(403);
    });

    it("validação: sem token na criação; sem o segredo do app (o do Frivo não existe); ids não numéricos", async () => {
      expect(await config("PUT", { phoneNumberId: P1, wabaId: W1, appSecret: S1 })).toMatchObject({ status: 400, json: { campo: "token" } });
      expect(await config("PUT", { phoneNumberId: P1, wabaId: W1, token: T1 })).toMatchObject({ status: 400, json: { campo: "appSecret" } });
      expect(await config("PUT", { phoneNumberId: P1, wabaId: W1, token: T1, usarAppDoFrivo: true })).toMatchObject({ status: 400, json: { campo: "appSecret" } });
      expect(await config("PUT", { phoneNumberId: "abc", wabaId: W1, token: T1, appSecret: S1 })).toMatchObject({ status: 400, json: { campo: "phoneNumberId" } });
      expect(await prisma.whatsappConta.count()).toBe(0);
    });

    it("salva: token e segredo CIFRADOS, verify token UMA vez (no banco só o hash), nada de segredo na leitura", async () => {
      const r = await config("PUT", { phoneNumberId: P1, wabaId: W1, token: T1, appSecret: S1 });
      expect(r.status).toBe(200);
      const vt: string = r.json.verifyToken;
      expect(vt).toMatch(/^[A-Za-z0-9]{32}$/);
      expect(r.json.conta).toMatchObject({ phoneNumberId: P1, wabaId: W1, ativo: true, temToken: true, tokenFinal: "…AAAA", appProprio: true, temVerifyToken: true, origem: "MANUAL" });
      expect(r.json.conta.urlWebhook).toMatch(new RegExp(`^${APP}/api/webhooks/whatsapp\\?c=[0-9a-f]{32}$`));

      const c = await contaDe("e1");
      chaves.e1 = c.chaveWebhook;
      expect(c.tokenCifrado).not.toContain(T1);
      expect(c.appSecretCifrado).not.toContain(S1);
      expect(c.verifyTokenHash).toBe(hashVerifyToken(vt));
      expect(c.criadoPorId).toBe("uA1");

      const lido = await config("GET");
      const tudo = JSON.stringify(lido.json);
      for (const segredo of [T1, S1, vt, c.tokenCifrado, c.appSecretCifrado, c.verifyTokenHash]) expect(tudo).not.toContain(segredo);
      expect(lido.json.conta.tokenFinal).toBe("…AAAA");

      // salvar de novo sem token e sem segredo mantém os dois; o verify token não muda (nem volta)
      const de_novo = await config("PUT", { phoneNumberId: P1, wabaId: W1 });
      expect(de_novo.json.verifyToken).toBeNull();
      expect((await contaDe("e1")).tokenCifrado).toBe(c.tokenCifrado);
      expect((await contaDe("e1")).verifyTokenHash).toBe(c.verifyTokenHash);
      // pedir um novo: volta uma vez e o antigo deixa de valer
      const novo = await config("PUT", { phoneNumberId: P1, wabaId: W1, gerarVerifyToken: true });
      expect(novo.json.verifyToken).toMatch(/^[A-Za-z0-9]{32}$/);
      expect(novo.json.verifyToken).not.toBe(vt);
      chaves.vtE1 = novo.json.verifyToken;
    });

    it("o mesmo número em outra empresa = 409 (e nada da e1 vaza)", async () => {
      await ligar("e2");
      logar({ id: "uB", empresaId: "e2" });
      expect((await config("GET")).json.conta).toBeNull();
      const r = await config("PUT", { phoneNumberId: P1, wabaId: W2, token: T2, appSecret: S2 });
      expect(r).toMatchObject({ status: 409, json: { campo: "phoneNumberId", erro: "Este número já está conectado em outra empresa do Frivo." } });
      const ok = await config("PUT", { phoneNumberId: P2, wabaId: W2, token: T2, appSecret: S2 });
      expect(ok.status).toBe(200);
      chaves.e2 = (await contaDe("e2")).chaveWebhook;
      expect(chaves.e2).not.toBe(chaves.e1);
    });

    it("Testar conexão: lê o número, confere a WABA e liga os avisos — com o token só no cabeçalho", async () => {
      const r = await chamar("configuracoes/whatsapp/testar", "POST");
      expect(r.status).toBe(200);
      expect(r.json.ok).toBe(true);
      expect(r.json.passos.map((p: any) => p.ok)).toEqual([true, true, true]);
      expect(r.json.conta).toMatchObject({ numeroExibicao: "+55 62 3000-0000", nomeVerificado: "Empresa Fictícia", ultimoTesteOk: true });
      expect(meta.chamadas.map((c) => `${c.metodo} ${c.url.split("?")[0]}`)).toEqual([
        `GET /v24.0/${P1}`, `GET /v24.0/${W1}/phone_numbers`, `POST /v24.0/${W1}/subscribed_apps`,
      ]);
      for (const c of meta.chamadas) {
        expect(c.auth).toBe(`Bearer ${T1}`);
        expect(c.url).not.toContain(T1);
      }
    });

    it("Testar conexão com o token errado: falha explicada, gravada no último teste", async () => {
      const c = await contaDe("e1");
      const { criptografar } = await import("@/lib/crypto");
      await prisma.whatsappConta.update({ where: { id: c.id }, data: { tokenCifrado: criptografar("EAAG-token-que-a-meta-nao-conhece-000000") } });
      const r = await chamar("configuracoes/whatsapp/testar", "POST");
      expect(r.json.ok).toBe(false);
      expect(r.json.passos[0]).toMatchObject({ ok: false, detalhe: expect.stringMatching(/token de acesso do WhatsApp é inválido/) });
      expect(await contaDe("e1")).toMatchObject({ ultimoTesteOk: false, ultimoTesteErro: expect.stringMatching(/token/) });
      // devolve o token certo (o PUT com token novo também zera o teste anterior)
      const s = await config("PUT", { phoneNumberId: P1, wabaId: W1, token: T1 });
      expect(s.json.conta).toMatchObject({ ultimoTesteOk: null, numeroExibicao: null });
    });
  });

  /* ═════════ webhook ═════════ */

  describe("Webhook: verificação e assinatura", () => {
    it("GET: o challenge volta só com o verify token certo, na URL da conta", async () => {
      const q = (token: string, c = chaves.e1) => chamar("webhooks/whatsapp", "GET", { busca: `?c=${c}&hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=1158201444` });
      expect(await q(chaves.vtE1)).toMatchObject({ status: 200, texto: "1158201444" });
      expect((await q("errado")).status).toBe(403);
      expect((await q(chaves.vtE1, chaves.e2)).status).toBe(403); // token da e1 na URL da e2
      expect((await q(chaves.vtE1, "f".repeat(32))).status).toBe(403);
      expect((await chamar("webhooks/whatsapp", "GET", { busca: `?c=${chaves.e1}&hub.mode=unsubscribe&hub.verify_token=${chaves.vtE1}&hub.challenge=1` })).status).toBe(403);
      // sem `c`: o verify token do app do Frivo (ambiente); sem ele configurado, nada passa
      expect((await chamar("webhooks/whatsapp", "GET", { busca: `?hub.mode=subscribe&hub.verify_token=x&hub.challenge=9` })).status).toBe(403);
      process.env.WHATSAPP_VERIFY_TOKEN = "verify-do-app-do-frivo";
      expect(await chamar("webhooks/whatsapp", "GET", { busca: `?hub.mode=subscribe&hub.verify_token=verify-do-app-do-frivo&hub.challenge=9` })).toMatchObject({ status: 200, texto: "9" });
      delete process.env.WHATSAPP_VERIFY_TOKEN;
    });

    it("POST sem assinatura, com assinatura de outro segredo, ou em URL desconhecida: 401 e nada gravado", async () => {
      const corpo = avisoMeta(P1, { messages: [texto("wamid.X1", "Oi")] });
      expect((await avisar(corpo, null, chaves.e1)).status).toBe(401);
      expect((await avisar(corpo, S2, chaves.e1)).status).toBe(401);
      expect((await avisar(corpo, S1, "0".repeat(32))).status).toBe(401);
      expect((await avisar(corpo, S1, "nao-hex")).status).toBe(401);
      expect((await avisar(corpo, S1, null)).status).toBe(401); // sem META_APP_SECRET, a URL do Frivo não aceita nada
      expect(await prisma.whatsappMensagem.count()).toBe(0);
    });

    it("corpo grande demais: 413 sem ler", async () => {
      const bruto = "x".repeat(1024 * 1024 + 10);
      const r = await chamar("webhooks/whatsapp", "POST", { bruto, busca: `?c=${chaves.e1}`, headers: { "X-Hub-Signature-256": assinar(bruto, S1) } });
      expect(r.status).toBe(413);
    });
  });

  describe("Webhook: o que chega é gravado uma vez só, na empresa certa", () => {
    it("a 1ª mensagem cria a conversa (aberta, na caixa), com o nome do perfil, a janela e a prévia", async () => {
      const ts = Math.floor(Date.now() / 1000) - 60;
      const corpo = avisoMeta(P1, { contacts: [{ wa_id: CLIENTE, profile: { name: "Maria Cliente" } }], messages: [texto("wamid.IN1", "O ar da recepção parou", CLIENTE, ts)] });
      const r = await avisar(corpo, S1, chaves.e1);
      expect(r).toMatchObject({ status: 200, json: { ok: true } });
      const conv = await conversaDe("e1");
      expect(conv).toMatchObject({ situacao: "ABERTA", nomePerfil: "Maria Cliente", ultimaPrevia: "O ar da recepção parou", atendenteId: null });
      expect(conv.ultimaEntradaEm.getTime()).toBe(ts * 1000);
      expect(await mensagens("e1")).toMatchObject([{ wamid: "wamid.IN1", direcao: "ENTRADA", tipo: "texto", texto: "O ar da recepção parou", status: "RECEBIDA" }]);
      expect((await contaDe("e1")).ultimoWebhookEm).toBeInstanceOf(Date);
    });

    it("IDEMPOTENTE: o mesmo aviso de novo (a Meta reenvia) não grava outra vez nem mexe na conversa", async () => {
      const antes = await conversaDe("e1");
      const corpo = avisoMeta(P1, { messages: [texto("wamid.IN1", "O ar da recepção parou")] });
      expect((await avisar(corpo, S1, chaves.e1)).status).toBe(200);
      expect((await avisar(corpo, S1, chaves.e1)).status).toBe(200);
      expect(await prisma.whatsappMensagem.count({ where: { wamid: "wamid.IN1" } })).toBe(1);
      expect((await conversaDe("e1")).ultimaEntradaEm).toEqual(antes.ultimaEntradaEm);
    });

    it("mensagem atrasada não volta o relógio da janela nem a prévia", async () => {
      const antes = await conversaDe("e1");
      const velha = Math.floor(antes.ultimaEntradaEm.getTime() / 1000) - 3600;
      await avisar(avisoMeta(P1, { messages: [texto("wamid.VELHA", "mensagem de uma hora atrás", CLIENTE, velha)] }), S1, chaves.e1);
      const depoisConv = await conversaDe("e1");
      expect(depoisConv.ultimaEntradaEm).toEqual(antes.ultimaEntradaEm);
      expect(depoisConv.ultimaPrevia).toBe("O ar da recepção parou");
      expect(await prisma.whatsappMensagem.count({ where: { conversaId: antes.id } })).toBe(2);
    });

    it("MULTIEMPRESA: o app da e2, assinando certo, manda o número da e1 na URL da e2 — nada entra na e1", async () => {
      const antes = await prisma.whatsappMensagem.count({ where: { empresaId: "e1" } });
      const corpo = avisoMeta(P1, { messages: [texto("wamid.INVASAO", "mensagem forjada")] });
      expect((await avisar(corpo, S2, chaves.e2)).status).toBe(200);
      expect(await prisma.whatsappMensagem.count({ where: { empresaId: "e1" } })).toBe(antes);
      expect(await prisma.whatsappMensagem.count({ where: { wamid: "wamid.INVASAO" } })).toBe(0);
      // e o próprio número da e2, pela URL da e2, entra só na e2
      await avisar(avisoMeta(P2, { messages: [texto("wamid.E2", "Olá empresa 2")] }), S2, chaves.e2);
      expect(await mensagens("e2")).toMatchObject([{ wamid: "wamid.E2" }]);
      expect(await prisma.whatsappConversa.count({ where: { empresaId: "e2" } })).toBe(1);
    });

    it("um aviso com DUAS empresas: cada mensagem vai para a sua, e a de outro caminho é ignorada", async () => {
      const corpo = { object: "whatsapp_business_account", entry: [
        ...avisoMeta(P2, { messages: [texto("wamid.E2b", "da e2")] }).entry,
        ...avisoMeta(P1, { messages: [texto("wamid.E1b", "da e1 pela URL da e2")] }).entry,
      ] };
      await avisar(corpo, S2, chaves.e2);
      expect(await prisma.whatsappMensagem.findMany({ where: { wamid: { in: ["wamid.E2b", "wamid.E1b"] } }, select: { wamid: true, empresaId: true } }))
        .toEqual([{ wamid: "wamid.E2b", empresaId: "e2" }]);
    });

    it("módulo desligado (ou conta desconectada): o aviso é aceito (200) e descartado", async () => {
      await ligar("e1", false);
      expect((await avisar(avisoMeta(P1, { messages: [texto("wamid.OFF", "módulo off")] }), S1, chaves.e1)).status).toBe(200);
      expect(await prisma.whatsappMensagem.count({ where: { wamid: "wamid.OFF" } })).toBe(0);
      await ligar("e1", true);
      // nada é apagado ao desligar
      expect(await prisma.whatsappMensagem.count({ where: { wamid: "wamid.IN1" } })).toBe(1);
    });

    it("conversa ENCERRADA reabre com a mensagem nova (volta para a caixa)", async () => {
      const c = await conversaDe("e1");
      await prisma.whatsappConversa.update({ where: { id: c.id }, data: { situacao: "ENCERRADA", encerradaEm: new Date(), encerradaPorId: "uA1", motivoEncerramento: "resolvido" } });
      await avisar(avisoMeta(P1, { messages: [texto("wamid.REABRE", "Voltou a pingar")] }), S1, chaves.e1);
      expect(await conversaDe("e1")).toMatchObject({ situacao: "ABERTA", encerradaEm: null, encerradaPorId: null, motivoEncerramento: null, ultimaPrevia: "Voltou a pingar" });
    });
  });

  describe("Webhook: mídia vai para o Blob privado da empresa, depois da resposta", () => {
    const foto = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5]);
    const imagem = (id: string, midia: string) => ({ id, from: CLIENTE, timestamp: String(Math.floor(Date.now() / 1000)), type: "image", image: { id: midia, mime_type: "image/jpeg", caption: "Foto da condensadora" } });

    it("com o armazenamento ligado: PENDENTE na resposta; depois, OK com a chave da e1 e sem conteúdo no banco", async () => {
      const mem = armazenamentoEmMemoria();
      definirArmazenamento(mem);
      meta.midias.set("MID1", { bytes: foto, mime: "image/jpeg" });
      await avisar(avisoMeta(P1, { messages: [imagem("wamid.FOTO1", "MID1")] }), S1, chaves.e1);
      let m = await prisma.whatsappMensagem.findFirst({ where: { wamid: "wamid.FOTO1" } });
      expect(m).toMatchObject({ tipo: "imagem", texto: "Foto da condensadora", midiaIdMeta: "MID1", midiaSituacao: "PENDENTE", chaveArquivo: null });
      expect(meta.chamadas.filter((c) => c.url.includes("MID1"))).toHaveLength(0); // nada baixado antes da resposta
      await rodarDepois();
      m = await prisma.whatsappMensagem.findFirst({ where: { wamid: "wamid.FOTO1" } });
      expect(m).toMatchObject({ midiaSituacao: "OK", conteudo: "", arquivoPendente: false, midiaTamanho: foto.length, midiaMime: "image/jpeg" });
      expect(m.chaveArquivo).toMatch(/^e1\/whatsapp\/\d{4}\/\d{2}\/[0-9a-f]{32}\.jpg$/);
      expect(m.sha256).toBe(createHash("sha256").update(foto).digest("hex"));
      // download com o token no cabeçalho (também no endereço da Meta)
      for (const c of meta.chamadas) expect(c.auth).toBe(`Bearer ${T1}`);
      // rodar o download de novo não baixa outra vez
      meta.chamadas.length = 0;
      const { baixarMidiaDaMensagem } = await import("@/lib/whatsapp/receber-server");
      expect(await baixarMidiaDaMensagem(m.id)).toBe("NADA");
      expect(meta.chamadas).toHaveLength(0);
      definirArmazenamento(null);
    });

    it("com o armazenamento desligado e arquivo pequeno: vai para o banco (pendente), como os anexos da OS", async () => {
      meta.midias.set("MID2", { bytes: foto, mime: "image/jpeg" });
      await avisar(avisoMeta(P1, { messages: [imagem("wamid.FOTO2", "MID2")] }), S1, chaves.e1);
      await rodarDepois();
      const m = await prisma.whatsappMensagem.findFirst({ where: { wamid: "wamid.FOTO2" } });
      expect(m).toMatchObject({ midiaSituacao: "OK", chaveArquivo: null, arquivoPendente: true });
      expect(m.conteudo).toMatch(/^data:image\/jpeg;base64,/);
    });

    it("grande demais ou corrompido: FALHOU com o motivo, e a mensagem continua lá", async () => {
      meta.midias.set("MIDG", { bytes: foto, mime: "video/mp4", tamanhoInformado: 30 * 1024 * 1024 });
      meta.midias.set("MIDX", { bytes: foto, mime: "image/jpeg", shaErrado: true });
      await avisar(avisoMeta(P1, { messages: [
        { id: "wamid.GRANDE", from: CLIENTE, timestamp: "1764763200", type: "video", video: { id: "MIDG", mime_type: "video/mp4" } },
        imagem("wamid.CORROMPIDA", "MIDX"),
      ] }), S1, chaves.e1);
      await rodarDepois();
      expect(await prisma.whatsappMensagem.findFirst({ where: { wamid: "wamid.GRANDE" } })).toMatchObject({ midiaSituacao: "FALHOU", erro: expect.stringMatching(/grande demais/) });
      expect(await prisma.whatsappMensagem.findFirst({ where: { wamid: "wamid.CORROMPIDA" } })).toMatchObject({ midiaSituacao: "FALHOU", erro: expect.stringMatching(/não confere/), conteudo: "" });
    });
  });

  /* ═════════ envio ═════════ */

  describe("Envio: só na janela de 24 h (fora dela, só modelo)", () => {
    it("janela aberta: texto sai com o token no cabeçalho, para o telefone da conversa, e fica ENVIADA com o wamid", async () => {
      const c = await conversaDe("e1");
      const r = await envio.enviarNaConversa({ empresaId: "e1", conversaId: c.id, autorId: "uAt", conteudo: { tipo: "texto", texto: "  Bom dia! Vamos agendar a visita.  " } });
      expect(r).toMatchObject({ ok: true, wamid: expect.stringMatching(/^wamid\.OUT\d+$/) });
      const chamada = meta.chamadas.at(-1)!;
      expect(chamada).toMatchObject({ metodo: "POST", url: `/v24.0/${P1}/messages`, auth: `Bearer ${T1}` });
      expect(chamada.corpo).toEqual({ messaging_product: "whatsapp", recipient_type: "individual", to: CLIENTE, type: "text", text: { body: "Bom dia! Vamos agendar a visita.", preview_url: false } });
      const m = await prisma.whatsappMensagem.findUnique({ where: { id: (r as any).mensagemId } });
      expect(m).toMatchObject({ direcao: "SAIDA", status: "ENVIADA", autorId: "uAt", texto: "Bom dia! Vamos agendar a visita.", wamid: (r as any).wamid });
      expect((await conversaDe("e1")).ultimaPrevia).toBe("Bom dia! Vamos agendar a visita.");
      chaves.saida = (r as any).wamid;
    });

    it("os status da Meta só avançam: entregue → lida; 'entregue' atrasado não volta; falhou depois de lida não vale", async () => {
      const st = (status: string, erro?: unknown) => avisar(avisoMeta(P1, { statuses: [{ id: chaves.saida, status, timestamp: "1764763300", recipient_id: CLIENTE, ...(erro ? { errors: [erro] } : {}) }] }), S1, chaves.e1);
      const ver = async () => (await prisma.whatsappMensagem.findFirst({ where: { wamid: chaves.saida } })).status;
      await st("delivered"); expect(await ver()).toBe("ENTREGUE");
      await st("read"); expect(await ver()).toBe("LIDA");
      await st("delivered"); expect(await ver()).toBe("LIDA");
      await st("failed", { code: 131026 }); expect(await ver()).toBe("LIDA");
      // status de uma mensagem da e1 mandado pelo app da e2: ignorado
      await prisma.whatsappMensagem.updateMany({ where: { wamid: chaves.saida }, data: { status: "ENVIADA" } });
      await avisar(avisoMeta(P1, { statuses: [{ id: chaves.saida, status: "failed", timestamp: "1", errors: [{ code: 131026 }] }] }), S2, chaves.e2);
      expect(await ver()).toBe("ENVIADA");
    });

    it("mídia na janela: sobe o arquivo, envia com a legenda e guarda o que foi mandado", async () => {
      const c = await conversaDe("e1");
      const pdf = new TextEncoder().encode("%PDF-1.4 orçamento fictício");
      const r = await envio.enviarNaConversa({ empresaId: "e1", conversaId: c.id, autorId: "uAt", conteudo: { tipo: "midia", bytes: pdf, mime: "application/pdf", nome: "Orçamento 123.pdf", legenda: "Segue o orçamento" } });
      expect(r.ok).toBe(true);
      const [subida, mensagem] = meta.chamadas.slice(-2);
      expect(subida).toMatchObject({ url: `/v24.0/${P1}/media`, corpo: { messaging_product: "whatsapp", type: "application/pdf", file: "arquivo:Orçamento 123.pdf" } });
      expect(mensagem.corpo).toMatchObject({ type: "document", document: { id: expect.stringMatching(/^MEDIA_OUT_/), caption: "Segue o orçamento", filename: "Orçamento 123.pdf" } });
      const m = await prisma.whatsappMensagem.findUnique({ where: { id: (r as any).mensagemId } });
      expect(m).toMatchObject({ tipo: "documento", midiaNome: "Orçamento 123.pdf", midiaSituacao: "OK", status: "ENVIADA" });
      // arquivo não aceito pelo WhatsApp: recusa antes de gravar ou chamar a Meta
      meta.chamadas.length = 0;
      const ruim = await envio.enviarNaConversa({ empresaId: "e1", conversaId: c.id, autorId: "uAt", conteudo: { tipo: "midia", bytes: new Uint8Array(10), mime: "application/x-msdownload", nome: "virus.exe" } });
      expect(ruim).toMatchObject({ ok: false, codigo: "INVALIDO" });
      expect(meta.chamadas).toHaveLength(0);
    });

    it("janela FECHADA: texto e mídia recusados SEM chamar a Meta; modelo aprovado sai", async () => {
      const c = await conversaDe("e1");
      await prisma.whatsappConversa.update({ where: { id: c.id }, data: { ultimaEntradaEm: new Date(Date.now() - JANELA_MS - 60_000) } });
      const antes = await prisma.whatsappMensagem.count();
      const r = await envio.enviarNaConversa({ empresaId: "e1", conversaId: c.id, autorId: "uAt", conteudo: { tipo: "texto", texto: "Oi?" } });
      expect(r).toMatchObject({ ok: false, codigo: "JANELA_FECHADA", erro: expect.stringMatching(/só um modelo aprovado/) });
      const r2 = await envio.enviarNaConversa({ empresaId: "e1", conversaId: c.id, autorId: "uAt", conteudo: { tipo: "midia", bytes: new Uint8Array([1]), mime: "image/png", nome: "a.png" } });
      expect(r2).toMatchObject({ ok: false, codigo: "JANELA_FECHADA" });
      expect(meta.chamadas).toHaveLength(0);
      expect(await prisma.whatsappMensagem.count()).toBe(antes);

      const mod = await envio.enviarNaConversa({ empresaId: "e1", conversaId: c.id, autorId: "uAt", conteudo: { tipo: "modelo", nome: "visita_confirmada", idioma: "pt_BR", variaveis: ["Maria", "05/12"], textoExibido: "Visita confirmada para 05/12" } });
      expect(mod.ok).toBe(true);
      expect(meta.chamadas.at(-1)!.corpo).toEqual({
        messaging_product: "whatsapp", recipient_type: "individual", to: CLIENTE, type: "template",
        template: { name: "visita_confirmada", language: { code: "pt_BR" }, components: [{ type: "body", parameters: [{ type: "text", text: "Maria" }, { type: "text", text: "05/12" }] }] },
      });
      expect(await prisma.whatsappMensagem.findUnique({ where: { id: (mod as any).mensagemId } })).toMatchObject({ tipo: "modelo", modeloNome: "visita_confirmada", status: "ENVIADA" });
    });

    it("a Meta recusa: a mensagem fica FALHOU com o motivo em português (nada some)", async () => {
      const c = await conversaDe("e1");
      await prisma.whatsappConversa.update({ where: { id: c.id }, data: { ultimaEntradaEm: new Date() } });
      meta.falharEnvio = 131047;
      const r = await envio.enviarNaConversa({ empresaId: "e1", conversaId: c.id, autorId: "uAt", conteudo: { tipo: "texto", texto: "Oi" } });
      expect(r).toMatchObject({ ok: false, codigo: "META", erro: expect.stringMatching(/mais de 24 h/) });
      expect(await prisma.whatsappMensagem.findUnique({ where: { id: (r as any).mensagemId } })).toMatchObject({ status: "FALHOU", wamid: null, erro: expect.stringMatching(/mais de 24 h/) });
    });

    it("MULTIEMPRESA: a e2 não envia pela conversa da e1 (não existe para ela)", async () => {
      const c = await conversaDe("e1");
      const r = await envio.enviarNaConversa({ empresaId: "e2", conversaId: c.id, autorId: "uB", conteudo: { tipo: "texto", texto: "invasão" } });
      expect(r).toMatchObject({ ok: false, codigo: "NAO_ENCONTRADA" });
      expect(meta.chamadas).toHaveLength(0);
    });

    it("Enviar mensagem de teste (Configurações): o modelo hello_world, registrado numa conversa ENCERRADA", async () => {
      const r = await chamar("configuracoes/whatsapp/teste-envio", "POST", { corpo: { para: "(62) 98888-7777" } });
      expect(r).toMatchObject({ status: 200, json: { ok: true } });
      expect(meta.chamadas.at(-1)!.corpo).toMatchObject({ to: "5562988887777", type: "template", template: { name: "hello_world", language: { code: "en_US" } } });
      expect(await conversaDe("e1", "5562988887777")).toMatchObject({ situacao: "ENCERRADA", motivoEncerramento: "Mensagem de teste da conexão" });
      expect((await chamar("configuracoes/whatsapp/teste-envio", "POST", { corpo: { para: "123" } })).json).toMatchObject({ campo: "para" });
    });
  });

  /* ═════════ app do Frivo (Embedded Signup) ═════════ */

  describe("O app do Frivo (URL sem `c`): só para as contas SEM app próprio", () => {
    it("com META_APP_SECRET: a conta da e3 (app do Frivo) recebe; a da e1 (app próprio) é ignorada no mesmo aviso", async () => {
      process.env.META_APP_SECRET = SEGREDO_FRIVO;
      await ligar("e3");
      logar({ id: "uC", empresaId: "e3" });
      expect((await config("GET")).json.appDoFrivo).toBe(true);
      const r = await config("PUT", { phoneNumberId: P3, wabaId: W3, token: T3, usarAppDoFrivo: true });
      expect(r.status).toBe(200);
      expect(r.json.conta.appProprio).toBe(false);
      expect((await contaDe("e3")).appSecretCifrado).toBeNull();

      const corpo = { object: "whatsapp_business_account", entry: [
        ...avisoMeta(P3, { messages: [texto("wamid.E3", "Oi empresa 3")] }).entry,
        ...avisoMeta(P1, { messages: [texto("wamid.E1PELOFRIVO", "pelo app do Frivo")] }).entry,
      ] };
      expect((await avisar(corpo, SEGREDO_FRIVO, null)).status).toBe(200);
      expect(await prisma.whatsappMensagem.findMany({ where: { wamid: { in: ["wamid.E3", "wamid.E1PELOFRIVO"] } }, select: { wamid: true, empresaId: true } }))
        .toEqual([{ wamid: "wamid.E3", empresaId: "e3" }]);
      // a URL própria da e3 (sem app próprio) confere com o segredo do Frivo
      const chaveE3 = (await contaDe("e3")).chaveWebhook;
      expect((await avisar(avisoMeta(P3, { messages: [texto("wamid.E3b", "pela URL")] }), SEGREDO_FRIVO, chaveE3)).status).toBe(200);
      expect((await avisar(avisoMeta(P3, { messages: [texto("wamid.E3c", "x")] }), S1, chaveE3)).status).toBe(401);
      delete process.env.META_APP_SECRET;
    });
  });

  describe("Desconectar", () => {
    it("para de receber e de enviar; nada é apagado; salvar de novo reconecta", async () => {
      const total = await prisma.whatsappMensagem.count({ where: { empresaId: "e1" } });
      expect((await config("DELETE")).status).toBe(200);
      expect(await contaDe("e1")).toMatchObject({ ativo: false });
      await avisar(avisoMeta(P1, { messages: [texto("wamid.DESC", "desconectada")] }), S1, chaves.e1);
      expect(await prisma.whatsappMensagem.count({ where: { empresaId: "e1" } })).toBe(total);
      const c = await conversaDe("e1");
      expect(await envio.enviarNaConversa({ empresaId: "e1", conversaId: c.id, autorId: "uA1", conteudo: { tipo: "texto", texto: "x" } })).toMatchObject({ ok: false, codigo: "DESCONECTADA" });
      expect((await config("PUT", { phoneNumberId: P1, wabaId: W1 })).json.conta.ativo).toBe(true);
    });
  });

  it("nenhum token nem segredo apareceu em log", () => {
    const tudo = logs.join("\n");
    for (const s of [T1, T2, T3, S1, S2, SEGREDO_FRIVO]) expect(tudo).not.toContain(s);
  });
});

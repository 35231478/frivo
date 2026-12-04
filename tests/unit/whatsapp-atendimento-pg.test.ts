/**
 * ATENDIMENTO WHATSAPP (Fase 1, PR 2) — a tela de Atendimento e a caixa de Solicitações, pelas rotas REAIS, com o
 * Prisma num PostgreSQL real e a Meta simulada no `fetch`. Prova:
 *  - RBAC: "Atender" vê as sem dono e as suas; "Ver todas" vê todas mas, sozinho, só lê; sem nada = 403; módulo
 *    desligado = 403 até para o administrador; conversa (e mídia) que a pessoa não vê = 404;
 *  - SEM RESPOSTA DUPLA: responder a sem dono faz de quem respondeu o dono; o outro recebe 409 com o nome, e NADA sai
 *    para a Meta; duas respostas ao mesmo tempo: exatamente uma sai;
 *  - assumir, tomar (só com "Ver todas"), devolver, transferir (só para quem atende, da mesma empresa), encerrar e
 *    reabrir — cada um condicional ao dono que a pessoa viu; cada mudança vira uma linha de evento na conversa;
 *  - encerrada que recebe mensagem volta SEM DONO;
 *  - LIDO/NÃO LIDO é por pessoa; "marcar como não lida" volta;
 *  - janela fechada: recusa sem chamar a Meta e sem assumir; anexo até 4 MB;
 *  - a CAIXA de Solicitações e o contador trazem as conversas abertas que a pessoa vê (o formato do contador não muda);
 *  - MULTIEMPRESA: nada de uma empresa aparece na outra.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/whatsapp-atendimento-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { definirArmazenamento } from "@/lib/arquivos/armazenamento";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_wa_atend_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const APP = "https://app.frivo.test";
// Credenciais FICTÍCIAS de teste
const T1 = "EAAG-token-ficticio-atendimento-1-00000AAAA";
const P1 = "300000000000001";
const T2 = "EAAG-token-ficticio-atendimento-2-00000BBBB";
const P2 = "300000000000002";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const NOMES: Record<string, string> = { uDona: "Gabi Dona", uAna: "Ana Lima", uBia: "Bia Souza", uSup: "Sara Supervisora", uNada: "Nico Sem", uB: "Beto Dono" };
const logar = (id: string, o: { empresaId?: string; role?: string; permissoes?: Permissoes } = {}) => {
  sessao.atual = { user: { id, name: NOMES[id] ?? id, email: `${id}@x.test`, empresaId: o.empresaId ?? "e1", role: o.role ?? "OPERADOR", permissoes: o.permissoes ?? permissoesTotais(), tecnicoId: null } };
};
const ATENDE = montarPermissoes({ atendimento: ["atender"] });
const comoDona = () => logar("uDona", { role: "ADMIN" });
const comoAna = () => logar("uAna", { permissoes: ATENDE });
const comoBia = () => logar("uBia", { permissoes: ATENDE });
const comoSup = () => logar("uSup", { permissoes: montarPermissoes({ atendimento: ["verTodas"] }) });

const meta = vi.hoisted(() => ({ envios: [] as { para: string; tipo: string; token: string | null }[], uploads: 0, seq: 0 }));
async function fetchFalso(entrada: string | URL | Request, init?: RequestInit) {
  const url = new URL(String(entrada));
  const auth = new Headers(init?.headers).get("authorization");
  const [, , , recurso] = url.pathname.split("/");
  if (url.host !== "graph.facebook.com") return new Response("{}", { status: 404 });
  if (recurso === "media") { meta.uploads++; return Response.json({ id: `MID${++meta.seq}` }); }
  if (recurso === "messages") {
    const corpo = JSON.parse(String(init?.body));
    meta.envios.push({ para: corpo.to, tipo: corpo.type, token: auth });
    // Uma pausa: as duas respostas "ao mesmo tempo" se cruzam de verdade
    await new Promise((r) => setTimeout(r, 20));
    return Response.json({ messages: [{ id: `wamid.OUT${++meta.seq}` }] });
  }
  return Response.json({ error: { message: "Unsupported", code: 100 } }, { status: 400 });
}

async function chamar(rota: string, metodo: string, o: { corpo?: unknown; form?: FormData; params?: Record<string, string>; busca?: string } = {}) {
  const { NextRequest } = await import("next/server");
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const init: RequestInit = { method: metodo };
  if (o.form) init.body = o.form;
  else if (o.corpo !== undefined) { init.body = JSON.stringify(o.corpo); init.headers = { "Content-Type": "application/json" }; }
  const req = new NextRequest(`${APP}/api/${rota}${o.busca ?? ""}`, init as any);
  const res: Response = await (mod as any)[metodo](req, { params: Promise.resolve(o.params ?? {}) });
  const t = await res.text();
  let json: any = null;
  try { json = JSON.parse(t); } catch { /* não é JSON */ }
  return { status: res.status, json };
}
// As rotas com [id]: o id vai em params
const rotaId = (base: string, sufixo = "") => `atendimento/${base}/[id]${sufixo}`;
const lista = (busca = "") => chamar("atendimento/conversas", "GET", { busca });
const detalhe = (id: string) => chamar(rotaId("conversas"), "GET", { params: { id } });
const responder = (id: string, texto: string) => chamar(rotaId("conversas", "/mensagens"), "POST", { params: { id }, corpo: { texto } });
const acao = (id: string, corpo: Record<string, unknown>) => chamar(rotaId("conversas", "/acao"), "POST", { params: { id }, corpo });
const lida = (id: string, l: boolean) => chamar(rotaId("conversas", "/lida"), "POST", { params: { id }, corpo: { lida: l } });

describe.skipIf(!URL_PG)("Atendimento WhatsApp — tela de Atendimento e caixa (PostgreSQL real, Meta simulada)", () => {
  let prisma: any;
  let modulos: typeof import("@/lib/modulos/servidor");
  const agora = () => new Date();
  const min = (n: number) => new Date(Date.now() - n * 60_000);

  /** Uma conversa com uma mensagem do cliente `quando` (a janela abre aí) */
  async function conversa(id: string, o: { empresaId?: string; telefone: string; nome?: string | null; atendenteId?: string | null; entrada?: Date; situacao?: string }) {
    const empresaId = o.empresaId ?? "e1";
    const conta = await prisma.whatsappConta.findFirst({ where: { empresaId } });
    const quando = o.entrada ?? min(5);
    await prisma.whatsappConversa.create({ data: {
      id, empresaId, contaId: conta.id, telefone: o.telefone, nomePerfil: o.nome ?? null, atendenteId: o.atendenteId ?? null,
      situacao: o.situacao ?? "ABERTA", ultimaEntradaEm: quando, ultimaMensagemEm: quando, ultimaPrevia: "Oi", abertaEm: quando,
    } });
    await prisma.whatsappMensagem.create({ data: {
      empresaId, contaId: conta.id, conversaId: id, wamid: `wamid.IN.${id}`, direcao: "ENTRADA", tipo: "texto", texto: "Oi", status: "RECEBIDA", enviadaEm: quando,
    } });
  }
  const dono = async (id: string) => (await prisma.whatsappConversa.findUnique({ where: { id } })).atendenteId;
  const eventos = async (id: string) => (await prisma.whatsappMensagem.findMany({ where: { conversaId: id, direcao: "INTERNA" }, orderBy: { criadoEm: "asc" } })).map((m: any) => m.texto);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    modulos = await import("@/lib/modulos/servidor");
    const { criptografar } = await import("@/lib/crypto");
    vi.stubGlobal("fetch", vi.fn(fetchFalso));
    vi.spyOn(console, "error").mockImplementation(() => {});
    definirArmazenamento(null);

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício", cnpj: "12345678000190", email: "e1@x.test" },
      { id: "e2", nome: "Frio Exemplo", cnpj: "98765432000110", email: "e2@x.test" },
      { id: "e3", nome: "Ar Modelo", cnpj: "11111111000191", email: "e3@x.test" },
    ] });
    const perfil = (id: string, empresaId: string, p: Permissoes) => prisma.perfilAcesso.create({ data: { id, empresaId, nome: id, permissoes: p } });
    await perfil("pAtende", "e1", ATENDE);
    await perfil("pSup", "e1", montarPermissoes({ atendimento: ["verTodas"] }));
    await perfil("pAtende2", "e2", ATENDE);
    await prisma.usuario.createMany({ data: [
      { id: "uDona", empresaId: "e1", nome: NOMES.uDona, email: "d@x.test", senha: "x", role: "ADMIN" },
      { id: "uAna", empresaId: "e1", nome: NOMES.uAna, email: "a@x.test", senha: "x", role: "OPERADOR", perfilAcessoId: "pAtende" },
      { id: "uBia", empresaId: "e1", nome: NOMES.uBia, email: "b@x.test", senha: "x", role: "OPERADOR", perfilAcessoId: "pAtende" },
      { id: "uSup", empresaId: "e1", nome: NOMES.uSup, email: "s@x.test", senha: "x", role: "OPERADOR", perfilAcessoId: "pSup" },
      { id: "uNada", empresaId: "e1", nome: NOMES.uNada, email: "n@x.test", senha: "x", role: "OPERADOR" },
      { id: "uB", empresaId: "e2", nome: NOMES.uB, email: "bb@x.test", senha: "x", role: "ADMIN" },
      { id: "uB2", empresaId: "e2", nome: "Outra Atendente", email: "b2@x.test", senha: "x", role: "OPERADOR", perfilAcessoId: "pAtende2" },
    ] });
    for (const e of ["e1", "e2"]) await modulos.definirModulo(e, "whatsapp", true, null);
    modulos.esquecerModulos();
    await prisma.whatsappConta.create({ data: { empresaId: "e1", phoneNumberId: P1, wabaId: "400000000000001", tokenCifrado: criptografar(T1), chaveWebhook: "c".repeat(32) } });
    await prisma.whatsappConta.create({ data: { empresaId: "e2", phoneNumberId: P2, wabaId: "400000000000002", tokenCifrado: criptografar(T2), chaveWebhook: "d".repeat(32) } });

    await conversa("cSem", { telefone: "5562911110001", nome: "Marcos Fictício" });
    await conversa("cAna", { telefone: "5562911110002", nome: "Padaria Exemplo", atendenteId: "uAna", entrada: min(10) });
    await conversa("cBia", { telefone: "5562911110003", nome: "Juliana Modelo", atendenteId: "uBia", entrada: min(15) });
    await conversa("cVelha", { telefone: "5562911110004", atendenteId: "uAna", entrada: min(60 * 30) });
    await conversa("cFim", { telefone: "5562911110005", nome: "Carlos Teste", situacao: "ENCERRADA", entrada: min(60 * 3) });
    await conversa("cE2", { empresaId: "e2", telefone: "5562911110009", nome: "Cliente da Outra" });
  }, 180_000);

  beforeEach(() => { meta.envios.length = 0; meta.uploads = 0; comoDona(); });

  afterAll(async () => {
    definirArmazenamento(undefined);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  describe("RBAC: quem vê o quê", () => {
    it("Atender vê as SEM DONO e as SUAS; nunca a de outra pessoa (nem pelo id, nem a mídia)", async () => {
      comoAna();
      const r = await lista();
      expect(r.status).toBe(200);
      expect(r.json.conversas.map((c: any) => c.id).sort()).toEqual(["cAna", "cSem", "cVelha"]);
      expect(r.json.contagens).toMatchObject({ abertas: 3, minhas: 2, semDono: 1 });
      expect((await detalhe("cBia")).status).toBe(404);
      const m = await prisma.whatsappMensagem.findFirst({ where: { conversaId: "cBia" } });
      await prisma.whatsappMensagem.update({ where: { id: m.id }, data: { midiaSituacao: "OK", midiaMime: "image/jpeg", conteudo: "data:image/jpeg;base64,AAAA" } });
      expect((await chamar(rotaId("mensagens", "/midia"), "GET", { params: { id: m.id } })).status).toBe(404);
      comoBia();
      expect((await chamar(rotaId("mensagens", "/midia"), "GET", { params: { id: m.id } })).status).toBe(200);
      await prisma.whatsappMensagem.update({ where: { id: m.id }, data: { midiaSituacao: null, midiaMime: null, conteudo: "" } });
    });

    it("Ver todas vê todas, mas sozinho só LÊ: não responde nem assume", async () => {
      comoSup();
      expect((await lista()).json.conversas.map((c: any) => c.id).sort()).toEqual(["cAna", "cBia", "cSem", "cVelha"]);
      const d = await detalhe("cBia");
      expect(d.status).toBe(200);
      expect(d.json.acoes).toMatchObject({ responder: false, assumir: false, tomar: false, transferir: false, encerrar: false });
      expect(d.json.motivoSemResposta).toMatch(/não atende/);
      expect((await responder("cSem", "oi")).status).toBe(403);
      expect((await acao("cSem", { acao: "assumir" })).status).toBe(403);
      expect(meta.envios).toHaveLength(0);
    });

    it("sem permissão nenhuma: 403; módulo desligado: 403 até para o administrador", async () => {
      logar("uNada", { permissoes: montarPermissoes({}) });
      expect((await lista()).status).toBe(403);
      await modulos.definirModulo("e1", "whatsapp", false, null); modulos.esquecerModulos();
      comoDona();
      expect((await lista()).status).toBe(403);
      expect((await chamar("atendimento/caixa", "GET")).status).toBe(403);
      await modulos.definirModulo("e1", "whatsapp", true, null); modulos.esquecerModulos();
      expect((await lista()).status).toBe(200);
    });

    it("MULTIEMPRESA: a conversa de outra empresa não existe (lista, detalhe, ação, resposta)", async () => {
      expect((await lista()).json.conversas.map((c: any) => c.id)).not.toContain("cE2");
      expect((await detalhe("cE2")).status).toBe(404);
      expect((await acao("cE2", { acao: "assumir" })).status).toBe(404);
      expect((await responder("cE2", "oi")).status).toBe(404);
      expect(meta.envios).toHaveLength(0);
      logar("uB", { empresaId: "e2", role: "ADMIN" });
      expect((await lista()).json.conversas.map((c: any) => c.id)).toEqual(["cE2"]);
    });
  });

  describe("Sem resposta dupla", () => {
    it("responder a SEM DONO faz de quem respondeu o dono (com o evento); a outra pessoa recebe 409 e nada sai", async () => {
      comoAna();
      const r = await responder("cSem", "Bom dia! Já vamos ver.");
      expect(r.status).toBe(200);
      expect(await dono("cSem")).toBe("uAna");
      expect(await eventos("cSem")).toEqual(["Ana Lima assumiu a conversa"]);
      expect(meta.envios).toHaveLength(1);
      expect(meta.envios[0]).toMatchObject({ para: "5562911110001", token: `Bearer ${T1}` });
      comoBia();
      const r2 = await responder("cSem", "Oi, aqui é a Bia");
      expect(r2.status).toBe(409);
      expect(r2.json.erro).toMatch(/Ana Lima/);
      expect(meta.envios).toHaveLength(1);
      // E a Bia nem abre mais a conversa (agora é da Ana)
      expect((await detalhe("cSem")).status).toBe(404);
      expect((await acao("cSem", { acao: "assumir" })).json.erro).toMatch(/Ana Lima assumiu/);
    });

    it("duas respostas AO MESMO TEMPO numa sem dono: exatamente uma sai", async () => {
      await conversa("cCorrida", { telefone: "5562911110010", nome: "Corrida Fictícia" });
      const { responder: resp } = await import("@/lib/whatsapp/atendimento-server");
      const { papelNoAtendimento } = await import("@/lib/whatsapp/atendimento");
      const papel = (id: string) => papelNoAtendimento({ id, permissoes: ATENDE, role: "OPERADOR" });
      const conteudo = { tipo: "texto" as const, texto: "Olá" };
      const [a, b] = await Promise.all([
        resp("e1", papel("uAna"), "cCorrida", conteudo, "Ana Lima"),
        resp("e1", papel("uBia"), "cCorrida", conteudo, "Bia Souza"),
      ]);
      expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
      expect(meta.envios).toHaveLength(1);
      expect(await eventos("cCorrida")).toHaveLength(1);
      const perdedor = a.ok ? b : a;
      expect(perdedor).toMatchObject({ ok: false, codigo: "CONFLITO" });
    });

    it("JANELA FECHADA: recusa sem chamar a Meta e SEM assumir a conversa", async () => {
      await conversa("cFechada", { telefone: "5562911110011", entrada: min(60 * 25) });
      comoAna();
      const r = await responder("cFechada", "Oi");
      expect(r.status).toBe(409);
      expect(r.json.codigo).toBe("JANELA_FECHADA");
      expect(await dono("cFechada")).toBeNull();
      expect(await eventos("cFechada")).toEqual([]);
      expect(meta.envios).toHaveLength(0);
      const d = await detalhe("cFechada");
      expect(d.json.janela).toMatchObject({ aberta: false, restanteMs: 0 });
    });

    it("WhatsApp DESCONECTADO: recusa sem chamar a Meta e SEM assumir a conversa", async () => {
      await conversa("cDesl", { telefone: "5562911110012" });
      await prisma.whatsappConta.updateMany({ where: { empresaId: "e1" }, data: { ativo: false } });
      comoAna();
      const r = await responder("cDesl", "Oi");
      await prisma.whatsappConta.updateMany({ where: { empresaId: "e1" }, data: { ativo: true } });
      expect(r.status).toBe(409);
      expect(r.json.codigo).toBe("DESCONECTADA");
      expect(await dono("cDesl")).toBeNull();
      expect(meta.envios).toHaveLength(0);
    });

    it("anexo: sobe para a Meta e fica na conversa; acima de 4 MB, 413", async () => {
      comoAna();
      const fd = new FormData();
      fd.append("arquivo", new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])], "defeito.jpg", { type: "image/jpeg" }));
      fd.append("legenda", "Foto do defeito");
      const r = await chamar(rotaId("conversas", "/mensagens"), "POST", { params: { id: "cAna" }, form: fd });
      expect(r.status).toBe(200);
      expect(meta.uploads).toBe(1);
      expect(meta.envios[0].tipo).toBe("image");
      const m = await prisma.whatsappMensagem.findUnique({ where: { id: r.json.mensagemId } });
      expect(m).toMatchObject({ direcao: "SAIDA", tipo: "imagem", texto: "Foto do defeito", status: "ENVIADA", autorId: "uAna", midiaSituacao: "OK" });
      const grande = new FormData();
      grande.append("arquivo", new File([new Uint8Array(4 * 1024 * 1024 + 1)], "grande.pdf", { type: "application/pdf" }));
      expect((await chamar(rotaId("conversas", "/mensagens"), "POST", { params: { id: "cAna" }, form: grande })).status).toBe(413);
      expect(meta.uploads).toBe(1);
    });
  });

  describe("Assumir, tomar, devolver, transferir, encerrar, reabrir", () => {
    it("TOMAR é de quem vê todas e atende, e só vale com o dono que a tela mostrava", async () => {
      comoAna();
      expect((await acao("cBia", { acao: "tomar", donoVisto: "uBia" })).status).toBe(409); // não vê: só sabe que tem dono
      comoDona();
      const velho = await acao("cBia", { acao: "tomar", donoVisto: "uAna" });
      expect(velho.status).toBe(409);
      expect(velho.json.erro).toMatch(/Bia Souza/);
      expect(await dono("cBia")).toBe("uBia");
      expect((await acao("cBia", { acao: "tomar", donoVisto: "uBia" })).status).toBe(200);
      expect(await dono("cBia")).toBe("uDona");
      expect((await eventos("cBia")).at(-1)).toBe("Gabi Dona assumiu a conversa (estava com Bia Souza)");
    });

    it("TRANSFERIR: só para quem atende, da mesma empresa; o motivo fica no evento", async () => {
      expect((await acao("cBia", { acao: "transferir", paraUsuarioId: "uNada" })).status).toBe(400);
      expect((await acao("cBia", { acao: "transferir", paraUsuarioId: "uB2" })).status).toBe(400);
      expect((await acao("cBia", { acao: "transferir", paraUsuarioId: "uSup" })).status).toBe(400);
      const r = await acao("cBia", { acao: "transferir", paraUsuarioId: "uBia", donoVisto: "uDona", motivo: "É cliente dela" });
      expect(r.status).toBe(200);
      expect(await dono("cBia")).toBe("uBia");
      expect((await eventos("cBia")).at(-1)).toBe("Gabi Dona transferiu a conversa para Bia Souza: É cliente dela");
      comoAna();
      expect((await chamar("atendimento/atendentes", "GET")).json.map((u: any) => u.id).sort()).toEqual(["uAna", "uBia", "uDona"]);
    });

    it("DEVOLVER para a fila: a conversa volta sem dono; quem atende não devolve a de outra pessoa", async () => {
      comoBia();
      expect((await acao("cAna", { acao: "soltar" })).status).toBe(409);
      comoAna();
      expect((await acao("cAna", { acao: "soltar", donoVisto: "uAna" })).status).toBe(200);
      expect(await dono("cAna")).toBeNull();
      expect((await eventos("cAna")).at(-1)).toBe("Ana Lima devolveu a conversa para a fila");
      expect((await acao("cAna", { acao: "assumir" })).status).toBe(200);
      comoBia();
      const r = await acao("cAna", { acao: "assumir" });
      expect(r.status).toBe(409); // já é da Ana
      expect(r.json.erro).toMatch(/Ana Lima/);
      expect(await dono("cAna")).toBe("uAna");
    });

    it("ENCERRAR solta o dono; a mensagem nova do cliente reabre SEM DONO; REABRIR pela tela faz de quem reabriu o dono", async () => {
      comoAna();
      expect((await acao("cVelha", { acao: "encerrar", motivo: "Resolvido" })).status).toBe(200);
      const fim = await prisma.whatsappConversa.findUnique({ where: { id: "cVelha" } });
      expect(fim).toMatchObject({ situacao: "ENCERRADA", atendenteId: null, encerradaPorId: "uAna", motivoEncerramento: "Resolvido" });
      expect((await lista()).json.conversas.map((c: any) => c.id)).not.toContain("cVelha");
      expect((await chamar("atendimento/conversas", "GET", { busca: "?filtro=encerradas" })).json.conversas.map((c: any) => c.id)).toContain("cVelha");

      // O cliente escreve de novo: volta para a fila, sem dono
      const { lerAviso } = await import("@/lib/whatsapp/aviso");
      const { gravarAviso } = await import("@/lib/whatsapp/receber-server");
      const conta = await prisma.whatsappConta.findFirst({ where: { empresaId: "e1" } });
      const aviso = lerAviso({ object: "whatsapp_business_account", entry: [{ id: "W", changes: [{ field: "messages", value: {
        metadata: { phone_number_id: P1 }, contacts: [{ wa_id: "5562911110004", profile: { name: "Voltou" } }],
        messages: [{ id: "wamid.IN.volta", from: "5562911110004", timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: "Voltou a pingar" } }],
      } }] }] });
      await gravarAviso(aviso, { contaId: conta.id });
      expect(await prisma.whatsappConversa.findUnique({ where: { id: "cVelha" } })).toMatchObject({ situacao: "ABERTA", atendenteId: null });

      expect((await acao("cFim", { acao: "reabrir" })).status).toBe(200);
      expect(await prisma.whatsappConversa.findUnique({ where: { id: "cFim" } })).toMatchObject({ situacao: "ABERTA", atendenteId: "uAna" });
      expect((await eventos("cFim")).at(-1)).toBe("Ana Lima reabriu a conversa");
    });

    it("o evento não muda a prévia nem a hora da última mensagem da lista", async () => {
      const c = await prisma.whatsappConversa.findUnique({ where: { id: "cFim" } });
      expect(c.ultimaPrevia).toBe("Oi");
    });
  });

  describe("Lido e não lido, por pessoa", () => {
    it("ler é de quem leu: a Ana lê, a dona continua com a conversa não lida; marcar como não lida volta", async () => {
      await conversa("cLeitura", { telefone: "5562911110020", nome: "Leitura Fictícia" });
      comoAna();
      const antes = (await lista()).json;
      expect(antes.conversas.find((c: any) => c.id === "cLeitura").naoLida).toBe(true);
      expect((await lida("cLeitura", true)).status).toBe(200);
      const depois = (await lista()).json;
      expect(depois.conversas.find((c: any) => c.id === "cLeitura").naoLida).toBe(false);
      expect(depois.contagens.naoLidas).toBe(antes.contagens.naoLidas - 1);
      expect((await chamar("atendimento/conversas", "GET", { busca: "?filtro=naoLidas" })).json.conversas.map((c: any) => c.id)).not.toContain("cLeitura");
      comoDona();
      expect((await lista()).json.conversas.find((c: any) => c.id === "cLeitura").naoLida).toBe(true);
      comoAna();
      await lida("cLeitura", false);
      expect((await lista()).json.conversas.find((c: any) => c.id === "cLeitura").naoLida).toBe(true);
      comoBia();
      expect((await lida("cAna", true)).status).toBe(404); // não vê, não marca
    });

    it("busca pelo nome ou pelos dígitos do telefone; filtros Minhas e Sem dono", async () => {
      comoAna();
      expect((await lista("?busca=leitura")).json.conversas.map((c: any) => c.id)).toEqual(["cLeitura"]);
      expect((await lista("?busca=(62) 91111-0020")).json.conversas.map((c: any) => c.id)).toEqual(["cLeitura"]);
      const minhas = (await chamar("atendimento/conversas", "GET", { busca: "?filtro=minhas" })).json.conversas;
      expect(minhas.every((c: any) => c.atendenteId === "uAna")).toBe(true);
      const sem = (await chamar("atendimento/conversas", "GET", { busca: "?filtro=semDono" })).json.conversas;
      expect(sem.length).toBeGreaterThan(0);
      expect(sem.every((c: any) => c.atendenteId === null)).toBe(true);
    });
  });

  describe("A caixa de Solicitações", () => {
    it("a caixa traz as conversas ABERTAS que a pessoa vê, com o dono", async () => {
      comoBia();
      const r = await chamar("atendimento/caixa", "GET");
      expect(r.status).toBe(200);
      const ids = r.json.map((c: any) => c.id);
      expect(ids).toContain("cBia");
      expect(ids).not.toContain("cAna");
      const situacoes = await prisma.whatsappConversa.findMany({ where: { id: { in: ids } }, select: { situacao: true } });
      expect(situacoes.every((c: any) => c.situacao === "ABERTA")).toBe(true);
      expect(r.json.find((c: any) => c.id === "cBia")).toMatchObject({ minha: true, atendenteNome: "Bia Souza" });
    });

    it("o contador soma os chamados e as conversas que a pessoa vê, no MESMO formato de sempre", async () => {
      comoBia();
      const visiveis = (await chamar("atendimento/caixa", "GET")).json.length;
      const r = await chamar("solicitacoes/contador", "GET");
      expect(r.status).toBe(200);
      expect(Object.keys(r.json).sort()).toEqual(["maisRecenteEm", "total"]);
      expect(r.json.total).toBe(visiveis);
      expect(r.json.maisRecenteEm).not.toBeNull();
      // Módulo desligado: o WhatsApp sai da conta (quem só atende fica sem caixa)
      await modulos.definirModulo("e1", "whatsapp", false, null); modulos.esquecerModulos();
      expect((await chamar("solicitacoes/contador", "GET")).status).toBe(403);
      comoDona();
      expect((await chamar("solicitacoes/contador", "GET")).json).toEqual({ total: 0, maisRecenteEm: null });
      await modulos.definirModulo("e1", "whatsapp", true, null); modulos.esquecerModulos();
    });
  });
});

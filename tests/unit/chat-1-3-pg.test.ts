/**
 * CHAT-1.3 no PostgreSQL REAL e pelas rotas reais (dados fictícios) — o nome e a imagem da conversa do técnico com o
 * escritório, por empresa:
 *  - padrão: "Escritório" e a logo da empresa (sem logo, nada: o app mostra o ícone de sempre);
 *  - personalizado: o nome e a imagem; voltar ao padrão; a versão do endereço muda junto;
 *  - permissão: só quem gerencia Configurações grava (o técnico e o operador sem a permissão, não);
 *  - a imagem é conferida pelos BYTES (SVG disfarçado de PNG é recusado) e sai por uma rota pública com cache longo;
 *  - isolamento: o que uma empresa configura não muda a outra;
 *  - o app recebe a conversa junto com as mensagens; o push do escritório para o técnico leva o nome e o ícone.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/chat-1-3-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";
import { PNG, SVG, dataUrl } from "./arquivos-exemplo";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_chat13_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
const push = vi.hoisted(() => ({ envios: [] as any[] }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (f: () => unknown) => { void f(); } }));
vi.mock("@/lib/push/servidor", async (orig) => ({
  ...(await orig<typeof import("@/lib/push/servidor")>()),
  usuariosComAparelho: vi.fn(async () => ["uA", "uT"]),
  enviarPush: vi.fn(async (p: any) => { push.envios.push(p); return { enviados: p.usuarios.length }; }),
}));

const TOTAIS = permissoesTotais();
const como = (u: Record<string, unknown>) => { sessao.atual = { user: u }; };
const comoAdmin = (empresaId = "e1", id = "uA") => como({ id, name: id, email: `${id}@exemplo.test`, empresaId, role: "ADMIN", permissoes: TOTAIS, tecnicoId: null });
const comoOperador = () => como({ id: "uO", name: "uO", email: "uO@exemplo.test", empresaId: "e1", role: "OPERADOR", permissoes: { ...TOTAIS, configuracoes: { ...TOTAIS.configuracoes, gerenciar: false } }, tecnicoId: null });
const comoTecnico = () => como({ id: "uT", name: "uT", email: "joao@exemplo.test", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" });

async function chamar(rota: string, metodo = "GET", params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  const tipo = res.headers.get("content-type") ?? "";
  return { status: res.status, tipo, cache: res.headers.get("cache-control"), json: tipo.includes("json") ? await res.json().catch(() => null) : null, bytes: tipo.startsWith("image/") ? new Uint8Array(await res.arrayBuffer()) : null };
}
const LOGO = dataUrl("image/jpeg", new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]));
const IMAGEM = dataUrl("image/png", PNG);

describe.skipIf(!URL_PG)("CHAT-1.3: nome e imagem da conversa (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["configuracoes/conversa", "publico/conversa-imagem/[empresaId]", "tecnico/conversas", "conversas/pessoas/[usuarioId]"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Exemplo", cnpj: "12.345.678/0001-90", email: "contato@exemplo.test", logo: LOGO },
      { id: "e2", nome: "Outra Exemplo", cnpj: "98.765.432/0001-10", email: "outra@exemplo.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "uA@exemplo.test", senha: "x", role: "ADMIN" },
      { id: "uO", empresaId: "e1", nome: "Otávio", email: "uO@exemplo.test", senha: "x", role: "OPERADOR" },
      { id: "uT", empresaId: "e1", nome: "João Silva", email: "joao@exemplo.test", senha: "x", role: "TECNICO" },
      { id: "uX", empresaId: "e2", nome: "Xavier", email: "uX@exemplo.test", senha: "x", role: "ADMIN" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "1", telefone: "1", email: "joao@exemplo.test" } });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("padrão: \"Escritório\" com a logo (rota pública, cache longo); a empresa sem logo, nenhuma imagem (o ícone de sempre)", async () => {
    comoTecnico();
    const c = (await chamar("tecnico/conversas")).json.conversa;
    expect(c).toMatchObject({ id: null, nome: "Escritório", personalizado: false });
    expect(c.imagem).toMatch(/^\/api\/publico\/conversa-imagem\/e1\?v=\d+$/);
    sessao.atual = null; // a rota da imagem é pública (o ícone do push é buscado pelo próprio aparelho)
    const img = await chamar("publico/conversa-imagem/[empresaId]", "GET", { empresaId: "e1" });
    expect(img).toMatchObject({ status: 200, tipo: "image/jpeg", cache: "public, max-age=31536000, immutable" });
    const { identidadeDaConversa } = await import("@/lib/chat/identidade-servidor");
    expect(await identidadeDaConversa("e2")).toEqual({ id: null, nome: "Escritório", personalizado: false, imagem: null });
    expect((await chamar("publico/conversa-imagem/[empresaId]", "GET", { empresaId: "e2" })).status).toBe(404);
  });

  it("permissão: o técnico e quem não gerencia Configurações não gravam nem leem a configuração", async () => {
    comoTecnico();
    expect((await chamar("configuracoes/conversa", "PUT", {}, { nome: "Central" })).status).toBe(403);
    comoOperador();
    expect((await chamar("configuracoes/conversa", "PUT", {}, { nome: "Central" })).status).toBe(403);
    expect((await chamar("configuracoes/conversa")).status).toBe(403);
    expect((await prisma.empresa.findUnique({ where: { id: "e1" } })).chatNome).toBeNull();
  });

  it("a imagem é conferida pelos bytes: SVG com prefixo de PNG é recusado; nome com mais de 30, também", async () => {
    comoAdmin();
    const disfarcado = `data:image/png;base64,${Buffer.from(SVG).toString("base64")}`;
    const r = await chamar("configuracoes/conversa", "PUT", {}, { nome: "Central", imagem: disfarcado });
    expect(r.status).toBe(400);
    expect(r.json.erro).toBe("Envie uma imagem JPG, PNG ou WEBP.");
    expect((await chamar("configuracoes/conversa", "PUT", {}, { nome: "x".repeat(31) })).status).toBe(400);
    expect((await prisma.empresa.findUnique({ where: { id: "e1" } })).chatImagem).toBeNull();
  });

  it("personalizado: o nome e a imagem (a versão do endereço muda); a outra empresa continua no padrão; voltar ao padrão = a logo", async () => {
    comoTecnico();
    const antes = (await chamar("tecnico/conversas")).json.conversa.imagem;
    await new Promise((r) => setTimeout(r, 5));
    comoAdmin();
    const r = await chamar("configuracoes/conversa", "PUT", {}, { nome: "  Central  Clima ", imagem: IMAGEM });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ nome: "Central Clima", imagem: IMAGEM, padrao: null });
    comoTecnico();
    const c = (await chamar("tecnico/conversas")).json.conversa;
    expect(c).toMatchObject({ nome: "Central Clima", personalizado: true });
    expect(c.imagem).not.toBe(antes);
    const img = await chamar("publico/conversa-imagem/[empresaId]", "GET", { empresaId: "e1" });
    expect(img.tipo).toBe("image/png");
    expect(Buffer.from(img.bytes!).equals(Buffer.from(PNG))).toBe(true);
    // isolamento: a e2 não mudou
    comoAdmin("e2", "uX");
    expect((await chamar("configuracoes/conversa")).json).toEqual({ nome: "", imagem: null, padrao: null });
    // voltar ao padrão: nome vazio e imagem null → "Escritório" e a logo
    comoAdmin();
    expect((await chamar("configuracoes/conversa", "PUT", {}, { nome: "", imagem: null })).json).toMatchObject({ nome: "", imagem: null });
    // o padrão fica NULO no banco (empresa como hoje), também quando alguém digita "Escritório"
    expect((await prisma.empresa.findUnique({ where: { id: "e1" } })).chatNome).toBeNull();
    await chamar("configuracoes/conversa", "PUT", {}, { nome: " Escritório " });
    expect((await prisma.empresa.findUnique({ where: { id: "e1" } })).chatNome).toBeNull();
    expect((await chamar("publico/conversa-imagem/[empresaId]", "GET", { empresaId: "e1" })).tipo).toBe("image/jpeg");
    // só o nome (a imagem ausente não mexe)
    await chamar("configuracoes/conversa", "PUT", {}, { nome: "Central", imagem: IMAGEM });
    await chamar("configuracoes/conversa", "PUT", {}, { nome: "Central Clima" });
    expect((await prisma.empresa.findUnique({ where: { id: "e1" } })).chatImagem).toBe(IMAGEM);
  });

  it("o push do escritório para o técnico: o nome no título e a imagem no ícone; o do técnico para o escritório, como sempre", async () => {
    push.envios = [];
    comoAdmin();
    expect((await chamar("conversas/pessoas/[usuarioId]", "POST", { usuarioId: "uT" }, { clientId: "p-1", texto: "Passa aqui antes de ir embora." })).status).toBe(201);
    await new Promise((r) => setTimeout(r, 30));
    const doTecnico = push.envios.find((e) => e.usuarios.includes("uT"));
    const m = typeof doTecnico.mensagem === "function" ? doTecnico.mensagem({ restrito: true }) : doTecnico.mensagem;
    expect(m).toMatchObject({ titulo: "Central Clima", corpo: "Ana Souza: Passa aqui antes de ir embora." });
    expect(m.icone).toMatch(/^\/api\/publico\/conversa-imagem\/e1\?v=\d+$/);
  });
});

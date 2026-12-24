/**
 * Notificações por e-mail por usuário (lib/notificacoes-email): a regra pura (tipos por perfil, sem escolha = ligado),
 * a rota de Meu perfil (só a preferência da própria sessão; tipos fora do perfil ignorados) e o envio, que pula quem
 * desligou e não trata "desligado" como falha. PostgreSQL real, e-mail simulado (nada sai).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, permissoesVazias, type Permissoes } from "@/lib/permissoes";
import { emailLigado, lerPreferenciaEmail, tiposEmailDoUsuario, DEF_TIPOS_EMAIL } from "@/lib/notificacoes-email/tipos";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_notif_email_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const h = vi.hoisted(() => ({ sessao: null as any, emails: [] as { para: string; assunto: string }[] }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => h.sessao) }));
vi.mock("@/lib/email", async (orig) => ({
  ...(await orig<typeof import("@/lib/email")>()),
  enviarEmailInterno: vi.fn(async (_e: string, para: string, assunto: string) => { h.emails.push({ para, assunto }); return { ok: true }; }),
}));

const comPermissao = (m: string, a: string): Permissoes => ({ ...permissoesVazias(), [m]: { [a]: true } });

describe("regras puras", () => {
  it("sem escolha gravada, tudo ligado; só desliga o que foi gravado false", () => {
    expect(emailLigado({}, "ORCAMENTO_RESPOSTA")).toBe(true);
    expect(emailLigado({ ORCAMENTO_RESPOSTA: false }, "ORCAMENTO_RESPOSTA")).toBe(false);
    expect(emailLigado({ ORCAMENTO_RESPOSTA: false }, "PEDIDO_NF")).toBe(true);
  });
  it("o valor lido só traz tipos conhecidos e booleanos", () => {
    expect(lerPreferenciaEmail({ PEDIDO_NF: false, OUTRO: false, ADMISSAO: "nao" })).toEqual({ PEDIDO_NF: false });
    expect(lerPreferenciaEmail(null)).toEqual({});
    expect(lerPreferenciaEmail([1])).toEqual({});
  });
  it("cada perfil vê só os avisos que recebe; o administrador vê todos", () => {
    expect(tiposEmailDoUsuario(permissoesVazias(), "OPERADOR", new Set()).map((t) => t.id)).toEqual(["PEDIDO_NF"]);
    expect(tiposEmailDoUsuario(comPermissao("orcamentos", "criar"), "OPERADOR", new Set()).map((t) => t.id)).toEqual(["ORCAMENTO_RESPOSTA", "ORCAMENTO_A_FAZER", "PEDIDO_NF"]);
    expect(tiposEmailDoUsuario(comPermissao("ocorrencias", "tratarAtencao"), "OPERADOR", new Set()).map((t) => t.id)).toEqual(["PEDIDO_NF", "OCORRENCIAS"]);
    expect(tiposEmailDoUsuario(permissoesVazias(), "ADMIN", new Set())).toHaveLength(DEF_TIPOS_EMAIL.length);
  });
});

describe.skipIf(!URL_PG)("rota de Meu perfil e envio (PostgreSQL real)", () => {
  let prisma: any;
  const logar = (id: string, empresaId: string, permissoes: Permissoes, role = "OPERADOR") => {
    h.sessao = { user: { id, name: id, email: `${id}@x.com`, empresaId, role, permissoes, tecnicoId: null } };
  };
  async function rota(metodo: "GET" | "PUT", corpo?: unknown) {
    const mod = await import("@/app/api/perfil/notificacoes-email/route");
    const req = new NextRequest("http://localhost/api/perfil/notificacoes-email", { method: metodo, headers: { "Content-Type": "application/json" }, ...(corpo !== undefined && { body: JSON.stringify(corpo) }) });
    const res = metodo === "GET" ? await mod.GET() : await mod.PUT(req);
    return { status: res.status, json: await res.json() };
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" },
      { id: "u2", empresaId: "e1", nome: "Beto", email: "beto@x.com", senha: "x" },
      { id: "u3", empresaId: "e2", nome: "Caio", email: "caio@x.com", senha: "x" },
    ] });
  }, 120_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(() => { h.emails.length = 0; });

  it("sem sessão: 401 e nada gravado", async () => {
    h.sessao = null;
    expect((await rota("GET")).status).toBe(401);
    expect((await rota("PUT", { PEDIDO_NF: false })).status).toBe(401);
    expect(await prisma.preferenciaUsuario.count()).toBe(0);
  });

  it("GET lista os avisos do perfil, todos ligados; PUT desliga só o dele e ignora tipo fora do perfil", async () => {
    logar("u1", "e1", comPermissao("orcamentos", "criar"));
    const r = await rota("GET");
    expect(r.status).toBe(200);
    expect(r.json.map((t: any) => [t.id, t.ligado])).toEqual([["ORCAMENTO_RESPOSTA", true], ["ORCAMENTO_A_FAZER", true], ["PEDIDO_NF", true]]);
    expect((await rota("PUT", { ORCAMENTO_RESPOSTA: false, ADMISSAO: false, INVENTADO: false })).status).toBe(200);
    expect((await rota("GET")).json.find((t: any) => t.id === "ORCAMENTO_RESPOSTA").ligado).toBe(false);
    const gravado = await prisma.preferenciaUsuario.findUnique({ where: { usuarioId_chave: { usuarioId: "u1", chave: "email:tipos" } } });
    expect(gravado.valor).toEqual({ ORCAMENTO_RESPOSTA: false }); // ADMISSAO não é do perfil dele: ignorado
    // outro usuário (mesma empresa ou outra) segue com tudo ligado
    logar("u2", "e1", comPermissao("orcamentos", "criar"));
    expect((await rota("GET")).json.every((t: any) => t.ligado)).toBe(true);
    // quem tem acesso a tudo: os avisos de antes ligados; os dois novos (22/12) desligados até a pessoa ligar
    logar("u3", "e2", permissoesTotais(), "ADMIN");
    const todos = (await rota("GET")).json;
    expect(todos.filter((t: any) => !t.ligado).map((t: any) => t.id)).toEqual(["RESUMO_FINANCEIRO", "NFSE_REJEITADA"]);
    expect(todos.filter((t: any) => t.ligado).map((t: any) => t.id)).toEqual(["ORCAMENTO_RESPOSTA", "ORCAMENTO_A_FAZER", "PEDIDO_NF", "OCORRENCIAS", "ADMISSAO"]);
  });

  it("o envio pula quem desligou (sem contar como falha) e manda a quem não desligou", async () => {
    const { enviarEmailAoUsuario, desligaramEmail } = await import("@/lib/notificacoes-email/servidor");
    const desligado = await enviarEmailAoUsuario("e1", { id: "u1", email: "ana@x.com" }, "ORCAMENTO_RESPOSTA", "Orçamento aprovado", "<p>x</p>");
    expect(desligado).toEqual({ ok: false, erro: expect.any(String), desligado: true });
    expect(await enviarEmailAoUsuario("e1", { id: "u2", email: "beto@x.com" }, "ORCAMENTO_RESPOSTA", "Orçamento aprovado", "<p>x</p>")).toEqual({ ok: true });
    // o mesmo u1 recebe os outros avisos
    expect(await enviarEmailAoUsuario("e1", { id: "u1", email: "ana@x.com" }, "PEDIDO_NF", "NF chegou", "<p>x</p>")).toEqual({ ok: true });
    expect(h.emails.map((e) => e.para)).toEqual(["beto@x.com", "ana@x.com"]);
    expect([...await desligaramEmail(["u1", "u2", "u3"], "ORCAMENTO_RESPOSTA")]).toEqual(["u1"]);
    expect((await desligaramEmail(["u1", "u2"], "ORCAMENTO_A_FAZER")).size).toBe(0);
  });
});

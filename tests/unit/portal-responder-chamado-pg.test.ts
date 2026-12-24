/**
 * OS igual ao Field, parte 16 — O CLIENTE RESPONDE PELO PORTAL (pendência 6 de docs/os-field/cliques.md), pela rota real
 * com o Prisma real num PostgreSQL real:
 *  - a resposta entra na comunicação externa da OS, marcada como do cliente, com o nome do contato e os anexos;
 *  - o escritório lê pela rota da OS (a mesma da aba Comentários) e o Histórico registra quem respondeu;
 *  - só o cliente dono do chamado (e o contato que abriu, sem "Ver OS"); OS cancelada não recebe; texto ou anexo;
 *  - a resposta não manda e-mail (o destinatário fica vazio) e avisa o escritório.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/portal-responder-chamado-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_portal_resp_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const portal = vi.hoisted(() => ({ sessao: null as any }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => portal.sessao) }));
const push = vi.hoisted(() => ({ avisos: [] as string[] }));
vi.mock("@/lib/push/eventos", async (orig) => ({ ...(await orig<object>()), agendarPush: () => { push.avisos.push("aviso"); } }));
vi.mock("next/server", async (orig) => ({ ...(await orig<object>()), after: (fn: () => void) => { void fn; } }));

vi.setConfig({ testTimeout: 90_000 });
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

describe.skipIf(!URL_PG)("Portal: o cliente responde no chamado (PostgreSQL real)", () => {
  let prisma: any;
  const contato = (id: string, nome: string, permissoes: Record<string, boolean>) =>
    ({ user: { id, name: nome, clienteId: "c1", clienteNome: "Escola Modelo", empresaId: "e1", permissoes } });
  const responder = async (osId: string, texto: string, arquivos: File[] = []) => {
    const fd = new FormData();
    fd.set("texto", texto);
    for (const f of arquivos) fd.append("anexos", f);
    const { POST } = await import("@/app/api/portal/chamados/[id]/comentarios/route");
    return POST(new NextRequest(`http://localhost/api/portal/chamados/${osId}/comentarios`, { method: "POST", body: fd }), { params: Promise.resolve({ id: osId }) });
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" }] });
    await prisma.usuario.createMany({ data: [
      { id: "uGestor", empresaId: "e1", nome: "Gabi", email: "g@x.com", senha: "x", role: "ADMIN" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Escola Modelo", cpfCnpj: "11222333000181", portalAtivo: true },
      { id: "c2", empresaId: "e1", nome: "Outro cliente", cpfCnpj: "22333444000181", portalAtivo: true },
    ] });
    await prisma.contatoCliente.createMany({ data: [
      { id: "k1", empresaId: "e1", clienteId: "c1", nome: "Paula Souza", email: "paula@escola.ficticio", principal: true },
      { id: "k2", empresaId: "e1", clienteId: "c1", nome: "Rui Lima", email: "rui@escola.ficticio" },
    ] });
    const os = (id: string, clienteId: string, extra: Record<string, unknown> = {}) =>
      ({ id, empresaId: "e1", clienteId, numero: id.toUpperCase(), descricao: "Split pingando", status: "AGENDADA", criadoPorId: "uGestor", ...extra });
    await prisma.ordemServico.createMany({ data: [
      os("os1", "c1", { contatoOrigemId: "k1" }),
      os("os2", "c1", { status: "CANCELADA" }),
      os("os3", "c2"),
    ] });
    await prisma.osComentarioExterno.create({ data: { id: "ce1", empresaId: "e1", ordemServicoId: "os1", usuarioId: "uGestor", autorNome: "Gabi", texto: "A visita fica para quinta.", destinatarios: ["paula@escola.ficticio"] } });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("a resposta entra na conversa externa como do cliente, com o anexo, o Histórico e o aviso ao escritório; sem e-mail", async () => {
    portal.sessao = contato("k1", "Paula Souza", { verOS: true, abrirChamados: true });
    const r = await responder("os1", "Pode ser na quinta, depois das 14h.", [new File([PNG], "portao.png", { type: "image/png" })]);
    const j = await r.json();
    expect(r.status, JSON.stringify(j)).toBe(201);
    expect(j.comentario).toMatchObject({ autor: "Paula Souza", meu: true, doCliente: true, texto: "Pode ser na quinta, depois das 14h.", destinatarios: [] });
    expect(j.comentario.anexos.map((a: any) => a.nome)).toEqual(["portao.png"]);
    const linha = await prisma.osComentarioExterno.findUnique({ where: { id: j.comentario.id } });
    expect(linha).toMatchObject({ doCliente: true, contatoClienteId: "k1", usuarioId: null, empresaId: "e1" });
    const h = await prisma.osHistorico.findFirst({ where: { ordemServicoId: "os1", acao: "Resposta do cliente (portal)" } });
    expect(h?.detalhes).toContain("Paula Souza: Pode ser na quinta");
    expect(push.avisos.length).toBe(1);

    // O escritório lê pela rota da aba Comentários: a resposta vem marcada como do cliente, depois do comentário da equipe
    sessao.atual = { user: { id: "uGestor", empresaId: "e1", role: "ADMIN", name: "Gabi", permissoes: permissoesTotais() } };
    const { GET } = await import("@/app/api/ordens/[id]/comentarios-externos/route");
    const g = await (await GET(new NextRequest("http://localhost/api/ordens/os1/comentarios-externos"), { params: Promise.resolve({ id: "os1" }) })).json();
    expect(g.comentarios.map((c: any) => [c.autor, c.doCliente, c.meu])).toEqual([["Gabi", false, true], ["Paula Souza", true, false]]);
  });

  it("no portal, o \"meu\" é só a resposta do próprio contato", async () => {
    const { comentariosExternosDaOs } = await import("@/lib/os/comentarios-externos-server");
    const doK1 = await comentariosExternosDaOs("e1", "os1", { contatoId: "k1" });
    expect(doK1.map((c) => c.meu)).toEqual([false, true]);
    const doK2 = await comentariosExternosDaOs("e1", "os1", { contatoId: "k2" });
    expect(doK2.every((c) => !c.meu)).toBe(true);
  });

  it("só o dono: outro cliente, o contato sem \"Ver OS\" que não abriu e sem permissão de chamados não respondem", async () => {
    portal.sessao = contato("k1", "Paula Souza", { verOS: true, abrirChamados: true });
    expect((await responder("os3", "oi")).status).toBe(404);
    portal.sessao = contato("k2", "Rui Lima", { abrirChamados: true }); // sem "Ver OS": só os chamados que ele abriu
    expect((await responder("os1", "oi")).status).toBe(404);
    portal.sessao = contato("k2", "Rui Lima", {});
    expect((await responder("os1", "oi")).status).toBe(403);
    portal.sessao = null;
    expect((await responder("os1", "oi")).status).toBe(401);
  });

  it("\"Comentar para\" sem quem saiu: o Usuário de local sem acesso ou bloqueado; os outros contatos seguem", async () => {
    await prisma.contatoCliente.createMany({ data: [
      { id: "k3", empresaId: "e1", clienteId: "c1", nome: "Lia Local", email: "lia@escola.ficticio", papelPortal: "LOCAL", senha: "x" },
      { id: "k4", empresaId: "e1", clienteId: "c1", nome: "Saiu Inativada", email: "inativada@escola.ficticio", papelPortal: "LOCAL" },
      { id: "k5", empresaId: "e1", clienteId: "c1", nome: "Saiu Bloqueado", email: "bloqueado@escola.ficticio", papelPortal: "LOCAL", senha: "x", acessoBloqueadoEm: new Date() },
      { id: "k6", empresaId: "e1", clienteId: "c1", nome: "Gestora", email: "gestora@escola.ficticio", papelPortal: "ADMINISTRADOR" },
    ] });
    await prisma.ordemServico.create({ data: { id: "os4", empresaId: "e1", clienteId: "c1", numero: "OS4", descricao: "Split parado", status: "AGENDADA", criadoPorId: "uGestor", contatoOrigemId: "k4" } });
    sessao.atual = { user: { id: "uGestor", empresaId: "e1", role: "ADMIN", name: "Gabi", permissoes: permissoesTotais() } };
    const { GET, POST } = await import("@/app/api/ordens/[id]/comentarios-externos/route");
    const params = { params: Promise.resolve({ id: "os4" }) };
    const emails = async () => (await (await GET(new NextRequest("http://localhost/api/ordens/os4/comentarios-externos"), params)).json()).destinatarios.map((d: any) => d.email).sort();
    const ficam = ["gestora@escola.ficticio", "lia@escola.ficticio", "paula@escola.ficticio", "rui@escola.ficticio"];
    expect(await emails()).toEqual(ficam);

    // Nem escolhendo pelo endereço, nem em "todos"
    const mandar = async (para: string) => {
      const fd = new FormData();
      fd.set("texto", "A visita fica para quinta."); fd.set("para", para);
      const r = await POST(new NextRequest("http://localhost/api/ordens/os4/comentarios-externos", { method: "POST", body: fd }), params);
      return (await r.json()).email.para.sort();
    };
    expect(await mandar("inativada@escola.ficticio")).toEqual([]);
    expect(await mandar("todos")).toEqual(ficam);

    // O acesso volta: a pessoa volta à lista
    await prisma.contatoCliente.update({ where: { id: "k4" }, data: { senha: "x" } });
    expect(await emails()).toContain("inativada@escola.ficticio");
  });

  it("OS cancelada não recebe resposta; sem texto nem anexo, diz o que falta", async () => {
    portal.sessao = contato("k1", "Paula Souza", { verOS: true, abrirChamados: true });
    const c = await responder("os2", "ainda vem?");
    expect(c.status).toBe(409);
    expect((await c.json()).erro).toMatch(/cancelado/);
    const v = await responder("os1", "   ");
    expect(v.status).toBe(400);
    expect((await v.json()).erro).toBe("Escreva o comentário ou adicione um anexo.");
    expect(await prisma.osComentarioExterno.count({ where: { ordemServicoId: "os2" } })).toBe(0);
  });
});

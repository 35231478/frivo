/**
 * Diferenças do Conta Azul, linhas 290 a 313 (Painel financeiro, Configurações, Usuários), no servidor:
 *  - 296 e 291: os valores ocultos e o lado do painel ficam na conta da pessoa, e um não apaga o outro;
 *  - 310: exclui o usuário criado por engano; quem já acessou, quem está em uso, o próprio e o último administrador, não;
 *  - 313: quem gerencia os usuários liga e desliga os avisos por e-mail de outra pessoa da mesma empresa.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/diferencas-painel-config-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, permissoesVazias } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_dif_painel_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (id: string, role = "ADMIN", permissoes: unknown = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id, name: id, email: `${id}@x.com`, empresaId, role, permissoes, tecnicoId: null } };
};
async function chamar(rota: Promise<any>, metodo: "GET" | "PUT" | "POST", params: Record<string, string>, corpo?: unknown) {
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, ...(corpo !== undefined && { body: JSON.stringify(corpo) }) });
  const res: Response = await (await rota)[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const painel = (metodo: "GET" | "PUT", corpo?: unknown) => chamar(import("@/app/api/preferencias/[chave]/route"), metodo, { chave: "painel" }, corpo);
const excluir = (id: string) => chamar(import("@/app/api/cadastros/[entidade]/[id]/excluir/route"), "POST", { entidade: "usuarios", id });
const impacto = (id: string) => chamar(import("@/app/api/cadastros/[entidade]/[id]/impacto/route"), "GET", { entidade: "usuarios", id });
const avisos = (metodo: "GET" | "PUT", id: string, corpo?: unknown) => chamar(import("@/app/api/usuarios/[id]/notificacoes-email/route"), metodo, { id }, corpo);

describe.skipIf(!URL_PG)("Diferenças 290 a 313 (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" }] });
    await prisma.perfilAcesso.create({ data: { id: "pf", empresaId: "e1", nome: "Financeiro", permissoes: permissoesTotais() } });
    const u = (id: string, extra: object = {}) => ({ id, empresaId: "e1", nome: `Pessoa ${id}`, email: `${id}@x.com`, senha: "x", role: "OPERADOR", perfilAcessoId: "pf", ...extra });
    await prisma.usuario.createMany({ data: [
      u("adm", { role: "ADMIN", perfilAcessoId: null }), u("engano"), u("entrou", { ultimoAcesso: new Date("2026-12-01T12:00:00Z") }),
      u("dono"), u("comentado"), u("outra", { empresaId: "e2", perfilAcessoId: null }), u("simples", { perfilAcessoId: null }),
    ] });
    await prisma.conviteAcesso.create({ data: { empresaId: "e1", usuarioId: "engano", tokenHash: "h1", expiraEm: new Date("2026-12-30T00:00:00Z") } });
    await prisma.preferenciaUsuario.create({ data: { usuarioId: "engano", chave: "email:tipos", valor: {} } });
    // Uso com chave no banco (vendedor do orçamento) e sem chave (a coluna guarda só o id)
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente", cpfCnpj: "11.222.333/0001-81", tipoPessoa: "JURIDICA" } });
    await prisma.orcamento.create({ data: { id: "o1", empresaId: "e1", codigo: "ORC-1", nome: "Split", clienteId: "c1", criadoPorId: "adm", vendedorId: "dono", tokenPublico: "tk1" } });
    await prisma.empresaEvento.create({ data: { empresaId: "e1", usuarioId: "comentado", tipo: "TESTE" } });
  }, 240_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("309: a lista por perfil traz o administrador primeiro e cada perfil junto, só da empresa", async () => {
    logar("adm");
    await prisma.perfilAcesso.create({ data: { id: "pfA", empresaId: "e1", nome: "Atendimento", tipo: "ADMINISTRATIVO", permissoes: permissoesTotais() } });
    await prisma.usuario.update({ where: { id: "comentado" }, data: { perfilAcessoId: "pfA" } });
    const { GET } = await import("@/app/api/cadastros/[entidade]/route");
    const todos = (await (await GET(new NextRequest("http://localhost/api/cadastros/usuarios?ordem=perfil&pagina=1"), { params: Promise.resolve({ entidade: "usuarios" }) })).json()).itens;
    expect(todos.map((i: any) => i.id)).toEqual(["adm", "comentado", "dono", "engano", "entrou", "simples"]);
    expect(todos[1].perfilAcesso).toMatchObject({ nome: "Atendimento", tipo: "ADMINISTRATIVO" });
    await prisma.usuario.update({ where: { id: "comentado" }, data: { perfilAcessoId: "pf" } });
  });

  it("296 e 291: guarda na conta, junta as duas escolhas e recusa o que não conhece", async () => {
    logar("simples", "OPERADOR", permissoesVazias());
    expect((await painel("GET")).json).toEqual({ chave: "painel", valor: null });
    expect((await painel("PUT", { ocultarValores: true })).json.valor).toEqual({ ocultarValores: true });
    expect((await painel("PUT", { lado: "pagar" })).json.valor).toEqual({ ocultarValores: true, lado: "pagar" });
    expect((await painel("GET")).json.valor).toEqual({ ocultarValores: true, lado: "pagar" });
    for (const torto of [{ lado: "nenhum" }, { ocultarValores: "sim" }, { outro: 1 }]) expect((await painel("PUT", torto)).status).toBe(400);
    logar("adm");
    expect((await painel("GET")).json.valor).toBeNull();
  });

  it("310: o usuário criado por engano sai de vez, com o convite e as preferências dele", async () => {
    logar("adm");
    expect((await impacto("engano")).json).toMatchObject({ bloqueio: null, vinculos: [] });
    expect((await excluir("engano")).status).toBe(200);
    expect(await prisma.usuario.count({ where: { id: "engano" } })).toBe(0);
    expect(await prisma.conviteAcesso.count({ where: { usuarioId: "engano" } })).toBe(0);
    expect(await prisma.preferenciaUsuario.count({ where: { usuarioId: "engano" } })).toBe(0);
  });

  it("310: quem já acessou ou está em uso não sai, e o motivo aponta o Inativar", async () => {
    logar("adm");
    expect((await impacto("entrou")).json.bloqueioExcluir).toBe("Este usuário já acessou o sistema. Para tirar o acesso, inative.");
    expect(await excluir("entrou")).toEqual({ status: 409, json: { erro: "Este usuário já acessou o sistema. Para tirar o acesso, inative." } });
    const dono = await excluir("dono");
    expect([dono.status, dono.json.erro]).toEqual([409, expect.stringContaining("Em uso: 1")]);
    // Sem chave no banco (o histórico guarda só o id): também conta
    expect((await excluir("comentado")).status).toBe(409);
    expect(await prisma.usuario.count({ where: { id: { in: ["entrou", "dono", "comentado"] } } })).toBe(3);
  });

  it("310: nem o próprio, nem o último administrador, nem o de outra empresa", async () => {
    logar("adm");
    expect(await excluir("adm")).toEqual({ status: 409, json: { erro: "O próprio usuário não pode ser excluído. Fale com outro administrador." } });
    expect((await excluir("outra")).status).toBe(404);
    logar("simples", "OPERADOR", permissoesTotais());
    expect((await excluir("adm")).status).toBe(409);
    logar("simples", "OPERADOR", permissoesVazias());
    expect((await excluir("dono")).status).toBe(403);
    expect(await prisma.usuario.count({ where: { empresaId: "e1" } })).toBe(5);
  });

  it("313: liga e desliga os avisos de outra pessoa, com registro na trilha", async () => {
    logar("adm");
    const antes = (await avisos("GET", "dono")).json as { id: string; ligado: boolean }[];
    expect(antes.find((t) => t.id === "RESUMO_FINANCEIRO")!.ligado).toBe(false);
    expect((await avisos("PUT", "dono", { RESUMO_FINANCEIRO: true, OCORRENCIAS: false, INVENTADO: true })).status).toBe(200);
    const { lerPreferenciaEmailDe } = await import("@/lib/notificacoes-email/servidor");
    expect(await lerPreferenciaEmailDe("dono")).toEqual({ RESUMO_FINANCEIRO: true, OCORRENCIAS: false });
    const { GET } = await import("@/app/api/perfil/notificacoes-email/route");
    logar("dono", "OPERADOR");
    expect(((await (await GET()).json()) as { id: string; ligado: boolean }[]).find((t) => t.id === "RESUMO_FINANCEIRO")!.ligado).toBe(true);
    const evento = await prisma.empresaEvento.findFirst({ where: { empresaId: "e1", detalhe: { startsWith: "Alterou os avisos por e-mail de" } } });
    expect(evento).toBeTruthy();
  });

  it("313: sem a permissão, em quem tem mais acesso ou em outra empresa, não grava", async () => {
    logar("simples", "OPERADOR", permissoesVazias());
    expect((await avisos("GET", "dono")).status).toBe(403);
    logar("simples", "OPERADOR", { ...permissoesVazias(), configuracoes: { visualizar: true, gerenciar: true } });
    expect((await avisos("PUT", "adm", { OCORRENCIAS: false })).status).toBe(403);
    logar("adm");
    expect((await avisos("PUT", "outra", { OCORRENCIAS: false })).status).toBe(404);
    expect(await prisma.preferenciaUsuario.count({ where: { usuarioId: { in: ["adm", "outra"] } } })).toBe(0);
  });
});

/**
 * SEG-35 (varredura de segurança 18/12) — "Acesso ao app" num login que já existe.
 *
 * Antes: com Configurações › gerenciar, quem não tem Financeiro definia a senha (Avançado) ou gerava o link de convite
 * (que volta para quem gera) do login de um colaborador com perfil maior, e entrava com esse perfil.
 * Agora: a mesma regra do SEG-02 — nunca num login com acessos além dos de quem faz. Login do mesmo tamanho (ou
 * menor), o administrador e o login novo seguem como sempre.
 *
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/seg-acesso-app-login-existente-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const banco = bancoDeTeste("teste_seg35");

// O gestor que dá acesso, mas não tem Financeiro; o perfil do login do João tem Financeiro; o do Pedro, não
const GESTOR_SEM_FINANCEIRO = {
  dashboard: { visualizar: true },
  ordens: { visualizar: true, editar: true },
  equipes:{ visualizar: true, criar: true, editar: true, gerenciar: true },
  configuracoes: { visualizar: true, gerenciar: true },
};
const PERFIL_MAIOR = { ...GESTOR_SEM_FINANCEIRO, financeiro: { visualizar: true, fluxoCaixa: true } };
const PERFIL_TECNICO = { dashboard: { visualizar: true }, ordens: { visualizar: true, editar: true } };
const como = (role: string, permissoes: unknown) => {
  sessao.atual = { user: { id: "u-ator", name: "Ator", email: "ator@clima.ficticio", empresaId: "e1", role, permissoes } };
};
const SENHA = "Senha-nova-2026!";
function cpf(base: string) {
  const d = base.split("").map(Number);
  const dv = (n: number) => { const s = d.slice(0, n).reduce((a, x, i) => a + x * (n + 1 - i), 0) % 11; return s < 2 ? 0 : 11 - s; };
  d.push(dv(9)); d.push(dv(10)); return d.join("");
}

describe.skipIf(!URL_PG)("SEG-35: Acesso ao app num login que já existe (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    prisma = await banco.subir();
    await import("@/app/api/tecnicos/[id]/acesso/route");
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictícia", cnpj: "1", email: "e@clima.ficticio" } });
    await prisma.perfilAcesso.createMany({ data: [
      { id: "p-maior", empresaId: "e1", nome: "Gestor", permissoes: PERFIL_MAIOR },
      { id: "p-tec", empresaId: "e1", nome: "Técnico", tipo: "TECNICO", permissoes: PERFIL_TECNICO },
    ] });
  }, 240_000);
  afterAll(() => banco.descer());

  beforeEach(async () => {
    await prisma.conviteAcesso.deleteMany({});
    await prisma.usuario.deleteMany({});
    await prisma.tecnico.deleteMany({});
    await prisma.tecnico.createMany({ data: [
      { id: "t-joao", empresaId: "e1", nome: "João Silva", cpf: cpf("753005101"), telefone: "11999990000", email: "joao@clima.ficticio" },
      { id: "t-pedro", empresaId: "e1", nome: "Pedro Lima", cpf: cpf("753005102"), telefone: "11999990001", email: "pedro@clima.ficticio" },
      { id: "t-ana", empresaId: "e1", nome: "Ana Souza", cpf: cpf("753005103"), telefone: "11999990002", email: "ana@clima.ficticio" },
    ] });
    // João: login do app com perfil maior (Financeiro); Pedro: login com o perfil de Técnico; Ana: sem login.
    // Nenhum dos dois entrou ainda (o convite só vale para quem nunca entrou)
    await prisma.usuario.createMany({ data: [
      { id: "u-ator", empresaId: "e1", nome: "Ator", email: "ator@clima.ficticio", senha: "x", role: "GERENTE" },
      { id: "u-joao", empresaId: "e1", nome: "João Silva", email: "joao@clima.ficticio", senha: "x", role: "TECNICO", perfilAcessoId: "p-maior" },
      { id: "u-pedro", empresaId: "e1", nome: "Pedro Lima", email: "pedro@clima.ficticio", senha: "x", role: "TECNICO", perfilAcessoId: "p-tec" },
    ] });
  });

  async function chamar(metodo: "PUT" | "POST", id: string, corpo: unknown) {
    const rota: any = await import("@/app/api/tecnicos/[id]/acesso/route");
    const res: Response = await rota[metodo](
      new NextRequest(`http://localhost/api/tecnicos/${id}/acesso`, { method: metodo, body: JSON.stringify(corpo), headers: { "content-type": "application/json" } }),
      { params: Promise.resolve({ id }) },
    );
    return { status: res.status, json: await res.json() };
  }
  const senhaDe = async (id: string) => (await prisma.usuario.findUnique({ where: { id } })).senha;

  it("definir a senha do login com perfil maior: 403, a senha não muda", async () => {
    como("GERENTE", GESTOR_SEM_FINANCEIRO);
    const r = await chamar("PUT", "t-joao", { acessoAtivo: true, senha: SENHA });
    expect(r.status).toBe(403);
    expect(JSON.stringify(r.json)).toMatch(/acessos além dos seus/);
    expect(await senhaDe("u-joao")).toBe("x");
  });

  it("gerar o link de convite do login com perfil maior: 403, nenhum convite criado", async () => {
    como("GERENTE", GESTOR_SEM_FINANCEIRO);
    const r = await chamar("POST", "t-joao", { acao: "convidar", canal: "link" });
    expect(r.status).toBe(403);
    expect(r.json.erro).toMatch(/acessos além dos seus/);
    expect(await prisma.conviteAcesso.count({ where: { usuarioId: "u-joao" } })).toBe(0);
  });

  it("login do mesmo tamanho (perfil de Técnico): senha e convite seguem como sempre", async () => {
    como("GERENTE", GESTOR_SEM_FINANCEIRO);
    expect((await chamar("PUT", "t-pedro", { acessoAtivo: true, senha: SENHA })).status).toBe(200);
    expect(await senhaDe("u-pedro")).not.toBe("x");
    await prisma.usuario.update({ where: { id: "u-pedro" }, data: { trocarSenha: false } });
    await prisma.conviteAcesso.deleteMany({});
    await prisma.usuario.update({ where: { id: "u-joao" }, data: { perfilAcessoId: "p-tec" } });
    const c = await chamar("POST", "t-joao", { acao: "convidar", canal: "link" });
    expect(c.status).toBe(200);
  });

  it("o administrador define a senha do login com perfil maior", async () => {
    como("ADMIN", permissoesTotais());
    expect((await chamar("PUT", "t-joao", { acessoAtivo: true, senha: SENHA })).status).toBe(200);
    expect(await senhaDe("u-joao")).not.toBe("x");
  });

  it("decisão de 22/12: bloquear, reativar e cancelar o convite de login com perfil maior: 403, nada muda", async () => {
    const ativo = async (id: string) => (await prisma.usuario.findUnique({ where: { id } })).ativo;
    como("GERENTE", GESTOR_SEM_FINANCEIRO);
    expect((await chamar("PUT", "t-joao", { acessoAtivo: false })).status).toBe(403);
    expect(await ativo("u-joao")).toBe(true);
    expect((await chamar("POST", "t-joao", { acao: "cancelar" })).status).toBe(403);
    await prisma.usuario.update({ where: { id: "u-joao" }, data: { ativo: false } });
    expect((await chamar("PUT", "t-joao", { acessoAtivo: true })).status).toBe(403);
    expect(await ativo("u-joao")).toBe(false);
    como("ADMIN", permissoesTotais());
    expect((await chamar("PUT", "t-joao", { acessoAtivo: true })).status).toBe(200);
    expect(await ativo("u-joao")).toBe(true);
    expect((await chamar("PUT", "t-joao", { acessoAtivo: false })).status).toBe(200);
  });

  it("login do mesmo tamanho: bloquear e reativar seguem livres; login novo segue como sempre", async () => {
    como("GERENTE", GESTOR_SEM_FINANCEIRO);
    expect((await chamar("PUT", "t-pedro", { acessoAtivo: false })).status).toBe(200);
    expect((await chamar("PUT", "t-pedro", { acessoAtivo: true })).status).toBe(200);
    expect((await chamar("PUT", "t-ana", { acessoAtivo: true, senha: SENHA })).status).toBe(200);
  });
});

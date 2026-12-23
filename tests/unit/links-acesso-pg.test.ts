/**
 * Varredura dos links (22/12): o convite e o "Esqueci minha senha" não sobrevivem à troca do e-mail nem à inativação do
 * login; e o app do técnico sabe quando o acesso foi encerrado. PostgreSQL real, duas empresas fictícias.
 *
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/frivo_qa" npx vitest run tests/unit/links-acesso-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { encode } from "next-auth/jwt";
import { URL_PG, bancoDeTeste, logarComo } from "../util/modulos-pg";

process.env.AUTH_SECRET = "segredo-de-teste-links-acesso-32-caracteres!";
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", async (orig) => ({ ...(await orig<object>()), enviarEmail: vi.fn(async () => ({ ok: true })) }));
vi.setConfig({ testTimeout: 60_000 });
const banco = bancoDeTeste("teste_links_acesso");

describe.skipIf(!URL_PG)("links de acesso (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício", cnpj: "11111111000111", email: "a@x.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "22222222000122", email: "b@x.test" },
    ] });
    await prisma.usuario.create({ data: { id: "uAdmin", empresaId: "e1", nome: "Ana", email: "ana@x.test", senha: "x", role: "ADMIN" } });
    await prisma.usuario.create({ data: { id: "uOutra", empresaId: "e2", nome: "Bia", email: "bia@x.test", senha: "x", role: "ADMIN" } });
    for (const n of ["joao", "maria", "paulo", "rui"]) {
      await prisma.usuario.create({ data: { id: n, empresaId: "e1", nome: n, email: `${n}@x.test`, senha: `hash-${n}`, role: "TECNICO" } });
      await prisma.tecnico.create({ data: { id: `t-${n}`, empresaId: "e1", nome: n, cpf: n, telefone: "11999990001", email: `${n}@x.test` } });
    }
  }, 180_000);
  afterAll(() => banco.descer());

  const convidar = async (id: string) => {
    const { criarConvite } = await import("@/lib/acesso/convite-acesso");
    const u = await prisma.usuario.findUnique({ where: { id } });
    const r: any = await criarConvite({ usuario: u, enviadoPorId: "uAdmin", baseUrl: "http://localhost", porEmail: false });
    return new URL(r.link).searchParams.get("token")!;
  };
  const conferir = async (t: string) => (await import("@/lib/usuarios/convite")).verificarTokenConvite(t);
  const recuperar = async (id: string) => (await import("@/lib/usuarios/convite")).gerarTokenSenha(await prisma.usuario.findUnique({ where: { id } }), "recuperacao");

  it("o e-mail do login mudou pela ficha: o convite e o link de nova senha do e-mail antigo param", async () => {
    logarComo(sessao, { id: "uAdmin" });
    const convite = await convidar("joao"), nova = await recuperar("joao");
    expect([(await conferir(convite)).ok, (await conferir(nova)).ok]).toEqual([true, true]);
    const { PUT } = await import("@/app/api/tecnicos/[id]/route");
    const r = await PUT(new NextRequest("http://localhost/x", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome: "joao", cpf: "529.982.247-25", telefone: "11999990001", email: "joao.novo@x.test" }) }), { params: Promise.resolve({ id: "t-joao" }) });
    expect(r.status, JSON.stringify(await r.clone().json())).toBe(200);
    expect((await prisma.usuario.findUnique({ where: { id: "joao" } })).email).toBe("joao.novo@x.test");
    expect(await conferir(convite)).toMatchObject({ ok: false, erro: "invalido" });
    expect(await conferir(nova)).toMatchObject({ ok: false, erro: "invalido" });
    // o do e-mail novo vale
    expect((await conferir(await convidar("joao"))).ok).toBe(true);
    expect((await conferir(await recuperar("joao"))).ok).toBe(true);
  });

  it("trocar só maiúsculas do e-mail não derruba o link de nova senha", async () => {
    const nova = await recuperar("rui");
    await prisma.usuario.update({ where: { id: "rui" }, data: { email: "Rui@x.test" } });
    expect((await conferir(nova)).ok).toBe(true);
  });

  it("login inativado em Usuários: o convite termina e não volta com a reativação", async () => {
    const { definirAtivoCadastro } = await import("@/lib/acoes-massa/regras");
    const ctx: any = { empresaId: "e1", usuarioId: "uAdmin", usuarioNome: "Ana", role: "ADMIN", permissoes: {} };
    const convite = await convidar("maria");
    // outra empresa não encerra nada
    expect((await definirAtivoCadastro("usuarios", "maria", false, { ...ctx, empresaId: "e2", usuarioId: "uOutra" })).ok).toBe(false);
    expect((await conferir(convite)).ok).toBe(true);
    expect((await definirAtivoCadastro("usuarios", "maria", false, ctx)).ok).toBe(true);
    expect((await conferir(convite)).ok).toBe(false);
    expect((await definirAtivoCadastro("usuarios", "maria", true, ctx)).ok).toBe(true);
    expect((await conferir(convite)).ok).toBe(false);
  });

  it("o app pergunta por que a sessão acabou: encerrado só com o login, o colaborador ou a empresa inativos", async () => {
    const { POST } = await import("@/app/api/tecnico/sessao/route");
    const NOME = "authjs.session-token";
    const perguntar = async (token: Record<string, unknown> | null) => {
      const cookie = token ? `${NOME}=${await encode({ token, secret: process.env.AUTH_SECRET!, salt: NOME })}` : "";
      return (await POST(new NextRequest("http://localhost/api/tecnico/sessao", { method: "POST", headers: { cookie } }))).json();
    };
    const { impressaoDaSenha } = await import("@/lib/acesso/impressao-senha");
    const token = { id: "paulo", empresaId: "e1", tecnicoId: "t-paulo", fs: impressaoDaSenha("hash-paulo") };
    expect(await perguntar(token)).toEqual({ encerrado: false });
    expect(await perguntar(null)).toEqual({ encerrado: false });
    expect(await perguntar({ ...token, fs: "outra-senha" })).toEqual({ encerrado: false }); // senha trocada: entra de novo
    await prisma.usuario.update({ where: { id: "paulo" }, data: { ativo: false } });
    expect(await perguntar(token)).toEqual({ encerrado: true });
    await prisma.usuario.update({ where: { id: "paulo" }, data: { ativo: true } });
    await prisma.tecnico.update({ where: { id: "t-paulo" }, data: { ativo: false } });
    expect(await perguntar(token)).toEqual({ encerrado: true });
  });
});

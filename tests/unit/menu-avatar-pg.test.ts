/**
 * (c) A FOTO DO USUÁRIO LOGADO no menu e no cabeçalho (anotação do Edione, 07/12), com o Prisma real num PostgreSQL
 * real (schema descartável via `prisma db push`):
 *  - a foto do perfil; sem ela, a da ficha do colaborador com o mesmo e-mail NA MESMA EMPRESA (outra empresa não vale);
 *  - sem foto em lugar nenhum: null (as telas mostram as iniciais);
 *  - GET /api/perfil/avatar: 401 sem sessão, a imagem da própria sessão, 404 sem foto;
 *  - a versão (?v=) muda quando a foto muda.
 * Dados fictícios. Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_menu_avatar_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (id: string | null, empresaId = "e1") => { sessao.atual = id ? { user: { id, empresaId, name: id, email: `${id}@ficticio.test` } } : null; };

describe.skipIf(!URL_PG)("foto do usuário no menu (PostgreSQL real)", () => {
  let prisma: any;
  let foto: typeof import("@/lib/usuario/foto-server");
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    foto = await import("@/lib/usuario/foto-server");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Refrigeração Exemplo (fictícia)", cnpj: "11111111000191", email: "e1@ficticio.test" },
      { id: "e2", nome: "Clima Modelo (fictícia)", cnpj: "22222222000191", email: "e2@ficticio.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "comFoto", empresaId: "e1", nome: "Com Foto", email: "comfoto@ficticio.test", senha: "x", role: "ADMIN", avatar: PNG },
      { id: "pelaFicha", empresaId: "e1", nome: "Pela Ficha", email: "Ficha@Ficticio.test", senha: "x", role: "TECNICO" },
      { id: "semFoto", empresaId: "e1", nome: "Sem Foto", email: "semfoto@ficticio.test", senha: "x", role: "OPERADOR" },
      { id: "outra", empresaId: "e2", nome: "Outra Empresa", email: "outra@ficticio.test", senha: "x", role: "ADMIN" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "Pela Ficha", cpf: "1", telefone: "1", email: "ficha@ficticio.test", avatar: PNG },
      // mesmo e-mail do usuário "outra", mas em OUTRA empresa: não vale
      { id: "t2", empresaId: "e1", nome: "Homônimo", cpf: "2", telefone: "2", email: "outra@ficticio.test", avatar: PNG },
    ] });
  }, 120_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("a do perfil; sem ela, a da ficha com o mesmo e-mail (sem diferença de maiúsculas); sem nenhuma, null", async () => {
    expect(await foto.fotoDoUsuario("e1", "comFoto")).toBe(PNG);
    expect(await foto.fotoDoUsuario("e1", "pelaFicha")).toBe(PNG);
    expect(await foto.fotoDoUsuario("e1", "semFoto")).toBeNull();
    expect(await foto.fotoDoUsuarioPorEndereco("e1", "comFoto")).toMatch(/^\/api\/perfil\/avatar\?v=\d+$/);
    expect(await foto.fotoDoUsuarioPorEndereco("e1", "pelaFicha")).toMatch(/^\/api\/perfil\/avatar\?v=\d+$/);
    expect(await foto.fotoDoUsuarioPorEndereco("e1", "semFoto")).toBeNull();
  });

  it("multiempresa: a ficha de outra empresa não empresta a foto; e o usuário de outra empresa não é lido pela e1", async () => {
    expect(await foto.fotoDoUsuario("e2", "outra")).toBeNull();
    expect(await foto.versaoFotoDoUsuario("e2", "outra")).toBeNull();
    expect(await foto.fotoDoUsuario("e1", "outra")).toBeNull();
    expect(await foto.versaoFotoDoUsuario("e2", "comFoto")).toBeNull();
  });

  it("a versão muda quando a ficha muda (o navegador não mostra a foto antiga)", async () => {
    const antes = await foto.versaoFotoDoUsuario("e1", "pelaFicha");
    await new Promise((r) => setTimeout(r, 15));
    await prisma.tecnico.update({ where: { id: "t1" }, data: { avatar: PNG } });
    const depois = await foto.versaoFotoDoUsuario("e1", "pelaFicha");
    expect(depois).toBeGreaterThan(antes!);
  });

  it("GET /api/perfil/avatar: 401 sem sessão; a imagem da própria sessão; 404 sem foto", async () => {
    const { GET } = await import("@/app/api/perfil/avatar/route");
    como(null); expect((await GET()).status).toBe(401);
    como("pelaFicha");
    const r = await GET();
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Type")).toBe("image/png");
    como("semFoto"); expect((await GET()).status).toBe(404);
  });
});

/**
 * SEG-01 (varredura de segurança 18/12) — colaborador DEMITIDO ou INATIVADO perde o app na hora.
 *
 * Antes: demitir/inativar o colaborador só mudava o cadastro do colaborador (tecnicos.ativo); o login do app dele
 * (usuário TECNICO, ligado pelo e-mail) seguia ativo. A sessão aberta no celular (30 dias no app) continuava valendo
 * — com o técnico no token, ele seguia vendo e mexendo nas atividades dele — e o login seguia entrando.
 * Agora: a cada leitura da sessão o servidor confere também o colaborador do token (lib/sessao-ativa); inativo,
 * demitido ou apagado → a sessão cai. E o login do app (papel TECNICO) sem colaborador ativo não entra (lib/auth).
 *
 * PostgreSQL real (schema próprio, apagado no fim):
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/seg-colaborador-demitido-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_seg01_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

describe("SEG-01: o login do app sem colaborador ativo não entra", () => {
  it("a regra: papel TECNICO precisa do colaborador ativo; outros papéis entram sem ele", async () => {
    const { loginDoAppSemColaborador } = await import("@/lib/acesso/colaborador-da-sessao");
    expect(loginDoAppSemColaborador("TECNICO", null)).toBe(true);
    expect(loginDoAppSemColaborador("TECNICO", { id: "t1" })).toBe(false);
    expect(loginDoAppSemColaborador("ADMIN", null)).toBe(false);
    expect(loginDoAppSemColaborador("OPERADOR", null)).toBe(false);
  });

  it("o login (authorize) usa a regra antes de abrir a sessão", () => {
    const fonte = fs.readFileSync(path.join(RAIZ, "lib/auth.ts"), "utf8");
    expect(fonte).toContain("if (loginDoAppSemColaborador(usuario.role, tecnico)) return null;");
  });
});

describe.skipIf(!URL_PG)("SEG-01: sessão do colaborador demitido/inativado (PostgreSQL real)", () => {
  let prisma: any;
  let jwt: (p: any) => any;
  let motivoDoToken: (t: any) => Promise<string | null>;
  let impressaoDaSenha: (s: string) => string;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    jwt = (await import("@/auth.config")).authConfig.callbacks!.jwt as any;
    ({ motivoDoToken } = await import("@/lib/sessao-ativa"));
    ({ impressaoDaSenha } = await import("@/lib/acesso/impressao-senha"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima", cnpj: "1", email: "e@x.com" } });
    await prisma.usuario.createMany({ data: [
      { id: "uT", empresaId: "e1", nome: "João", email: "joao@x.com", senha: "hash-1", role: "TECNICO" },
      { id: "uG", empresaId: "e1", nome: "Gil", email: "gil@x.com", senha: "hash-g", role: "ADMIN" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "João", cpf: "1", telefone: "1", email: "joao@x.com" },
      { id: "t2", empresaId: "e1", nome: "Gil", cpf: "2", telefone: "2", email: "gil@x.com" },
    ] });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  /** O token como o login monta (lib/auth › authorize → auth.config › jwt) */
  const entrar = (id: string, role: string, tecnicoId: string, senha: string) => jwt({
    token: {},
    user: { id, empresaId: "e1", role, permissoes: role === "TECNICO" ? PRESETS.TECNICO : permissoesTotais(), tecnicoId, lembrar: true, fs: impressaoDaSenha(senha) },
  });

  it("colaborador ativo: a sessão do app vale", async () => {
    expect(await motivoDoToken(entrar("uT", "TECNICO", "t1", "hash-1"))).toBeNull();
  });

  it("demitido (Demitir = inativo com data): a sessão do app cai na leitura seguinte", async () => {
    const token = entrar("uT", "TECNICO", "t1", "hash-1");
    await prisma.tecnico.update({ where: { id: "t1" }, data: { ativo: false, statusColaborador: "INATIVO", dataDemissao: new Date() } });
    expect(await motivoDoToken(token)).toBe("inativo");
    // readmitido: volta a valer (nada no login foi mexido)
    await prisma.tecnico.update({ where: { id: "t1" }, data: { ativo: true, statusColaborador: "ATIVO", dataDemissao: null } });
    expect(await motivoDoToken(token)).toBeNull();
  });

  it("inativado: cai também (e também quem é do escritório e tinha o colaborador ligado no token)", async () => {
    const tecnico = entrar("uT", "TECNICO", "t1", "hash-1");
    const gestor = entrar("uG", "ADMIN", "t2", "hash-g");
    await prisma.tecnico.updateMany({ where: { id: { in: ["t1", "t2"] } }, data: { ativo: false } });
    expect(await motivoDoToken(tecnico)).toBe("inativo");
    expect(await motivoDoToken(gestor)).toBe("inativo");
    await prisma.tecnico.updateMany({ where: { id: { in: ["t1", "t2"] } }, data: { ativo: true } });
  });

  it("colaborador apagado: a sessão cai", async () => {
    const token = entrar("uT", "TECNICO", "t-que-nao-existe", "hash-1");
    expect(await motivoDoToken(token)).toBe("inativo");
  });

  it("colaborador de OUTRA empresa no token não segura a sessão", async () => {
    await prisma.empresa.create({ data: { id: "e2", nome: "Outra", cnpj: "2", email: "o@x.com" } });
    await prisma.tecnico.create({ data: { id: "tX", empresaId: "e2", nome: "X", cpf: "3", telefone: "3", email: "x@x.com" } });
    expect(await motivoDoToken(entrar("uT", "TECNICO", "tX", "hash-1"))).toBe("inativo");
  });

  it("token sem colaborador (escritório puro): nada muda", async () => {
    const t = jwt({ token: {}, user: { id: "uG", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null, lembrar: true, fs: impressaoDaSenha("hash-g") } });
    expect(await motivoDoToken(t)).toBeNull();
  });

  describe("Demitir quem também tem login do escritório", () => {
    const logar = (permissoes: any, role = "OPERADOR") => { sessao.atual = { user: { id: "uRH", name: "Rita", empresaId: "e1", role, permissoes } }; };
    const demitir = async (id: string, corpo: object) => {
      const { POST } = await import("@/app/api/tecnicos/[id]/demitir/route");
      const r = await POST(new Request("http://frivo.test/x", { method: "POST", body: JSON.stringify({ data: "2026-12-24", ...corpo }) }) as any, { params: Promise.resolve({ id }) });
      return { status: r.status, j: await r.json() };
    };
    const situacao = async (t: string, u: string) => [
      (await prisma.tecnico.findUnique({ where: { id: t } })).ativo, (await prisma.usuario.findUnique({ where: { id: u } })).ativo,
    ];
    const soEquipes = () => ({ ...permissoesTotais(), configuracoes: { ...permissoesTotais().configuracoes, gerenciar: false } });
    beforeAll(async () => {
      await prisma.usuario.createMany({ data: [
        { id: "uRH", empresaId: "e1", nome: "Rita", email: "rita@x.com", senha: "h", role: "ADMIN" },
        ...["a", "b", "c"].map((x) => ({ id: `uo-${x}`, empresaId: "e1", nome: x, email: `${x}@x.com`, senha: "h", role: "OPERADOR" })),
      ] });
      await prisma.tecnico.createMany({ data: [
        ...["a", "b", "c"].map((x) => ({ id: `to-${x}`, empresaId: "e1", nome: x, cpf: `9${x}`, telefone: "9", email: `${x}@x.com` })),
        { id: "tRH", empresaId: "e1", nome: "Rita", cpf: "9r", telefone: "9", email: "rita@x.com" },
      ] });
    });

    it("a janela recebe o login ligado; sem marcar, só o colaborador sai", async () => {
      logar(permissoesTotais(), "ADMIN");
      const { GET } = await import("@/app/api/tecnicos/[id]/impacto/route");
      const impacto = await (await GET({} as any, { params: Promise.resolve({ id: "to-a" }) })).json();
      expect(impacto.usuarioVinculado).toMatchObject({ id: "uo-a", email: "a@x.com" });
      expect((await demitir("to-a", {})).j).toMatchObject({ ok: true, usuarioInativado: false });
      expect(await situacao("to-a", "uo-a")).toEqual([false, true]);
    });

    it("marcado, o login sai junto", async () => {
      logar(permissoesTotais(), "ADMIN");
      expect((await demitir("to-b", { inativarUsuario: true })).j).toMatchObject({ ok: true, usuarioInativado: true });
      expect(await situacao("to-b", "uo-b")).toEqual([false, false]);
      expect((await prisma.tecnico.findUnique({ where: { id: "to-b" } })).dataDemissao).not.toBeNull();
    });

    it("quem não inativa usuários recebe 403, e o próprio login não sai: nada fica pela metade", async () => {
      logar(soEquipes());
      expect((await demitir("to-c", { inativarUsuario: true })).status).toBe(403);
      expect(await situacao("to-c", "uo-c")).toEqual([true, true]);
      logar(permissoesTotais(), "ADMIN");
      expect((await demitir("tRH", { inativarUsuario: true })).status).toBe(409);
      expect(await situacao("tRH", "uRH")).toEqual([true, true]);
    });

    it("a janela do Demitir mostra o impacto e a opção do login", () => {
      const tela = fs.readFileSync(path.join(RAIZ, "components/colaborador/cabecalho-colaborador.tsx"), "utf8");
      expect(tela).toContain("<AvisosImpacto avisos={impacto?.avisos} />");
      expect(tela).toContain("<OpcaoInativarLogin");
    });
  });
});

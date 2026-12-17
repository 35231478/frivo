/**
 * EQ-01 (decisão do Edione, 17/12): o "Perfil de acesso" da ficha do colaborador passa a valer.
 * Pelas rotas reais, com o Prisma real num PostgreSQL real (schema descartável). Dados fictícios.
 *  - salvar a ficha com outro perfil grava o perfil no login do app ligado, e a sessão já aberta desse login passa
 *    a ter as permissões novas na leitura seguinte (lib/sessao-ativa);
 *  - perfil de outra empresa é recusado (e nada muda);
 *  - quem só gerencia colaboradores (sem Configurações › gerenciar) não troca o perfil nem eleva o login; quem gerencia
 *    não dá um perfil com acessos além dos próprios;
 *  - "Acesso ao app" (senha manual e convite) cria o login com o perfil escolhido na ficha; sem perfil, o de Técnico.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/perfil-acesso-login-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_perfil_login_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarEmail: vi.fn(async () => ({ ok: true })) }));
vi.setConfig({ testTimeout: 60_000 });

const comoAdmin = () => { sessao.atual = { user: { id: "u-adm", name: "Ana Gestora", email: "ana@clima.ficticio", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } }; };
/** Gerencia colaboradores, mas NÃO Configurações (não gerencia usuários) */
const comoSupervisor = () => { sessao.atual = { user: { id: "u-sup", name: "Sid Supervisor", email: "sid@clima.ficticio", empresaId: "e1", role: "OPERADOR", permissoes: montarPermissoes({ equipes: ["visualizar", "gerenciar"] }), tecnicoId: null } }; };
/** As ações do perfil de Técnico de fábrica (PRESETS.TECNICO) */
const TECNICO = { ordens: ["visualizar", "criar", "editar", "concluir"], equipamentos: ["visualizar", "criar", "editar"], calendario: ["visualizar"], veiculos: ["visualizar", "checklist"], qrcodes: ["visualizar"] } as Record<string, any[]>;
/** Gerencia Configurações e colaboradores, mas não tem o Financeiro */
const comoGestorSemFinanceiro = () => { sessao.atual = { user: { id: "u-ges", name: "Gal Gestora", email: "gal@clima.ficticio", empresaId: "e1", role: "OPERADOR", permissoes: montarPermissoes({ ...TECNICO, equipes: ["visualizar", "gerenciar"], configuracoes: ["visualizar", "gerenciar"], clientes: ["visualizar", "criar"] }), tecnicoId: null } }; };

function cpf(base: string) {
  const d = base.split("").map(Number);
  const dv = (n: number) => { const s = d.slice(0, n).reduce((a, x, i) => a + x * (n + 1 - i), 0) % 11; return s < 2 ? 0 : 11 - s; };
  d.push(dv(9)); d.push(dv(10)); return d.join("");
}
const fmt = (c: string) => c.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
const CPF = { teo: cpf("731004511"), bia: cpf("731004512"), novo: cpf("731004513"), rui: cpf("731004514") };

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) as any };
}
const ficha = (nome: string, cpfNum: string, email: string, perfilAcessoId: string | null) =>
  ({ nome, cpf: fmt(cpfNum), telefone: "(31) 98888-0101", email, competenciaIds: [], perfilAcessoId });
const salvar = (id: string, corpo: unknown) => chamar("tecnicos/[id]", "PUT", { id }, corpo);

describe.skipIf(!URL_PG)("EQ-01: o Perfil de acesso da ficha vale para o login (PostgreSQL real)", () => {
  let prisma: any;
  const perfilDoLogin = async (id: string) => (await prisma.usuario.findUnique({ where: { id }, select: { perfilAcessoId: true } }))?.perfilAcessoId;
  const perfilDaFicha = async (id: string) => (await prisma.tecnico.findUnique({ where: { id }, select: { perfilAcessoId: true } }))?.perfilAcessoId;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    expect((await prisma.$queryRawUnsafe("select current_schema() as s"))[0].s).toBe(SCHEMA);
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(async () => {
    await prisma.conviteAcesso.deleteMany({});
    await prisma.tecnico.deleteMany({});
    await prisma.usuario.deleteMany({});
    await prisma.perfilAcesso.deleteMany({});
    await prisma.empresa.deleteMany({});
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictícia", cnpj: "12345678000190", email: "e@clima.ficticio" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98765432000110", email: "e@outra.ficticio" },
    ] });
    await prisma.perfilAcesso.createMany({ data: [
      { id: "p-tec", empresaId: "e1", nome: "Técnico", tipo: "TECNICO", padraoSistema: true, permissoes: PRESETS.TECNICO },
      { id: "p-sup", empresaId: "e1", nome: "Supervisor de campo", tipo: "SUPERVISOR", permissoes: montarPermissoes({ ...TECNICO, clientes: ["visualizar", "criar"] }) },
      { id: "p-fin", empresaId: "e1", nome: "Financeiro", tipo: "FINANCEIRO", permissoes: montarPermissoes({ financeiro: ["visualizar", "gerenciar"] }) },
      { id: "p-inativo", empresaId: "e1", nome: "Antigo", tipo: "PERSONALIZADO", ativo: false, permissoes: montarPermissoes({ ordens: ["visualizar"] }) },
      { id: "p-outra", empresaId: "e2", nome: "Supervisor da outra", tipo: "SUPERVISOR", permissoes: permissoesTotais() },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u-adm", empresaId: "e1", nome: "Ana Gestora", email: "ana@clima.ficticio", senha: "x", role: "ADMIN" },
      { id: "u-teo", empresaId: "e1", nome: "Téo Técnico", email: "teo@clima.ficticio", senha: "x", role: "TECNICO", perfilAcessoId: "p-tec" },
      { id: "u-gil", empresaId: "e1", nome: "Gil Gerente", email: "gil@clima.ficticio", senha: "x", role: "GERENTE", perfilAcessoId: "p-tec" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t-teo", empresaId: "e1", nome: "Téo Técnico", cpf: CPF.teo, telefone: "1", email: "teo@clima.ficticio", perfilAcessoId: "p-tec" },
      { id: "t-bia", empresaId: "e1", nome: "Bia Sem Login", cpf: CPF.bia, telefone: "2", email: "bia@clima.ficticio" },
      { id: "t-gil", empresaId: "e1", nome: "Gil Gerente", cpf: CPF.rui, telefone: "3", email: "gil@clima.ficticio", perfilAcessoId: "p-tec" },
    ] });
  });

  it("trocar o perfil na ficha grava no login ligado, e a sessão aberta já tem as permissões novas", async () => {
    // A sessão do Téo, aberta antes da troca (token com as permissões de Técnico)
    const { conferirTokenAtivo } = await import("@/lib/sessao-ativa");
    const token: any = { id: "u-teo", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO };
    expect((await conferirTokenAtivo(token, false))?.permissoes?.clientes?.criar).not.toBe(true);

    comoAdmin();
    const r = await salvar("t-teo", ficha("Téo Técnico", CPF.teo, "teo@clima.ficticio", "p-sup"));
    expect(r.status).toBe(200);
    expect(await perfilDaFicha("t-teo")).toBe("p-sup");
    expect(await perfilDoLogin("u-teo")).toBe("p-sup");

    // A próxima leitura da sessão relê o cadastro: as permissões do Supervisor valem sem sair e entrar
    const depois: any = await conferirTokenAtivo(token, false);
    expect(depois.permissoes.clientes.criar).toBe(true);
    expect(depois.acessoMudou).toBe(true);
    expect(depois.perfilNome).toBe("Supervisor de campo");
  });

  it("ficha antiga com perfil diferente do login: salvar acerta o login", async () => {
    await prisma.tecnico.update({ where: { id: "t-teo" }, data: { perfilAcessoId: "p-sup" } });
    comoAdmin();
    expect((await salvar("t-teo", ficha("Téo Técnico", CPF.teo, "teo@clima.ficticio", "p-sup"))).status).toBe(200);
    expect(await perfilDoLogin("u-teo")).toBe("p-sup");
  });

  it("perfil de outra empresa é recusado e nada muda", async () => {
    comoAdmin();
    const r = await salvar("t-teo", ficha("Téo Técnico", CPF.teo, "teo@clima.ficticio", "p-outra"));
    expect(r.status).toBe(400);
    expect(await perfilDaFicha("t-teo")).toBe("p-tec");
    expect(await perfilDoLogin("u-teo")).toBe("p-tec");
    // No cadastro também
    const c = await chamar("tecnicos", "POST", {}, ficha("Nova Pessoa", CPF.novo, "nova@clima.ficticio", "p-outra"));
    expect(c.status).toBe(400);
    expect(await prisma.tecnico.count({ where: { email: "nova@clima.ficticio" } })).toBe(0);
  });

  it("quem não gerencia Configurações não troca o perfil (nem eleva o login); o resto da ficha salva", async () => {
    comoSupervisor();
    const r = await salvar("t-teo", ficha("Téo Técnico", CPF.teo, "teo@clima.ficticio", "p-fin"));
    expect(r.status).toBe(403);
    expect(r.json.campos?.perfilAcessoId).toBeTruthy();
    expect(await perfilDaFicha("t-teo")).toBe("p-tec");
    expect(await perfilDoLogin("u-teo")).toBe("p-tec");

    // Ficha antiga com Supervisor e login Técnico: o supervisor salva o telefone e o login NÃO vira Supervisor
    await prisma.tecnico.update({ where: { id: "t-teo" }, data: { perfilAcessoId: "p-sup" } });
    const ok = await salvar("t-teo", { ...ficha("Téo Técnico", CPF.teo, "teo@clima.ficticio", "p-sup"), telefone: "(31) 97777-0202" });
    expect(ok.status).toBe(200);
    expect(await perfilDoLogin("u-teo")).toBe("p-tec");

    // Cadastrar já com perfil: recusado; sem perfil, cadastra
    expect((await chamar("tecnicos", "POST", {}, ficha("Nova Pessoa", CPF.novo, "nova@clima.ficticio", "p-sup"))).status).toBe(403);
    expect((await chamar("tecnicos", "POST", {}, ficha("Nova Pessoa", CPF.novo, "nova@clima.ficticio", null))).status).toBe(201);
  });

  it("quem gerencia Configurações não dá um perfil com acessos além dos próprios", async () => {
    comoGestorSemFinanceiro();
    const r = await salvar("t-teo", ficha("Téo Técnico", CPF.teo, "teo@clima.ficticio", "p-fin"));
    expect(r.status).toBe(403);
    expect(await perfilDoLogin("u-teo")).toBe("p-tec");
    // Um perfil que cabe nos acessos dele, sim
    expect((await salvar("t-teo", ficha("Téo Técnico", CPF.teo, "teo@clima.ficticio", "p-sup"))).status).toBe(200);
    expect(await perfilDoLogin("u-teo")).toBe("p-sup");
  });

  it("login de painel com o mesmo e-mail não muda pela ficha (avisa)", async () => {
    comoAdmin();
    const r = await salvar("t-gil", ficha("Gil Gerente", CPF.rui, "gil@clima.ficticio", "p-sup"));
    expect(r.status).toBe(200);
    expect(r.json.avisos.join(" ")).toMatch(/Configurações › Usuários/);
    expect(await perfilDaFicha("t-gil")).toBe("p-sup");
    expect(await perfilDoLogin("u-gil")).toBe("p-tec");
  });

  it("Acesso ao app cria o login com o perfil escolhido na ficha (senha manual e convite)", async () => {
    comoAdmin();
    await prisma.tecnico.update({ where: { id: "t-bia" }, data: { perfilAcessoId: "p-sup" } });
    const r = await chamar("tecnicos/[id]/acesso", "PUT", { id: "t-bia" }, { acessoAtivo: true, senha: "Senha-forte-123" });
    expect(r.status).toBe(200);
    const bia = await prisma.usuario.findFirst({ where: { email: "bia@clima.ficticio" }, select: { role: true, perfilAcessoId: true, empresaId: true } });
    expect(bia).toEqual({ role: "TECNICO", perfilAcessoId: "p-sup", empresaId: "e1" });

    // Convite: o mesmo
    const nova = await chamar("tecnicos", "POST", {}, ficha("Nova Pessoa", CPF.novo, "nova@clima.ficticio", "p-sup"));
    expect(nova.status).toBe(201);
    const c = await chamar("tecnicos/[id]/acesso", "POST", { id: nova.json.id }, { acao: "convidar", canal: "link" });
    expect(c.status).toBe(200);
    expect((await prisma.usuario.findFirst({ where: { email: "nova@clima.ficticio" }, select: { perfilAcessoId: true } })).perfilAcessoId).toBe("p-sup");
  });

  it("Acesso ao app: sem perfil na ficha, o de Técnico; perfil inativo ou além dos acessos de quem libera, recusa", async () => {
    comoAdmin();
    expect((await chamar("tecnicos/[id]/acesso", "PUT", { id: "t-bia" }, { acessoAtivo: true, senha: "Senha-forte-123" })).status).toBe(200);
    expect((await prisma.usuario.findFirst({ where: { email: "bia@clima.ficticio" }, select: { perfilAcessoId: true } })).perfilAcessoId).toBe("p-tec");
    await prisma.usuario.deleteMany({ where: { email: "bia@clima.ficticio" } });

    await prisma.tecnico.update({ where: { id: "t-bia" }, data: { perfilAcessoId: "p-inativo" } });
    expect((await chamar("tecnicos/[id]/acesso", "PUT", { id: "t-bia" }, { acessoAtivo: true, senha: "Senha-forte-123" })).status).toBe(409);
    expect(await prisma.usuario.count({ where: { email: "bia@clima.ficticio" } })).toBe(0);

    await prisma.tecnico.update({ where: { id: "t-bia" }, data: { perfilAcessoId: "p-fin" } });
    comoGestorSemFinanceiro();
    expect((await chamar("tecnicos/[id]/acesso", "POST", { id: "t-bia" }, { acao: "convidar", canal: "link" })).status).toBe(403);
    expect(await prisma.usuario.count({ where: { email: "bia@clima.ficticio" } })).toBe(0);
  });
});

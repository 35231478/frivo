/**
 * SEG-02 (varredura de segurança 18/12) — trocar o e-mail do colaborador troca o e-mail do LOGIN do app dele.
 *
 * Antes: bastava Equipes › gerenciar. Quem só gerencia colaboradores punha um e-mail seu na ficha (ou na planilha de
 * colaboradores), pedia "Esqueci minha senha" com esse e-mail, definia a senha e entrava como o colaborador, com o
 * perfil de acesso dele (que pode ter Financeiro, Configurações…).
 * Agora: trocar o e-mail de quem tem login do app segue a regra de dar acesso — só quem gerencia Configurações, e
 * nunca num login com acessos além dos de quem troca. Colaborador sem login troca o e-mail como sempre.
 *
 * PostgreSQL real (schema próprio, apagado no fim):
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/seg-email-login-colaborador-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { gerarCsv } from "@/lib/folha/planilha";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_seg02_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

// Quem só gerencia colaboradores; o gestor que dá acesso mas não tem Financeiro; o administrador
const SO_EQUIPES = { dashboard: { visualizar: true }, equipes: { visualizar: true, criar: true, editar: true, gerenciar: true } };
const GESTOR_SEM_FINANCEIRO = { ...SO_EQUIPES, configuracoes: { visualizar: true, gerenciar: true } };
// O perfil do login do colaborador: tem Financeiro
const PERFIL_DO_LOGIN = { ...GESTOR_SEM_FINANCEIRO, financeiro: { visualizar: true, fluxoCaixa: true } };
const como = (role: string, permissoes: unknown) => { sessao.atual = { user: { id: "u-ator", name: "Ator", email: "ator@clima.ficticio", empresaId: "e1", role, permissoes } }; };

function cpf(base: string) {
  const d = base.split("").map(Number);
  const dv = (n: number) => { const s = d.slice(0, n).reduce((a, x, i) => a + x * (n + 1 - i), 0) % 11; return s < 2 ? 0 : 11 - s; };
  d.push(dv(9)); d.push(dv(10)); return d.join("");
}
const CPF_JOAO = cpf("752004501"), CPF_PEDRO = cpf("752004502");

describe.skipIf(!URL_PG)("SEG-02: trocar o e-mail do login do colaborador (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima", cnpj: "1", email: "e@clima.ficticio" } });
    await prisma.perfilAcesso.create({ data: { id: "p-gestor", empresaId: "e1", nome: "Gestor", permissoes: PERFIL_DO_LOGIN } });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(async () => {
    await prisma.usuario.deleteMany({});
    await prisma.tecnico.deleteMany({});
    await prisma.tecnico.createMany({ data: [
      { id: "t-joao", empresaId: "e1", nome: "João Silva", cpf: CPF_JOAO, telefone: "11999990000", email: "joao@clima.ficticio" },
      { id: "t-pedro", empresaId: "e1", nome: "Pedro Lima", cpf: CPF_PEDRO, telefone: "11999990001", email: "pedro@clima.ficticio" },
    ] });
    // O João tem login do app, com o perfil Gestor (tem Financeiro); o Pedro não tem login
    await prisma.usuario.create({ data: { id: "u-joao", empresaId: "e1", nome: "João Silva", email: "joao@clima.ficticio", senha: "x", role: "TECNICO", perfilAcessoId: "p-gestor" } });
  });

  const emailDoLogin = async () => (await prisma.usuario.findUnique({ where: { id: "u-joao" } })).email;
  const emailDaFicha = async (id = "t-joao") => (await prisma.tecnico.findUnique({ where: { id } })).email;

  async function patch(id: string, corpo: unknown) {
    const { PATCH } = await import("@/app/api/tecnicos/[id]/route");
    const res = await PATCH(new NextRequest(`http://localhost/api/tecnicos/${id}`, { method: "PATCH", body: JSON.stringify(corpo), headers: { "content-type": "application/json" } }), { params: Promise.resolve({ id }) });
    return { status: res.status, json: await res.json() };
  }
  async function importar(linhas: string[][], etapa: "previa" | "confirmar") {
    const fd = new FormData();
    fd.append("arquivo", new File([gerarCsv(linhas)], "dados.csv", { type: "text/csv" }));
    fd.append("etapa", etapa);
    const { POST } = await import("@/app/api/importacao/[entidade]/route");
    const res: Response = await POST(new NextRequest("http://localhost/api/importacao/colaboradores", { method: "POST", body: fd }), { params: Promise.resolve({ entidade: "colaboradores" }) });
    return { status: res.status, json: (await res.json().catch(() => null)) as any };
  }

  it("ficha: quem só gerencia Equipes NÃO troca o e-mail de quem tem login (403); nada muda", async () => {
    como("OPERADOR", SO_EQUIPES);
    const r = await patch("t-joao", { email: "atacante@fora.ficticio" });
    expect(r.status).toBe(403);
    expect(await emailDoLogin()).toBe("joao@clima.ficticio");
    expect(await emailDaFicha()).toBe("joao@clima.ficticio");
  });

  it("ficha: quem gerencia Configurações mas tem menos acesso que o login também não troca", async () => {
    como("OPERADOR", GESTOR_SEM_FINANCEIRO);
    expect((await patch("t-joao", { email: "atacante@fora.ficticio" })).status).toBe(403);
    expect(await emailDoLogin()).toBe("joao@clima.ficticio");
  });

  it("ficha: o administrador troca, e o login muda junto (como antes)", async () => {
    como("ADMIN", permissoesTotais());
    expect((await patch("t-joao", { email: "joao.silva@clima.ficticio" })).status).toBe(200);
    expect(await emailDoLogin()).toBe("joao.silva@clima.ficticio");
    expect(await emailDaFicha()).toBe("joao.silva@clima.ficticio");
  });

  it("ficha: colaborador SEM login troca o e-mail livremente com Equipes › gerenciar", async () => {
    como("OPERADOR", SO_EQUIPES);
    expect((await patch("t-pedro", { email: "pedro.lima@clima.ficticio" })).status).toBe(200);
    expect(await emailDaFicha("t-pedro")).toBe("pedro.lima@clima.ficticio");
  });

  it("planilha: quem só gerencia Equipes não troca o e-mail de quem tem login (erro na prévia, nada gravado)", async () => {
    como("OPERADOR", SO_EQUIPES);
    const plan = [["cpf", "nome", "email"], [CPF_JOAO, "João Silva", "atacante@fora.ficticio"]];
    const p = await importar(plan, "previa");
    const linha = p.json.analise.linhas.find((l: any) => l.linha === 2);
    expect(linha.status).toBe("erro");
    expect(linha.erros.join(" ")).toContain("só quem gerencia Configurações");
    expect((await importar(plan, "confirmar")).status).toBe(400);
    expect(await emailDoLogin()).toBe("joao@clima.ficticio");
    expect(await emailDaFicha()).toBe("joao@clima.ficticio");
  });

  it("planilha: o administrador troca, e o login muda junto", async () => {
    como("ADMIN", permissoesTotais());
    const r = await importar([["cpf", "nome", "email"], [CPF_JOAO, "João Silva", "joao.novo@clima.ficticio"]], "confirmar");
    expect(r.json).toMatchObject({ ok: true, atualizados: 1 });
    expect(await emailDoLogin()).toBe("joao.novo@clima.ficticio");
  });
});

// Depois do bloco do PostgreSQL: o módulo da regra abre o Prisma ao ser importado (com o banco já apontado, se houver)
describe("SEG-02: a regra (pura)", () => {
  it("só quem gerencia Configurações, sem acessos além dos seus; administrador sempre", async () => {
    const { recusaTrocaEmailDoLogin, MSG_EMAIL_DO_LOGIN_SEM_PERMISSAO, MSG_LOGIN_ALEM_DO_SEU } = await import("@/lib/colaborador/perfil-do-login");
    expect(recusaTrocaEmailDoLogin({ role: "OPERADOR", permissoes: SO_EQUIPES as any }, PERFIL_DO_LOGIN)).toBe(MSG_EMAIL_DO_LOGIN_SEM_PERMISSAO);
    expect(recusaTrocaEmailDoLogin({ role: "OPERADOR", permissoes: GESTOR_SEM_FINANCEIRO as any }, PERFIL_DO_LOGIN)).toBe(MSG_LOGIN_ALEM_DO_SEU);
    expect(recusaTrocaEmailDoLogin({ role: "OPERADOR", permissoes: PERFIL_DO_LOGIN as any }, PERFIL_DO_LOGIN)).toBeNull();
    expect(recusaTrocaEmailDoLogin({ role: "ADMIN", permissoes: {} }, PERFIL_DO_LOGIN)).toBeNull();
  });

  it("a ficha (PUT e PATCH) e a planilha usam a trava", () => {
    const ficha = fs.readFileSync(path.join(RAIZ, "app/api/tecnicos/[id]/route.ts"), "utf8");
    expect(ficha.match(/conferirTrocaEmailDoLogin\(/g)?.length).toBe(2);
    const imp = fs.readFileSync(path.join(RAIZ, "app/api/importacao/[entidade]/route.ts"), "utf8");
    expect(imp).toContain("conferirEmailsUnicos(g.entidade, analise, g.empresaId, g.ator)");
  });
});

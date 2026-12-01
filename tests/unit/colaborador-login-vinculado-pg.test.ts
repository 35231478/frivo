/**
 * Bug do login (ESTOQUE-CONTAGEM, parte 4): mudar o e-mail na ficha de um colaborador levava a troca para QUALQUER
 * usuário da empresa com o e-mail antigo — inclusive o dono (SUPER_ADMIN), que ficou sem entrar.
 * Pelas rotas reais, com o Prisma real num PostgreSQL real (schema descartável). Dados fictícios.
 *  - Ficha: só o login do APP (papel TECNICO) ligado a ESTE colaborador muda junto; dono, administrador, gerente e
 *    operador nunca; o e-mail antigo em dois colaboradores não mexe no login; e-mail repetido entre colaboradores avisa.
 *  - Importação de colaboradores: a mesma regra, na prévia (aviso) e na gravação.
 *  - Acesso ao app: desligar não inativa um login de painel com o mesmo e-mail.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/colaborador-login-vinculado-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { gerarCsv } from "@/lib/folha/planilha";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_colab_login_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });
// Quem edita a ficha é um administrador da empresa (não o dono)
const logar = () => { sessao.atual = { user: { id: "u-adm", name: "Ana Gestora", email: "ana@clima.ficticio", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } }; };

function cpf(base: string) {
  const d = base.split("").map(Number);
  const dv = (n: number) => { const s = d.slice(0, n).reduce((a, x, i) => a + x * (n + 1 - i), 0) % 11; return s < 2 ? 0 : 11 - s; };
  d.push(dv(9)); d.push(dv(10)); return d.join("");
}
const fmt = (c: string) => c.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
const CPF = { dono: cpf("731004501"), teo: cpf("731004502"), ger: cpf("731004503"), dup1: cpf("731004504"), dup2: cpf("731004505"), livre: cpf("731004506") };

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) as any };
}
const csv = (linhas: string[][]) => new File([gerarCsv(linhas)], "dados.csv", { type: "text/csv" });
async function importar(arquivo: File, etapa: "previa" | "confirmar") {
  const fd = new FormData();
  fd.append("arquivo", arquivo);
  fd.append("etapa", etapa);
  const mod = await import("@/app/api/importacao/[entidade]/route");
  const res: Response = await mod.POST(new NextRequest("http://localhost/api/importacao/colaboradores", { method: "POST", body: fd }), { params: Promise.resolve({ entidade: "colaboradores" }) });
  return { status: res.status, json: (await res.json().catch(() => null)) as any };
}
const linhaDa = (r: any, n: number) => r.json.analise.linhas.find((l: any) => l.linha === n);

/** O corpo da ficha (PUT /api/tecnicos/[id]) com o e-mail pedido */
const ficha = (nome: string, cpfNum: string, email: string) => ({ nome, cpf: fmt(cpfNum), telefone: "(31) 98888-0101", email, competenciaIds: [] });

describe.skipIf(!URL_PG)("Colaborador × login: só o login do app ligado ao colaborador muda (PostgreSQL real)", () => {
  let prisma: any;
  const usuario = (id: string) => prisma.usuario.findUnique({ where: { id }, select: { email: true, ativo: true } });
  const tecnico = (id: string) => prisma.tecnico.findUnique({ where: { id }, select: { email: true } });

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
    await prisma.importacaoLoteItem.deleteMany({});
    await prisma.importacaoLote.deleteMany({});
    await prisma.tecnico.deleteMany({});
    await prisma.usuario.deleteMany({});
    await prisma.perfilAcesso.deleteMany({});
    await prisma.empresa.deleteMany({});
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictícia", cnpj: "12345678000190", email: "e@clima.ficticio" } });
    await prisma.usuario.createMany({ data: [
      // O dono (SUPER_ADMIN) e um administrador; um gerente de painel; o login do app do Téo
      { id: "u-dono", empresaId: "e1", nome: "Dono Fictício", email: "dono@clima.ficticio", senha: "x", role: "SUPER_ADMIN" },
      { id: "u-adm", empresaId: "e1", nome: "Ana Gestora", email: "ana@clima.ficticio", senha: "x", role: "ADMIN" },
      { id: "u-ger", empresaId: "e1", nome: "Gil Gerente", email: "gil@clima.ficticio", senha: "x", role: "GERENTE" },
      { id: "u-teo", empresaId: "e1", nome: "Téo Técnico", email: "teo@clima.ficticio", senha: "x", role: "TECNICO" },
      { id: "u-dup", empresaId: "e1", nome: "Duda Técnica", email: "duda@clima.ficticio", senha: "x", role: "TECNICO" },
    ] });
    await prisma.tecnico.createMany({ data: [
      // Colaborador cadastrado com o e-mail do dono (o caso do bug)
      { id: "t-dono", empresaId: "e1", nome: "Dono (colaborador)", cpf: fmt(CPF.dono), telefone: "1", email: "Dono@Clima.Ficticio" },
      { id: "t-teo", empresaId: "e1", nome: "Téo Técnico", cpf: fmt(CPF.teo), telefone: "1", email: "teo@clima.ficticio" },
      { id: "t-ger", empresaId: "e1", nome: "Gil (colaborador)", cpf: fmt(CPF.ger), telefone: "1", email: "gil@clima.ficticio" },
      // Dois colaboradores com o MESMO e-mail, que também é o login de app da Duda
      { id: "t-dup1", empresaId: "e1", nome: "Duda Técnica", cpf: fmt(CPF.dup1), telefone: "1", email: "duda@clima.ficticio" },
      { id: "t-dup2", empresaId: "e1", nome: "Duda (cadastro repetido)", cpf: fmt(CPF.dup2), telefone: "1", email: "duda@clima.ficticio", ativo: false },
      { id: "t-livre", empresaId: "e1", nome: "Lia Livre", cpf: fmt(CPF.livre), telefone: "1" },
    ] });
    logar();
  });

  describe("ficha do colaborador", () => {
    it("o caso do bug: trocar o e-mail do colaborador que tem o e-mail do DONO não mexe no login do dono", async () => {
      const r = await chamar("tecnicos/[id]", "PUT", { id: "t-dono" }, ficha("Dono (colaborador)", CPF.dono, "outro@clima.ficticio"));
      expect(r.status).toBe(200);
      expect(await tecnico("t-dono")).toEqual({ email: "outro@clima.ficticio" });
      // O dono continua entrando com o e-mail dele
      expect(await usuario("u-dono")).toEqual({ email: "dono@clima.ficticio", ativo: true });
      expect(r.json.avisos).toEqual([expect.stringMatching(/^O e-mail antigo é login de Dono Fictício, usuário do painel\. Esse login não mudou/)]);
    });

    it("nem administrador nem gerente (login do painel) mudam pela ficha; apagar o e-mail também não mexe neles", async () => {
      await prisma.tecnico.update({ where: { id: "t-livre" }, data: { email: "ana@clima.ficticio" } });
      expect((await chamar("tecnicos/[id]", "PUT", { id: "t-livre" }, ficha("Lia Livre", CPF.livre, "lia@clima.ficticio"))).status).toBe(200);
      expect(await usuario("u-adm")).toEqual({ email: "ana@clima.ficticio", ativo: true });
      const g = await chamar("tecnicos/[id]", "PUT", { id: "t-ger" }, ficha("Gil (colaborador)", CPF.ger, ""));
      expect(g.status).toBe(200);
      expect(await tecnico("t-ger")).toEqual({ email: null });
      expect(await usuario("u-ger")).toEqual({ email: "gil@clima.ficticio", ativo: true });
    });

    it("o login do APP ligado ao colaborador continua mudando junto (e apagar o e-mail dele continua recusado)", async () => {
      const r = await chamar("tecnicos/[id]", "PUT", { id: "t-teo" }, ficha("Téo Técnico", CPF.teo, "teo.novo@clima.ficticio"));
      expect(r.status).toBe(200);
      expect(r.json.avisos).toBeUndefined();
      expect(await usuario("u-teo")).toEqual({ email: "teo.novo@clima.ficticio", ativo: true });
      const vazio = await chamar("tecnicos/[id]", "PUT", { id: "t-teo" }, ficha("Téo Técnico", CPF.teo, ""));
      expect(vazio.status).toBe(400);
      expect(await tecnico("t-teo")).toEqual({ email: "teo.novo@clima.ficticio" });
    });

    it("o e-mail antigo em dois colaboradores: o login do app não muda (vínculo ambíguo) e a ficha avisa", async () => {
      const r = await chamar("tecnicos/[id]", "PUT", { id: "t-dup2" }, ficha("Duda (cadastro repetido)", CPF.dup2, "duda.2@clima.ficticio"));
      expect(r.status).toBe(200);
      expect(await tecnico("t-dup2")).toEqual({ email: "duda.2@clima.ficticio" });
      expect(await usuario("u-dup")).toEqual({ email: "duda@clima.ficticio", ativo: true });
      expect(r.json.avisos).toEqual(["O e-mail antigo também está em Duda Técnica. O login do app não mudou: acerte o e-mail dos colaboradores e troque o login em Configurações › Usuários."]);
      // Sem o repetido, o da Duda volta a ser o vínculo único: agora muda junto
      expect((await chamar("tecnicos/[id]", "PUT", { id: "t-dup1" }, ficha("Duda Técnica", CPF.dup1, "duda.1@clima.ficticio"))).status).toBe(200);
      expect(await usuario("u-dup")).toEqual({ email: "duda.1@clima.ficticio", ativo: true });
    });

    it("dois colaboradores com o mesmo e-mail: grava e avisa (editar e cadastrar)", async () => {
      const r = await chamar("tecnicos/[id]", "PUT", { id: "t-livre" }, ficha("Lia Livre", CPF.livre, "TEO@clima.ficticio"));
      expect(r.status).toBe(200);
      expect(r.json.avisos).toEqual(["Outro colaborador usa este e-mail: Téo Técnico. Use um e-mail por colaborador."]);
      const novo = await chamar("tecnicos", "POST", {}, { ...ficha("Nina Nova", cpf("731004507"), "duda@clima.ficticio") });
      expect(novo.status).toBe(201);
      expect(novo.json.avisos).toEqual(["Outros colaboradores usam este e-mail: Duda (cadastro repetido), Duda Técnica. Use um e-mail por colaborador."]);
      // Nenhum login mudou
      expect(await usuario("u-teo")).toEqual({ email: "teo@clima.ficticio", ativo: true });
      expect(await usuario("u-dup")).toEqual({ email: "duda@clima.ficticio", ativo: true });
    });
  });

  describe("importação de colaboradores", () => {
    it("a planilha que troca o e-mail do colaborador do dono: a prévia avisa, a gravação não mexe no login do dono", async () => {
      const plan = csv([["id_sistema", "nome", "cpf", "email"], ["t-dono", "Dono (colaborador)", CPF.dono, "outro@clima.ficticio"]]);
      const p = await importar(plan, "previa");
      expect(linhaDa(p, 2)).toMatchObject({ status: "atualizar", avisos: [expect.stringMatching(/^O e-mail antigo é login de Dono Fictício/)] });
      expect(p.json.analise.resumo).toMatchObject({ atualizar: 1, avisos: 1, erros: 0 });
      const r = await importar(plan, "confirmar");
      expect(r.json).toMatchObject({ ok: true, atualizados: 1 });
      expect(await tecnico("t-dono")).toEqual({ email: "outro@clima.ficticio" });
      expect(await usuario("u-dono")).toEqual({ email: "dono@clima.ficticio", ativo: true });
    });

    it("o login do app do colaborador muda junto; o ambíguo não; o e-mail de outro colaborador avisa", async () => {
      const plan = csv([["id_sistema", "nome", "cpf", "email"],
        ["t-teo", "Téo Técnico", CPF.teo, "teo.2@clima.ficticio"],
        ["t-dup1", "Duda Técnica", CPF.dup1, "duda.1@clima.ficticio"],
        ["t-livre", "Lia Livre", CPF.livre, "gil@clima.ficticio"]]);
      const p = await importar(plan, "previa");
      expect(linhaDa(p, 2).avisos ?? []).toEqual([]);
      expect(linhaDa(p, 3).avisos).toEqual([expect.stringMatching(/^O e-mail antigo também está em Duda \(cadastro repetido\)/)]);
      expect(linhaDa(p, 4).avisos).toEqual(["Outro colaborador usa este e-mail: Gil (colaborador). Use um e-mail por colaborador."]);
      expect((await importar(plan, "confirmar")).json).toMatchObject({ ok: true, atualizados: 3 });
      expect(await usuario("u-teo")).toEqual({ email: "teo.2@clima.ficticio", ativo: true });
      expect(await usuario("u-dup")).toEqual({ email: "duda@clima.ficticio", ativo: true });
      expect(await usuario("u-ger")).toEqual({ email: "gil@clima.ficticio", ativo: true });
    });
  });

  describe("acesso ao app e inativação", () => {
    it("desligar o acesso ao app de um colaborador com o e-mail do dono: recusado, o dono continua ativo", async () => {
      const r = await chamar("tecnicos/[id]/acesso", "PUT", { id: "t-dono" }, { acessoAtivo: false });
      expect(r.status).toBe(409);
      expect(r.json.campos.email).toMatch(/^Este e-mail é login de um usuário do painel/);
      expect(await usuario("u-dono")).toEqual({ email: "dono@clima.ficticio", ativo: true });
      // O do técnico de verdade continua desligando
      expect((await chamar("tecnicos/[id]/acesso", "PUT", { id: "t-teo" }, { acessoAtivo: false })).json).toMatchObject({ acessoAtivo: false });
      expect(await usuario("u-teo")).toEqual({ email: "teo@clima.ficticio", ativo: false });
    });

    it("inativar o colaborador com o e-mail do dono nunca oferece (nem inativa) o login do dono", async () => {
      expect((await chamar("tecnicos/[id]/impacto", "GET", { id: "t-dono" })).json.usuarioVinculado).toBeNull();
      const r = await chamar("tecnicos/[id]", "DELETE", { id: "t-dono" }, { inativarUsuario: true, motivo: "Cadastro errado" });
      expect(r.json).toMatchObject({ ok: true, usuarioInativado: false });
      expect(await usuario("u-dono")).toEqual({ email: "dono@clima.ficticio", ativo: true });
    });
  });
});

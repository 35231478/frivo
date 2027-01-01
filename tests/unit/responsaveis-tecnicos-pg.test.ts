/**
 * A lista de responsáveis técnicos da empresa, no PostgreSQL real (dados fictícios):
 *  - a lista: os RT ativos com o principal (o RT da empresa) marcado e na frente; o principal entra mesmo fora da função;
 *  - entrar na lista (rt: true) pede o registro; o colaborador que já tem registro entra sem digitar de novo;
 *  - sair da lista (rt: false) tira só a função (o colaborador continua ativo, com o registro); o principal é recusado;
 *  - a formação grava no cadastro rápido e na edição; GET ?tipo=RESPONSAVEL_TECNICO marca o principal;
 *  - multiempresa: a lista e o principal são só da empresa da sessão;
 *  - e-mail, RNP e UF do registro (16/12): gravam pela lista e pelo cadastro; RNP e UF inválidos são recusados; o e-mail
 *    segue a regra da ficha (o login do app acompanha; quem tem login não fica sem e-mail).
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/responsaveis-tecnicos-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { MSG_RT_SEM_CREA } from "@/lib/colaborador/funcao";
import { MSG_RNP, MSG_RT_PRINCIPAL_SAIR, MSG_UF_REGISTRO } from "@/lib/rt/registro";
import { MSG_EMAIL_COM_LOGIN } from "@/lib/colaborador/funcao";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_rts_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const h = vi.hoisted(() => ({ sessao: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => h.sessao) }));

async function rota(caminho: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}, busca = "") {
  const mod = await import(/* @vite-ignore */ `@/app/${caminho}/route`);
  const req = new NextRequest(`https://app.exemplo.com/x${busca}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  const texto = await res.text();
  return { status: res.status, texto, json: (() => { try { return JSON.parse(texto); } catch { return null; } })() };
}

describe.skipIf(!URL_PG)("lista de responsáveis técnicos (PostgreSQL real)", () => {
  let prisma: any;
  const tec = (id: string, empresaId: string, nome: string, cpf: string, extra: Record<string, unknown> = {}) =>
    prisma.tecnico.create({ data: { id, empresaId, nome, cpf, telefone: "(11) 3333-4444", ...extra } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["api/tecnicos", "api/tecnicos/[id]"].map((r) => import(/* @vite-ignore */ `@/app/${r}/route`)));

    for (const e of ["e1", "e2"]) await prisma.empresa.create({ data: { id: e, nome: `Clima ${e} (fictícia)`, cnpj: `12.345.678/000${e === "e1" ? 1 : 2}-90`, email: `${e}@x.test` } });
    await prisma.usuario.create({ data: { id: "uAdmin", empresaId: "e1", nome: "Admin", email: "admin@clima.exemplo", senha: "x", role: "ADMIN" } });
    h.sessao = { user: { id: "uAdmin", name: "Admin", email: "admin@clima.exemplo", empresaId: "e1", empresaNome: "x", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };

    await tec("rosa", "e1", "Rosa Lima", "111.111.111-11", { tipo: "RESPONSAVEL_TECNICO", tipoEquipe: "ADMINISTRATIVO", crea: "5012345-D/SP" });
    await tec("caio", "e1", "Caio Prado", "222.222.222-22", { tipo: "RESPONSAVEL_TECNICO", crea: "CFT 778" });
    await tec("davi", "e1", "Davi Souza", "333.333.333-33", { tipo: "TECNICO_CAMPO", tipoEquipe: "CAMPO" });
    await tec("ivo", "e1", "Ivo Reis", "444.444.444-44", { tipo: "TECNICO_CAMPO", tipoEquipe: "CAMPO", crea: "CRT-04 9" });
    await tec("alheio", "e2", "Outro RT", "555.555.555-55", { tipo: "RESPONSAVEL_TECNICO", crea: "CREA 1" });
    await prisma.empresa.update({ where: { id: "e1" }, data: { responsavelTecnicoId: "rosa" } });
    await prisma.empresa.update({ where: { id: "e2" }, data: { responsavelTecnicoId: "alheio" } });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("a lista: o responsável atual é o principal, na frente; só a empresa da sessão", async () => {
    const { responsaveisTecnicos } = await import("@/lib/rt/responsaveis-server");
    const l = await responsaveisTecnicos("e1");
    expect(l.map((t) => [t.id, t.principal])).toEqual([["rosa", true], ["caio", false]]);
    const r = await rota("api/tecnicos", "GET", undefined, {}, "?tipo=RESPONSAVEL_TECNICO");
    expect(r.json.map((t: any) => [t.id, t.principal])).toEqual([["rosa", true], ["caio", false]]);
  });

  it("entrar na lista pede o registro; quem já tem registro entra sem digitar de novo; a formação grava", async () => {
    let r = await rota("api/tecnicos/[id]", "PATCH", { rt: true }, { id: "davi" });
    expect(r.status).toBe(400);
    expect(r.json.erro).toBe(MSG_RT_SEM_CREA);
    expect((await prisma.tecnico.findUnique({ where: { id: "davi" } })).tipo).toBe("TECNICO_CAMPO");

    r = await rota("api/tecnicos/[id]", "PATCH", { rt: true, crea: "CFT 55", formacao: "Técnico em refrigeração" }, { id: "davi" });
    expect(r.status, r.texto).toBe(200);
    expect(await prisma.tecnico.findUnique({ where: { id: "davi" } })).toMatchObject({ tipo: "RESPONSAVEL_TECNICO", tipoEquipe: "CAMPO", crea: "CFT 55", formacao: "Técnico em refrigeração" });

    r = await rota("api/tecnicos/[id]", "PATCH", { rt: true }, { id: "ivo" });
    expect(r.status, r.texto).toBe(200);
    expect(await prisma.tecnico.findUnique({ where: { id: "ivo" } })).toMatchObject({ tipo: "RESPONSAVEL_TECNICO", crea: "CRT-04 9" });
  });

  it("o técnico que virou responsável continua entre quem executa em campo; o responsável só de papel, não", async () => {
    const { EXECUTA_EM_CAMPO } = await import("@/lib/colaborador/funcao");
    const executam = async () => (await prisma.tecnico.findMany({ where: { empresaId: "e1", ativo: true, ...EXECUTA_EM_CAMPO }, orderBy: { id: "asc" }, select: { id: true } })).map((t: any) => t.id);
    const tipoOs = await prisma.tipoOs.create({ data: { empresaId: "e1", nome: "Preventiva" } });
    await prisma.tecnico.update({ where: { id: "davi" }, data: { competencias: { connect: { id: tipoOs.id } } } });
    // Davi já virou RT no teste de cima e tem habilidade; Caio e Rosa são RT sem nenhuma
    expect(await executam()).toEqual(["davi"]);
  });

  it("pessoa nova pelo cadastro: entra como RT com a formação", async () => {
    const r = await rota("api/tecnicos", "POST", { nome: "Carla Souza", cpf: "168.995.350-09", telefone: "(11) 95555-5555", tipo: "RESPONSAVEL_TECNICO", crea: "CREA SP-7001", formacao: "Engenheira mecânica" });
    expect(r.status, r.texto).toBe(201);
    expect(await prisma.tecnico.findUnique({ where: { id: r.json.id } })).toMatchObject({ tipo: "RESPONSAVEL_TECNICO", crea: "CREA SP-7001", formacao: "Engenheira mecânica", empresaId: "e1" });
  });

  it("sair da lista tira só a função; o principal é recusado e nada muda", async () => {
    let r = await rota("api/tecnicos/[id]", "PATCH", { rt: false }, { id: "rosa" });
    expect(r.status).toBe(409);
    expect(r.json.erro).toBe(MSG_RT_PRINCIPAL_SAIR);
    expect((await prisma.tecnico.findUnique({ where: { id: "rosa" } })).tipo).toBe("RESPONSAVEL_TECNICO");

    r = await rota("api/tecnicos/[id]", "PATCH", { rt: false }, { id: "caio" });
    expect(r.status, r.texto).toBe(200);
    // continua colaborador ativo, com o registro; só deixa de ser RT
    expect(await prisma.tecnico.findUnique({ where: { id: "caio" } })).toMatchObject({ tipo: "TECNICO_CAMPO", ativo: true, crea: "CFT 778" });
    const { responsaveisTecnicos } = await import("@/lib/rt/responsaveis-server");
    expect((await responsaveisTecnicos("e1")).map((t) => t.id)).not.toContain("caio");
  });

  it("o RT antigo sem registro continua podendo corrigir o nome", async () => {
    await tec("velho", "e1", "Rt Antigo", "666.666.666-66", { tipo: "RESPONSAVEL_TECNICO" });
    const r = await rota("api/tecnicos/[id]", "PATCH", { nome: "Rt Antigo Silva" }, { id: "velho" });
    expect(r.status, r.texto).toBe(200);
  });

  it("multiempresa: não mexe no colaborador de outra empresa", async () => {
    const r = await rota("api/tecnicos/[id]", "PATCH", { rt: false }, { id: "alheio" });
    expect(r.status).toBe(404);
    expect((await prisma.tecnico.findUnique({ where: { id: "alheio" } })).tipo).toBe("RESPONSAVEL_TECNICO");
  });

  it("e-mail, RNP e UF do registro: gravam pela lista e voltam nela; vazio apaga; inválidos são recusados", async () => {
    let r = await rota("api/tecnicos/[id]", "PATCH", { email: "Rosa@Clima.Exemplo", rnp: "261.234.567-8", registroUf: "sp" }, { id: "rosa" });
    expect(r.status, r.texto).toBe(200);
    expect(r.json).toMatchObject({ email: "rosa@clima.exemplo", rnp: "2612345678", registroUf: "SP" });
    const { responsaveisTecnicos } = await import("@/lib/rt/responsaveis-server");
    expect((await responsaveisTecnicos("e1")).find((t) => t.id === "rosa")).toMatchObject({ email: "rosa@clima.exemplo", rnp: "2612345678", registroUf: "SP" });

    for (const [corpo, msg] of [[{ rnp: "12345" }, MSG_RNP], [{ registroUf: "XX" }, MSG_UF_REGISTRO], [{ email: "rosa@" }, "E-mail inválido: confira o endereço."]] as const) {
      r = await rota("api/tecnicos/[id]", "PATCH", corpo, { id: "rosa" });
      expect(r.status, JSON.stringify(corpo)).toBe(400);
      expect(r.json.erro).toBe(msg);
    }
    expect(await prisma.tecnico.findUnique({ where: { id: "rosa" } })).toMatchObject({ email: "rosa@clima.exemplo", rnp: "2612345678", registroUf: "SP" });

    r = await rota("api/tecnicos/[id]", "PATCH", { email: "", rnp: "", registroUf: "" }, { id: "rosa" });
    expect(r.status, r.texto).toBe(200);
    expect(await prisma.tecnico.findUnique({ where: { id: "rosa" } })).toMatchObject({ email: null, rnp: null, registroUf: null, crea: "5012345-D/SP" });
  });

  it("pessoa nova pelo cadastro: o RNP e a UF gravam junto; vazios não gravam nada", async () => {
    let r = await rota("api/tecnicos", "POST", { nome: "Lia Martins", cpf: "529.982.247-25", telefone: "(11) 94444-4444", tipo: "RESPONSAVEL_TECNICO", crea: "CREA 8001", email: "lia.rt@clima.exemplo", rnp: "2600000001", registroUf: "MG" });
    expect(r.status, r.texto).toBe(201);
    expect(await prisma.tecnico.findUnique({ where: { id: r.json.id } })).toMatchObject({ email: "lia.rt@clima.exemplo", rnp: "2600000001", registroUf: "MG", empresaId: "e1" });
    r = await rota("api/tecnicos", "POST", { nome: "Rui Matos", cpf: "390.533.447-05", telefone: "(11) 93333-3333", tipo: "RESPONSAVEL_TECNICO", crea: "CREA 8002", rnp: "", registroUf: "" });
    expect(r.status, r.texto).toBe(201);
    expect(await prisma.tecnico.findUnique({ where: { id: r.json.id } })).toMatchObject({ rnp: null, registroUf: null });
    r = await rota("api/tecnicos", "POST", { nome: "Ana Dias", cpf: "714.602.380-01", telefone: "(11) 92222-2222", tipo: "RESPONSAVEL_TECNICO", crea: "CREA 8003", rnp: "99" });
    expect(r.status).toBe(400);
  });

  it("o e-mail segue a regra da ficha: o login do app muda junto, e quem tem login não fica sem e-mail", async () => {
    await tec("teo", "e1", "Teo Campos", "777.777.777-77", { tipo: "RESPONSAVEL_TECNICO", crea: "CREA 9", email: "teo@clima.exemplo" });
    await prisma.usuario.create({ data: { id: "uTeo", empresaId: "e1", nome: "Teo Campos", email: "teo@clima.exemplo", senha: "x", role: "TECNICO" } });
    let r = await rota("api/tecnicos/[id]", "PATCH", { email: "" }, { id: "teo" });
    expect(r.status).toBe(400);
    expect(r.json.erro).toBe(MSG_EMAIL_COM_LOGIN);
    r = await rota("api/tecnicos/[id]", "PATCH", { email: "admin@clima.exemplo" }, { id: "teo" });
    expect(r.status).toBe(409);
    expect((await prisma.tecnico.findUnique({ where: { id: "teo" } })).email).toBe("teo@clima.exemplo");
    r = await rota("api/tecnicos/[id]", "PATCH", { email: "teo.rt@clima.exemplo" }, { id: "teo" });
    expect(r.status, r.texto).toBe(200);
    expect((await prisma.tecnico.findUnique({ where: { id: "teo" } })).email).toBe("teo.rt@clima.exemplo");
    expect((await prisma.usuario.findUnique({ where: { id: "uTeo" } })).email).toBe("teo.rt@clima.exemplo");
  });

  it("multiempresa: RNP e UF não gravam no colaborador de outra empresa", async () => {
    const r = await rota("api/tecnicos/[id]", "PATCH", { rnp: "2612345678", registroUf: "RJ" }, { id: "alheio" });
    expect(r.status).toBe(404);
    expect(await prisma.tecnico.findUnique({ where: { id: "alheio" } })).toMatchObject({ rnp: null, registroUf: null });
  });
});

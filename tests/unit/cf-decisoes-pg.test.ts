/**
 * Decisões do Edione (17/12) sobre CONFIGURAÇÕES, de ponta a ponta no servidor: rotas reais com o Prisma real num
 * PostgreSQL real (schema descartável via `prisma db push`), dados fictícios.
 *
 *  - CF-02 "tirar o campo e linkar os vínculos por tipo de equipamento": o antigo "Tipo de OS vinculado" do formulário
 *    não é lido por nada: a lista de formulários não filtra nem traz por ele, e o impacto de inativar um tipo de OS
 *    conta os formulários pelos VÍNCULOS (tipo de equipamento × tipo de OS), que é o que decide;
 *  - CF-08 "só em Dados fiscais": a inscrição municipal não se grava mais por Dados da empresa (/api/empresa);
 *  - CF-10 "um valor só": o prazo do retorno é o mesmo nas Comissões e no Desempenho: mudar num lugar vale no outro,
 *    e o técnico (comissão em revisão) usa esse valor; cada empresa o seu.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/cf-decisoes-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cf_decisoes_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const como = (empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
};

async function rota(caminho: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${caminho}/route`);
  const req = new NextRequest(`https://app.exemplo.com/x${query}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("CF-02, CF-08 e CF-10 (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "c@x.com", inscricaoMunicipal: "1234567" },
      { id: "e2", nome: "Outra Climatização", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1", comissaoRetornoDias: 20 }, { empresaId: "e2", comissaoRetornoDias: 15 }] });
    await prisma.tipoOs.createMany({ data: [
      { id: "toPrev", empresaId: "e1", nome: "Preventiva" },
      { id: "toCorr", empresaId: "e1", nome: "Corretiva" },
      { id: "toE2", empresaId: "e2", nome: "Preventiva da outra" },
    ] });
    await prisma.tipoEquipamentoCustom.createMany({ data: [{ id: "teSplit", empresaId: "e1", nome: "Split" }, { id: "teE2", empresaId: "e2", nome: "Split da outra" }] });
    await prisma.formularioTemplate.createMany({ data: [
      // o campo antigo aponta para a Corretiva, mas nenhum vínculo usa este formulário
      { id: "fAntigo", empresaId: "e1", nome: "Checklist antigo", tipoOsId: "toCorr" },
      // sem o campo antigo, mas vinculado ao Split na Preventiva: é este que vale
      { id: "fVinculo", empresaId: "e1", nome: "Checklist do split" },
      { id: "fE2", empresaId: "e2", nome: "Da outra empresa", tipoOsId: "toE2" },
    ] });
    await prisma.formTypeMapping.createMany({ data: [
      { empresaId: "e1", tipoEquipamentoId: "teSplit", tipoOsId: "toPrev", formularioTemplateId: "fVinculo" },
      { empresaId: "e2", tipoEquipamentoId: "teE2", tipoOsId: "toE2", formularioTemplateId: "fE2" },
    ] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  describe("CF-02: o 'Tipo de OS vinculado' não decide nada", () => {
    it("a lista de formulários não filtra nem traz pelo campo antigo; só os da empresa da sessão", async () => {
      como();
      const todos = await rota("formularios", "GET");
      expect(todos.status).toBe(200);
      expect(todos.json.map((f: any) => f.id)).toEqual(["fAntigo", "fVinculo"]);
      expect(todos.json.every((f: any) => !("tipoOs" in f))).toBe(true);
      // o filtro antigo (?tipoOsId=) não esconde nada
      const filtro = await rota("formularios", "GET", undefined, {}, "?tipoOsId=toPrev");
      expect(filtro.json.map((f: any) => f.id)).toEqual(["fAntigo", "fVinculo"]);
    });

    it("impacto de inativar o tipo de OS conta os formulários pelos vínculos, não pelo campo antigo", async () => {
      const { impactoCadastro } = await import("@/lib/cadastros/servidor");
      const uso = async (id: string, empresaId = "e1") => (await impactoCadastro("tipos-os", id, empresaId))!.usos.map((u) => u.rotulo);
      expect(await uso("toPrev")).toContain("1 formulário");
      expect(await uso("toCorr")).not.toContain("1 formulário"); // só o campo antigo aponta para ela
      expect((await uso("toE2", "e2"))).toContain("1 formulário");
      // outra empresa: não acha o tipo de OS
      expect(await impactoCadastro("tipos-os", "toPrev", "e2")).toBeNull();
    });

    it("editar o formulário sem o campo mantém o que estava gravado (o dado fica no banco)", async () => {
      como();
      const r = await rota("formularios/[id]", "PUT", { nome: "Checklist antigo (revisado)", descricao: "", campos: [] }, { id: "fAntigo" });
      expect(r.status).toBe(200);
      expect((await prisma.formularioTemplate.findUnique({ where: { id: "fAntigo" } })).tipoOsId).toBe("toCorr");
    });
  });

  describe("CF-08: inscrição municipal só em Dados fiscais", () => {
    it("Dados da empresa não grava a inscrição municipal (o resto grava)", async () => {
      como();
      const r = await rota("empresa", "PUT", { nome: "Clima Total Engenharia", inscricaoMunicipal: "9999999" });
      expect(r.status).toBe(200);
      const e = await prisma.empresa.findUnique({ where: { id: "e1" } });
      expect(e.nome).toBe("Clima Total Engenharia");
      expect(e.inscricaoMunicipal).toBe("1234567");
    });
  });

  describe("CF-10: um valor só para o prazo do retorno", () => {
    const desempenho = async () => (await rota("desempenho/configuracao", "GET")).json.ajustes.retornoDias;
    const comissoes = async () => (await rota("comissoes", "GET")).json.config.retornoDias;

    it("antes do Desempenho existir vale o das Comissões; o Desempenho nasce com ele", async () => {
      const { retornoDiasDaEmpresa } = await import("@/lib/desempenho/retorno-dias-server");
      expect(await retornoDiasDaEmpresa("e1")).toBe(20);
      como();
      expect(await comissoes()).toBe(20);
      expect(await desempenho()).toBe(20);
    });

    it("mudar nas Comissões muda no Desempenho", async () => {
      como();
      const r = await rota("comissoes", "PUT", { quando: "CONCLUSAO_OS", liquidaImpostos: false, retornoDias: 45 });
      expect(r.status).toBe(200);
      expect(await desempenho()).toBe(45);
      expect(await comissoes()).toBe(45);
    });

    it("mudar no Desempenho muda nas Comissões", async () => {
      como();
      const r = await rota("desempenho/configuracao", "PUT", { retornoDias: 12, tiposRetorno: ["toCorr"] });
      expect(r.status).toBe(200);
      expect(await comissoes()).toBe(12);
      expect((await rota("comissoes", "GET")).json.config.tiposRetorno).toEqual(["toCorr"]);
    });

    it("salvar as Comissões sem mexer no prazo não muda o prazo; 0 não é mais aceito (a mesma faixa do Desempenho)", async () => {
      como();
      expect((await rota("comissoes", "PUT", { quando: "RECEBIMENTO", liquidaImpostos: true })).status).toBe(200);
      expect(await desempenho()).toBe(12);
      const zero = await rota("comissoes", "PUT", { quando: "RECEBIMENTO", liquidaImpostos: true, retornoDias: 0 });
      expect(zero.status).toBe(400);
      expect(zero.json.erro).toBe("Prazo do retorno: de 1 a 365 dias.");
      expect(await desempenho()).toBe(12);
    });

    it("o técnico (comissão em revisão) usa o mesmo prazo", async () => {
      const { retornoDiasDaEmpresa } = await import("@/lib/desempenho/retorno-dias-server");
      expect(await retornoDiasDaEmpresa("e1")).toBe(12);
      const executor = readFileSync(path.join(RAIZ, "lib/comissoes/executor-server.ts"), "utf8");
      expect(executor).toContain("const dias = await retornoDiasDaEmpresa(empresaId);");
      expect(executor).not.toContain("comissaoRetornoDias");
    });

    it("multiempresa: o prazo de uma empresa não muda o da outra", async () => {
      como("e2");
      expect(await comissoes()).toBe(15);
      expect((await rota("comissoes", "PUT", { quando: "CONCLUSAO_OS", liquidaImpostos: false, retornoDias: 60 })).status).toBe(200);
      expect(await desempenho()).toBe(60);
      como("e1");
      expect(await desempenho()).toBe(12);
      expect(await comissoes()).toBe(12);
    });
  });
});

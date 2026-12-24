/**
 * Frivo IA, Fase 1, PR1 — o módulo e a tela de uso por empresa, com o Prisma real num PostgreSQL real. Prova:
 *  - a tela (Configurações › Frivo IA) conta só as perguntas da empresa da sessão, só do mês corrente de Brasília
 *    (a pergunta das 23h do último dia do mês anterior, horário de Brasília, fica no mês anterior);
 *  - custo somado do que foi gravado em `ia_uso` (sem conversão), erros contados à parte, por pessoa e por mês;
 *  - o módulo nasce desligado: sem linha, a rota do chat recusa (403) e nada é gravado; com a linha
 *    `ativo = true` numa empresa, só ela passa (a outra continua sem).
 *
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/frivo-ia-uso-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ia_uso_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
// Os níveis de autonomia, na mesma tela, atualizam a página depois de gravar
vi.mock("next/navigation", async (o) => ({ ...(await o<typeof import("next/navigation")>()), useRouter: () => ({ refresh: vi.fn() }) }));

const logar = (id: string, empresaId: string) => {
  sessao.atual = { user: { id, name: id, email: `${id}@x.com`, empresaId, role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
};

vi.setConfig({ testTimeout: 90_000 });

// "Agora" fixo: 19/12/2026 15h de Brasília
const AGORA = new Date("2026-12-19T18:00:00Z");

describe.skipIf(!URL_PG)("Frivo IA › módulo e uso por empresa (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uAna", empresaId: "e1", nome: "Ana Gestora", email: "a@x.com", senha: "x", role: "ADMIN" },
      { id: "uCaio", empresaId: "e1", nome: "Caio Financeiro", email: "c@x.com", senha: "x", role: "OPERADOR" },
      { id: "uBeto", empresaId: "e2", nome: "Beto SIGILOSO", email: "b@x.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });

    const uso = (empresaId: string, usuarioId: string, criadoEm: string, custoUsd: number, pergunta: string, sucesso = true) =>
      ({ empresaId, usuarioId, modelo: "m", pergunta, custoUsd, sucesso, erro: sucesso ? null : "x", criadoEm: new Date(criadoEm) });
    await prisma.iaUso.createMany({ data: [
      // dezembro (Brasília), empresa 1
      uso("e1", "uAna", "2026-12-01T03:00:00Z", 0.10, "Quem está com conta vencida?"), // 01/12 00h00 de Brasília: dezembro
      uso("e1", "uAna", "2026-12-10T12:00:00Z", 0.25, "O que entra esta semana?"),
      uso("e1", "uCaio", "2026-12-18T12:00:00Z", 0.05, "OS atrasadas", false),
      uso("e1", "uRemovido", "2026-12-18T13:00:00Z", 0.02, "Contratos vencendo"),
      // 30/11 23h59 de Brasília (já é 01/12 em UTC): novembro
      uso("e1", "uAna", "2026-12-01T02:59:00Z", 1.00, "Pergunta de novembro"),
      uso("e1", "uAna", "2026-10-15T12:00:00Z", 0.40, "Pergunta de outubro"),
      // outra empresa, no mesmo mês: nunca aparece na e1
      uso("e2", "uBeto", "2026-12-10T12:00:00Z", 9.99, "Pergunta SIGILOSA da empresa 2"),
    ] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("o uso do mês: só a empresa da sessão, só dezembro de Brasília; custo, erros, pessoas e meses", async () => {
    const { usoIADoMes } = await import("@/lib/ia/uso-server");
    const u = await usoIADoMes("e1", AGORA);
    expect(u.rotulo).toBe("dezembro de 2026");
    expect(u.perguntas).toBe(4);
    expect(u.comErro).toBe(1);
    expect(u.custoUsd).toBeCloseTo(0.42, 6);
    expect(u.pessoas).toBe(3);
    expect(u.porUsuario.map((x) => [x.nome, x.perguntas, Number(x.custoUsd.toFixed(2))])).toEqual([
      ["Ana Gestora", 2, 0.35], ["Caio Financeiro", 1, 0.05], ["Usuário removido", 1, 0.02],
    ]);
    expect(u.meses.map((m) => [m.rotulo, m.perguntas, Number(m.custoUsd.toFixed(2))])).toEqual([
      ["dezembro de 2026", 4, 0.42], ["novembro de 2026", 1, 1], ["outubro de 2026", 1, 0.4],
      ["setembro de 2026", 0, 0], ["agosto de 2026", 0, 0], ["julho de 2026", 0, 0],
    ]);
    expect(u.ultimas.map((p) => p.pergunta)).toEqual(["Contratos vencendo", "OS atrasadas", "O que entra esta semana?", "Quem está com conta vencida?"]);
    expect(JSON.stringify(u)).not.toMatch(/SIGILOS/);

    const e2 = await usoIADoMes("e2", AGORA);
    expect([e2.perguntas, Number(e2.custoUsd.toFixed(2)), e2.porUsuario[0].nome]).toEqual([1, 9.99, "Beto SIGILOSO"]);
  });

  it("a tela mostra os números do mês da empresa da sessão, em US$, sem a outra empresa", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: AGORA });
    try {
      logar("uAna", "e1");
      const { TelaFrivoIa } = await import("@/components/config/telas/frivo-ia");
      const html = renderToStaticMarkup(await TelaFrivoIa());
      expect(html).toContain("Uso em dezembro de 2026");
      expect(html).toContain("US$");
      expect(html).toMatch(/0,42/);
      expect(html).toContain("1 sem resposta");
      expect(html).toContain("Ana Gestora");
      expect(html).not.toMatch(/SIGILOS/);
    } finally {
      vi.useRealTimers();
    }
  });

  it("o módulo nasce desligado: a rota recusa e nada é gravado; ligado numa empresa, a outra continua sem", async () => {
    const { esquecerModulos } = await import("@/lib/modulos/servidor");
    const { POST, GET } = await import("@/app/api/ia/chat/route");
    const post = () => POST(new NextRequest("http://localhost/api/ia/chat", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pergunta: "Quem está com conta vencida?" }),
    }));
    const antes = await prisma.iaUso.count();
    const chave = process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    try {
      logar("uAna", "e1");
      expect((await post()).status).toBe(403);
      expect((await (await GET()).json()).disponivel).toBe(false);

      // Liga só na empresa 1 (a linha que a Loja grava): passa do módulo e para na chave (503), já na e2 continua 403
      await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "frivoIa", ativo: true } });
      esquecerModulos();
      expect((await post()).status).toBe(503);
      expect((await (await GET()).json()).ferramentas.length).toBeGreaterThan(0);
      logar("uBeto", "e2");
      expect((await post()).status).toBe(403);
      expect(await prisma.iaUso.count()).toBe(antes);
    } finally {
      if (chave) process.env.ANTHROPIC_API_KEY = chave;
    }
  });
});

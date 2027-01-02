/**
 * Frivo IA, no PostgreSQL real: o mesmo cartão confirmado três vezes ao mesmo tempo executa UMA vez, em todos os tipos de
 * ação (TIPOS_ACAO: um tipo novo entra aqui sozinho) e no Desfazer de cada um. A primeira reserva é atrasada no banco
 * (gatilho): sem a trava, a segunda não a enxerga e grava também. O que cada tipo grava está em frivo-ia-desfazer-pg e
 * nos frivo-ia-tarefas-*; aqui, os executores só contam as chamadas.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/frivo-ia-confirmar-uma-vez-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { assinarProposta, TIPOS_ACAO, type TipoAcao } from "@/lib/ia/acoes-token";
import { atrasarPrimeiraReserva } from "./helpers/prova-ia/reserva-lenta";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ia_uma_vez_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });

const feitas = vi.hoisted(() => ({ lista: [] as string[], falhar: false }));
const executou = vi.hoisted(() => async (tipo: string) => { feitas.lista.push(tipo); await new Promise((r) => setTimeout(r, 30)); });
const comum = vi.hoisted(() => async (c: { tipo: string }) => {
  if (["gerar_os_pmoc", "renovar_contrato", "lembrete_cobranca", "faturar_mes"].includes(c.tipo)) return null;
  await executou(c.tipo);
  return feitas.falhar ? { ok: false, erro: "Recusado pela tela.", status: 400 } : { ok: true, feito: { texto: "Feito.", href: "/ordens/x" }, registro: "x" };
});
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "u1", name: "Ana", email: "a@x.exemplo", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais() } })) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/app/api/ia/acoes/executar-contas", () => ({ executarContas: comum }));
vi.mock("@/app/api/ia/acoes/desfazer", () => ({
  fotoDeAntes: async () => ({}), montarVolta: async () => null,
  executarVolta: async (tipo: string) => { await executou(`desfazer ${tipo}`); return { ok: true, feito: { texto: "Desfeito." }, registro: "x" }; },
}));
vi.mock("@/lib/pmoc-cronograma-server", async (orig) => ({ ...(await orig<object>()), executarCronograma: async () => { await executou("gerar_os_pmoc"); return { criadas: ["os"], incluidos: 0 }; } }));
vi.mock("@/app/api/contratos/[id]/renovacao/route", () => ({ POST: async () => { await executou("renovar_contrato"); return NextResponse.json({}); } }));
vi.mock("@/app/api/ia/acoes/executar-lembrete", () => ({ executarLembrete: async () => { await executou("lembrete_cobranca"); return { ok: true, feito: { texto: "Feito." }, registro: "x" }; } }));
vi.mock("@/app/api/faturar-mes/route", () => ({ POST: async () => { await executou("faturar_mes"); return NextResponse.json({ faturas: [1], fora: [], total: 1 }); } }));

describe.skipIf(!URL_PG)("Frivo IA: confirmar de novo não grava de novo (PostgreSQL real)", () => {
  let prisma: any;
  const segredoAntes = process.env.AUTH_SECRET;
  const selo = (tipo: TipoAcao, volta?: unknown) => assinarProposta({ tipo, dados: { pmocIds: ["p1"], contratoId: "ct1", clienteId: "c1", competencia: "2026-12" }, empresaId: "e1", usuarioId: "u1", ...(volta ? { volta } : {}) })!;
  async function confirmar(token: string) {
    const { POST } = await import("@/app/api/ia/acoes/route");
    const r = await POST(new NextRequest("http://localhost/api/ia/acoes", { method: "POST", body: JSON.stringify({ token }), headers: { "content-type": "application/json" } }));
    return { status: r.status, json: await r.json() };
  }

  beforeAll(async () => {
    process.env.AUTH_SECRET = "segredo-de-teste";
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    prisma = (await import("@/lib/prisma")).prisma;
    await import("@/app/api/ia/acoes/route");
    await prisma.empresa.create({ data: { id: "e1", nome: "Polar (fictícia)", cnpj: "12.345.678/0001-90", email: "e1@x.exemplo" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.exemplo", senha: "x", role: "ADMIN" } });
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "frivoIa", ativo: true } });
  });
  beforeEach(async () => { feitas.lista = []; feitas.falhar = false; await prisma.iaUso.deleteMany(); await atrasarPrimeiraReserva(prisma, SCHEMA); });
  afterAll(async () => {
    if (segredoAntes === undefined) delete process.env.AUTH_SECRET; else process.env.AUTH_SECRET = segredoAntes;
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  it.each([...TIPOS_ACAO])("%s: três Confirmar ao mesmo tempo executam uma vez", async (tipo) => {
    const token = selo(tipo);
    const rs = await Promise.all([1, 2, 3].map(() => confirmar(token)));
    expect(feitas.lista).toEqual([tipo]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    for (const r of rs.filter((x) => x.status === 409)) expect(r.json.erro).toBe("Esta proposta já foi confirmada.");
    // Depois de feito, também não
    expect((await confirmar(token)).status).toBe(409);
    expect(feitas.lista).toEqual([tipo]);
    expect(await prisma.iaUso.count({ where: { sucesso: true } })).toBe(1);
  });

  it("o Desfazer também: três ao mesmo tempo, um executa", async () => {
    const token = selo("criar_os", { passos: [] });
    const rs = await Promise.all([1, 2, 3].map(() => confirmar(token)));
    expect(feitas.lista).toEqual(["desfazer criar_os"]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409, 409]);
  });

  it("a trava é de cada cartão: dois cartões ao mesmo tempo executam os dois", async () => {
    const rs = await Promise.all([confirmar(selo("criar_despesa")), confirmar(selo("criar_despesa"))]);
    expect(rs.map((r) => r.status)).toEqual([200, 200]);
    expect(feitas.lista).toHaveLength(2);
  });

  it("a tela recusou, nada foi gravado: o mesmo cartão confirma depois", async () => {
    const token = selo("criar_despesa");
    feitas.falhar = true;
    expect(await confirmar(token)).toEqual({ status: 400, json: { erro: "Recusado pela tela." } });
    feitas.falhar = false;
    expect((await confirmar(token)).status).toBe(200);
    expect((await confirmar(token)).status).toBe(409);
  });
});

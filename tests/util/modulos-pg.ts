/**
 * Ajuda dos testes da LOJA DE MÓDULOS com PostgreSQL real — o mesmo esqueleto que cada leva repetia à mão
 * (schema descartável, Prisma no schema certo, chamar a rota de verdade, ligar/desligar o módulo).
 *
 * O `vi.mock("@/lib/auth")` continua no arquivo de teste (o vitest só iça mock escrito lá); este arquivo
 * recebe o objeto da sessão e escreve nele. Uso:
 *
 *   const sessao = vi.hoisted(() => ({ atual: null as any }));
 *   vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
 *   const banco = bancoDeTeste("teste_mod_x");
 *   beforeAll(() => banco.subir(), 180_000);  afterAll(() => banco.descer());
 *   logarComo(sessao, { empresaId: "e1" });
 *   await desligar(banco.prisma, "e1", "pmoc");          // a linha, como a tela grava
 *   const r = await chamarRota("pmocs", "POST", corpo);  // a rota de verdade
 */
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";

const RAIZ = path.resolve(__dirname, "../..");
export const URL_PG = process.env.PG_TESTE_URL;

/** Um schema descartável por processo — os testes rodam em paralelo sem colisão. */
export function bancoDeTeste(prefixo: string) {
  const schema = `${prefixo}_${process.pid}`;
  const estado = { prisma: null as any };
  return {
    schema,
    get prisma(): any { return estado.prisma; },
    async subir() {
      const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${schema}&connection_limit=10`;
      execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
        cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
      });
      process.env.DATABASE_URL = url;
      process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
      (globalThis as any).prisma = undefined;
      ({ prisma: estado.prisma } = await import("@/lib/prisma"));
      // Trava: o Prisma tem de estar no schema descartável — nunca no banco do .env
      const [{ s }] = await estado.prisma.$queryRawUnsafe("select current_schema() as s");
      if (s !== schema) throw new Error(`Prisma fora do schema de teste (${s})`);
      return estado.prisma;
    },
    async descer() {
      await estado.prisma?.$disconnect();
      execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${schema} CASCADE;`], { stdio: "pipe" });
    },
  };
}

/** Escreve a sessão no objeto que o mock de `@/lib/auth` devolve. Padrão: administrador master da e1. */
export function logarComo(
  sessao: { atual: any },
  o: { id?: string; empresaId?: string; role?: string; permissoes?: Permissoes; tecnicoId?: string | null } = {},
) {
  const id = o.id ?? "uAdmin";
  sessao.atual = {
    user: {
      id, name: id, email: `${id}@ficticio.test`, empresaId: o.empresaId ?? "e1", role: o.role ?? "ADMIN",
      permissoes: o.permissoes ?? permissoesTotais(), tecnicoId: o.tecnicoId ?? null,
    },
  };
}

/** Chama a rota de API de verdade (`app/api/<rota>/route.ts`). */
export async function chamarRota(
  rota: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}, busca = "",
  cabecalhos: Record<string, string> = {},
) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${busca}`, {
    method: metodo, headers: { "Content-Type": "application/json", ...cabecalhos },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await (mod as any)[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

/**
 * Grava "desligado" direto na tabela, como a tela grava — e esquece o cache da empresa.
 * Direto de propósito: serve também para provar que um módulo SEM gate ignora a linha.
 */
export async function desligar(prisma: any, empresaId: string, ...modulos: string[]) {
  for (const modulo of modulos) {
    await prisma.empresaModulo.upsert({
      where: { empresaId_modulo: { empresaId, modulo } },
      create: { empresaId, modulo, ativo: false },
      update: { ativo: false },
    });
  }
  (await import("@/lib/modulos/servidor")).esquecerModulos(empresaId);
}

/** Liga (linha ativo = true): o que os módulos de padrão desligado (WhatsApp, Leads do site) precisam para aparecer. */
export async function ligar(prisma: any, empresaId: string, ...modulos: string[]) {
  for (const modulo of modulos) {
    await prisma.empresaModulo.upsert({
      where: { empresaId_modulo: { empresaId, modulo } },
      create: { empresaId, modulo, ativo: true },
      update: { ativo: true },
    });
  }
  (await import("@/lib/modulos/servidor")).esquecerModulos(empresaId);
}

/** Volta tudo a "ligado" (apaga as linhas: ausência = ligado) — para o afterEach. */
export async function religarTudo(prisma: any) {
  await prisma.empresaModulo.deleteMany({});
  (await import("@/lib/modulos/servidor")).esquecerModulos();
}

/** Quantas linhas de cada modelo existem — o "desligar não apaga" é comparar isto antes e depois. */
export async function contar(prisma: any, modelos: string[], where: Record<string, unknown> = {}) {
  const r: Record<string, number> = {};
  for (const m of modelos) r[m] = await prisma[m].count({ where });
  return r;
}

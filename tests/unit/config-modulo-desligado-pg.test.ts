/**
 * Caçada PC-4 — as configurações de um módulo desligado não gravam pela API (a tela já some com o módulo):
 * QR Codes, Veículos, Contratos, Equipamentos (tipo de equipamento) e Financeiro (boleto, cobranças, régua).
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/config-modulo-desligado-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_config_modulo_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

vi.setConfig({ testTimeout: 60_000 });

const ROTAS: Array<{ rota: string; metodo: "PUT" | "POST"; modulo: string }> = [
  { rota: "qr-code", metodo: "PUT", modulo: "qrcodes" },
  { rota: "veiculos", metodo: "PUT", modulo: "veiculos" },
  { rota: "contratos", metodo: "PUT", modulo: "contratos" },
  { rota: "tipo-equipamento", metodo: "PUT", modulo: "equipamentos" },
  { rota: "boleto", metodo: "PUT", modulo: "financeiro" },
  { rota: "cobrancas", metodo: "PUT", modulo: "financeiro" },
  { rota: "regua-cobranca", metodo: "PUT", modulo: "financeiro" },
  { rota: "regua-cobranca/clientes", metodo: "POST", modulo: "financeiro" },
];

describe.skipIf(!URL_PG)("Configurações de módulo desligado (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=4`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício", cnpj: "12345678000190", email: "e@x.test" } });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.test", senha: "x", role: "ADMIN" } });
    sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.test", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it.each(ROTAS)("$rota: módulo $modulo desligado = 403 com o módulo; ligado, a recusa por módulo some", async ({ rota, metodo, modulo }) => {
    const { esquecerModulos } = await import("@/lib/modulos/servidor");
    const mod = await import(/* @vite-ignore */ `@/app/api/configuracoes/${rota}/route`);
    const chamar = async () => {
      const r = await mod[metodo](new NextRequest(`http://localhost/api/configuracoes/${rota}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: "{}" }));
      return { status: r.status, json: await r.json().catch(() => ({})) };
    };
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo, ativo: false } });
    esquecerModulos("e1");
    expect(await chamar()).toMatchObject({ status: 403, json: { modulo } });
    await prisma.empresaModulo.deleteMany({ where: { empresaId: "e1", modulo } });
    esquecerModulos("e1");
    expect((await chamar()).json.modulo).toBeUndefined();
  });
});

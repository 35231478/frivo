/**
 * Alerta do certificado digital A1 (o da nota fiscal, em Dados fiscais): vencendo (30 dias) e vencido, no painel de
 * Pendências, fora do número do sino.
 *  - regra pura: os dois itens, o texto dos dias, o destino (Financeiro › Fiscal) e quem vê (Fiscal, fora do somente leitura);
 *  - PostgreSQL real: os dias saem de empresa_fiscal.certificado_valido_ate, por empresa; sem certificado enviado, nada.
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/alertas-certificado-digital-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { itemPendencia, painelDePendencias, type DadosPendencias } from "@/lib/alertas/pendencias";
import { escopoDoSino } from "@/lib/alertas/sino";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cert_digital_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const DIA = 86_400_000;
const AGORA = new Date("2026-12-22T12:00:00Z");

vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const dados = (dias: number | null) => ({ foraDoNumero: { certificadoDigitalDias: dias } }) as unknown as DadosPendencias;
const so = (modulo: string, acao: string) => {
  const p = permissoesTotais() as Record<string, Record<string, boolean>>;
  for (const m of Object.keys(p)) for (const a of Object.keys(p[m])) p[m][a] = m === modulo && a === acao;
  return p as unknown as Permissoes;
};

describe("Certificado digital — regra do painel", () => {
  it("vencendo nos 30 dias, vencido depois; fora disso e sem certificado, nada", () => {
    expect(itemPendencia("certificadoDigitalVencendo", dados(12))).toMatchObject({
      valor: 1, rotulo: "Certificado digital vencendo", detalhe: "em 12 dias", href: "/financeiro/fiscal", tom: "atencao",
    });
    expect(itemPendencia("certificadoDigitalVencendo", dados(0))).toMatchObject({ valor: 1, detalhe: "hoje" });
    expect(itemPendencia("certificadoDigitalVencendo", dados(30)).valor).toBe(1);
    expect(itemPendencia("certificadoDigitalVencendo", dados(31)).valor).toBe(0);
    expect(itemPendencia("certificadoDigitalVencido", dados(12)).valor).toBe(0);
    expect(itemPendencia("certificadoDigitalVencido", dados(-1))).toMatchObject({
      valor: 1, rotulo: "Certificado digital vencido", detalhe: "há 1 dia", href: "/financeiro/fiscal", tom: "atrasado",
    });
    expect(itemPendencia("certificadoDigitalVencendo", dados(-1)).valor).toBe(0);
    for (const id of ["certificadoDigitalVencido", "certificadoDigitalVencendo"] as const) {
      expect(itemPendencia(id, dados(null)).valor).toBe(0);
      expect(itemPendencia(id, {} as DadosPendencias).valor).toBe(0);
    }
  });

  it("quem vê: Financeiro › Fiscal; nem o técnico (escopo próprio) nem o somente leitura (Dados fiscais não abre para ele)", () => {
    const quem = (p: Permissoes, o: { restrito?: boolean; somenteLeitura?: boolean } = {}) =>
      escopoDoSino({ permissoes: p, role: "OPERADOR", restrito: !!o.restrito, somenteLeitura: o.somenteLeitura }).certificadoDigital;
    expect(quem(so("financeiro", "fiscal"))).toBe(true);
    expect(quem(so("financeiro", "contasReceber"))).toBe(false);
    expect(quem(so("configuracoes", "gerenciar"))).toBe(false);
    expect(quem(permissoesTotais(), { restrito: true })).toBe(false);
    expect(quem(permissoesTotais(), { somenteLeitura: true })).toBe(false);
    // o certificado do banco continua com a regra dele
    expect(escopoDoSino({ permissoes: permissoesTotais(), role: "OPERADOR", restrito: false, somenteLeitura: true }).certificadoBanco).toBe(true);

    const ids = (p: Permissoes, d: DadosPendencias) =>
      painelDePendencias(d, escopoDoSino({ permissoes: p, role: "OPERADOR", restrito: false })).flatMap((a) => a.itens.map((i) => i.id));
    expect(ids(so("financeiro", "fiscal"), dados(-5))).toEqual(["certificadoDigitalVencido"]);
    expect(ids(so("financeiro", "fiscal"), dados(5))).toEqual(["certificadoDigitalVencendo"]);
    expect(ids(so("financeiro", "visualizar"), dados(-5))).not.toContain("certificadoDigitalVencido");
  });
});

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Certificado digital — contagem do painel (PostgreSQL real)", () => {
  let prisma: any;
  let servidor: typeof import("@/lib/alertas/sino-server");
  const dias = async (empresaId: string, o: { painel?: boolean; permissoes?: Permissoes; somenteLeitura?: boolean } = {}) =>
    (await servidor.contarSino({
      empresaId, usuarioId: `u-${empresaId}`, filtroTecnico: {}, agora: AGORA, painel: o.painel ?? true,
      escopo: escopoDoSino({ permissoes: o.permissoes ?? permissoesTotais(), role: "OPERADOR", restrito: false, somenteLeitura: o.somenteLeitura }),
    })).foraDoNumero.certificadoDigitalDias;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    servidor = await import("@/lib/alertas/sino-server");
    for (const [id, cnpj] of [["e1", "12345678000190"], ["e2", "11222333000181"], ["e3", "22333444000155"]]) {
      await prisma.empresa.create({ data: { id, nome: `Empresa ${id}`, cnpj, email: `${id}@x.com` } });
      await prisma.usuario.create({ data: { id: `u-${id}`, empresaId: id, nome: "Ana", email: `ana-${id}@x.com`, senha: "x" } });
    }
    // e1: certificado vencendo em 12 dias; e2: vencido há 3 dias; e3: dados fiscais sem certificado enviado
    await prisma.empresaFiscal.create({ data: { empresaId: "e1", certificadoId: "cert-1", certificadoValidoAte: new Date(AGORA.getTime() + 12 * DIA + 3600_000) } });
    await prisma.empresaFiscal.create({ data: { empresaId: "e2", certificadoId: "cert-2", certificadoValidoAte: new Date(AGORA.getTime() - 3 * DIA + 3600_000) } });
    await prisma.empresaFiscal.create({ data: { empresaId: "e3", certificadoValidoAte: new Date(AGORA.getTime() + 5 * DIA) } });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("os dias de cada empresa (nunca os de outra); sem certificado enviado, nada", async () => {
    expect(await dias("e1")).toBe(12);
    expect(await dias("e2")).toBe(-3);
    expect(await dias("e3")).toBeNull();
  });

  it("só no painel, só para quem vê Fiscal e nunca em somente leitura (nem consulta)", async () => {
    expect(await dias("e2", { painel: false })).toBeNull();
    expect(await dias("e2", { permissoes: so("financeiro", "contasReceber") })).toBeNull();
    expect(await dias("e2", { somenteLeitura: true })).toBeNull();
  });

  it("módulo Fiscal desligado: não avisa", async () => {
    await prisma.empresaModulo.create({ data: { empresaId: "e2", modulo: "fiscal", ativo: false } });
    (await import("@/lib/modulos/servidor")).esquecerModulos("e2");
    expect(await dias("e2")).toBeNull();
  });
});

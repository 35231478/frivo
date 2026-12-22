/**
 * SEG-11 (varredura de segurança), num PostgreSQL real: o contato do portal sem "Ver valores" não vê dinheiro.
 *  - Documentos: o relatório de medição completa (MEDICAO_COMPLETA, com valores) só aparece para quem tem "Ver valores";
 *  - /relatorio/<token> (e a impressão): aberto por um contato do mesmo cliente sem "Ver valores", sai sem o valor;
 *    com "Ver valores", ou sem sessão do portal (o link enviado ao cliente), o valor continua.
 *
 *   PG_TESTE_URL="postgresql://..." npx vitest run tests/unit/seg-portal-valores-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_seg_valores_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ portal: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/lib/auth-portal", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth-portal")>()),
  getPortalSession: vi.fn(async () => sessao.portal),
}));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  useRouter: () => ({ replace: () => {}, push: () => {}, refresh: () => {} }),
  usePathname: () => "/portal",
  useSearchParams: () => new URLSearchParams(),
}));

vi.setConfig({ testTimeout: 60_000 });

const BASE = { verOS: true, abrirChamados: true, verDocumentos: true, verEquipamentos: true };
const contato = (verValores: boolean, clienteId = "c1") => {
  sessao.portal = { user: { id: "ct1", empresaId: "e1", clienteId, email: null, permissoes: { ...BASE, verValores } } };
};
const VALOR = "1.234,56";

describe.skipIf(!URL_PG)("SEG-11: o portal sem 'Ver valores' não vê valores (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x", role: "ADMIN" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Colégio", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e1", nome: "Outro cliente", cpfCnpj: "11222333000262" },
    ] });
    await prisma.ordemServico.create({ data: {
      id: "os1", numero: "OS-301", empresaId: "e1", clienteId: "c1", criadoPorId: "u1", descricao: "Serviço", prioridade: "NORMAL", status: "CONCLUIDA", dataConclusao: new Date(),
    } });
    await prisma.relatorioOs.createMany({ data: [
      { id: "rGeral", empresaId: "e1", ordemServicoId: "os1", numero: "REL-GERAL", tipo: "MANUTENCAO", mesReferencia: 11, anoReferencia: 2026, tokenPublico: "tok-geral", escopo: "GERAL" },
      { id: "rMed", empresaId: "e1", ordemServicoId: "os1", numero: "REL-MEDICAO", tipo: "MANUTENCAO", mesReferencia: 11, anoReferencia: 2026, tokenPublico: "tok-med", escopo: "MEDICAO_COMPLETA", valorFinanceiro: 1234.56 },
    ] });
  }, 180_000);

  afterAll(async () => {
    if (!prisma) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  const documentos = async () => {
    const { default: Pagina } = await import("@/app/(portal)/portal/(protegido)/documentos/page");
    return renderToStaticMarkup(await Pagina({ searchParams: Promise.resolve({}) } as any));
  };
  const relatorio = async (token: string, imprimir = false) => {
    const { default: Pagina } = imprimir
      ? await import("@/app/(publico)/relatorio/[token]/imprimir/page")
      : await import("@/app/(publico)/relatorio/[token]/page");
    return renderToStaticMarkup(await Pagina({ params: Promise.resolve({ token }) } as any));
  };

  it("Documentos: o relatório de medição completa só com 'Ver valores'", async () => {
    // Relatório único (d): as linhas mostram o número da OS (o REL-n fica só no banco); conta-se pelos links
    contato(false);
    const sem = await documentos();
    expect(sem).toContain("tok-geral");
    expect(sem).not.toContain("tok-med");
    expect(sem).toContain('data-relatorio-portal="OS-301"');

    contato(true);
    const com = await documentos();
    expect(com).toContain("tok-geral");
    expect(com).toContain("tok-med");
  });

  it("/relatorio/<token>: o contato do mesmo cliente sem 'Ver valores' não vê o valor (tela e impressão)", async () => {
    contato(false);
    for (const imprimir of [false, true]) {
      const h = await relatorio("tok-med", imprimir);
      expect(h).toContain("OS-301");
      expect(h).not.toContain(VALOR);
    }
  });

  it("/relatorio/<token>: com 'Ver valores', sem sessão (o link enviado) ou contato de outro cliente, o valor continua", async () => {
    contato(true);
    expect(await relatorio("tok-med")).toContain(VALOR);
    expect(await relatorio("tok-med", true)).toContain(VALOR);

    sessao.portal = null;
    expect(await relatorio("tok-med")).toContain(VALOR);

    // Contato de outro cliente: é só quem tem o link, como qualquer um (não é o portal deste cliente)
    contato(false, "c2");
    expect(await relatorio("tok-med")).toContain(VALOR);
  });
});

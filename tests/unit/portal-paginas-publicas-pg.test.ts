/**
 * PC2-19 num PostgreSQL real (schema descartável, dados fictícios): o orçamento, o relatório da OS e a fatura
 * abertos pelo portal (`?origem=portal`) mostram no topo o logo e o nome da empresa prestadora, não o do Frivo; o
 * relatório não oferece o idioma nem o envio por e-mail e WhatsApp, só o "Imprimir / PDF". Pelo link do escritório
 * (sem a origem), o topo também é o da empresa, e o envio só aparece para quem está logado nela.
 *
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/frivo_teste" npx vitest run tests/unit/portal-paginas-publicas-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { auth } from "@/lib/auth";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => new Map() }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  notFound: () => { throw new Error("NOT_FOUND"); },
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

vi.setConfig({ testTimeout: 60_000 });

const LOGO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const TK_ORC = "tok-orc-portal-logo-000000001";
const TK_REL = "tok-rel-portal-logo-000000001";
const TK_MED = "tok-med-portal-logo-000000001";
const params = (token: string) => Promise.resolve({ token });
const pelo = { origem: "portal" };
const FRIVO = />frivo</;

const banco = bancoDeTeste("teste_paginas_publicas_portal");

describe.skipIf(!URL_PG)("PC2-19: o orçamento e o relatório abertos pelo portal (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício Ltda", nomeFantasia: "Clima Fictício", cnpj: "12.345.678/0001-90", email: "e@exemplo.test", logo: LOGO } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana (fictícia)", email: "a@exemplo.test", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Colégio (fictício)", cpfCnpj: "11222333000181", portalAtivo: true, email: "colegio@exemplo.test" } });
    await prisma.orcamento.create({ data: {
      empresaId: "e1", codigo: "ORC-2026-0001", nome: "Troca do split", clienteId: "c1", criadoPorId: "u1", tokenPublico: TK_ORC,
      status: "ENVIADO", enviadoEm: new Date("2026-12-01T12:00:00Z"), validadeEm: new Date("2027-01-31T12:00:00Z"), totalServicos: 1000, totalGeral: 1000,
    } });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-1288", clienteId: "c1", criadoPorId: "u1", descricao: "Preventiva", status: "CONCLUIDA" } });
    await prisma.relatorioOs.create({ data: { id: "r1", empresaId: "e1", ordemServicoId: "os1", numero: "REL-1", mesReferencia: 12, anoReferencia: 2026, tokenPublico: TK_REL, escopo: "GERAL" } });
    await prisma.medicao.create({ data: { id: "m1", empresaId: "e1", clienteId: "c1", numero: "MED-9001", tokenPublico: TK_MED, mes: 12, ano: 2026, status: "AGUARDANDO_APROVACAO", valorTotal: 100, valorLiquido: 100 } });
  }, 180_000);
  afterAll(() => banco.descer());

  const topo = (html: string) => html.slice(0, html.indexOf("</header>"));

  it("orçamento pelo portal: o logo e o nome da empresa no topo, sem o do Frivo; o Imprimir / PDF fica", async () => {
    const { default: P } = await import("@/app/(publico)/orcamento/[token]/page");
    const t = topo(renderToStaticMarkup(await P({ params: params(TK_ORC), searchParams: Promise.resolve(pelo) })));
    expect(t).toContain("data-topo-empresa");
    expect(t).toContain(`src="${LOGO}"`);
    expect(t).toMatch(/data-topo-empresa-nome[^>]*>Clima Fictício</);
    expect(t).not.toMatch(FRIVO);
    expect(t).toContain(`href="/orcamento/${TK_ORC}/imprimir"`);
  });

  it("orçamento pelo link do cliente: também o topo da empresa, nunca o do Frivo", async () => {
    const { default: P } = await import("@/app/(publico)/orcamento/[token]/page");
    const t = topo(renderToStaticMarkup(await P({ params: params(TK_ORC) })));
    expect(t).not.toMatch(FRIVO);
    expect(t).toContain("data-topo-empresa");
  });

  it("relatório pelo portal: o topo da empresa e só o Imprimir / PDF (sem idioma, sem e-mail e WhatsApp)", async () => {
    const { default: P } = await import("@/app/(publico)/relatorio/os/[token]/page");
    const t = topo(renderToStaticMarkup(await P({ params: params(TK_REL), searchParams: Promise.resolve(pelo) })));
    expect(t).toContain(`src="${LOGO}"`);
    expect(t).not.toMatch(FRIVO);
    expect(t).not.toContain("data-seletor-idioma");
    expect(t).not.toContain("Enviar por E-mail");
    expect(t).not.toContain("WhatsApp");
    expect(t).not.toContain("Prezados");
    expect(t).toMatch(new RegExp(`href="/relatorio/os/${TK_REL}/imprimir"[^>]*data-relatorio-imprimir-portal`));
    expect(t).toContain("Imprimir / PDF");
  });

  it("relatório pelo link: o idioma continua; o envio (com o contato do cliente) só aparece para o escritório logado", async () => {
    const { default: P } = await import("@/app/(publico)/relatorio/os/[token]/page");
    const visitante = topo(renderToStaticMarkup(await P({ params: params(TK_REL) })));
    expect(visitante).toContain("data-seletor-idioma");
    expect(visitante).toContain("Imprimir / PDF");
    expect(visitante).not.toMatch(/Enviar por E-mail|WhatsApp|mailto:/);
    vi.mocked(auth).mockResolvedValue({ user: { empresaId: "outra" } } as never);
    expect(topo(renderToStaticMarkup(await P({ params: params(TK_REL) })))).not.toContain("mailto:");
    vi.mocked(auth).mockResolvedValue({ user: { empresaId: "e1" } } as never);
    const t = topo(renderToStaticMarkup(await P({ params: params(TK_REL) })));
    vi.mocked(auth).mockResolvedValue(null as never);
    expect(t).not.toMatch(FRIVO);
    expect(t).toContain("data-seletor-idioma");
    expect(t).toContain("Enviar por E-mail");
    expect(t).toContain("data-topo-empresa");
    expect(t).not.toContain("data-relatorio-imprimir-portal");
  });

  it("fatura: o topo da empresa pelo portal e pelo link", async () => {
    const { default: P } = await import("@/app/(publico)/medicao/[token]/page");
    const portal = topo(renderToStaticMarkup(await P({ params: params(TK_MED), searchParams: Promise.resolve(pelo) })));
    expect(portal).toContain(`src="${LOGO}"`);
    expect(portal).not.toMatch(FRIVO);
    const link = topo(renderToStaticMarkup(await P({ params: params(TK_MED), searchParams: Promise.resolve({}) })));
    expect(link).toContain(`src="${LOGO}"`);
    expect(link).not.toMatch(FRIVO);
    expect(link).not.toMatch(/Enviar por E-mail|WhatsApp|mailto:/);
  });

  it("sem logo cadastrado: só o nome da empresa, e nunca o do Frivo", async () => {
    await prisma.empresa.update({ where: { id: "e1" }, data: { logo: null } });
    const { default: P } = await import("@/app/(publico)/relatorio/os/[token]/page");
    const t = topo(renderToStaticMarkup(await P({ params: params(TK_REL), searchParams: Promise.resolve(pelo) })));
    expect(t).not.toContain("data-topo-empresa-logo");
    expect(t).toMatch(/data-topo-empresa-nome[^>]*>Clima Fictício</);
    expect(t).not.toMatch(FRIVO);
  });
});

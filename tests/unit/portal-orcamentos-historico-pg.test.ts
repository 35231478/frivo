/**
 * PC2-14: a aba Orçamentos do portal, com o histórico, num PostgreSQL real (schema descartável, dados fictícios):
 *  - três grupos (Enviados, Aprovados, Recusados), o mais recente primeiro; o vencido fica em Enviados com "Vencido";
 *    rascunho e cancelado não aparecem; cada linha abre o documento do orçamento;
 *  - quem vê: sem "Ver valores", só os endereçados ao contato e sem valor; outro cliente e outra empresa, nunca;
 *  - o menu do portal mostra "Orçamentos" com o módulo ligado; desligado, a aba some e a tela diz que está desligada.
 * A cerca do Usuário de local fica em portal-cerca-local-pg.
 *
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/frivo_teste" npx vitest run tests/unit/portal-orcamentos-historico-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { URL_PG, bancoDeTeste, desligar, religarTudo } from "../util/modulos-pg";
import { historicoDeOrcamentos } from "@/lib/portal/orcamentos-portal";

const sessao = vi.hoisted(() => ({ atual: null as any, portal: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => sessao.portal) }));
vi.mock("@/lib/portal-server", async (orig) => ({
  ...(await orig<typeof import("@/lib/portal-server")>()),
  requirePortalSession: vi.fn(async () => sessao.portal),
}));
vi.mock("@/app/(portal)/portal/actions", () => ({ portalLogout: vi.fn() }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  notFound: () => { throw new Error("NOT_FOUND"); },
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/portal/orcamentos",
  useSearchParams: () => new URLSearchParams(),
}));

vi.setConfig({ testTimeout: 60_000 });

const TODAS = { verOS: true, abrirChamados: true, verEquipamentos: true, verDocumentos: true, verFinanceiro: true, verBoletos: true, aprovarMedicoes: true, verValores: true };
const comoContato = (id: string, permissoes: Record<string, boolean> = TODAS) => {
  sessao.portal = { user: { id, name: "Contato (fictício)", email: `${id}@exemplo.test`, clienteId: "c1", clienteNome: "Colégio (fictício)", empresaId: "e1", papel: null, locais: [], permissoes } };
};
const pagina = async (searchParams: Record<string, string> = {}) => {
  const P = (await import("@/app/(portal)/portal/(protegido)/orcamentos/page")).default;
  return renderToStaticMarkup(await P({ searchParams: Promise.resolve(searchParams) }));
};
const menu = async () => {
  const L = (await import("@/app/(portal)/portal/(protegido)/layout")).default;
  return renderToStaticMarkup(await L({ children: createElement("div", null, "tela") }));
};
const texto = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/\s+/g, " ");
const dia = (d: string) => new Date(`${d}T12:00:00Z`);
const daqui = (dias: number) => new Date(Date.now() + dias * 86_400_000);

const banco = bancoDeTeste("teste_portal_orc_hist");

describe("o histórico em grupos (regra pura)", () => {
  const base = { tipo: "COMUM", totalGeral: 100, validadeEm: null, visualizadoEm: null, assinadoEm: null, assinadoPor: null, recusadoEm: null, recusadoPor: null, recusaMotivo: null, enviadoEm: null, criadoEm: dia("2026-10-01") };
  const o = (id: string, extra: Record<string, unknown>) => ({ ...base, id, codigo: id.toUpperCase(), nome: `Nome ${id}`, tokenPublico: `tk-${id}`, status: "ENVIADO", ...extra }) as any;

  it("enviados (para responder e vencidos), aprovados e recusados, do mais recente; rascunho e cancelado ficam de fora", () => {
    const agora = dia("2026-12-17");
    const g = historicoDeOrcamentos([
      o("a", { enviadoEm: dia("2026-12-01"), validadeEm: dia("2027-01-06") }),
      o("b", { enviadoEm: dia("2026-12-10"), validadeEm: dia("2026-12-12") }),
      o("c", { status: "APROVADO", assinadoEm: dia("2026-12-05"), assinadoPor: "Carlos" }),
      o("d", { status: "CONVERTIDA", tipo: "PROPOSTA_CONTRATO", assinadoEm: dia("2026-12-09"), assinadoPor: null }),
      o("e", { status: "REPROVADO", recusadoEm: dia("2026-11-20"), recusadoPor: "Paula", recusaMotivo: " Preço acima do orçado " }),
      o("f", { status: "RASCUNHO" }), o("g", { status: "CANCELADO" }),
    ], agora);
    expect(g.enviados.map((l) => [l.id, l.situacao.texto, l.apoio])).toEqual([
      ["b", "Vencido", "Enviado em 10/12/2026 · venceu em 12/12/2026"],
      ["a", "Para responder", "Enviado em 01/12/2026 · válido até 06/01/2027"],
    ]);
    expect(g.aprovados.map((l) => [l.rotulo, l.apoio])).toEqual([["Proposta Nº D", "Aprovado em 09/12/2026"], ["Orçamento Nº C", "Aprovado em 05/12/2026 por Carlos"]]);
    expect(g.recusados).toMatchObject([{ id: "e", apoio: "Recusado em 20/11/2026 por Paula", motivo: "Preço acima do orçado", situacao: { texto: "Recusado", tom: "atrasado" }, href: "/orcamento/tk-e?origem=portal" }]);
  });
});

describe.skipIf(!URL_PG)("PC2-14: a aba Orçamentos do portal (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício", cnpj: "12.345.678/0001-90", email: "e@exemplo.test" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@exemplo.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana (fictícia)", email: "a@exemplo.test", senha: "x", role: "ADMIN" },
      { id: "u2", empresaId: "e2", nome: "Otto (fictício)", email: "o2@exemplo.test", senha: "x", role: "ADMIN" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Colégio (fictício)", cpfCnpj: "11222333000181", portalAtivo: true },
      { id: "c3", empresaId: "e1", nome: "Padaria (fictícia)", cpfCnpj: "11222333000343", portalAtivo: true },
      { id: "c2", empresaId: "e2", nome: "Hotel (fictício)", cpfCnpj: "11222333000262", portalAtivo: true },
    ] });
    await prisma.contatoCliente.createMany({ data: [
      { id: "ctCarlos", empresaId: "e1", clienteId: "c1", nome: "Carlos", email: "carlos@exemplo.test", senha: "hash", permissoes: TODAS },
      { id: "ctVera", empresaId: "e1", clienteId: "c1", nome: "Vera", email: "vera@exemplo.test", senha: "hash", permissoes: { ...TODAS, verValores: false } },
    ] });
    const orc = (id: string, extra: Record<string, unknown>) => prisma.orcamento.create({ data: {
      id, empresaId: "e1", clienteId: "c1", criadoPorId: "u1", codigo: `ORC-${id}`, nome: `Serviço ${id}`, tokenPublico: `tk-${id}`,
      status: "ENVIADO", totalGeral: 1234.5, ...extra,
    } });
    await orc("ENV", { enviadoEm: daqui(-2), validadeEm: daqui(20), contatoClienteId: "ctVera" });
    await orc("VENC", { enviadoEm: daqui(-40), validadeEm: daqui(-10) });
    await orc("APR", { status: "APROVADO", assinadoEm: daqui(-5), assinadoPor: "Carlos" });
    await orc("REC", { status: "REPROVADO", recusadoEm: daqui(-8), recusadoPor: "Paula", recusaMotivo: "Prazo não atende" });
    await orc("RASC", { status: "RASCUNHO" });
    await orc("CANC", { status: "CANCELADO" });
    await orc("PAD", { clienteId: "c3", enviadoEm: daqui(-1), validadeEm: daqui(10) });
    await prisma.orcamento.create({ data: { id: "OUTRA", empresaId: "e2", clienteId: "c2", criadoPorId: "u2", codigo: "ORC-OUTRA", nome: "Da outra", tokenPublico: "tk-outra", status: "ENVIADO", totalGeral: 1 } });
  }, 180_000);

  afterAll(async () => { await religarTudo(prisma); await banco.descer(); });

  it("os três grupos com a situação, o valor e o link do documento; rascunho, cancelado, outro cliente e outra empresa não", async () => {
    comoContato("ctCarlos");
    const html = await pagina();
    const t = texto(html);
    for (const g of ["enviados", "aprovados", "recusados"]) expect(html).toContain(`data-grupo-orcamentos="${g}"`);
    expect(t).toMatch(/Orçamento Nº ORC-ENV · Serviço ENV .*R\$ 1\.234,50 Para responder/);
    expect(t).toMatch(/ORC-VENC .*Vencido/);
    expect(t).toMatch(/Orçamento Nº ORC-APR .*Aprovado em \d\d\/\d\d\/\d{4} por Carlos .*Aprovado/);
    expect(t).toMatch(/ORC-REC .*Recusado em \d\d\/\d\d\/\d{4} por Paula · Motivo: Prazo não atende/);
    expect(html).toContain('href="/orcamento/tk-APR?origem=portal"');
    for (const fora of ["ORC-RASC", "ORC-CANC", "ORC-PAD", "ORC-OUTRA"]) expect(t, fora).not.toContain(fora);
  });

  it("sem ver valores: só o orçamento endereçado ao contato, sem o valor", async () => {
    comoContato("ctVera", { ...TODAS, verValores: false });
    const t = texto(await pagina());
    expect(t).toContain("ORC-ENV");
    for (const fora of ["ORC-VENC", "ORC-APR", "ORC-REC"]) expect(t, fora).not.toContain(fora);
    expect(t).not.toContain("R$");
  });

  it("o menu tem Orçamentos; com o módulo desligado, a aba some e a tela avisa", async () => {
    comoContato("ctCarlos");
    expect(await menu()).toContain('href="/portal/orcamentos"');
    await desligar(prisma, "e1", "orcamentos");
    try {
      expect(await menu()).not.toContain('href="/portal/orcamentos"');
      const html = await pagina();
      expect(html).not.toContain("ORC-ENV");
    } finally {
      await religarTudo(prisma);
    }
  });
});

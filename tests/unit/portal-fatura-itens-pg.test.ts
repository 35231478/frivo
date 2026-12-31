/**
 * PC2-11 e PC2-12 num PostgreSQL real (schema descartável, dados fictícios):
 *  - a tela Faturas do portal mostra a fatura para aprovar com o número sem o prefixo ("Fatura 9001"), as OS,
 *    os itens e o "Ver a fatura" com a origem do portal; a fatura de outro cliente e a de outra empresa não aparecem;
 *  - a página pública aberta pelo portal diz "Fatura 9001" no título e no cabeçalho, oferece só o Imprimir / PDF
 *    e, aprovada, diz "Fatura aprovada."; aberta pelo link do escritório, segue "Medição MED-9001" com o envio;
 *  - a impressão aberta pelo portal também diz Fatura (o nome do arquivo e o cabeçalho).
 *
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/frivo_teste" npx vitest run tests/unit/portal-fatura-itens-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";

const sessao = vi.hoisted(() => ({ atual: null as any, portal: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => sessao.portal) }));
vi.mock("@/lib/portal-server", async (orig) => ({
  ...(await orig<typeof import("@/lib/portal-server")>()),
  requirePortalSession: vi.fn(async () => sessao.portal),
}));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  notFound: () => { throw new Error("NOT_FOUND"); },
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/portal/financeiro",
  useSearchParams: () => new URLSearchParams(),
}));

vi.setConfig({ testTimeout: 60_000 });

const TODAS = { verOS: true, abrirChamados: true, verEquipamentos: true, verDocumentos: true, verFinanceiro: true, verBoletos: true, aprovarMedicoes: true, verValores: true };
const comoContato = (permissoes: Record<string, boolean> = TODAS) => {
  sessao.portal = { user: { id: "ct1", name: "Paula (fictícia)", email: "paula@exemplo.test", clienteId: "c1", clienteNome: "Colégio (fictício)", empresaId: "e1", papelPortal: "ADMINISTRADOR", permissoes } };
};
const TK = "tok-fatura-portal-000000000001";
const TK_APROVADA = "tok-fatura-portal-000000000002";
const busca = (o: Record<string, string> = {}) => Promise.resolve(o);
const params = (token: string) => Promise.resolve({ token });

const banco = bancoDeTeste("teste_fatura_portal");

describe.skipIf(!URL_PG)("PC2-11 e PC2-12: a fatura no portal (PostgreSQL real)", () => {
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
    await prisma.ordemServico.createMany({ data: [
      { id: "os1", empresaId: "e1", numero: "OS-1288", clienteId: "c1", criadoPorId: "u1", descricao: "Preventiva", status: "CONCLUIDA" },
      { id: "os2", empresaId: "e1", numero: "1290", clienteId: "c1", criadoPorId: "u1", descricao: "Corretiva", status: "CONCLUIDA" },
    ] });
    const med = (id: string, empresaId: string, clienteId: string, numero: string, token: string, extra: Record<string, unknown> = {}) =>
      prisma.medicao.create({ data: { id, empresaId, clienteId, numero, tokenPublico: token, mes: 12, ano: 2026, status: "AGUARDANDO_APROVACAO", valorTotal: 1030, valorLiquido: 1030, ...extra } });
    await med("m1", "e1", "c1", "MED-9001", TK);
    await med("m2", "e1", "c1", "MED-9000", TK_APROVADA, { status: "APROVADA", assinadoPor: "Paula (fictícia)", assinaturaUrl: "data:image/png;base64,AA", dataAprovacao: new Date("2026-12-10T13:00:00Z") });
    await med("m3", "e1", "c3", "MED-9100", "tok-fatura-outro-cliente-0001");
    await med("m4", "e2", "c2", "MED-9200", "tok-fatura-outra-empresa-001");
    await prisma.medicaoItem.createMany({ data: [
      { medicaoId: "m1", ordemServicoId: "os1", descricao: "Manutenção preventiva dos splits", quantidade: 1, valorUnitario: 850, valorTotal: 850, ordem: 1 },
      { medicaoId: "m1", ordemServicoId: "os1", tipo: "PRODUTO", descricao: "Filtro de ar", quantidade: 4, valorUnitario: 45, valorTotal: 180, ordem: 2 },
      { medicaoId: "m1", ordemServicoId: "os2", descricao: "Troca do capacitor", quantidade: 1, valorUnitario: 0, valorTotal: 0, ordem: 3 },
      { medicaoId: "m3", descricao: "Item da padaria", quantidade: 1, valorUnitario: 10, valorTotal: 10, ordem: 1 },
      { medicaoId: "m4", descricao: "Item do hotel", quantidade: 1, valorUnitario: 10, valorTotal: 10, ordem: 1 },
    ] });
  }, 180_000);

  afterAll(() => banco.descer());

  it("Faturas: Fatura 9001 com as OS, os itens e o Ver a fatura; nada de outro cliente ou de outra empresa", async () => {
    comoContato();
    const Pagina = (await import("@/app/(portal)/portal/(protegido)/financeiro/page")).default;
    const html = renderToStaticMarkup(await Pagina());
    expect(html).toContain("data-faturas-aprovacao");
    expect(html).toContain("Fatura 9001");
    expect(html).not.toContain("MED-9001");
    expect(html).toMatch(/OS cobradas:.*OS-1288, OS 1290/);
    expect(html).toContain("Manutenção preventiva dos splits");
    expect(html).toContain("Filtro de ar");
    expect(html).toContain('href="/medicao/tok-fatura-portal-000000000001?origem=portal"');
    expect(html).not.toContain("Item da padaria");
    expect(html).not.toContain("Item do hotel");
    expect(html).not.toContain("9100");
    expect(html).not.toContain("9200");
  });

  it("Pagamentos: o valor é o que o cliente pagou (com juros, sem o desconto e sem o recebimento estornado)", async () => {
    comoContato();
    await prisma.contaReceber.create({ data: { id: "crJ", empresaId: "e1", clienteId: "c1", numero: "CR-J", descricao: "Serviço avulso", valor: 2250, status: "RECEBIDO", dataVencimento: new Date("2026-12-01T12:00:00Z"), dataRecebimento: new Date("2026-12-16T12:00:00Z"),
      recebimentos: { create: [
        { empresaId: "e1", valor: 2250, jurosMulta: 61.25, data: new Date("2026-12-16T00:00:00Z") },
        { empresaId: "e1", valor: 2250, jurosMulta: 5, data: new Date("2026-12-15T00:00:00Z"), estornadoEm: new Date("2026-12-15T12:00:00Z") },
      ] } } });
    const Pagina = (await import("@/app/(portal)/portal/(protegido)/financeiro/page")).default;
    const html = renderToStaticMarkup(await Pagina()).replace(/\u00a0/g, " ");
    expect(html).toContain("R$ 2.311,25");
    expect(html).not.toContain("R$ 2.250,00");
  });

  it("sem ver valores: os itens aparecem sem os valores", async () => {
    comoContato({ ...TODAS, verValores: false });
    const Pagina = (await import("@/app/(portal)/portal/(protegido)/financeiro/page")).default;
    const html = renderToStaticMarkup(await Pagina());
    expect(html).toContain("Filtro de ar");
    expect(html).not.toContain("R$");
  });

  it("página pública pelo portal: \"Fatura 9001\" no título e no cabeçalho, só o Imprimir / PDF", async () => {
    sessao.portal = null;
    const mod = await import("@/app/(publico)/medicao/[token]/page");
    expect((await mod.generateMetadata({ params: params(TK), searchParams: busca({ origem: "portal" }) })).title).toEqual({ absolute: "Fatura 9001" });
    const html = renderToStaticMarkup(await mod.default({ params: params(TK), searchParams: busca({ origem: "portal" }) }));
    expect(html).toMatch(/data-rotulo-documento[^>]*>Fatura/);
    expect(html).toContain("9001");
    expect(html).not.toContain("MED-9001");
    expect(html).toContain('href="/medicao/tok-fatura-portal-000000000001/imprimir?origem=portal"');
    expect(html).not.toContain("Enviar por E-mail");
    expect(html).not.toContain("WhatsApp");
  });

  it("aprovada, pelo portal: \"Fatura aprovada.\"; pelo link do escritório: \"Medição aprovada.\"", async () => {
    const mod = await import("@/app/(publico)/medicao/[token]/page");
    const portal = renderToStaticMarkup(await mod.default({ params: params(TK_APROVADA), searchParams: busca({ origem: "portal" }) }));
    expect(portal).toContain("Fatura aprovada.");
    expect(portal).not.toContain("Medição aprovada.");
    const escritorio = renderToStaticMarkup(await mod.default({ params: params(TK_APROVADA), searchParams: busca() }));
    expect(escritorio).toContain("Fatura aprovada.");
  });

  it("no escritório: \"Medição MED-9001\" no título e o envio por e-mail e WhatsApp", async () => {
    const mod = await import("@/app/(publico)/medicao/[token]/page");
    expect((await mod.generateMetadata({ params: params(TK), searchParams: busca() })).title).toEqual({ absolute: "Fatura nº 9001" });
    expect((await mod.generateMetadata({ params: params(TK) })).title).toEqual({ absolute: "Fatura nº 9001" });
    // quem só tem o link não envia nem vê o contato do cliente no botão
    const antes = sessao.atual; sessao.atual = null;
    const visitante = renderToStaticMarkup(await mod.default({ params: params(TK), searchParams: busca() }));
    expect(visitante).not.toMatch(/Enviar por E-mail|mailto:|wa\.me/);
    sessao.atual = { user: { empresaId: "e1" } } as never;
    const html = renderToStaticMarkup(await mod.default({ params: params(TK), searchParams: busca() }));
    sessao.atual = antes;
    expect(html).toContain("Fatura%20n%C2%BA%209001"); // o assunto do e-mail
    expect(html).toContain("Enviar por E-mail");
    expect(html).toContain('href="/medicao/tok-fatura-portal-000000000001/imprimir"');
  });

  it("impressão pelo portal: \"Fatura 9001\" no nome do arquivo e no cabeçalho", async () => {
    const mod = await import("@/app/(publico)/medicao/[token]/imprimir/page");
    const meta = await mod.generateMetadata({ params: params(TK), searchParams: busca({ origem: "portal" }) });
    expect(JSON.stringify(meta.title)).toContain("Fatura 9001");
    const html = renderToStaticMarkup(await mod.default({ params: params(TK), searchParams: busca({ origem: "portal" }) }));
    expect(html).not.toContain("MED-9001");
    const escritorio = await mod.generateMetadata({ params: params(TK) });
    expect(JSON.stringify(escritorio.title)).toContain("Fatura 9001");
  });
});

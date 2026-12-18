/**
 * SEG-12, parte 1 (docs/varredura/seguranca-18-12.md): o link público de um documento CANCELADO mostra só "Documento
 * cancelado". Antes, o orçamento, a medição, o relatório da OS, o pedido de compra e o aceite cancelados abriam o
 * documento inteiro (nome e CNPJ do cliente, endereço, itens e valores), com um aviso de cancelado em cima.
 *
 * PostgreSQL real, as páginas e as rotas de verdade:
 *  - página e impressão de cada tipo: só o "cancelado", sem nome nem CNPJ do cliente;
 *  - título da aba (o nome do arquivo ao salvar em PDF) sem o nome do cliente;
 *  - fotos pelo link, PDF da atividade e aprovação do relatório recusados;
 *  - o mesmo documento NÃO cancelado continua abrindo como sempre.
 *
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/seg-link-cancelado-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => null) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => new Map() }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  notFound: () => { throw new Error("NOT_FOUND"); },
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));
vi.setConfig({ testTimeout: 60_000 });

const CLIENTE = "Colégio Sigiloso Fictício";
const CNPJ = "11.222.333/0001-81";
const T_ATIV = "A".repeat(43);
const T_ATIV_OK = "B".repeat(43);
const params = (token: string) => Promise.resolve({ token });
const banco = bancoDeTeste("teste_seg_link_cancelado");

/** A página renderizada: o "cancelado" e nada do cliente */
function soCancelado(html: string) {
  expect(html).toContain("data-documento-cancelado");
  expect(html).toContain("Documento cancelado");
  expect(html).not.toContain(CLIENTE);
  expect(html).not.toContain(CNPJ);
}
const render = async (p: Promise<unknown>) => renderToStaticMarkup((await p) as any);
const titulo = (m: any) => JSON.stringify(m?.title ?? "");

describe.skipIf(!URL_PG)("SEG-12: link público de documento cancelado mostra só \"cancelado\" (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício Ltda", cnpj: "12.345.678/0001-90", email: "e@exemplo.test" } });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana (fictícia)", email: "a@exemplo.test", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: CLIENTE, cpfCnpj: CNPJ, email: "colegio@exemplo.test" } });
    const orc = (id: string, token: string, status: string) => ({
      id, empresaId: "e1", codigo: `ORC-${id}`, nome: "Troca do split", clienteId: "c1", criadoPorId: "u1", tokenPublico: token, status,
      enviadoEm: new Date(), validadeEm: new Date(Date.now() + 30 * 86400000), totalServicos: 1000, totalGeral: 1000,
    });
    await prisma.orcamento.createMany({ data: [orc("o1", "tok-orc-cancelado", "CANCELADO"), orc("o2", "tok-orc-vivo", "ENVIADO")] });
    await prisma.medicao.createMany({ data: [
      { id: "m1", empresaId: "e1", clienteId: "c1", numero: "MED-1", tokenPublico: "tok-med-cancelada", status: "CANCELADA", valorTotal: 100, valorLiquido: 100 },
      { id: "m2", empresaId: "e1", clienteId: "c1", numero: "MED-2", tokenPublico: "tok-med-viva", status: "AGUARDANDO_APROVACAO", valorTotal: 100, valorLiquido: 100 },
    ] });
    await prisma.ordemServico.createMany({ data: [
      { id: "osC", empresaId: "e1", numero: "OS-1", clienteId: "c1", criadoPorId: "u1", descricao: "Preventiva", status: "CANCELADA" },
      { id: "osV", empresaId: "e1", numero: "OS-2", clienteId: "c1", criadoPorId: "u1", descricao: "Preventiva", status: "CONCLUIDA" },
    ] });
    await prisma.relatorioOs.createMany({ data: [
      { id: "rC", empresaId: "e1", ordemServicoId: "osC", numero: "REL-1", mesReferencia: 12, anoReferencia: 2026, tokenPublico: "tok-rel-cancelado", escopo: "GERAL" },
      { id: "rV", empresaId: "e1", ordemServicoId: "osV", numero: "REL-2", mesReferencia: 12, anoReferencia: 2026, tokenPublico: "tok-rel-vivo", escopo: "GERAL" },
    ] });
    await prisma.osAceite.createMany({ data: [
      { empresaId: "e1", ordemServicoId: "osC", token: "tok-aceite-cancelado" },
      { empresaId: "e1", ordemServicoId: "osV", token: "tok-aceite-vivo" },
    ] });
    await prisma.atividadeOs.createMany({ data: [
      { id: "aC", empresaId: "e1", ordemServicoId: "osC", titulo: "Preventiva", tokenRelatorio: T_ATIV },
      { id: "aV", empresaId: "e1", ordemServicoId: "osV", titulo: "Preventiva", tokenRelatorio: T_ATIV_OK, status: "CONCLUIDA" },
    ] });
    await prisma.pedidoCompraInterno.createMany({ data: [
      { id: "pc1", empresaId: "e1", numero: "PC-1", solicitanteId: "u1", tokenPublico: "tok-pc-cancelado", status: "CANCELADO", observacao: `Entrega no ${CLIENTE}` },
      { id: "pc2", empresaId: "e1", numero: "PC-2", solicitanteId: "u1", tokenPublico: "tok-pc-vivo", status: "COTANDO", observacao: `Entrega no ${CLIENTE}` },
    ] });
  }, 180_000);
  afterAll(() => banco.descer());

  describe("orçamento", () => {
    it("página, impressão e título: só o cancelado", async () => {
      const P = (await import("@/app/(publico)/orcamento/[token]/page")).default;
      soCancelado(await render(P({ params: params("tok-orc-cancelado"), searchParams: Promise.resolve({}) })));
      const I = await import("@/app/(publico)/orcamento/[token]/imprimir/page");
      soCancelado(await render(I.default({ params: params("tok-orc-cancelado") })));
      expect(titulo(await I.generateMetadata({ params: params("tok-orc-cancelado") }))).not.toContain(CLIENTE);
    });
    it("o não cancelado abre como sempre", async () => {
      const P = (await import("@/app/(publico)/orcamento/[token]/page")).default;
      const html = await render(P({ params: params("tok-orc-vivo"), searchParams: Promise.resolve({}) }));
      expect(html).not.toContain("data-documento-cancelado");
      expect(html).toContain(CLIENTE);
    });
  });

  describe("medição", () => {
    it("página, impressão e títulos: só o cancelado", async () => {
      const P = await import("@/app/(publico)/medicao/[token]/page");
      soCancelado(await render(P.default({ params: params("tok-med-cancelada"), searchParams: Promise.resolve({}) })));
      const I = await import("@/app/(publico)/medicao/[token]/imprimir/page");
      soCancelado(await render(I.default({ params: params("tok-med-cancelada"), searchParams: Promise.resolve({}) })));
      expect(titulo(await I.generateMetadata({ params: params("tok-med-cancelada"), searchParams: Promise.resolve({}) }))).not.toContain(CLIENTE);
    });
    it("a não cancelada abre como sempre", async () => {
      const P = await import("@/app/(publico)/medicao/[token]/page");
      const html = await render(P.default({ params: params("tok-med-viva"), searchParams: Promise.resolve({}) }));
      expect(html).not.toContain("data-documento-cancelado");
      expect(html).toContain(CLIENTE);
    });
  });

  describe("relatório da OS (OS cancelada)", () => {
    it("as duas versões do link e as impressões: só o cancelado; título sem o cliente", async () => {
      soCancelado(await render((await import("@/app/(publico)/relatorio/os/[token]/page")).default({ params: params("tok-rel-cancelado"), searchParams: Promise.resolve({}) })));
      soCancelado(await render((await import("@/app/(publico)/relatorio/os/[token]/imprimir/page")).default({ params: params("tok-rel-cancelado"), searchParams: Promise.resolve({}) })));
      soCancelado(await render((await import("@/app/(publico)/relatorio/[token]/page")).default({ params: params("tok-rel-cancelado") })));
      soCancelado(await render((await import("@/app/(publico)/relatorio/[token]/imprimir/page")).default({ params: params("tok-rel-cancelado") })));
      const { metadataImpressaoRelatorio } = await import("@/lib/impressao/titulo-arquivo-server");
      expect(titulo(await metadataImpressaoRelatorio("tok-rel-cancelado"))).not.toContain(CLIENTE);
    });
    it("o relatório da atividade (o /r/<código> leva até ele): só o cancelado; o PDF não sai", async () => {
      soCancelado(await render((await import("@/app/(publico)/relatorio/atividade/[id]/page")).default({ params: Promise.resolve({ id: "aC" }), searchParams: Promise.resolve({ t: T_ATIV }) })));
      const pdf = (await import("@/app/(publico)/relatorio/atividade/[id]/pdf/route")).GET;
      const r = await pdf(new NextRequest(`http://localhost/relatorio/atividade/aC/pdf?t=${T_ATIV}&etapa=estado`), { params: Promise.resolve({ id: "aC" }) });
      expect(r.status).toBe(410);
    });
    it("as fotos pelo link não saem (relatório, aceite e atividade)", async () => {
      const f = await import("@/lib/relatorio-os/foto-servir");
      expect(await f.escopoDoRelatorio("tok-rel-cancelado")).toBeNull();
      expect(await f.escopoDoAceite("tok-aceite-cancelado")).toBeNull();
      expect(await f.escopoDaAtividade("aC", T_ATIV)).toBeNull();
      // a OS não cancelada continua
      expect(await f.escopoDoRelatorio("tok-rel-vivo")).not.toBeNull();
      expect(await f.escopoDoAceite("tok-aceite-vivo")).not.toBeNull();
      expect(await f.escopoDaAtividade("aV", T_ATIV_OK)).not.toBeNull();
    });
    it("a aprovação pelo link é recusada (410) e o relatório não muda", async () => {
      const { POST } = await import("@/app/api/publico/relatorios/[token]/aprovar/route");
      const req = new NextRequest("http://localhost/api/x", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome: "Rui Fictício", cpf: "529.982.247-25", assinaturaUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==" }) });
      const r = await POST(req, { params: params("tok-rel-cancelado") });
      expect(r.status).toBe(410);
      expect((await prisma.relatorioOs.findUnique({ where: { id: "rC" } })).status).toBe("RASCUNHO");
    });
    it("o da OS não cancelada abre como sempre", async () => {
      const html = await render((await import("@/app/(publico)/relatorio/os/[token]/page")).default({ params: params("tok-rel-vivo"), searchParams: Promise.resolve({}) }));
      expect(html).not.toContain("data-documento-cancelado");
      expect(html).toContain("OS-2");
    });
  });

  describe("aceite (OS cancelada)", () => {
    it("só o cancelado (antes: o resumo e o relatório inteiro)", async () => {
      soCancelado(await render((await import("@/app/(publico)/relatorio/aceite/[token]/page")).default({ params: params("tok-aceite-cancelado") })));
    });
    it("o da OS não cancelada abre como sempre", async () => {
      const html = await render((await import("@/app/(publico)/relatorio/aceite/[token]/page")).default({ params: params("tok-aceite-vivo") }));
      expect(html).not.toContain("data-documento-cancelado");
      expect(html).toContain("data-pagina-aceite");
    });
  });

  describe("pedido de compra", () => {
    it("o fornecedor vê só o cancelado", async () => {
      const P = (await import("@/app/(publico)/pedido-compra/[token]/page")).default;
      soCancelado(await render(P({ params: params("tok-pc-cancelado"), searchParams: Promise.resolve({}) })));
    });
    it("o não cancelado abre como sempre", async () => {
      const P = (await import("@/app/(publico)/pedido-compra/[token]/page")).default;
      const html = await render(P({ params: params("tok-pc-vivo"), searchParams: Promise.resolve({}) }));
      expect(html).not.toContain("data-documento-cancelado");
      expect(html).toContain("PC-2");
    });
  });
});

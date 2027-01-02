/**
 * Decisão de 01/01/2027: o link de um documento em rascunho mostra só o aviso a quem não é da empresa. Quem está logado
 * nela continua vendo a prévia, e o documento enviado abre como sempre.
 *
 * PostgreSQL real, as páginas, as impressões, os PDFs da obra e as rotas do orçamento de verdade.
 *
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/seg-rascunho-pelo-link-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { URL_PG, bancoDeTeste, logarComo } from "../util/modulos-pg";
import { textoEmRevisao } from "@/lib/publico/textos-do-link";

const sessao = vi.hoisted(() => ({ atual: null as any, portal: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => sessao.portal) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "exemplo.test" }), cookies: async () => new Map() }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  notFound: () => { throw new Error("NOT_FOUND"); }, redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams(),
}));
vi.setConfig({ testTimeout: 60_000 });

const CLIENTE = "Colégio Sigiloso Fictício", CNPJ = "11.222.333/0001-81", TITULO = "Assunto Reservado Fictício", EMPRESA = "Clima Fictício Ltda";
const HOJE = new Date(), VELHO = new Date(Date.now() - 200 * 86_400_000);
const tok = (t: string) => t.padEnd(32, "0");
const p = (token: string) => ({ params: Promise.resolve({ token }), searchParams: Promise.resolve({}) });
const html = async (pagina: Promise<unknown>) => renderToStaticMarkup((await pagina) as any);
const banco = bancoDeTeste("teste_seg_rascunho");

/** [nome, módulo, o documento: <x>R em rascunho e <x>E enviado, o título do aviso] */
const PAGINAS: [string, () => Promise<any>, string, string][] = [
  ["orçamento", () => import("@/app/(publico)/orcamento/[token]/page"), "orc", "Orçamento em revisão"],
  ["impressão do orçamento", () => import("@/app/(publico)/orcamento/[token]/imprimir/page"), "orc", "Orçamento em revisão"],
  ["fatura", () => import("@/app/(publico)/medicao/[token]/page"), "fat", "Fatura em revisão"],
  ["impressão da fatura", () => import("@/app/(publico)/medicao/[token]/imprimir/page"), "fat", "Fatura em revisão"],
  ["medição da obra", () => import("@/app/(publico)/obra/medicao/[token]/page"), "ome", "Medição em revisão"],
  ["aditivo da obra", () => import("@/app/(publico)/obra/aditivo/[token]/page"), "oad", "Aditivo em revisão"],
];
const PDFS: [string, () => Promise<any>, string, string][] = [
  ["medição da obra", () => import("@/app/(publico)/obra/medicao/[token]/pdf/route"), "ome", "Medição em revisão"],
  ["aditivo da obra", () => import("@/app/(publico)/obra/aditivo/[token]/pdf/route"), "oad", "Aditivo em revisão"],
];
function nadaDoDocumento(h: string) {
  for (const x of [CLIENTE, CNPJ, TITULO, "Peça reservada", "4.321,00", "/imprimir", "/pdf"]) expect(h).not.toContain(x);
}
const baixar = async (rota: () => Promise<any>, token: string, accept = "*/*", etapa = "") =>
  (await rota()).GET(new NextRequest(`http://localhost/x/pdf${etapa}`, { headers: { accept } }), { params: Promise.resolve({ token }) }) as Promise<Response>;

describe.skipIf(!URL_PG)("o rascunho pelo link (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: EMPRESA, cnpj: "12.345.678/0001-90", email: "e@exemplo.test" }, { id: "e2", nome: "Outra Fictícia Ltda", cnpj: "98.765.432/0001-10", email: "o@exemplo.test" },
    ] });
    await prisma.usuario.create({ data: { id: "uAdmin", empresaId: "e1", nome: "Ana (fictícia)", email: "a@exemplo.test", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: CLIENTE, cpfCnpj: CNPJ } });
    const orc = (id: string, d: object) => ({ id, empresaId: "e1", codigo: `2027-${id}`, nome: TITULO, clienteId: "c1", criadoPorId: "uAdmin", tokenPublico: tok(id), totalGeral: 4321, ...d });
    await prisma.orcamento.createMany({ data: [
      orc("orcR", { status: "RASCUNHO" }), orc("orcV", { status: "RASCUNHO", criadoEm: VELHO, enviadoEm: VELHO }), orc("orcA", { status: "RASCUNHO" }), orc("orcE", { status: "ENVIADO", enviadoEm: HOJE }),
    ] });
    for (const orcamentoId of ["orcR", "orcE"]) {
      await prisma.orcamentoAnexo.create({ data: { id: `an-${orcamentoId}`, empresaId: "e1", orcamentoId, nome: "a.pdf", tipo: "ARQUIVO", mime: "application/pdf", tamanho: 4, conteudo: "data:application/pdf;base64,JVBERg==" } });
    }
    await prisma.orcamentoEvento.create({ data: { empresaId: "e1", orcamentoId: "orcA", tipo: "AJUSTE_PEDIDO", detalhe: "Trocar a marca do equipamento" } });
    const fat = (id: string, d: object) => ({ id, empresaId: "e1", clienteId: "c1", numero: id, avulsa: true, tokenPublico: tok(id), valorTotal: 4321, valorLiquido: 4321, ...d });
    await prisma.medicao.createMany({ data: [fat("fatR", { status: "RASCUNHO" }), fat("fatE", { status: "AGUARDANDO_APROVACAO", dataEnvio: HOJE })] });
    await prisma.projeto.create({ data: { id: "pr1", empresaId: "e1", numero: "OBRA-1", titulo: TITULO, clienteId: "c1" } });
    const med = (x: string, numero: number, d: object) => ({ empresaId: "e1", projetoId: "pr1", numero, base: "ITENS", periodoInicio: HOJE, periodoFim: HOJE, tokenPublico: tok(x), ...d });
    await prisma.projetoMedicao.createMany({ data: [med("omeR", 1, { situacao: "RASCUNHO" }), med("omeE", 2, { situacao: "ENVIADA", enviadaEm: HOJE })] });
    const adi = (x: string, numero: number, d: object) => ({ empresaId: "e1", projetoId: "pr1", numero, data: HOJE, motivo: "Peça reservada", tipos: "ESCOPO", tokenPublico: tok(x), ...d });
    await prisma.projetoAditivo.createMany({ data: [adi("oadR", 1, { situacao: "RASCUNHO" }), adi("oadE", 2, { situacao: "ENVIADO", enviadoEm: HOJE })] });
  }, 180_000);
  afterAll(() => banco.descer());
  beforeEach(() => { sessao.atual = null; sessao.portal = null; });

  describe.each(PAGINAS)("%s", (_nome, pagina, doc, titulo) => {
    it("em rascunho, quem não é da empresa vê só o aviso: sem login, de outra empresa ou no portal do cliente", async () => {
      const abrir = async () => html((await pagina()).default(p(tok(`${doc}R`))));
      const conferir = (h: string) => { expect(h).toContain("data-documento-em-revisao"); expect(h).toContain(titulo); expect(h).toContain(EMPRESA); nadaDoDocumento(h); };
      conferir(await abrir());
      logarComo(sessao, { empresaId: "e2" });
      conferir(await abrir());
      sessao.atual = null; sessao.portal = { user: { id: "ct1", name: "Rui", clienteId: "c1", empresaId: "e1" } };
      conferir(await abrir());
    });
    it("o título da aba e a prévia do link também não trazem nada do documento", async () => {
      const m = await (await pagina()).generateMetadata(p(tok(`${doc}R`)));
      expect(JSON.stringify(m.title)).toContain(titulo);
      nadaDoDocumento(JSON.stringify(m));
      for (const x of [`2027-${doc}R`, `${doc}R`, "OBRA-1"]) expect(JSON.stringify(m)).not.toContain(x);
    });
    it("logado na empresa, a prévia continua; enviado, o documento abre para todos", async () => {
      const enviado = await html((await pagina()).default(p(tok(`${doc}E`))));
      expect(enviado).not.toContain("data-documento-em-revisao");
      expect(enviado).toContain(CLIENTE);
      logarComo(sessao);
      const previa = await html((await pagina()).default(p(tok(`${doc}R`))));
      expect(previa).not.toContain("data-documento-em-revisao");
      expect(previa).toContain(CLIENTE);
      expect(JSON.stringify((await (await pagina()).generateMetadata(p(tok(`${doc}R`)))).title)).not.toContain(titulo);
    });
  });

  it("rascunho com o envio vencido: em revisão, não vencido", async () => {
    const h = await html((await PAGINAS[0][1]()).default(p(tok("orcV"))));
    expect(h).toContain("data-documento-em-revisao");
    expect(h).not.toContain("data-link-vencido");
  });

  it("o ajuste que o cliente pediu continua à vista, sem o documento e sem o Imprimir", async () => {
    const h = await html((await PAGINAS[0][1]()).default(p(tok("orcA"))));
    expect(h).toContain("data-aviso-ajuste");
    expect(h).toContain("Trocar a marca do equipamento");
    expect(h).not.toContain("data-documento-orcamento");
    nadaDoDocumento(h);
    expect(await html((await PAGINAS[1][1]()).default(p(tok("orcA"))))).toContain("data-documento-em-revisao");
    logarComo(sessao);
    const previa = await html((await PAGINAS[0][1]()).default(p(tok("orcA"))));
    expect(previa).toContain("data-aviso-ajuste");
    expect(previa).toContain("data-documento-orcamento");
    expect(previa).toContain("/imprimir");
  });

  it("a prévia da fatura em rascunho não oferece o envio: o da ficha é que a marca como enviada", async () => {
    logarComo(sessao);
    const abrir = async (x: string) => html((await PAGINAS[2][1]()).default(p(tok(x))));
    expect(await abrir("fatR")).not.toMatch(/Enviar por E-mail|WhatsApp/);
    expect(await abrir("fatE")).toMatch(/Enviar por E-mail/);
  });

  it.each(PDFS)("o PDF da %s: 409 em rascunho; sai para a empresa e depois de enviado", async (_nome, rota, doc, titulo) => {
    const r = await baixar(rota, tok(`${doc}R`), "*/*", "?etapa=estado");
    expect(r.status).toBe(409);
    expect((await r.json()).erro).toContain("em revisão");
    const navegador = await baixar(rota, tok(`${doc}R`), "text/html");
    expect(navegador.status).toBe(409);
    const t = await navegador.text();
    expect(t).toContain(titulo);
    nadaDoDocumento(t);
    expect((await baixar(rota, tok(`${doc}E`))).status).toBe(200);
    logarComo(sessao);
    expect((await baixar(rota, tok(`${doc}R`))).status).toBe(200);
  });

  it("os dados e o anexo do orçamento em rascunho não saem pela rota do link", async () => {
    const { GET: dados } = await import("@/app/api/publico/orcamentos/[token]/route");
    const { GET: anexo } = await import("@/app/api/publico/orcamentos/[token]/anexos/[anexoId]/route");
    const ler = (x: string) => dados(new NextRequest("http://localhost/api/x"), { params: Promise.resolve({ token: tok(x) }) });
    const abrir = (x: string) => anexo(new NextRequest("http://localhost/api/x"), { params: Promise.resolve({ token: tok(x), anexoId: `an-${x}` }) });
    const r = await ler("orcR");
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ erro: "Orçamento em revisão" });
    expect((await abrir("orcR")).status).toBe(404);
    expect((await ler("orcE")).status).toBe(200);
    expect((await abrir("orcE")).status).toBe(200);
    logarComo(sessao);
    expect((await ler("orcR")).status).toBe(200);
    expect((await abrir("orcR")).status).toBe(200);
  });

  it("o texto de cada documento concorda com o nome", () => {
    expect(textoEmRevisao("Clima Fictício", "fatura").texto).toBe("Esta fatura está em revisão. Para saber quando fica pronta, fale com Clima Fictício.");
    expect(textoEmRevisao().texto).toBe("Este orçamento está em revisão. Para saber quando fica pronto, fale com a empresa.");
  });
});

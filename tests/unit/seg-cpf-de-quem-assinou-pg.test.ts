/**
 * Decisão de 01/01/2027: no link público e no PDF do cliente, o CPF de quem assinou sai mascarado. O CPF inteiro fica no
 * registro e nos documentos abertos dentro do sistema. O documento do próprio cliente continua inteiro.
 *
 * PostgreSQL real: as páginas, as impressões e os PDFs de verdade, e o que sai no escritório.
 *
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/seg-cpf-de-quem-assinou-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { URL_PG, bancoDeTeste, logarComo } from "../util/modulos-pg";
import { textoDoPdf } from "./pmoc-pdf-util";
import { comCpfMascarado, mascararCpfNoTexto, textoCpfDeQuemAssinou } from "@/lib/publico/cpf-de-quem-assinou";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => null) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "exemplo.test" }), cookies: async () => new Map() }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  notFound: () => { throw new Error("NOT_FOUND"); }, redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams(),
}));
vi.setConfig({ testTimeout: 60_000 });

const CPF = "52998224725", INTEIRO = /529\.?982\.?247-?25/, MASCARADO = "***.982.247-**", CNPJ = "11.222.333/0001-81";
const ASSINATURA = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const HOJE = new Date();
const tok = (t: string) => t.padEnd(32, "0");
const p = (token: string) => ({ params: Promise.resolve({ token }), searchParams: Promise.resolve({}) });
const html = async (pagina: Promise<unknown>) => renderToStaticMarkup((await pagina) as any);
const banco = bancoDeTeste("teste_seg_cpf_assinou");

const PAGINAS: [string, () => Promise<any>, string][] = [
  ["orçamento", () => import("@/app/(publico)/orcamento/[token]/page"), "orc"],
  ["impressão do orçamento", () => import("@/app/(publico)/orcamento/[token]/imprimir/page"), "orc"],
  ["proposta de contrato", () => import("@/app/(publico)/orcamento/[token]/page"), "pro"],
  ["impressão da proposta de contrato", () => import("@/app/(publico)/orcamento/[token]/imprimir/page"), "pro"],
  ["fatura", () => import("@/app/(publico)/medicao/[token]/page"), "fat"],
  ["impressão da fatura", () => import("@/app/(publico)/medicao/[token]/imprimir/page"), "fat"],
  ["relatório", () => import("@/app/(publico)/relatorio/[token]/page"), "rel"],
  ["impressão do relatório", () => import("@/app/(publico)/relatorio/[token]/imprimir/page"), "rel"],
];
const PDFS: [string, () => Promise<any>, string, () => Promise<any>, object][] = [
  ["medição da obra", () => import("@/app/(publico)/obra/medicao/[token]/pdf/route"), "ome", () => import("@/app/api/projetos/[id]/medicoes/[medicaoId]/boletim/route"), { id: "pr1", medicaoId: "om1" }],
  ["aditivo da obra", () => import("@/app/(publico)/obra/aditivo/[token]/pdf/route"), "oad", () => import("@/app/api/projetos/[id]/aditivos/[aditivoId]/pdf/route"), { id: "pr1", aditivoId: "oa1" }],
  ["termo de entrega", () => import("@/app/(publico)/obra/termo/[token]/pdf/route"), "ote", () => import("@/app/api/projetos/[id]/entrega/termo/pdf/route"), { id: "pr1" }],
];
async function pdf(rota: () => Promise<any>, params: object) {
  const r = await (await rota()).GET(new NextRequest("http://localhost/x/pdf"), { params: Promise.resolve(params) });
  expect(r.status).toBe(200);
  return textoDoPdf(new Uint8Array(await r.arrayBuffer()));
}

describe("a máscara", () => {
  it("só o CPF some do texto: o cargo e o CNPJ ficam", () => {
    for (const cpf of ["529.982.247-25", CPF, "529 982 247 25"]) expect(mascararCpfNoTexto(`CPF ${cpf}, síndica`)).toBe(`CPF ${MASCARADO}, síndica`);
    expect(mascararCpfNoTexto("Engenheiro da obra")).toBe("Engenheiro da obra");
    for (const cnpj of [CNPJ, "11222333000181"]) expect(mascararCpfNoTexto(cnpj)).toBe(cnpj);
    expect(mascararCpfNoTexto(null)).toBeNull();
  });
  it("o documento mostra o inteiro com pontuação e o mascarado como veio", () => {
    expect(textoCpfDeQuemAssinou(CPF)).toBe("529.982.247-25");
    expect(textoCpfDeQuemAssinou(comCpfMascarado({ assinadoCpf: CPF }).assinadoCpf!)).toBe(MASCARADO);
    expect(comCpfMascarado({ assinadoCpf: null }).assinadoCpf).toBeNull();
  });
});

describe.skipIf(!URL_PG)("o CPF de quem assinou no link e no PDF do cliente (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício Ltda", cnpj: "12.345.678/0001-90", email: "e@exemplo.test" } });
    await prisma.usuario.create({ data: { id: "uAdmin", empresaId: "e1", nome: "Ana (fictícia)", email: "a@exemplo.test", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Colégio Fictício", cpfCnpj: CNPJ } });
    const assinou = { assinadoPor: "Rui Fictício", assinadoCpf: CPF, assinaturaUrl: ASSINATURA };
    const orc = (id: string, tipo: string) => ({
      id, empresaId: "e1", codigo: `2027-${id}`, nome: "Instalação", tipo, clienteId: "c1", criadoPorId: "uAdmin", tokenPublico: tok(id), status: "APROVADO", enviadoEm: HOJE, totalGeral: 10, assinadoEm: HOJE, ...assinou,
    });
    await prisma.orcamento.createMany({ data: [orc("orc", "COMUM"), orc("pro", "PROPOSTA_CONTRATO")] });
    await prisma.medicao.create({ data: {
      id: "fat", empresaId: "e1", clienteId: "c1", numero: "9001", avulsa: true, tokenPublico: tok("fat"), status: "APROVADA", valorTotal: 10, valorLiquido: 10, dataEnvio: HOJE, dataAprovacao: HOJE, ...assinou,
    } });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-1", clienteId: "c1", criadoPorId: "uAdmin", descricao: "x", status: "CONCLUIDA", dataConclusao: HOJE } });
    await prisma.relatorioOs.create({ data: {
      id: "rel", empresaId: "e1", ordemServicoId: "os1", numero: "REL-1", mesReferencia: 1, anoReferencia: 2027, tokenPublico: tok("rel"), escopo: "MEDICAO_COMPLETA", status: "APROVADO", assinadoEm: HOJE, ...assinou,
    } });
    await prisma.projeto.create({ data: { id: "pr1", empresaId: "e1", numero: "OBRA-1", titulo: "Obra", clienteId: "c1" } });
    const aprovou = { aprovacaoOrigem: "LINK", aprovadoPorNome: "Rui Fictício", aprovadoPorDocumento: "CPF 529.982.247-25" };
    await prisma.projetoMedicao.create({ data: {
      id: "om1", empresaId: "e1", projetoId: "pr1", numero: 1, situacao: "APROVADA", base: "ITENS", periodoInicio: HOJE, periodoFim: HOJE, tokenPublico: tok("ome"), enviadaEm: HOJE, aprovadaEm: HOJE, ...aprovou,
    } });
    await prisma.projetoAditivo.create({ data: { id: "oa1", empresaId: "e1", projetoId: "pr1", numero: 1, data: HOJE, motivo: "x", tipos: "ESCOPO", situacao: "APROVADO", tokenPublico: tok("oad"), enviadoEm: HOJE, aprovadoEm: HOJE, ...aprovou } });
    await prisma.projetoTermoEntrega.create({ data: { empresaId: "e1", projetoId: "pr1", token: tok("ote"), situacao: "ASSINADO", assinadoEm: HOJE, nome: "Rui Fictício", documento: "529.982.247-25" } });
  }, 180_000);
  afterAll(() => banco.descer());
  beforeEach(() => { sessao.atual = null; });

  it.each(PAGINAS)("%s: mascarado no link, com o documento do cliente inteiro", async (_nome, pagina, doc) => {
    const h = await html((await pagina()).default(p(tok(doc))));
    expect(h).toContain("Rui Fictício");
    expect(h).toContain(MASCARADO);
    expect(h).not.toMatch(INTEIRO);
    expect(h).toContain(CNPJ);
  });
  it("quem está logado na empresa também vê o mascarado no link: é o mesmo PDF que vai ao cliente", async () => {
    logarComo(sessao);
    for (const [nome, pagina, doc] of PAGINAS) expect(await html((await pagina()).default(p(tok(doc)))), nome).not.toMatch(INTEIRO);
  });
  it.each(PDFS)("%s: mascarado no PDF do link, inteiro no PDF do escritório", async (_nome, rotaPublica, doc, rotaInterna, params) => {
    const publico = await pdf(rotaPublica, { token: tok(doc) });
    expect(publico).toContain("Rui Fictício");
    expect(publico).toContain(MASCARADO);
    expect(publico).not.toMatch(INTEIRO);
    logarComo(sessao);
    expect(await pdf(rotaInterna, params)).toMatch(INTEIRO);
  });
  it("dentro do sistema o orçamento sai com o CPF inteiro, e o registro não muda", async () => {
    logarComo(sessao);
    const { default: Lote } = await import("@/app/(dashboard)/orcamentos/imprimir/page");
    const h = await html(Lote({ searchParams: Promise.resolve({ ids: "orc,pro" }) } as any));
    expect(h.match(new RegExp(INTEIRO, "g"))).toHaveLength(2);
    expect((await prisma.orcamento.findUnique({ where: { id: "orc" } })).assinadoCpf).toBe(CPF);
    expect((await prisma.medicao.findUnique({ where: { id: "fat" } })).assinadoCpf).toBe(CPF);
    expect((await prisma.relatorioOs.findUnique({ where: { id: "rel" } })).assinadoCpf).toBe(CPF);
    expect((await prisma.projetoTermoEntrega.findUnique({ where: { projetoId: "pr1" } })).documento).toBe("529.982.247-25");
  });
});

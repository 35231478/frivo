/**
 * Repetição em massa nos links públicos dos documentos. Os links da admissão, da documentação e do contador já paravam
 * depois de muitos links recusados; os do orçamento, da fatura, do relatório, da obra, da cotação, do pedido de compra, do
 * PMOC e do QR aceitavam tentativas sem fim. Agora é um limite só, por IP, somado em todas as portas, e só o link que NÃO
 * existe conta. O PDF do boleto e a resposta da cotação têm um limite por link.
 *
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/seg-limite-links-publicos-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";
import { LIMITES } from "@/lib/acesso/limite";

const quem = vi.hoisted(() => ({ ip: "203.0.113.1" }));
const banco_ = vi.hoisted(() => ({ pedidos: 0 }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => null) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "exemplo.test", "x-forwarded-for": quem.ip }), cookies: async () => new Map() }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<object>()), notFound: () => { throw Object.assign(new Error("404"), { digest: "NEXT_HTTP_ERROR_FALLBACK;404" }); } }));
vi.mock("@/lib/bancos", async (orig) => ({ ...(await orig<object>()),
  adaptadorDoBoleto: () => ({ pdf: async () => { banco_.pedidos++; return `data:application/pdf;base64,${btoa("%PDF-1.4")}`; } }) }));
vi.setConfig({ testTimeout: 60_000 });

const MAX = LIMITES.LINK_PUBLICO.max.ip!;
const banco = bancoDeTeste("teste_seg_limite_links");
const NADA = "nao-existe-000000000000000000000000000000", UUID = "00000000-0000-4000-8000-000000000000";
const BOM = "orcBom".padEnd(32, "0"), VENCIDO = "orcVelho".padEnd(32, "0"), COT = "11111111-0000-4000-8000-000000000001";
const P = (x: object) => Promise.resolve(x);

type Rota = [string, string, () => Promise<any>, object];
const ROTAS: Rota[] = [
  ["orçamento, dados", "GET", () => import("@/app/api/publico/orcamentos/[token]/route"), { token: NADA }],
  ["orçamento, aprovar", "POST", () => import("@/app/api/publico/orcamentos/[token]/aprovar/route"), { token: NADA }],
  ["orçamento, recusar", "POST", () => import("@/app/api/publico/orcamentos/[token]/recusar/route"), { token: NADA }],
  ["orçamento, ajuste", "POST", () => import("@/app/api/publico/orcamentos/[token]/ajuste/route"), { token: NADA }],
  ["fatura, aprovar", "POST", () => import("@/app/api/publico/medicoes/[token]/aprovar/route"), { token: NADA }],
  ["relatório, aprovar", "POST", () => import("@/app/api/publico/relatorios/[token]/aprovar/route"), { token: NADA }],
  ["relatório, PDF", "GET", () => import("@/app/(publico)/relatorio/os/[token]/pdf/route"), { token: NADA }],
  ["atividade, PDF", "GET", () => import("@/app/(publico)/relatorio/atividade/[id]/pdf/route"), { id: "x" }],
  ["PMOC, PDF", "GET", () => import("@/app/(publico)/relatorio/pmoc/[token]/route"), { token: NADA }],
  ["obra, PDF do relatório", "GET", () => import("@/app/(publico)/obra/relatorio/[token]/pdf/route"), { token: NADA }],
  ["obra, PDF da medição", "GET", () => import("@/app/(publico)/obra/medicao/[token]/pdf/route"), { token: NADA }],
  ["obra, PDF do aditivo", "GET", () => import("@/app/(publico)/obra/aditivo/[token]/pdf/route"), { token: NADA }],
  ["obra, PDF do termo", "GET", () => import("@/app/(publico)/obra/termo/[token]/pdf/route"), { token: NADA }],
  ["obra, aprovar medição", "POST", () => import("@/app/api/publico/obras/medicoes/[token]/aprovar/route"), { token: NADA }],
  ["obra, aprovar aditivo", "POST", () => import("@/app/api/publico/obras/aditivos/[token]/aprovar/route"), { token: NADA }],
  ["obra, assinar termo", "POST", () => import("@/app/api/publico/obras/termos/[token]/assinar/route"), { token: NADA }],
  ["cotação, responder", "POST", () => import("@/app/api/publico/cotacoes/[token]/route"), { token: "x" }],
  ["PMOC, assinar", "POST", () => import("@/app/api/publico/pmoc-assinatura/[token]/route"), { token: NADA }],
  ["aceite da OS", "POST", () => import("@/app/api/publico/aceites/[token]/confirmar/route"), { token: NADA }],
  ["boleto, PDF", "GET", () => import("@/app/api/publico/boleto/[token]/route"), { token: "x.y" }],
];
const PAGINAS: [string, () => Promise<any>, object][] = [
  ["orçamento", () => import("@/app/(publico)/orcamento/[token]/page"), { token: NADA }],
  ["orçamento, impressão", () => import("@/app/(publico)/orcamento/[token]/imprimir/page"), { token: NADA }],
  ["fatura", () => import("@/app/(publico)/medicao/[token]/page"), { token: NADA }],
  ["fatura, impressão", () => import("@/app/(publico)/medicao/[token]/imprimir/page"), { token: NADA }],
  ["relatório", () => import("@/app/(publico)/relatorio/[token]/page"), { token: NADA }],
  ["relatório da OS", () => import("@/app/(publico)/relatorio/os/[token]/page"), { token: NADA }],
  ["relatório da OS, impressão", () => import("@/app/(publico)/relatorio/os/[token]/imprimir/page"), { token: NADA }],
  ["relatório da atividade", () => import("@/app/(publico)/relatorio/atividade/[id]/page"), { id: "x" }],
  ["link curto", () => import("@/app/(publico)/r/[codigo]/page"), { codigo: "AAAAAAAAAAAA" }],
  ["aceite", () => import("@/app/(publico)/relatorio/aceite/[token]/page"), { token: NADA }],
  ["planos para assinar", () => import("@/app/(publico)/relatorio/pmoc-assinatura/[token]/page"), { token: NADA }],
  ["ranking", () => import("@/app/(publico)/relatorio/desempenho/[token]/page"), { token: NADA }],
  ["obra, relatório", () => import("@/app/(publico)/obra/relatorio/[token]/page"), { token: NADA }],
  ["obra, medição", () => import("@/app/(publico)/obra/medicao/[token]/page"), { token: NADA }],
  ["obra, aditivo", () => import("@/app/(publico)/obra/aditivo/[token]/page"), { token: NADA }],
  ["obra, termo", () => import("@/app/(publico)/obra/termo/[token]/page"), { token: NADA }],
  ["pedido de compra", () => import("@/app/(publico)/pedido-compra/[token]/page"), { token: UUID }],
  ["cotação", () => import("@/app/(publico)/cotacao/[token]/page"), { token: UUID }],
  ["QR do equipamento", () => import("@/app/(publico)/qr/[token]/page"), { token: UUID }],
];
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const CORPO = { nome: "Maria Souza", cpf: "529.982.247-25", assinaturaUrl: PNG, motivo: "Ficou acima do previsto", comentario: "Trocar o modelo do aparelho", documento: "529.982.247-25", versao: "x" };
async function pedir([nome, metodo, importar, params]: Rota, corpo: object = nome.startsWith("aceite") ? { nome: "Maria Souza" } : CORPO, accept?: string) {
  const req = new NextRequest("http://localhost/x?t=abc", { method: metodo, headers: { "Content-Type": "application/json", "x-forwarded-for": quem.ip, ...(accept && { accept }) }, ...(metodo === "POST" && { body: JSON.stringify(corpo) }) });
  return (await importar())[metodo](req, { params: P(params) }) as Promise<Response>;
}
const abrir = async (importar: () => Promise<any>, params: object) => (await importar()).default({ params: P(params), searchParams: P({ t: "abc" }) });

describe.skipIf(!URL_PG)("limite de tentativas nos links públicos (PostgreSQL real)", () => {
  let prisma: any;
  const contagem = () => prisma.tentativaAcesso.count({ where: { tipo: "LINK_PUBLICO" } });
  const esgotar = async () => {
    const { registrarTentativa } = await import("@/lib/acesso/limite");
    for (let i = 0; i < MAX; i++) await registrarTentativa("LINK_PUBLICO", { ip: quem.ip });
  };

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício Ltda", cnpj: "12.345.678/0001-90", email: "e@exemplo.test" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana (fictícia)", email: "a@exemplo.test", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11.222.333/0001-81" } });
    const velho = new Date(Date.now() - 200 * 86_400_000);
    for (const [id, tokenPublico, em] of [["oBom", BOM, new Date()], ["oVelho", VENCIDO, velho]] as const) {
      await prisma.orcamento.create({ data: { id, empresaId: "e1", codigo: id, nome: "Instalação", clienteId: "c1", criadoPorId: "u1", tokenPublico, status: "ENVIADO", criadoEm: em, enviadoEm: em, totalGeral: 10 } });
    }
  }, 180_000);
  afterAll(() => banco.descer());
  beforeEach(async () => { quem.ip = "203.0.113.1"; banco_.pedidos = 0; await prisma.tentativaAcesso.deleteMany({}); });

  it.each(ROTAS)("rota %s: o link que não existe conta; passado o limite, 429", async (...rota) => {
    const r = await pedir(rota as Rota);
    expect([r.status, await contagem()]).toEqual([404, 1]);
    await esgotar();
    const b = await pedir(rota as Rota);
    expect(b.status).toBe(429);
    expect((await b.json()).erro).toMatch(/^Muitas tentativas\. Tente de novo em \d+ min\.$/);
  });

  it.each(PAGINAS)("página %s: o link que não existe conta; passado o limite, só o aviso", async (_n, importar, params) => {
    await expect(abrir(importar, params)).rejects.toMatchObject({ digest: expect.stringContaining("404") });
    expect(await contagem()).toBe(1);
    await esgotar();
    expect(renderToStaticMarkup(await abrir(importar, params))).toContain("Muitas tentativas");
    const { generateMetadata } = await importar();
    if (generateMetadata) expect(JSON.stringify(await generateMetadata({ params: P(params), searchParams: P({ t: "abc" }) }))).toMatch(/Muitas tentativas/);
  });

  it("o limite soma as portas, vale também para o link bom (não revela qual existe) e é de cada IP", async () => {
    for (let i = 0; i < MAX; i++) await pedir(ROTAS[i % 6]);
    const bom: Rota = ["", "GET", ROTAS[0][2], { token: BOM }];
    expect((await pedir(bom)).status).toBe(429);
    const html = await pedir(bom, {}, "text/html");
    expect([html.status, html.headers.get("content-type")]).toEqual([429, "text/html; charset=utf-8"]);
    const { generateMetadata } = await PAGINAS[0][1]();
    expect(JSON.stringify(await generateMetadata({ params: P({ token: BOM }) }))).not.toMatch(/oBom|Instalação|Fictício/);
    quem.ip = "203.0.113.2";
    expect((await pedir(bom)).status).toBe(200);
  });

  it("o link bom e o vencido abrem quantas vezes precisar: nada conta", async () => {
    for (let i = 0; i < MAX + 3; i++) {
      expect((await pedir(["", "GET", ROTAS[0][2], { token: BOM }])).status).toBe(200);
      expect((await pedir(["", "GET", ROTAS[0][2], { token: VENCIDO }])).status).toBe(410);
    }
    expect(await contagem()).toBe(0);
  });

  it("a foto que falta dentro de um documento e a tela do ranking não contam, mas param junto com o resto", async () => {
    const so: Rota[] = [
      ["", "GET", () => import("@/app/(publico)/relatorio/os/[token]/foto/[ref]/route"), { token: NADA, ref: "fa:x" }],
      ["", "GET", () => import("@/app/api/publico/orcamentos/[token]/anexos/[anexoId]/route"), { token: BOM, anexoId: "x" }],
      ["", "GET", () => import("@/app/api/publico/desempenho/[token]/route"), { token: NADA }],
    ];
    for (const r of so) expect((await pedir(r)).status).toBe(404);
    expect(await contagem()).toBe(0);
    await esgotar();
    for (const r of so) expect((await pedir(r)).status).toBe(429);
  });

  it("boleto: o PDF pedido em laço para de ir ao banco", async () => {
    const { tokenDoBoleto } = await import("@/lib/financeiro/boleto-link") as any;
    await prisma.contaReceber.create({ data: { id: "cr1", empresaId: "e1", clienteId: "c1", numero: "CR-1", descricao: "Serviço", valor: 10, dataVencimento: new Date(), status: "A_RECEBER", boletoStatus: "EMITIDO", boletoId: "b1", boletoBanco: "INTER" } });
    const r: Rota = ["", "GET", () => import("@/app/api/publico/boleto/[token]/route"), { token: tokenDoBoleto("cr1", "b1") }];
    const max = LIMITES.BOLETO_PDF.max.usuario!;
    for (let i = 0; i < max; i++) expect((await pedir(r)).status).toBe(200);
    expect((await pedir(r)).status).toBe(429);
    expect(banco_.pedidos).toBe(max);
  });

  it("cotação: a resposta repetida em laço para, e a cotação fica com a última que valeu", async () => {
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Fornecedor Fictício" } });
    await prisma.pedidoCompraInterno.create({ data: { id: "p1", empresaId: "e1", numero: "PC-1", solicitanteId: "u1", status: "COTANDO", itens: { create: { id: "i1", descricao: "Gás", quantidade: 1 } } } });
    await prisma.cotacaoCompra.create({ data: { id: "ct1", empresaId: "e1", pedidoId: "p1", fornecedorId: "f1", tokenPublico: COT } });
    const r: Rota = ["", "POST", () => import("@/app/api/publico/cotacoes/[token]/route"), { token: COT }];
    const corpo = { precos: [{ pedidoItemId: "i1", valorUnitario: 10 }], respondente: "Maria Souza" };
    const max = LIMITES.COTACAO_RESPOSTA.max.usuario!;
    for (let i = 0; i < max; i++) { const x = await pedir(r, corpo); expect(x.status, await x.clone().text()).toBe(200); }
    expect((await pedir(r, corpo)).status).toBe(429);
  });
});

/**
 * SEG-12, continuação: o link vencido, cancelado ou de obra inativa não abre o documento, e o TÍTULO da aba e a prévia do
 * link (WhatsApp, e-mail) dizem só isso, com a empresa. Nada do cliente, do serviço, do local nem do número.
 *
 * PostgreSQL real, o generateMetadata de cada página pública. O link que ainda vale continua com o título de sempre.
 *
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/seg-titulo-link-encerrado-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";

const sessao = vi.hoisted(() => ({ sistema: null as unknown }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.sistema) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => null) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "exemplo.test" }), cookies: async () => new Map() }));
vi.setConfig({ testTimeout: 60_000 });

const VELHO = new Date(Date.now() - 200 * 86_400_000), HOJE = new Date();
const EMPRESA = "Clima Fictício Ltda";
/** Tudo o que é do documento leva a marca; a empresa não leva */
const SIGILO = /SIGILO/;
const banco = bancoDeTeste("teste_seg_titulo_encerrado");
const tok = (tipo: string, caso: string) => `${tipo}${caso}`.padEnd(32, "0");
const tokAtiv = (caso: string) => `ativ${caso}`.padEnd(43, "0");

/** Cada página pública: o caminho do módulo e os parâmetros do link */
const PAGINAS: [string, () => Promise<any>, (caso: string) => object][] = [
  ["orçamento", () => import("@/app/(publico)/orcamento/[token]/page"), (c) => ({ token: tok("orc", c) })],
  ["impressão do orçamento", () => import("@/app/(publico)/orcamento/[token]/imprimir/page"), (c) => ({ token: tok("orc", c) })],
  ["fatura", () => import("@/app/(publico)/medicao/[token]/page"), (c) => ({ token: tok("med", c) })],
  ["impressão da fatura", () => import("@/app/(publico)/medicao/[token]/imprimir/page"), (c) => ({ token: tok("med", c) })],
  ["relatório da OS", () => import("@/app/(publico)/relatorio/os/[token]/page"), (c) => ({ token: tok("rel", c) })],
  ["relatório (endereço antigo)", () => import("@/app/(publico)/relatorio/[token]/page"), (c) => ({ token: tok("rel", c) })],
  ["impressão do relatório", () => import("@/app/(publico)/relatorio/os/[token]/imprimir/page"), (c) => ({ token: tok("rel", c) })],
  ["relatório da atividade", () => import("@/app/(publico)/relatorio/atividade/[id]/page"), (c) => ({ id: `a-${c}`, t: tokAtiv(c) })],
  ["link curto", () => import("@/app/(publico)/r/[codigo]/page"), (c) => ({ codigo: `COD${c}`.padEnd(12, "0") })],
  ["aceite", () => import("@/app/(publico)/relatorio/aceite/[token]/page"), (c) => ({ token: tok("ace", c) })],
  ["pedido de compra", () => import("@/app/(publico)/pedido-compra/[token]/page"), (c) => ({ token: tok("pc", c) })],
  ["medição da obra", () => import("@/app/(publico)/obra/medicao/[token]/page"), (c) => ({ token: tok("omed", c) })],
  ["aditivo da obra", () => import("@/app/(publico)/obra/aditivo/[token]/page"), (c) => ({ token: tok("oadi", c) })],
  ["termo de entrega", () => import("@/app/(publico)/obra/termo/[token]/page"), (c) => ({ token: tok("oter", c) })],
  ["relatório da obra", () => import("@/app/(publico)/obra/relatorio/[token]/page"), (c) => ({ token: tok("orel", c) })],
];
async function titulo(importar: () => Promise<any>, p: any) {
  const { generateMetadata } = await importar();
  return JSON.stringify(await generateMetadata({ params: Promise.resolve(p), searchParams: Promise.resolve({ t: p.t }) }));
}

describe.skipIf(!URL_PG)("SEG-12: o título e a prévia do link que não abre mais (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.create({ data: { id: "e1", nome: EMPRESA, cnpj: "12.345.678/0001-90", email: "e@exemplo.test" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana (fictícia)", email: "a@exemplo.test", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente SIGILO", cpfCnpj: "11.222.333/0001-81" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Local SIGILO" } });
    for (const caso of ["Vale", "Venceu", "Cancelou"]) {
      const criadoEm = caso === "Venceu" ? VELHO : HOJE, cancelou = caso === "Cancelou";
      await prisma.orcamento.create({ data: {
        id: `o-${caso}`, empresaId: "e1", codigo: `SIGILO-${caso}`, nome: "Serviço SIGILO", clienteId: "c1", criadoPorId: "u1", tokenPublico: tok("orc", caso),
        status: cancelou ? "CANCELADO" : "ENVIADO", criadoEm, enviadoEm: criadoEm, totalGeral: 10,
      } });
      await prisma.medicao.create({ data: {
        id: `m-${caso}`, empresaId: "e1", clienteId: "c1", numero: `SIGILO-${caso}`, avulsa: true, tokenPublico: tok("med", caso), status: cancelou ? "CANCELADA" : "AGUARDANDO_APROVACAO",
        valorTotal: 10, valorLiquido: 10, criadoEm, dataEnvio: criadoEm,
      } });
      await prisma.ordemServico.create({ data: {
        id: `os-${caso}`, empresaId: "e1", numero: `OS-SIGILO-${caso}`, clienteId: "c1", unidadeId: "un1", criadoPorId: "u1", descricao: "SIGILO", status: cancelou ? "CANCELADA" : "CONCLUIDA",
        criadoEm, dataConclusao: criadoEm,
      } });
      await prisma.relatorioOs.create({ data: { empresaId: "e1", ordemServicoId: `os-${caso}`, numero: `SIGILO-${caso}`, mesReferencia: 6, anoReferencia: 2026, tokenPublico: tok("rel", caso), escopo: "GERAL", criadoEm } });
      await prisma.atividadeOs.create({ data: {
        id: `a-${caso}`, empresaId: "e1", ordemServicoId: `os-${caso}`, titulo: "Visita SIGILO", tokenRelatorio: tokAtiv(caso), status: "CONCLUIDA", criadoEm, concluidaEm: criadoEm,
      } });
      await prisma.relatorioLink.create({ data: { empresaId: "e1", atividadeId: `a-${caso}`, codigo: `COD${caso}`.padEnd(12, "0"), criadoEm } });
      await prisma.osAceite.create({ data: { empresaId: "e1", ordemServicoId: `os-${caso}`, token: tok("ace", caso), criadoEm, enviadoEm: criadoEm } });
      await prisma.pedidoCompraInterno.create({ data: { empresaId: "e1", numero: `SIGILO-${caso}`, solicitanteId: "u1", tokenPublico: tok("pc", caso), status: cancelou ? "CANCELADO" : "COTANDO", criadoEm } });
      // Na obra, o "Cancelou" é a obra inativada: nenhum link dela abre
      await prisma.projeto.create({ data: { id: `p-${caso}`, empresaId: "e1", numero: `SIGILO-${caso}`, titulo: "Obra SIGILO", clienteId: "c1", ativo: !cancelou, relatorioToken: tok("orel", caso), criadoEm } });
      await prisma.projetoMedicao.create({ data: {
        empresaId: "e1", projetoId: `p-${caso}`, numero: 1, situacao: "ENVIADA", base: "ITENS", periodoInicio: criadoEm, periodoFim: criadoEm, tokenPublico: tok("omed", caso), criadoEm, enviadaEm: criadoEm,
      } });
      await prisma.projetoAditivo.create({ data: { empresaId: "e1", projetoId: `p-${caso}`, numero: 1, data: criadoEm, motivo: "SIGILO", tipos: "ESCOPO", situacao: "ENVIADO", tokenPublico: tok("oadi", caso), criadoEm, enviadoEm: criadoEm } });
      await prisma.projetoTermoEntrega.create({ data: { empresaId: "e1", projetoId: `p-${caso}`, token: tok("oter", caso), criadoEm, enviadoEm: criadoEm } });
    }
  }, 180_000);
  afterAll(() => banco.descer());
  beforeEach(() => { sessao.sistema = null; });

  it.each(PAGINAS)("%s: vencido, o título não traz nada do documento", async (_nome, importar, params) => {
    const m = await titulo(importar, params("Venceu"));
    expect(m).not.toMatch(SIGILO);
    expect(m).toContain("Link vencido");
  });
  it.each(PAGINAS)("%s: cancelado ou de obra inativa, o título não traz nada do documento", async (_nome, importar, params) => {
    expect(await titulo(importar, params("Cancelou"))).not.toMatch(SIGILO);
  });
  it.each(PAGINAS)("%s: o link que vale continua com o título de sempre", async (nome, importar, params) => {
    const m = await titulo(importar, params("Vale"));
    expect(m).toMatch(SIGILO);
    expect(m).not.toMatch(/Link vencido|cancelado/);
    expect(nome).toBeTruthy();
  });
  it("quem está logado na empresa abre o vencido e vê o título de sempre", async () => {
    sessao.sistema = { user: { id: "u1", empresaId: "e1" } };
    for (const [nome, importar, params] of PAGINAS) expect(await titulo(importar, params("Venceu")), nome).toMatch(SIGILO);
  });
});

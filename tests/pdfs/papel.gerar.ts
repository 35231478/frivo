/**
 * Os documentos que saem pela impressão do navegador (A4): a página de verdade, com o banco simulado, vira o HTML que
 * tests/pdfs/gerar.mjs imprime no Chromium. Um arquivo por documento e caso, em $PDFS_SAIDA.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CASOS, clienteDo, D, EMISSAO, empresaDo, itensDo, somaDe, type Caso } from "./casos";
import { comTabelas, sessao } from "./simulado";

vi.mock("@/lib/prisma", async () => ({ prisma: (await import("./simulado")).prisma }));
vi.mock("@/lib/auth", async () => ({ auth: async () => (await import("./simulado")).sessao }));
vi.mock("@/lib/modulos/pagina", async () => ({ exigirModuloNaPagina: async () => (await import("./simulado")).sessao }));
vi.mock("@/lib/publico/validade-server", async (orig) => ({ ...(await orig<object>()), linkVencidoParaQuemAbre: async () => false, medicaoVencidaNoLink: async () => false }));

const SAIDA = process.env.PDFS_SAIDA!, SO = (process.env.PDFS_SO ?? "").split(",").filter(Boolean);
const P = <T extends object>(x: T) => ({ params: Promise.resolve(x), searchParams: Promise.resolve({}) }) as any;

const orcamento = (c: Caso, x: object = {}) => {
  const itens = itensDo(c), meio = Math.ceil(itens.length / 2);
  const servicos = itens.slice(0, meio).map((i) => ({ ...i, materiais: [], servico: null })), produtos = itens.slice(meio).map((i) => ({ ...i, produto: null }));
  return {
    id: "o1", empresaId: "e1", codigo: "ORC-2026-0042", nome: c.longo ? "Modernização do sistema de climatização central com troca de equipamentos, automação e adequação da casa de máquinas do bloco administrativo" : "Manutenção do sistema de climatização",
    status: "ENVIADO", tipo: "SERVICO", descricao: c.texto || "Serviço no prédio administrativo, em dias úteis.", observacao: null, validadeEm: D("2027-01-22T12:00:00Z"), prazoExecucao: "15 dias úteis", formaPagamento: "30 dias após a emissão da nota", parcelas: null,
    garantiaServico: "90 dias", garantiaPecas: "1 ano, do fabricante", naoIncluso: "Obra civil\nAndaimes\nEnergia elétrica no local", normas: ["PMOC", "NBR 16401"], artNumero: null, responsavelTecnico: { nome: "Eng. Paula Exemplo", crea: "MT-12345", formacao: "Engenheira mecânica", registroUf: "MT", rnp: null },
    unidade: null, contatoCliente: null, criadoEm: EMISSAO, enviadoEm: EMISSAO, totalServicos: somaDe(servicos), totalProdutos: somaDe(produtos), descontoServicos: 10, tipoDescontoServicos: "PERCENTUAL", descontoProdutos: 0, tipoDescontoProdutos: "VALOR", issAliquota: 5, totalGeral: 0,
    servicos, produtos, despesas: [], ordensServico: [], mostrarMateriais: true, cobrancaMateriais: "INCLUSO", anexos: [], envios: [], equipamentosCobertos: [], empresa: empresaDo(c), cliente: clienteDo(c), ...x,
  };
};
const medicao = (c: Caso, x: object = {}) => {
  const itens = itensDo(c), total = somaDe(itens), desconto = Math.round(total * 5) / 100;
  return { id: "m1", empresaId: "e1", numero: "MED-9001", tipo: "MENSAL_FIXO", status: "APROVADA", avulsa: false, mes: 12, ano: 2026, descricao: "Serviços do mês", observacao: c.texto || null, criadoEm: EMISSAO, dataVencimento: D("2027-01-10T12:00:00Z"),
    valorTotal: total, descontoValor: desconto, descontoPercent: 0, valorLiquido: Math.round((total - desconto) * 100) / 100, valorRetencoes: 0, itens, empresa: empresaDo(c), cliente: clienteDo(c), assinaturaUrl: null, nfNumero: null, ...x };
};

const DOCS: Record<string, { pagina: string; props?: object; tabelas: (c: Caso) => Record<string, unknown> }> = {
  orcamento: { pagina: "@/app/(publico)/orcamento/[token]/imprimir/page", tabelas: (c) => ({ orcamento: orcamento(c) }) },
  "proposta-contrato": {
    pagina: "@/app/(publico)/orcamento/[token]/imprimir/page",
    tabelas: (c) => ({
      orcamento: orcamento(c, { tipo: "PROPOSTA_CONTRATO", nome: "Contrato de manutenção preventiva e corretiva", descricao: null, servicos: itensDo(c), produtos: [], valorMensal: 18450.9, frequenciaContrato: "MENSAL", diaExecucao: 5, dataInicioContrato: D("2027-01-01T12:00:00Z"), vigenciaMeses: 12, dataFimContrato: D("2027-12-31T12:00:00Z"),
        condicaoPagamento: "Boleto com 15 dias", diaFaturamento: 1, exigePcAntesNf: true, artNumero: "1234567890", termoReferencia: c.texto || null, visitasPorPeriodo: 1, prazoEmergencial: 4, prazoNormal: 24, horarioAtendimento: "Segunda a sexta, 8h às 18h", equipamentosCobertos: ["q0"] }),
      equipamento: Array.from({ length: c.itens }, (_, i) => ({ id: `q${i}`, nome: `Split ${i + 1}`, tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca Teste", modelo: "MT-12", capacidade: "12.000 BTU/h", numeroSerie: `SN${1000 + i}`, tipoEquipamento: { nome: "Split hi-wall" }, unidade: { nome: c.longo ? clienteDo(c).nomeFantasia : "Matriz" } })),
    }),
  },
  medicao: { pagina: "@/app/(publico)/medicao/[token]/imprimir/page", tabelas: (c) => ({ medicao: medicao(c) }) },
  fatura: { pagina: "@/app/(publico)/medicao/[token]/imprimir/page", tabelas: (c) => ({ medicao: medicao(c, { avulsa: true, numero: "MED-2026-0107", mes: null, ano: null, tipo: "FATURA_UNICA", issRetido: 5, valorRetencoes: 0 }) }) },
  "pedido-compra": {
    pagina: "@/app/(publico)/pedido-compra/[token]/page",
    tabelas: (c) => ({ pedidoCompraInterno: { id: "p1", empresaId: "e1", numero: "PC-0031", status: "ENVIADO", criadoEm: EMISSAO, prazoNecessario: D("2027-01-05T12:00:00Z"), observacao: c.texto || "Entregar no almoxarifado, em horário comercial.", motivo: "Reposição de estoque", empresa: empresaDo(c), itens: itensDo(c), envios: [],
      fornecedor: { nome: clienteDo(c).nome, documento: "12345678000195", email: clienteDo(c).email, telefone: "6532221111" }, comprador: { nome: "Pessoa Compradora", email: "compras@ficticia.example.com", telefone: "6533334444" }, ordemServico: null, orcamento: null, projeto: null } }),
  },
};

describe("gera o papel", () => {
  mkdirSync(SAIDA, { recursive: true });
  for (const [doc, d] of Object.entries(DOCS)) for (const c of CASOS) {
    if (SO.length && !SO.includes(doc)) continue;
    it(`${doc} ${c.id}`, async () => {
      comTabelas(d.tabelas(c));
      const { default: Pagina } = await import(/* @vite-ignore */ d.pagina.replace("@/", `${process.cwd()}/`));
      const no = await Pagina({ ...P({ token: "t", id: "x1" }), ...d.props });
      writeFileSync(path.join(SAIDA, `${doc}__${c.id}.html`), renderToStaticMarkup(no));
    });
  }
  void sessao;
});

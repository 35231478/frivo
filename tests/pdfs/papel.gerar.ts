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
import { SORTEADOS, orcamentoSorteado } from "./sorteio";

vi.mock("@/lib/prisma", async () => ({ prisma: (await import("./simulado")).prisma }));
vi.mock("@/lib/auth", async () => ({ auth: async () => (await import("./simulado")).sessao }));
vi.mock("@/lib/modulos/pagina", async () => ({ exigirModuloNaPagina: async () => (await import("./simulado")).sessao }));
vi.mock("@/lib/licitacoes/ficha-servidor", async (orig) => ({ ...(await orig<object>()), fichaDaLicitacao: async () => (await import("./simulado")).tabela("ficha") }));
vi.mock("@/lib/financeiro/extrato-server", async (orig) => ({ ...(await orig<object>()), extratoDaEmpresa: async () => (await import("./simulado")).tabela("extrato") }));
vi.mock("@/lib/financeiro/competencia-server", async (orig) => ({ ...(await orig<object>()), competenciaDaEmpresa: async () => (await import("./simulado")).tabela("competencia") }));
vi.mock("@/lib/financeiro/fluxo-caixa-server", async (orig) => ({ ...(await orig<object>()), fluxoDiarioDaEmpresa: async () => (await import("./simulado")).tabela("fluxo") }));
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

/** Uma ficha de licitação já calculada, com o BDI de exemplo */
const licitacao = (c: Caso) => {
  const itens = itensDo(c).map((i, n) => ({ ...i, lote: n < 20 ? "1" : "2", numero: String(n + 1), preco: i.valorUnitario, total: i.valorTotal }));
  return { licitacao: { id: "l1", numero: "PE 90012/2026", modalidade: "PREGAO_ELETRONICO", orgao: c.longo ? clienteDo(c).nome : "Prefeitura Municipal de Exemplo", objeto: c.longo ? "Contratação de empresa especializada em manutenção preventiva e corretiva de sistemas de climatização, com fornecimento de peças, materiais e mão de obra, nos prédios da administração direta, das escolas e das unidades de saúde do município" : "Manutenção de aparelhos de ar-condicionado com fornecimento de peças" },
    itens, totais: { semCusto: 0, proposta: somaDe(itens), bdi: 0.2845 }, bdi: { administracao: 4, seguro: 0.8, risco: 1.27, garantia: 0, despesasFinanceiras: 0.59, lucro: 7.4, pis: 0.65, cofins: 3, iss: 5, cprb: 0 },
    proposta: { validadeDias: 60, prazo: "12 meses, a contar da ordem de início", condicoes: c.texto || "Pagamento em 30 dias após a liquidação da nota fiscal." } };
};
/** Lançamentos do extrato e da competência: uma entrada a cada duas saídas */
const lancamentos = (c: Caso) => itensDo(c).map((i, n) => ({
  id: i.id, dia: new Date(Date.UTC(2026, 11, 1 + (n % 28), 12)), descricao: c.texto && n === 0 ? c.texto.slice(0, 1500) : i.descricao, parcela: n % 4 === 2 ? "2/3" : null, tipo: n % 3 ? "SAIDA" : "ENTRADA", nome: n % 2 ? clienteDo(c).nome : "Distribuidora Exemplo",
  situacao: n % 3 ? "PAGO" : "RECEBIDO", realizada: true, valor: i.valorTotal, saldo: 250000 - i.valorTotal, categoriaId: "k1", rateios: [], origem: n % 3 ? "COMPRA" : "VENDA", condicao: "À vista", repeticao: n % 5 === 0, origemFrivo: null,
}));
const CATEGORIAS = [{ id: "k1", nome: "Serviços de climatização", cor: "#0e586e", ativo: true }];
const recebida = D("2026-12-18T15:00:00Z");
const servico = (c: Caso) => c.texto ? c.texto : c.longo ? itensDo(c)[0].descricao : "Troca do compressor";

/** O cadastro do cliente com `itens` locais; contatos e obras em menor número */
const cadastro = (c: Caso) => {
  const base = clienteDo(c), endereco = (n: number) => ({ logradouro: base.endereco, numero: String(100 + n), complemento: n % 3 ? null : "Bloco B, 2º andar", bairro: base.bairro, cidade: base.cidade, estado: "MT", cep: "78100-000" });
  return { ...base, codigo: "CLI-0042", tipoPessoa: "JURIDICA", perfilCliente: true, fornecedor: null, dataNascimento: D("2009-03-15T00:00:00Z"), optanteSimples: false, indicadorInscricaoEstadual: "CONTRIBUINTE", inscricaoEstadual: "123.456.789.110", inscricaoMunicipal: "98765-4",
    segmento: "SAUDE", tabelaPreco: { nome: "Tabela 2026", ativo: true }, emailsFaturamento: [base.email, "financeiro@exemplo.example.com"], whatsappFaturamento: "65999990000", exigePcAntesNf: false, observacoes: c.texto || "Entrada pela portaria 2, com documento.",
    unidades: Array.from({ length: c.itens }, (_, n) => ({ id: `u${n}`, nome: c.longo && n % 2 === 0 ? `Centro de Distribuição Integrado do Centro-Oeste, unidade ${n + 1}` : `Unidade ${n + 1}`, principal: n === 0, telefone: n % 2 ? "6532221111" : null, ...endereco(n) })),
    contatosCliente: Array.from({ length: Math.min(c.itens, 8) }, (_, n) => ({ id: `k${n}`, nome: ["Marina Teste", "Paulo Exemplo", "Rita Modelo"][n % 3], principal: n === 0, cargo: ["Compras", "Manutenção predial", null][n % 3], email: n ? `contato${n}@exemplo.example.com` : base.email, telefone: "6532221111", whatsapp: n % 2 ? "65999990000" : null })) };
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
  // "itens" do recibo são os recebimentos da mesma cobrança
  "recibo-receber": {
    pagina: "@/app/(impressao)/financeiro/contas-receber/[id]/recibo/page",
    tabelas: (c) => ({ empresa: empresaDo(c), contaReceber: { id: "r1", empresaId: "e1", numero: "CR-2026-0318", status: "RECEBIDO", descricao: servico(c), valor: 1500, clienteCnpj: null, cliente: clienteDo(c), dataRecebimento: recebida, formaPagamento: "PIX", atualizadoEm: recebida, criadoEm: EMISSAO,
      orcamento: { codigo: "ORC-2026-0042" }, orcamentoId: "o1", recebimentos: itensDo(c).map((i, n) => ({ valor: i.valorTotal, jurosMulta: n === 1 ? 12.5 : 0, desconto: n === 2 ? 5 : 0, data: recebida, formaPagamento: ["PIX", "BOLETO", "TRANSFERENCIA"][n % 3] })) } }),
  },
  "recibo-pagar": {
    pagina: "@/app/(impressao)/financeiro/contas-pagar/[id]/recibo/page",
    tabelas: (c) => ({ empresa: empresaDo(c), contaPagar: { id: "p1", empresaId: "e1", numero: "CP-2026-0107", descricao: servico(c), status: "PAGO_TOTAL", valorPago: 154320.77, valorTotal: 154320.77, dataPagamento: recebida, formaPagamento: "PIX", atualizadoEm: recebida, fornecedor: clienteDo(c).nome, fornecedorCnpj: "12345678000195", fornecedorCadastro: null } }),
  },
  extrato: { pagina: "@/app/(dashboard)/financeiro/extrato/imprimir/page", tabelas: (c) => ({ empresa: empresaDo(c), categoriaFinanceira: CATEGORIAS, extrato: {
    contas: [{ id: "b1", nome: "Conta corrente", ativo: true }], escolhidas: new Set(["b1", "branco"]), periodo: { rotulo: "Dezembro de 2026" }, visiveis: lancamentos(c),
    totais: { receitasEmAberto: { v: 12890 }, receitasRealizadas: { v: 1186135.37 }, despesasEmAberto: { v: 735 }, despesasRealizadas: { v: 38670 }, total: { v: 1159620.37 } } } }) },
  competencia: { pagina: "@/app/(dashboard)/financeiro/competencia/imprimir/page", tabelas: (c) => ({ empresa: empresaDo(c), categoriaFinanceira: CATEGORIAS, competencia: {
    periodo: { rotulo: "Dezembro de 2026" }, visiveis: lancamentos(c), totais: { receitas: { v: 1186135.37 }, despesas: { v: 38670 }, total: { v: 1147465.37 } } } }) },
  // Um dia por linha: o mês tem de 28 a 31
  "fluxo-caixa": { pagina: "@/app/(dashboard)/financeiro/fluxo-caixa/imprimir/page", tabelas: (c) => ({ empresa: empresaDo(c), fluxo: {
    periodo: { rotulo: "Dezembro de 2026" }, contas: [{ id: "b1", nome: "Conta corrente", ativo: true }], escolhidas: new Set(["b1"]), saldoAnterior: 250000, saldoFinal: 1409620.37,
    dias: Array.from({ length: c.itens === 40 ? 31 : 28 }, (_, n) => ({ dia: new Date(Date.UTC(2026, 11, 1 + n, 12)), ehHoje: n === 22, futuro: n > 22, recebimentos: n % 3 ? 0 : 154320.77, pagamentos: n % 2 ? 2501 : 0, transferenciasEntrada: n === 4 ? 12890 : 0, transferenciasSaida: n === 4 ? 12890 : 0, saldoFinal: 250000 + n * 1250.5 })),
    totais: { recebimentos: 1186135.37, pagamentos: 38670, transferenciasEntrada: 12890, transferenciasSaida: 12890 } } }) },
  "ficha-cliente": { pagina: "@/app/(impressao)/clientes/[id]/ficha/page", tabelas: (c) => ({ empresa: empresaDo(c), cliente: cadastro(c) }) },
  "licitacao-proposta": { pagina: "@/app/(impressao)/licitacoes/[id]/proposta/page", tabelas: (c) => ({ empresa: empresaDo(c), ficha: licitacao(c) }) },
};

describe("gera o papel", () => {
  mkdirSync(SAIDA, { recursive: true });
  if (SO.length && !SO.some((d) => DOCS[d]) && !SORTEADOS.length) it.skip("nenhum destes foi pedido");
  for (const [doc, d] of Object.entries(DOCS)) for (const c of CASOS) {
    if (SO.length && !SO.includes(doc)) continue;
    it(`${doc} ${c.id}`, async () => {
      comTabelas(d.tabelas(c));
      const { default: Pagina } = await import(/* @vite-ignore */ d.pagina.replace("@/", `${process.cwd()}/`));
      const no = await Pagina({ ...P({ token: "t", id: "x1" }), ...d.props });
      writeFileSync(path.join(SAIDA, `${doc}__${c.id}.html`), renderToStaticMarkup(no));
    });
  }
  // --sorteio 1-60: só o orçamento, com os casos sorteados de ./sorteio
  for (const n of SORTEADOS) it(`orcamento-sorteado ${n}`, async () => {
    comTabelas(orcamentoSorteado(n));
    const { default: Pagina } = await import("@/app/(publico)/orcamento/[token]/imprimir/page");
    writeFileSync(path.join(SAIDA, `orcamento-sorteado__n${String(n).padStart(3, "0")}.html`), renderToStaticMarkup(await Pagina(P({ token: "t" }))));
  });
  void sessao;
});

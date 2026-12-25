/**
 * Dados fictícios para a conferência do estoque e do catálogo: locais, marcas, produtos com saldo, movimentações manuais,
 * kit, serviços (tomado, com impostos por cidade), tabelas de preços nas cinco situações e uma impressão de etiquetas.
 * Tudo do robô tem código CNF-…; rodar de novo refaz só o que é dele.
 */
import { prisma } from "@/lib/prisma";
import { garantirCategoriasProdutoPadrao } from "@/lib/estoque/categoria-server";
import { locaisDaEmpresa } from "@/lib/estoque/locais-server";
import { lancarManual } from "@/lib/estoque/movimentacao-manual-server";
import { garantirUnidades } from "@/lib/estoque/unidades-medida-server";
import { sincronizarProdutoDoKit } from "@/lib/produtos/kit-server";
import { exigirBancoLocal } from "@/scripts/vendas/banco-local";
import { EMPRESA } from "@/scripts/vendas/demo-dados";

const DIA = 86_400_000;
const dia = (n: number) => new Date(Date.now() + n * DIA).toISOString().slice(0, 10);
const LOCAL = "Depósito 2", CENTRO = "Oficina e estoque", CATEGORIA = "Filtros e dutos", KIT = "Kit de instalação split parede";
const MARCAS = ["Frigotec", "Brisa Sul"];
const TABELAS = ["Condomínios", "Hospitais do próximo ano", "Rede de lojas", "Promoção de inverno", "Tabela da filial antiga"];
const IMPRESSAO = "Prateleira de filtros";

/** [código, nome, unidade, preço, mínimo, saldo, custo, EAN]; saldo 0 = nunca entrou */
const PRODUTOS: [string, string, string, number, number, number, number, string?][] = [
  ["CNF-01", "Filtro de ar lavável 9.000 BTU/h", "un", 49.9, 5, 40, 22.5, "7891234567895"],
  ["CNF-02", "Filtro de ar lavável 12.000 BTU/h", "un", 59.9, 5, 32, 27.4, "7891234567802"],
  ["CNF-03", "Filtro de ar lavável 24.000 BTU/h", "un", 84.9, 8, 3, 41, "7891234567819"],
  ["CNF-04", "Filtro de ar G4 595 x 595 mm", "un", 78.5, 10, 0, 0],
  ["CNF-05", "Duto flexível isolado 6 pol (m)", "m", 38, 20, 75, 17.3],
  ["CNF-06", "Grelha de insuflamento 400 x 200 mm", "un", 118, 4, 14, 61.2],
  ["CNF-07", "Difusor quadrado 4 vias 24 pol", "un", 164, 4, 9, 88],
  ["CNF-08", "Fita PVC branca (rolo 20 m)", "rl", 14.9, 10, 48, 5.8],
  ["CNF-09", "Parafuso com bucha 8 mm (cento)", "cx", 32, 3, 11, 13.9],
  ["CNF-10", "Disjuntor bipolar 20 A", "un", 46, 5, 17, 21.7],
  ["CNF-11", "Placa eletrônica universal", "un", 389, 2, 6, 205],
  ["CNF-12", "Sensor de temperatura 10K", "un", 24, 6, 26, 8.6],
  ["CNF-13", "Turbina para evaporadora 12.000 BTU/h", "un", 212, 2, 0, 0],
];

async function apagarOQueEDaqui(empresaId: string) {
  const meus = { empresaId, sku: { startsWith: "CNF-" } };
  const produto = { produto: meus }, tabela = { empresaId, nome: { in: TABELAS } };
  await prisma.produto.updateMany({ where: { empresaId, tabelaExclusiva: tabela }, data: { tabelaExclusivaId: null } });
  await prisma.tabelaPreco.deleteMany({ where: tabela });
  await prisma.etiquetaImpressao.deleteMany({ where: { empresaId, nome: IMPRESSAO } });
  await prisma.kitMaterial.deleteMany({ where: { empresaId, nome: KIT } });
  await prisma.servico.deleteMany({ where: { empresaId, codigo: { startsWith: "CNF-" } } });
  await prisma.estoqueTransferenciaLocal.deleteMany({ where: { empresaId, ...produto } });
  await prisma.movimentacaoEstoque.deleteMany({ where: { empresaId, ...produto } });
  await prisma.tabelaPrecoItem.deleteMany({ where: produto });
  await prisma.produto.deleteMany({ where: meus });
}

async function main() {
  exigirBancoLocal();
  const { id: empresaId } = await prisma.empresa.findFirstOrThrow({ where: { cnpj: EMPRESA.cnpj }, select: { id: true } });
  const usuario = await prisma.usuario.findFirstOrThrow({ where: { empresaId, email: "marina@polarclima.exemplo" } });
  await apagarOQueEDaqui(empresaId);

  await Promise.all([garantirCategoriasProdutoPadrao(empresaId), garantirUnidades(empresaId), locaisDaEmpresa(empresaId)]);
  const deposito = await prisma.localEstoque.upsert({ where: { empresaId_nome: { empresaId, nome: LOCAL } }, update: { ativo: true }, create: { empresaId, nome: LOCAL, descricao: "Galpão ao lado da oficina" } });
  const acharOuCriar = async <T extends { id: string }>(achar: () => Promise<T | null>, criar: () => Promise<T>) => (await achar()) ?? criar();
  const marcas = [];
  for (const nome of MARCAS) marcas.push(await acharOuCriar(() => prisma.marca.findFirst({ where: { empresaId, nome } }), () => prisma.marca.create({ data: { empresaId, nome } })));
  const categoria = await acharOuCriar(() => prisma.categoriaProduto.findFirst({ where: { empresaId, nome: CATEGORIA } }), () => prisma.categoriaProduto.create({ data: { empresaId, nome: CATEGORIA } }));
  const centro = await acharOuCriar(() => prisma.centroCusto.findFirst({ where: { empresaId, nome: CENTRO } }), () => prisma.centroCusto.create({ data: { empresaId, nome: CENTRO } }));

  const ultimo = (await prisma.produto.aggregate({ where: { empresaId }, _max: { codigo: true } }))._max.codigo ?? 0;
  const id = new Map<string, string>();
  for (const [i, [sku, nome, unidade, valorPadrao, estoqueMinimo, , , gtin]] of PRODUTOS.entries()) {
    const p = await prisma.produto.create({ data: { empresaId, codigo: ultimo + 1 + i, sku, nome, unidade, valorPadrao, estoqueMinimo, gtin, marcaId: marcas[i % 2].id, categoriaProdutoId: /Filtro|Duto|Grelha|Difusor/.test(nome) ? categoria.id : null, centroCustoId: i < 3 ? centro.id : null } });
    id.set(sku, p.id);
  }

  // As movimentações manuais, como a pessoa lança
  const ator = { id: usuario.id, empresaId } as Parameters<typeof lancarManual>[0];
  const lancar = (tipo: string, dias: number, itens: object[], extra: object = {}) =>
    lancarManual(ator, { tipo, data: dia(dias), hora: "09:30", itens, ...extra } as Parameters<typeof lancarManual>[1]);
  const comSaldo = PRODUTOS.filter((p) => p[5] > 0);
  await lancar("ENTRADA", -40, comSaldo.map((p) => ({ produtoId: id.get(p[0]), quantidade: p[5], custo: p[6] })), { observacao: "Estoque inicial da oficina" });
  await lancar("ENTRADA", -12, [{ produtoId: id.get("CNF-08"), quantidade: 12, custo: 6.1 }], { observacao: "Compra de balcão" });
  await lancar("SAIDA", -9, [{ produtoId: id.get("CNF-05"), quantidade: 5 }], { observacao: "Trecho amassado no transporte" });
  await lancar("TRANSFERENCIA", -7, [{ produtoId: id.get("CNF-01"), quantidade: 15 }, { produtoId: id.get("CNF-02"), quantidade: 8 }], { paraLocalId: deposito.id, observacao: "Reposição do depósito" });
  await lancar("CUSTO_MEDIO", -3, [{ produtoId: id.get("CNF-10"), custo: 23.4 }], { observacao: "Frete da última compra" });

  // Kit com três itens e o produto que o representa na lista
  const kit = await prisma.kitMaterial.create({ data: { empresaId, nome: KIT, descricao: "Material de uma instalação simples", itens: { create: [
    { produtoId: id.get("CNF-08")!, quantidade: 2, ordem: 0, valorUnitario: 14.9 }, { produtoId: id.get("CNF-09")!, quantidade: 1, ordem: 1, valorUnitario: 32 }, { produtoId: id.get("CNF-10")!, quantidade: 1, ordem: 2, valorUnitario: 46 },
  ] } } });
  const produtoDoKit = await prisma.$transaction((tx) => sincronizarProdutoDoKit(empresaId, kit.id, tx));
  await prisma.produto.update({ where: { id: produtoDoKit! }, data: { sku: "CNF-KIT", valorPadrao: 107.8, centroCustoId: centro.id } });

  const servico = (codigo: string, nome: string, dados: object) => prisma.servico.create({ data: { empresaId, codigo, nome, ...dados } });
  await servico("CNF-S1", "Higienização de dutos com escova", { tipo: "AMBOS", valorCusto: 90, valorPadrao: 240, centroCustoId: centro.id, codigoLc116: "14.01", aliquotaISS: 5, municipios: { create: [
    { empresaId, uf: "GO", cidade: "Anápolis", chave: "GO|anapolis", aliquotaISS: 3, issRetido: true, issDevidoNoLocal: true, retInss: true },
  ] } });
  await servico("CNF-S2", "Locação de andaime de terceiro", { tipo: "TOMADO", valorCusto: 180 });
  await servico("CNF-S3", "Balanceamento de rede de dutos", { tipo: "PRESTADO", valorCusto: 130, valorPadrao: 390 });

  // Uma tabela em cada situação, com os três tipos de item
  const s1 = await prisma.servico.findFirstOrThrow({ where: { empresaId, codigo: "CNF-S1" } });
  const itemProduto = (sku: string, valor: number) => ({ produtoId: id.get(sku)!, valorFixo: valor, valorFinal: valor });
  const itemServico = { servicoId: s1.id, valorFixo: 219, valorFinal: 219 };
  const tabela = (i: number, dados: object, itens: object[] = []) => prisma.tabelaPreco.create({ data: { empresaId, nome: TABELAS[i], ...dados, itens: { create: itens as never } } });
  await tabela(0, { descricao: "Contratos de condomínio", regraValor: 5.3, regraArredondamento: "NOVENTA", vigenciaInicio: new Date(dia(-60)), vigenciaFim: new Date(dia(120)) }, [itemProduto("CNF-01", 45.9), itemServico]);
  await tabela(1, { regraPercentual: -10, regraAplicaEm: "PRODUTOS", vigenciaInicio: new Date(dia(30)) }, [itemProduto("CNF-02", 52.9)]);
  await tabela(2, { rascunho: true }, [itemServico]);
  await tabela(3, { regraPercentual: -15, vigenciaInicio: new Date(dia(-200)), vigenciaFim: new Date(dia(-20)) }, [itemProduto("CNF-06", 99.9)]);
  await tabela(4, { ativo: false });

  const ids = ["CNF-01", "CNF-02", "CNF-03"].map((s) => id.get(s)!);
  await prisma.etiquetaImpressao.create({ data: { empresaId, nome: IMPRESSAO, criadoPorId: usuario.id, config: {
    ids, tamanho: "a4-14", porProduto: true, copias: 1, quantidades: Object.fromEntries(ids.map((p, i) => [p, [5, 12, 1][i]])),
    dados: { empresa: false, codigo: true, preco: true, barras: false, local: false, unidade: false },
  } } });
  console.log("Semente do estoque e do catálogo: ok");
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());

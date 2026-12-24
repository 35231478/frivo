/**
 * Semente dos relatórios (conferência do grupo B): o que falta na empresa de demonstração para a DRE, a Visão de caixa,
 * o Fluxo e os relatórios de vendas, compras, estoque e pessoal terem conteúdo. Tudo inventado e só no banco local.
 * Rodar de novo apaga o que ela criou (os ids começam com MARCA) e cria outra vez.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { EMPRESA, cnpjFicticio } from "@/scripts/vendas/demo-dados";
import { exigirBancoLocal } from "@/scripts/vendas/banco-local";

const MARCA = "crbsemente";
let seq = 0;
const id = () => `${MARCA}${String(++seq).padStart(15, "0")}`;
const dec = (v: number) => new Prisma.Decimal(v.toFixed(2));

const br = new Date(Date.now() - 3 * 3600_000);
const HOJE = Date.UTC(br.getUTCFullYear(), br.getUTCMonth(), br.getUTCDate(), 12);
const DIA = 86_400_000;
/** `n` dias a partir de hoje, ao meio-dia UTC (a data civil não muda de dia em Brasília) */
const dia = (n: number) => new Date(HOJE + n * DIA);
/** O ano que o robô abre: o de 60 dias atrás (em janeiro, o ano com movimento é o anterior) */
const ANO = new Date(HOJE - 60 * DIA).getUTCFullYear();
const data = (mes: number, d: number) => new Date(Date.UTC(ANO, mes - 1, d, 12));

async function main() {
  exigirBancoLocal();
  const empresa = await prisma.empresa.findUniqueOrThrow({ where: { cnpj: EMPRESA.cnpj }, select: { id: true } });
  const empresaId = empresa.id;
  const meu = { id: { startsWith: MARCA } };

  // ── apaga o que é dela, dos filhos para os pais ──
  await prisma.notaFiscal.deleteMany({ where: meu });
  await prisma.contaReceber.deleteMany({ where: meu });
  await prisma.contaPagar.deleteMany({ where: meu });
  await prisma.medicao.deleteMany({ where: meu });
  await prisma.notaCompra.deleteMany({ where: meu });
  await prisma.ordemServico.deleteMany({ where: meu });
  await prisma.orcamento.deleteMany({ where: meu });
  await prisma.transferenciaConta.deleteMany({ where: meu });
  await prisma.estoqueTransferenciaLocal.deleteMany({ where: meu });
  await prisma.agendamentoRelatorio.deleteMany({ where: meu });
  await prisma.relatorioPersonalizado.deleteMany({ where: meu });
  await prisma.colaboradorFolha.deleteMany({ where: meu });
  await prisma.contaBancaria.deleteMany({ where: meu });
  await prisma.fornecedor.deleteMany({ where: meu });
  await prisma.categoriaFinanceira.deleteMany({ where: { ...meu, grupo: false } });
  await prisma.categoriaFinanceira.deleteMany({ where: meu });
  await prisma.centroCusto.deleteMany({ where: meu });

  const gestora = await prisma.usuario.findFirstOrThrow({ where: { empresaId, role: "ADMIN" }, orderBy: { criadoEm: "asc" }, select: { id: true, nome: true } });
  const banco = await prisma.contaBancaria.findFirstOrThrow({ where: { empresaId, nome: "Conta principal" }, select: { id: true } });
  const cliente = async (nomeFantasia: string) => prisma.cliente.findFirstOrThrow({ where: { empresaId, nomeFantasia }, select: { id: true, nome: true, cpfCnpj: true } });
  const [hotel, atrium] = [await cliente("Hotel Ipê Real"), await cliente("Edifício Atrium Office")];
  const produto = async (nome: string) => prisma.produto.findFirstOrThrow({ where: { empresaId, nome: { startsWith: nome } }, select: { id: true, nome: true, unidade: true } });
  const [bomba, contatora] = [await produto("Bomba de dreno"), await produto("Contatora 25 A")];

  // ── categorias em cada linha da DRE e dois centros de custo ──
  const cat = new Map<string, string>();
  // O código do grupo põe cada categoria na sua linha da DRE (3.01, 4.01…), também depois de Restaurar padrão
  for (const [codigo, grupo, tipo, nomes] of [
    ["3.01.90", "Receitas com vendas", "RECEITA", ["Venda de serviços técnicos", "Venda de peças", "Locação de climatizador"]],
    ["4.01.90", "Impostos sobre vendas", "DESPESA", ["Simples Nacional"]],
    ["4.02.90", "Custo das vendas", "DESPESA", ["Compra de peças"]],
    ["4.03.90", "Despesas da sede", "DESPESA", ["Energia elétrica"]],
    ["3.02.90", "Ganhos financeiros", "RECEITA", ["Rendimento de aplicação"]],
    ["4.10.90", "Despesas de banco", "DESPESA", ["Tarifas bancárias"]],
  ] as const) {
    const pai = await prisma.categoriaFinanceira.create({ data: { id: id(), empresaId, nome: grupo, codigo, tipo, grupo: true } });
    for (const nome of nomes) cat.set(nome, (await prisma.categoriaFinanceira.create({ data: { id: id(), empresaId, nome, tipo, grupoId: pai.id } })).id);
  }
  const centro = new Map<string, string>();
  for (const nome of ["Obra Serra Azul", "Contratos Norte"]) centro.set(nome, (await prisma.centroCusto.create({ data: { id: id(), empresaId, nome, codigo: `RB-${nome[0]}` } })).id);

  // ── contas a receber: baixada, vencida, a vencer, perda, e a que recebe em outro mês pela previsão ──
  type Receber = {
    descricao: string; valor: number; venc: Date; categoria: string; centro?: string; clienteId?: string; baixa?: Date; previsao?: Date; competencia?: Date;
    orcamentoId?: string; medicaoId?: string; perda?: Date; retido?: number; semConta?: boolean; tarifa?: number;
  };
  let cr = 0;
  async function receber(c: Receber) {
    const liquido = c.valor - (c.retido ?? 0);
    const conta = await prisma.contaReceber.create({
      data: {
        id: id(), empresaId, clienteId: c.clienteId ?? hotel.id, numero: `RB-R${String(++cr).padStart(3, "0")}`, descricao: c.descricao, valor: dec(liquido),
        status: c.perda ? "PERDA" : c.baixa ? "RECEBIDO" : "A_RECEBER", dataVencimento: c.venc, dataCompetencia: c.competencia ?? c.venc, previsaoRecebimento: c.previsao,
        dataRecebimento: c.baixa, valorRecebido: dec(c.baixa ? liquido : 0), formaPagamento: "PIX", categoriaId: cat.get(c.categoria), centroCustoId: c.centro ? centro.get(c.centro) : null,
        contaBancariaId: c.semConta ? null : banco.id, orcamentoId: c.orcamentoId, medicaoId: c.medicaoId,
        ...(c.perda && { perdaEm: c.perda, motivoPerda: "Cliente encerrou as atividades", valorPerda: dec(liquido), perdaPorId: gestora.id }),
        ...(c.retido && { retIssAliquota: dec(5), valorRetencoes: dec(c.retido), valorBruto: dec(c.valor) }),
      },
    });
    if (c.baixa) await prisma.contaReceberRecebimento.create({ data: { id: id(), empresaId, contaReceberId: conta.id, valor: dec(liquido), tarifa: dec(c.tarifa ?? 0), data: c.baixa, formaPagamento: "PIX", contaBancariaId: banco.id, usuarioId: gestora.id } });
    return conta;
  }
  // Vence em março, com previsão em maio: uma já recebida (o Previsto continua em maio) e outra em aberto
  await receber({ descricao: "Locação de climatizador, 1º lote", valor: 1700, venc: data(3, 10), previsao: data(5, 20), baixa: data(5, 21), categoria: "Locação de climatizador", centro: "Obra Serra Azul" });
  await receber({ descricao: "Locação de climatizador, 2º lote", valor: 830, venc: data(3, 12), previsao: data(5, 25), categoria: "Locação de climatizador", centro: "Contratos Norte" });
  for (const n of [-95, -62, -33]) {
    await receber({ descricao: "Assistência técnica mensal", valor: 2600, venc: dia(n), baixa: dia(n), categoria: "Venda de serviços técnicos", centro: "Contratos Norte", clienteId: atrium.id });
    await receber({ descricao: "Rendimento da aplicação", valor: 95.4, venc: dia(n), baixa: dia(n), categoria: "Rendimento de aplicação" });
  }
  await receber({ descricao: "Higienização do bloco B", valor: 1480, venc: dia(-4), categoria: "Venda de serviços técnicos", centro: "Obra Serra Azul" });
  await receber({ descricao: "Peças entregues no balcão", valor: 640, venc: dia(3), competencia: dia(-3), categoria: "Venda de peças", centro: "Contratos Norte", clienteId: atrium.id });
  await receber({ descricao: "Serviço em loja fechada", valor: 510, venc: dia(-40), perda: dia(-5), categoria: "Venda de serviços técnicos", centro: "Obra Serra Azul" });

  // O recebimento com tarifa: o valor bruto e o líquido da Posição de contas só diferem com ela
  await receber({ descricao: "Visita técnica avulsa", valor: 300, tarifa: 12.5, venc: dia(-1), baixa: dia(-1), categoria: "Venda de serviços técnicos", centro: "Contratos Norte" });
  // A segunda retenção, em outra categoria, centro e sem conta: com uma nota só, Retenções não teria o que filtrar
  await receber({ descricao: "Adequação da casa de máquinas", valor: 800, retido: 40, venc: dia(-12), categoria: "Locação de climatizador", centro: "Obra Serra Azul", semConta: true });

  // ── vendas com itens: o desconto é só dos serviços (no orçamento e na fatura feita de outro orçamento) ──
  const servico = await prisma.servico.findFirstOrThrow({ where: { empresaId, nome: "Limpeza química de serpentina" }, select: { id: true, nome: true } });
  async function orcamento(codigo: string, nome: string, clienteId: string, criado: Date) {
    return prisma.orcamento.create({
      data: {
        id: id(), empresaId, codigo, nome, clienteId, criadoPorId: gestora.id, vendedorId: gestora.id, tokenPublico: `${MARCA}-${codigo}`, status: "APROVADO", validadeEm: dia(20),
        totalServicos: dec(1000), totalProdutos: dec(500), descontoServicos: dec(100), desconto: dec(100), totalGeral: dec(1400), criadoEm: criado, enviadoEm: criado, visualizadoEm: criado, assinadoEm: criado, assinadoPor: "Responsável do cliente",
        servicos: { create: [{ descricao: servico.nome, quantidade: dec(4), valorUnitario: dec(250), valorTotal: dec(1000), servicoId: servico.id }] },
        produtos: { create: [{ descricao: bomba.nome, quantidade: dec(2), valorUnitario: dec(250), valorTotal: dec(500), produtoId: bomba.id }] },
      },
    });
  }
  const o1 = await orcamento("RB-O01", "Limpeza química com troca das bombas", hotel.id, dia(-20));
  await receber({ descricao: "Limpeza química com troca das bombas", valor: 1400, venc: dia(-18), baixa: dia(-17), categoria: "Venda de serviços técnicos", centro: "Obra Serra Azul", orcamentoId: o1.id });
  const o2 = await orcamento("RB-O02", "Revisão das casas de máquinas", atrium.id, dia(-34));
  // As bombas da fatura foram usadas nesta OS: a Margem por OS mostra a receita só delas
  const ordem = await prisma.ordemServico.create({ data: { id: id(), empresaId, numero: "RB-OS01", clienteId: atrium.id, criadoPorId: gestora.id, descricao: "Troca das bombas de dreno", criadoEm: dia(-33) } });
  const fatura = await prisma.medicao.create({
    data: {
      id: id(), empresaId, clienteId: atrium.id, vendedorId: gestora.id, numero: "RB-F01", tipo: "FATURA_UNICA", status: "NF_EMITIDA", avulsa: true, ano: dia(-32).getUTCFullYear(), mes: dia(-32).getUTCMonth() + 1,
      descricao: "Revisão das casas de máquinas", valorTotal: dec(1500), descontoValor: dec(100), valorLiquido: dec(1400), retIssAliquota: dec(5), valorRetencoes: dec(46.67), dataVencimento: dia(-2), tokenPublico: `${MARCA}-F01`, criadoEm: dia(-32),
      itens: { create: [
        { tipo: "SERVICO", servicoId: servico.id, descricao: servico.nome, quantidade: dec(4), valorUnitario: dec(250), valorTotal: dec(1000), orcamentoId: o2.id, ordem: 0 },
        { tipo: "PRODUTO", produtoId: bomba.id, descricao: bomba.nome, quantidade: dec(2), valorUnitario: dec(250), valorTotal: dec(500), orcamentoId: o2.id, ordemServicoId: ordem.id, ordem: 1 },
      ] },
    },
  });
  const daFatura = await receber({ descricao: "Revisão das casas de máquinas", valor: 1400, retido: 46.67, venc: dia(-2), competencia: dia(-32), categoria: "Venda de serviços técnicos", centro: "Contratos Norte", clienteId: atrium.id, medicaoId: fatura.id });
  await prisma.notaFiscal.create({
    data: {
      id: id(), empresaId, clienteId: atrium.id, medicaoId: fatura.id, contaReceberId: daFatura.id, origem: "MEDICAO", ambiente: "PRODUCAO", status: "CONCLUIDO", grupo: "SERVICO", numero: "88001", rpsNumero: "88001", rpsSerie: "1",
      codigoLc116: "14.01", aliquotaIss: dec(5), issRetido: true, valorServicos: dec(1400), discriminacao: "Revisão das casas de máquinas", tomadorCpfCnpj: (atrium.cpfCnpj ?? "").replace(/\D/g, ""), tomadorNome: atrium.nome, autorizadaEm: dia(-31), criadoEm: dia(-31),
    },
  });

  // ── contas a pagar em cada linha da DRE ──
  const forn = async (nome: string, raiz: string) => prisma.fornecedor.create({ data: { id: id(), empresaId, nome, documento: cnpjFicticio(raiz) } });
  const [alfa, beta] = [await forn("Alfa Peças para Refrigeração", "554411220001"), await forn("Beta Componentes Elétricos", "554411330001")];
  let cp = 0;
  async function pagar(c: { fornecedor: { id: string; nome: string }; descricao: string; valor: number; venc: Date; categoria: string; centro?: string; baixa?: Date; notaCompraId?: string }) {
    const conta = await prisma.contaPagar.create({
      data: {
        id: id(), empresaId, numero: `RB-P${String(++cp).padStart(3, "0")}`, fornecedorId: c.fornecedor.id, fornecedor: c.fornecedor.nome, descricao: c.descricao, valorTotal: dec(c.valor), valorPago: dec(c.baixa ? c.valor : 0), saldoRestante: dec(c.baixa ? 0 : c.valor),
        status: c.baixa ? "PAGO_TOTAL" : "PENDENTE", dataVencimento: c.venc, dataCompetencia: c.venc, dataPagamento: c.baixa, formaPagamento: "BOLETO", categoriaId: cat.get(c.categoria), centroCustoId: c.centro ? centro.get(c.centro) : null, contaBancariaId: banco.id, notaCompraId: c.notaCompraId,
      },
    });
    if (c.baixa) await prisma.pagamentoContaPagar.create({ data: { contaPagarId: conta.id, valor: dec(c.valor), dataPagamento: c.baixa, formaPagamento: "BOLETO", contaBancariaId: banco.id } });
  }
  for (const n of [-92, -61, -31]) {
    await pagar({ fornecedor: beta, descricao: "Conta de energia da sede", valor: 730, venc: dia(n), baixa: dia(n), categoria: "Energia elétrica", centro: "Contratos Norte" });
    await pagar({ fornecedor: beta, descricao: "Tarifas do banco", valor: 48.9, venc: dia(n), baixa: dia(n), categoria: "Tarifas bancárias" });
    await pagar({ fornecedor: beta, descricao: "Guia do Simples Nacional", valor: 390, venc: dia(n), baixa: dia(n), categoria: "Simples Nacional" });
  }
  await pagar({ fornecedor: beta, descricao: "Energia do canteiro", valor: 215, venc: dia(-6), categoria: "Energia elétrica", centro: "Obra Serra Azul" });

  // ── notas de compra lançadas, com desconto de R$ 60 na primeira ──
  for (const [k, n] of [{ f: alfa, d: -36, itens: [[bomba, 4, 210], [contatora, 6, 90]] as const, total: 1320 }, { f: beta, d: -9, itens: [[contatora, 5, 92]] as const, total: 460 }].entries()) {
    const nota = await prisma.notaCompra.create({
      data: {
        id: id(), empresaId, fornecedorId: n.f.id, chaveAcesso: `9999${String(k + 1).padStart(40, "0")}`, numero: `7700${k + 1}`, serie: "1", dataEmissao: dia(n.d), valorTotal: dec(n.total), status: "LANCADA", xml: "<nota/>", emitenteNome: n.f.nome, emitenteCnpj: n.f.documento!,
        categoriaId: cat.get("Compra de peças"), centroCustoId: centro.get("Obra Serra Azul"), usuarioId: gestora.id, lancadaEm: dia(n.d), criadoEm: dia(n.d),
        itens: { create: n.itens.map(([p, qtd, unit], i) => ({ numeroItem: i + 1, codigoFornecedor: `RB${k}${i}`, descricaoFornecedor: p.nome, unidade: p.unidade ?? "un", quantidade: dec(qtd), valorUnitario: dec(unit), valorTotal: dec(qtd * unit), produtoId: p.id })) },
      },
    });
    await pagar({ fornecedor: n.f, descricao: `Nota de compra 7700${k + 1}`, valor: n.total, venc: dia(n.d + 5), baixa: dia(n.d + 5), categoria: "Compra de peças", centro: "Obra Serra Azul", notaCompraId: nota.id });
  }

  // ── transferência entre contas (Fluxo) e entre locais de estoque (Histórico do produto) ──
  const caixa = await prisma.contaBancaria.create({ data: { id: id(), empresaId, nome: "Caixa da oficina", banco: "Dinheiro" } });
  await prisma.transferenciaConta.create({ data: { id: id(), empresaId, contaOrigemId: banco.id, contaDestinoId: caixa.id, data: dia(-1), valor: dec(350), descricao: "Reforço do caixa da oficina", criadoPorId: gestora.id } });
  await prisma.transferenciaConta.create({ data: { id: id(), empresaId, contaOrigemId: banco.id, contaDestinoId: caixa.id, data: dia(-45), valor: dec(200), descricao: "Reforço do caixa da oficina", criadoPorId: gestora.id } });
  const local = async (nome: string, principal: boolean) => (await prisma.localEstoque.findFirst({ where: { empresaId, ...(principal ? { principal: true } : { nome }) } }))
    ?? prisma.localEstoque.create({ data: { empresaId, nome, principal, padrao: principal } });
  const [de, para] = [await local("Almoxarifado", true), await local("Depósito da obra", false)];
  await prisma.estoqueTransferenciaLocal.create({ data: { id: id(), empresaId, produtoId: contatora.id, deLocalId: de.id, paraLocalId: para.id, quantidade: dec(2), data: dia(-1), criadoPorId: gestora.id } });

  // ── agendador, relatório personalizado e custo de pessoal ──
  for (const [nome, relatorios, d] of [["Contas da semana", ["relacao-contas"], -12], ["Resultado do mês", ["dre"], -30]] as const) {
    await prisma.agendamentoRelatorio.create({
      data: { id: id(), empresaId, nome, relatorios: [...relatorios], itens: relatorios.map((r) => ({ id: r, periodo: "mes-anterior" })), formato: "PDF", frequencia: "MENSAL", intervalo: 1, diaMes: 5, destinatarios: ["financeiro@polarclima.exemplo"], responsavelId: gestora.id, responsavelNome: gestora.nome, criadoEm: dia(d) },
    });
  }
  await prisma.relatorioPersonalizado.create({ data: { id: id(), empresaId, criadoPorId: gestora.id, nome: "Vendas mês a mês da diretoria", relatorioId: "vendas-mes", url: "/financeiro/relatorios/consulta?modelo=vendas-mes" } });
  for (const t of await prisma.tecnico.findMany({ where: { empresaId }, orderBy: { nome: "asc" }, take: 3, select: { id: true } })) {
    if (!(await prisma.colaboradorFolha.findUnique({ where: { colaboradorId: t.id } }))) await prisma.colaboradorFolha.create({ data: { id: id(), empresaId, colaboradorId: t.id, regime: "CLT", valeAlimentacao: dec(420) } });
  }
  console.log("Semente dos relatórios pronta.");
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());

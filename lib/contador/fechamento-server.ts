/**
 * O FECHAMENTO DO MÊS para o contador, no servidor: o que o pacote do mês (lib/contador/pacote-server) ganha além das
 * notas, da DRE e da relação de contas.
 *
 *  - `arquivosDoFechamento`: as contas pagas e recebidas no mês (pela data da baixa), o extrato do mês de cada conta
 *    financeira (com o saldo inicial e o final) e os comprovantes: o anexado no pagamento da despesa e os anexos das
 *    contas pagas e recebidas no mês. O arquivo que não vem (armazenamento fora do ar) entra nas pendências;
 *  - `conferenciaDoMes`: as contagens do que falta (lib/contador/fechamento, avisosDoFechamento);
 *  - `lancadosDepoisDeFechar`: o que entrou no mês depois de ele fechar (o resultado que o contador recebeu mudou).
 *
 * Multiempresa: toda consulta filtra pelo `empresaId` de quem pede; os pagamentos e recebimentos pela empresa da conta.
 */

import type { EmpresaDoTimbre } from "@/lib/pdf/timbre";
import { whereFalhaResolvida } from "@/lib/nfse/nota";
import { prisma } from "@/lib/prisma";
import type { ArquivoZip } from "@/lib/zip";
import { lerBytes } from "@/lib/arquivos/servidor";
import { arquivoDeDataUrl } from "@/lib/financeiro/comprovante";
import { extratoDaEmpresa } from "@/lib/financeiro/extrato-server";
import { pessoaDaLinha, ROTULO_SITUACAO_EXTRATO } from "@/lib/financeiro/extrato";
import { categoriaDaConta } from "@/lib/financeiro/categoria";
import { relacaoContasDaEmpresa } from "@/lib/financeiro/relacao-contas-server";
import { folhaOculta } from "@/lib/financeiro/sigilo-folha-server";
import { chipsDaUrl, diasDoMes, niveisDaUrl, rotuloMes, type ParamsRelacao } from "@/lib/financeiro/relacao-contas";
import { desenharRelacaoContas, FORMATOS_PLANILHA, linhasPlanilha, titulosPlanilha } from "@/lib/financeiro/relacao-contas-exportar";
import { desenharTabela, planilhaDaTabela } from "@/lib/relatorios/tabela-exportar";
import type { LinhaTabela, RelatorioTabela } from "@/lib/relatorios/tabela";
import { gerarXlsx } from "@/lib/folha/planilha";
import { WHERE_COM_ARQUIVO, wherePeriodo } from "@/lib/nfse/central";
import { STATUS_VIVOS, whereMedicaoSemNota } from "@/lib/nfse/nota";
import { diaDaDespesa, diaDaReceita } from "@/lib/financeiro/competencia";
import { hrefContaReceber } from "@/lib/financeiro/conta-receber-gestao";
import type { LancamentoDepois, SituacaoDoMes } from "@/lib/financeiro/mes-fechado";
import { hrefContaPagar } from "@/lib/financeiro/movimentos";
import { PAGAMENTOS_COM_ENCARGO, valorLancadoPagar } from "@/lib/financeiro/pagamento-pagar";
import { nomeDoCliente } from "@/lib/financeiro/sem-cliente";
import { faixaDaColuna, ondeCompetenciaDaReceita } from "@/lib/financeiro/movimentos-server";
import { empresaTemModulo } from "@/lib/modulos/catalogo";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { lerPeriodo } from "@/lib/periodo";
import { chaveDiaCivil, chaveHojeBR, partesBR, periodoInstanteBR } from "@/lib/fuso";
import { antesDoFrivo } from "@/lib/faturamento/faturar-mes";
import { contratosJaCobrados } from "@/lib/faturamento/medicao-contrato-server";
import { rotinaAindaCobra } from "@/lib/faturamento/rotina-contratos";
import { nomeDeArquivo, nomeDoComprovante, type ContagensFechamento } from "@/lib/contador/fechamento";

export interface CtxFechamento { empresa: EmpresaDoTimbre; geradoEm: string }

/** A conta financeira que não é cartão de crédito (o tipo é opcional: nulo é conta comum) */
const SEM_CARTAO = [{ tipo: null }, { tipo: { not: "CARTAO_CREDITO" } }];
const STATUS_NFSE_SEM_FIM = ["ENVIANDO", "PROCESSANDO", "REJEITADO", "INTERROMPIDO"];
const STATUS_NFE_SEM_FIM = ["ENVIANDO", "PROCESSANDO", "REJEITADO", "DENEGADO"];

/** As NF-e de produto que valem para o contador: só as de produção (as de homologação são teste) */
export const NFE_DO_PACOTE = (empresaId: string) => ({ empresaId, ambiente: "PRODUCAO", status: { in: ["CONCLUIDO", "CANCELADO"] }, plugnotasId: { not: null } });
export const SELECT_NFSE_DO_PACOTE = { id: true, numero: true, status: true, ambiente: true, plugnotasId: true, origem: true, xmlUrl: true } as const;
export const SELECT_NFE = { id: true, status: true, serie: true, numero: true } as const;

/** As notas emitidas antes do mês e canceladas nele: no pacote do mês delas foram como autorizadas */
export async function canceladasDepoisDoMes(empresaId: string, instante: { gte?: Date; lt?: Date }) {
  const quando = { empresaId, ambiente: "PRODUCAO", status: "CANCELADO", canceladaEm: instante, autorizadaEm: { lt: instante.gte } };
  const [nfse, nfe] = await Promise.all([
    prisma.notaFiscal.findMany({ where: { ...quando, AND: [WHERE_COM_ARQUIVO] }, select: SELECT_NFSE_DO_PACOTE, orderBy: { canceladaEm: "asc" } }),
    prisma.notaFiscalProduto.findMany({ where: { ...quando, plugnotasId: { not: null } }, select: SELECT_NFE, orderBy: { canceladaEm: "asc" } }),
  ]);
  return { nfse, nfe };
}

/** Sem nome nem valor: quem baixou não tem a permissão Custo de pessoal */
export const PENDENCIA_FOLHA = "Comprovantes da folha de pagamento: fora do pacote, pedem a permissão Custo de pessoal";

const brl = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

/** As baixas do mês, pelo dia civil delas, como no Extrato: a do dia 1º é do mês que começa, não do que acabou */
const baixasDoMes = (mes: string) => faixaDaColuna(lerPeriodo(diasDoMes(mes)));

/** As contas financeiras que entram no extrato do mês: as ativas e as inativas que se mexeram no mês */
async function contasDoMes(empresaId: string, mes: string) {
  const noMes = baixasDoMes(mes);
  const contas = await prisma.contaBancaria.findMany({
    where: { empresaId, OR: SEM_CARTAO },
    select: { id: true, nome: true, ativo: true, saldoInicialEm: true },
    orderBy: [{ ativo: "desc" }, { padrao: "desc" }, { nome: "asc" }],
  });
  if (contas.every((c) => c.ativo)) return contas;
  const [pagos, recebidos] = await Promise.all([
    prisma.pagamentoContaPagar.findMany({ where: { contaPagar: { empresaId }, estornadoEm: null, ...noMes("dataPagamento"), contaBancariaId: { not: null } }, select: { contaBancariaId: true }, distinct: ["contaBancariaId"] }),
    prisma.contaReceberRecebimento.findMany({ where: { empresaId, estornadoEm: null, ...noMes("data"), contaBancariaId: { not: null } }, select: { contaBancariaId: true }, distinct: ["contaBancariaId"] }),
  ]);
  const mexidas = new Set([...pagos, ...recebidos].map((p) => p.contaBancariaId));
  return contas.filter((c) => c.ativo || mexidas.has(c.id));
}

/** O extrato do mês de uma conta, como tabela (PDF e planilha): só o que aconteceu, do saldo inicial ao final */
async function extratoDaConta(empresaId: string, conta: { id: string; nome: string }, mes: string, agora: Date, semFolha = false) {
  const dias = diasDoMes(mes);
  const e = await extratoDaEmpresa(empresaId, { de: dias.de, ate: dias.ate, ordem: "asc" }, agora, prisma, { contaTravada: conta.id, semFolha });
  const categorias = await prisma.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true, cor: true, ativo: true } });
  const linhas: LinhaTabela[] = [{ celulas: [brl(dias.de), "Saldo anterior", "", null, e.saldoAnterior], estilo: "secao" }];
  let saldo = e.saldoAnterior, movimentos = 0, naoConciliados = 0;
  for (const l of e.linhas) {
    if (!l.realizada) continue;
    const valor = l.tipo === "SAIDA" ? -l.valor : l.valor;
    saldo = l.saldo;
    // A conta começou no meio do mês (a data do saldo inicial): o saldo de partida aparece na data dele, não como movimento
    if (l.origem === "SALDO_INICIAL") {
      linhas.push({ celulas: [brl(l.dia), "Saldo inicial da conta", "", valor, saldo], estilo: "secao" });
      continue;
    }
    movimentos++;
    if (!l.conciliada) naoConciliados++;
    const pessoa = pessoaDaLinha(l);
    const cat = categoriaDaConta(l, categorias)?.nome;
    linhas.push({
      celulas: [
        brl(l.dia), [l.parcela ? `${l.parcela} - ${l.descricao}` : l.descricao, pessoa].filter(Boolean).join(" · "),
        [ROTULO_SITUACAO_EXTRATO[l.situacao], cat, l.conciliada ? "Conciliada" : null].filter(Boolean).join(" · "), valor, saldo,
      ],
    });
  }
  linhas.push({ celulas: [brl(dias.ate), "Saldo final", "", null, saldo], estilo: "total" });
  const relatorio: RelatorioTabela = {
    titulo: `Extrato - ${conta.nome}`,
    filtros: [`Período: ${rotuloMes(mes)}`, `Conta: ${conta.nome}`, "Só o realizado (o que entrou e saiu da conta)"],
    arquivo: `extrato-${nomeDeArquivo(conta.nome)}-${mes}`,
    secoes: [{
      titulo: "Extrato",
      colunas: [
        { titulo: "Data", largura: 12 }, { titulo: "Descrição", largura: 48 }, { titulo: "Situação", largura: 30 },
        { titulo: "Valor", tipo: "valor" }, { titulo: "Saldo", tipo: "valor" },
      ],
      linhas,
      vazio: "Nenhum movimento neste mês.",
    }],
  };
  return { relatorio, movimentos, naoConciliados };
}

export interface ArquivosDoFechamento {
  arquivos: ArquivoZip[];
  pendencias: string[];
  extratos: number;
  comprovantes: number;
}

/**
 * Os arquivos do fechamento (além das notas, da DRE e da relação pela competência, que o pacote já tinha).
 * `semFolha` (o padrão, como em montarPacote): a relação e os extratos levam a linha "Folha de pagamento" com a soma, e os
 * comprovantes e anexos da folha ficam fora (o arquivo tem o nome e o valor da pessoa), com o aviso no LEIA-ME.
 */
export async function arquivosDoFechamento(empresaId: string, mes: string, agora: Date, ctx: CtxFechamento, semFolha = true): Promise<ArquivosDoFechamento> {
  const noMes = baixasDoMes(mes);
  const arquivos: ArquivoZip[] = [];
  const pendencias: string[] = [];

  // As contas pagas e recebidas no mês, pela data da baixa
  const params: ParamsRelacao = { mes, filtro: "baixa", lados: ["receber", "pagar"], ...chipsDaUrl({}), ...niveisDaUrl({}) };
  const relacao = await relacaoContasDaEmpresa(empresaId, params, agora, semFolha);
  const { pdf } = await desenharRelacaoContas({ relacao, params, empresa: ctx.empresa, geradoEm: ctx.geradoEm });
  arquivos.push({ nome: `relatorios/contas-pagas-e-recebidas-${mes}.pdf`, bytes: pdf });
  const planilha = gerarXlsx([{ nome: "Pagas e recebidas", linhas: [titulosPlanilha(params), ...linhasPlanilha(relacao)], larguras: [18, 40, 32, 16, 16, 18, 16, 20, 16], formatos: FORMATOS_PLANILHA }]);
  arquivos.push({ nome: `relatorios/contas-pagas-e-recebidas-${mes}.xlsx`, bytes: new Uint8Array(planilha) });

  // O extrato de cada conta financeira
  const contas = await contasDoMes(empresaId, mes);
  for (const c of contas) {
    const { relatorio } = await extratoDaConta(empresaId, c, mes, agora, semFolha);
    const { pdf: p } = await desenharTabela({ relatorio, empresa: ctx.empresa, geradoEm: ctx.geradoEm });
    arquivos.push({ nome: `extratos/${relatorio.arquivo}.pdf`, bytes: p });
    arquivos.push({ nome: `extratos/${relatorio.arquivo}.xlsx`, bytes: new Uint8Array(planilhaDaTabela(relatorio, ctx.geradoEm)) });
  }

  // Comprovantes: o do pagamento da despesa e os anexos das contas pagas e recebidas no mês
  let comprovantes = 0;
  const todosPagamentos = await prisma.pagamentoContaPagar.findMany({
    where: { contaPagar: { empresaId }, estornadoEm: null, ...noMes("dataPagamento") },
    select: {
      id: true, dataPagamento: true, comprovante: true, contaPagarId: true,
      contaPagar: { select: { descricao: true, fornecedor: true, _count: { select: { anexos: true } } } },
    },
    orderBy: { dataPagamento: "asc" },
  });
  const folha = await folhaOculta(empresaId, semFolha);
  const pagamentos = todosPagamentos.filter((p) => !folha.has(p.contaPagarId));
  if (todosPagamentos.some((p) => folha.has(p.contaPagarId) && (p.comprovante || p.contaPagar._count.anexos))) pendencias.push(PENDENCIA_FOLHA);
  for (const p of pagamentos) {
    if (!p.comprovante) continue;
    const a = arquivoDeDataUrl(p.comprovante);
    const pessoa = p.contaPagar.fornecedor;
    if (!a) { pendencias.push(`Comprovante do pagamento de ${p.contaPagar.descricao} (${brl(chaveDiaCivil(p.dataPagamento))}): arquivo ilegível`); continue; }
    arquivos.push({ nome: `comprovantes/pagas/${nomeDoComprovante({ dia: chaveDiaCivil(p.dataPagamento), pessoa, descricao: p.contaPagar.descricao, tipo: a.tipo, sufixo: "comprovante" })}`, bytes: new Uint8Array(a.bytes) });
    comprovantes++;
  }
  const idsPagas = [...new Set(pagamentos.map((p) => p.contaPagarId))];
  const diaPago = new Map(pagamentos.map((p) => [p.contaPagarId, chaveDiaCivil(p.dataPagamento)]));
  if (idsPagas.length) {
    const anexos = await prisma.contaPagarAnexo.findMany({
      where: { empresaId, contaPagarId: { in: idsPagas } },
      select: { id: true, nome: true, tipo: true, conteudo: true, chaveArquivo: true, contaPagarId: true, contaPagar: { select: { descricao: true, fornecedor: true } } },
      orderBy: { criadoEm: "asc" },
    });
    for (const a of anexos) {
      const bytes = await lerBytes(a);
      const pessoa = a.contaPagar.fornecedor;
      if (!bytes) { pendencias.push(`Anexo "${a.nome}" da despesa ${a.contaPagar.descricao}: arquivo indisponível agora`); continue; }
      arquivos.push({ nome: `comprovantes/pagas/${nomeDoComprovante({ dia: diaPago.get(a.contaPagarId)!, pessoa, descricao: a.contaPagar.descricao, tipo: a.tipo, sufixo: a.nome.replace(/\.[^.]+$/, "") })}`, bytes });
      comprovantes++;
    }
  }
  const recebimentos = await prisma.contaReceberRecebimento.findMany({
    where: { empresaId, estornadoEm: null, ...noMes("data") },
    select: { contaReceberId: true, data: true },
    orderBy: { data: "asc" },
  });
  const diaRecebido = new Map(recebimentos.map((r) => [r.contaReceberId, chaveDiaCivil(r.data)]));
  if (diaRecebido.size) {
    const anexos = await prisma.contaReceberAnexo.findMany({
      where: { empresaId, contaReceberId: { in: [...diaRecebido.keys()] } },
      select: { id: true, nome: true, tipo: true, conteudo: true, chaveArquivo: true, contaReceberId: true, contaReceber: { select: { descricao: true, cliente: { select: { nome: true, nomeFantasia: true } } } } },
      orderBy: { criadoEm: "asc" },
    });
    for (const a of anexos) {
      const bytes = await lerBytes(a);
      const pessoa = a.contaReceber.cliente?.nomeFantasia || a.contaReceber.cliente?.nome;
      if (!bytes) { pendencias.push(`Anexo "${a.nome}" da receita ${a.contaReceber.descricao}: arquivo indisponível agora`); continue; }
      arquivos.push({ nome: `comprovantes/recebidas/${nomeDoComprovante({ dia: diaRecebido.get(a.contaReceberId)!, pessoa, descricao: a.contaReceber.descricao, tipo: a.tipo, sufixo: a.nome.replace(/\.[^.]+$/, "") })}`, bytes });
      comprovantes++;
    }
  }

  return { arquivos, pendencias, extratos: contas.length, comprovantes };
}

/**
 * A receita de serviço do mês (pela competência, como na DRE) sem NFS-e. A fatura sem nota segue a regra do sino e da
 * central (whereMedicaoSemNota). A mensalidade que o cliente pagou antes do dia de faturar não passa pela fatura: a
 * rotina a encerra sem emitir a nota do contrato. Com a NFS-e desligada nos módulos, nada a conferir.
 */
async function receitasSemNota(empresaId: string, mes: string) {
  if (!empresaTemModulo(await modulosDesligados(empresaId), "fiscal")) return { faturas: 0, mensalidades: 0 };
  const dias = diasDoMes(mes);
  const [ano, m] = mes.split("-").map(Number);
  const [contas, antecipadas] = await Promise.all([
    prisma.contaReceber.findMany({
      // A fatura sem nota tem a cobrança ainda prevista, e ela já conta na DRE pela competência
      where: { empresaId, excluidaEm: null, status: { not: "CANCELADO" }, medicao: { status: "PC_RECEBIDO", ...whereMedicaoSemNota() }, AND: [ondeCompetenciaDaReceita(lerPeriodo(dias))] },
      select: { medicaoId: true, dataCompetencia: true, dataVencimento: true, criadoEm: true, refAno: true, refMes: true },
    }),
    prisma.contaReceber.findMany({
      where: {
        empresaId, excluidaEm: null, status: { notIn: ["CANCELADO", "PREVISTO"] }, medicaoId: null, refAno: ano, refMes: m, notasFiscais: { none: { status: { in: [...STATUS_VIVOS] } } },
        contrato: { emitirNfseAuto: true, execucoesFaturamento: { some: { refAno: ano, refMes: m, situacao: "CANCELADA" } } },
      },
      select: { contratoId: true }, distinct: ["contratoId"],
    }),
  ]);
  return { faturas: new Set(contas.filter((c) => diaDaReceita(c).slice(0, 7) === mes).map((c) => c.medicaoId)).size, mensalidades: antecipadas.length };
}

/** As mensalidades do contrato automático ativo que a rotina diária não vai mais cobrar: só saem pelo Faturar o mês */
async function mensalidadesForaDaRotina(empresaId: string, ano: number, mes: number, agora: Date): Promise<number> {
  const contratos = await prisma.contrato.findMany({
    where: {
      empresaId, status: "ATIVO", faturamentoAutomatico: true,
      contasReceber: { some: { excluidaEm: null, status: "PREVISTO", medicaoId: null, lancamentoId: null, refAno: ano, refMes: mes, valor: { gt: 0 } } },
    },
    select: {
      id: true, dataInicio: true, dataFim: true, periodicidade: true, intervaloMeses: true, diaFaturamento: true, diaFixoMes: true, diaVencimento: true, atualizadoEm: true, criadoEm: true,
      cliente: { select: { diaFaturamento: true } },
    },
  });
  if (!contratos.length) return 0;
  const ids = contratos.map((c) => c.id);
  const [execucoes, cobrados] = await Promise.all([
    prisma.faturamentoContratoExecucao.findMany({ where: { empresaId, contratoId: { in: ids }, refAno: ano, refMes: mes }, select: { contratoId: true, situacao: true, medicao: { select: { status: true } } } }),
    contratosJaCobrados(prisma, ids, ano, mes),
  ]);
  const porContrato = new Map(execucoes.map((e) => [e.contratoId, e]));
  const p = partesBR(agora), hoje = { ano: p.ano, mes: p.mes + 1, dia: p.dia };
  return contratos.filter((c) => !antesDoFrivo(c.criadoEm, { ano, mes }) && !cobrados.has(c.id) && !rotinaAindaCobra(c, porContrato.get(c.id), { ano, mes }, hoje, c.cliente.diaFaturamento)).length;
}

/** As contagens do que falta no mês (a tela mostra antes de baixar; o LEIA-ME repete) */
export async function conferenciaDoMes(empresaId: string, mes: string, agora: Date = new Date()): Promise<ContagensFechamento> {
  const dias = diasDoMes(mes);
  const [ano, m] = mes.split("-").map(Number);
  const instante = periodoInstanteBR(dias.de, dias.ate)!;
  const noMes = baixasDoMes(mes);
  const periodo = wherePeriodo({ gte: instante.gte ?? null, lt: instante.lt ?? null });
  const emTeste = { empresaId, ambiente: "HOMOLOGACAO", status: "CONCLUIDO", ...periodo };
  const [pagamentos, recebimentos, nfseComProblema, recebidasSemXml, contas, importadas, nfeComProblema, nfseTeste, nfeTeste, depois, notaForaDoFrivo, semNota, aFaturar, reabriu, enviou] = await Promise.all([
    prisma.pagamentoContaPagar.findMany({
      where: { contaPagar: { empresaId }, estornadoEm: null, ...noMes("dataPagamento") },
      select: { comprovante: true, contaPagarId: true, contaPagar: { select: { categoriaId: true, _count: { select: { anexos: true } } } } },
    }),
    prisma.contaReceberRecebimento.findMany({
      where: { empresaId, estornadoEm: null, ...noMes("data") },
      select: { contaReceberId: true, contaReceber: { select: { categoriaId: true, categoria: true } } },
    }),
    prisma.notaFiscal.count({ where: { empresaId, ambiente: "PRODUCAO", status: { in: STATUS_NFSE_SEM_FIM }, criadoEm: instante, NOT: whereFalhaResolvida() } }),
    prisma.notaRecebida.count({ where: { empresaId, ambiente: "PRODUCAO", dataEmissao: instante, xml: null } }),
    prisma.contaBancaria.findMany({ where: { empresaId, ativo: true, OR: SEM_CARTAO }, select: { id: true, nome: true, saldoInicialEm: true } }),
    prisma.extratoImportacao.findMany({ where: { empresaId }, select: { contaBancariaId: true }, distinct: ["contaBancariaId"] }),
    prisma.notaFiscalProduto.count({ where: { empresaId, ambiente: "PRODUCAO", status: { in: STATUS_NFE_SEM_FIM }, criadoEm: instante } }),
    prisma.notaFiscal.count({ where: emTeste }),
    prisma.notaFiscalProduto.count({ where: emTeste }),
    canceladasDepoisDoMes(empresaId, instante),
    // A nota emitida pelo Frivo grava o endereço dela no próprio sistema; a registrada à mão, não
    prisma.medicaoNf.count({ where: { emitidaEm: instante, medicao: { empresaId, status: { not: "CANCELADA" } }, OR: [{ url: null }, { NOT: { url: { startsWith: "/api/fiscal/notas/" } } }] } }),
    receitasSemNota(empresaId, mes),
    // A mensalidade que ninguém faturou, pelos contratos do Faturar o mês (contratosQueCobram): a do contrato suspenso ou
    // encerrado com a parcela do mês em aberto também. A do automático ativo é da rotina diária, que não olha os parados.
    // O mês anterior à entrada do contrato no Frivo fica de fora: o sistema anterior pode já ter cobrado (antesDoFrivo)
    prisma.contaReceber.findMany({
      where: { empresaId, excluidaEm: null, status: "PREVISTO", medicaoId: null, lancamentoId: null, refAno: ano, refMes: m, valor: { gt: 0 },
        contrato: { OR: [{ status: "ATIVO", faturamentoAutomatico: false }, { status: { notIn: ["ATIVO", "CANCELADO"] } }] } },
      select: { contrato: { select: { criadoEm: true } } }, distinct: ["contratoId"],
    }),
    prisma.financeiroFechamento.findFirst({ where: { empresaId, competencia: mes, acao: "REABRIR" }, orderBy: { criadoEm: "desc" }, select: { criadoEm: true } }),
    prisma.pacoteContadorEnvio.findFirst({ where: { empresaId, competencia: mes, situacao: { in: ["ENVIADO", "PARCIAL"] } }, orderBy: { criadoEm: "desc" }, select: { criadoEm: true } }),
  ]);

  // Despesa paga sem comprovante: nenhum pagamento dela no mês com comprovante, e a conta sem anexo
  const porConta = new Map<string, boolean>();
  for (const p of pagamentos) porConta.set(p.contaPagarId, (porConta.get(p.contaPagarId) ?? false) || !!p.comprovante || p.contaPagar._count.anexos > 0);
  const pagasSemComprovante = [...porConta.values()].filter((tem) => !tem).length;

  const semCatPagar = new Set(pagamentos.filter((p) => !p.contaPagar.categoriaId).map((p) => p.contaPagarId));
  const semCatReceber = new Set(recebimentos.filter((r) => !r.contaReceber.categoriaId && !r.contaReceber.categoria).map((r) => r.contaReceberId));

  // Não conciliado: só nas contas que já usam a conciliação (com extrato do banco importado)
  let naoConciliados = 0;
  const comConciliacao = new Set(importadas.map((i) => i.contaBancariaId));
  for (const c of contas.filter((x) => comConciliacao.has(x.id))) naoConciliados += (await extratoDaConta(empresaId, c, mes, agora)).naoConciliados;

  return {
    mesAberto: mes >= chaveHojeBR(0, agora).slice(0, 7),
    pagasSemComprovante,
    semCategoria: semCatPagar.size + semCatReceber.size,
    nfseComProblema,
    nfeComProblema,
    emHomologacao: nfseTeste + nfeTeste,
    canceladasDepois: depois.nfse.length + depois.nfe.length,
    notaForaDoFrivo,
    faturasSemNota: semNota.faturas,
    mensalidadesSemNota: semNota.mensalidades,
    mensalidadesAFaturar: aFaturar.filter((c) => c.contrato && !antesDoFrivo(c.contrato.criadoEm, { ano, mes: m })).length + (await mensalidadesForaDaRotina(empresaId, ano, m, agora)),
    enviadoAntesDeReabrir: !!reabriu && !!enviou && enviou.criadoEm < reabriu.criadoEm,
    recebidasSemXml,
    naoConciliados,
    contasSemSaldoInicial: contas.filter((c) => !c.saldoInicialEm).length,
  };
}

const reaisDe = (centavos: number) => centavos / 100;
const centavosDe = (v: unknown) => Math.round(Number(v ?? 0) * 100);

/**
 * O que entrou no mês depois do último fechamento (à mão ou pelo envio ao contador), do mais recente para o mais antigo.
 * O pacote enviado de novo leva tudo, e a lista recomeça. Um item por lançamento: o parcelado, com a soma das parcelas.
 * O valor é o do lançamento, como na DRE: os juros, a multa e o desconto do pagamento ficam no mês do pagamento.
 * A conta que nasce da renegociação não é resultado novo. `semFolha`: sem as contas de folha.
 */
export async function lancadosDepoisDeFechar(empresaId: string, situacao: SituacaoDoMes, op: { semFolha?: boolean } = {}): Promise<LancamentoDepois[]> {
  if (!situacao.fechado) return [];
  const { mes } = situacao;
  const novos = { empresaId, criadoEm: { gt: new Date(situacao.historico[0].em) }, status: { not: "CANCELADO" as const }, AND: [ondeCompetenciaDaReceita(lerPeriodo(diasDoMes(mes)))] };
  const BASE = { id: true, numero: true, descricao: true, status: true, dataCompetencia: true, dataVencimento: true, criadoEm: true, refAno: true, refMes: true } as const;
  const [receitas, despesas, folha] = await Promise.all([
    prisma.contaReceber.findMany({
      where: { ...novos, lancamentoId: null, excluidaEm: null, renegociadas: { none: {} } },
      select: {
        ...BASE, valor: true, cliente: { select: { nome: true, nomeFantasia: true } },
        parcelas: { where: { excluidaEm: null, status: { not: "CANCELADO" } }, select: { valor: true } },
        eventos: { where: { tipo: "CRIADA" }, select: { usuario: { select: { nome: true } } }, take: 1 },
      },
    }),
    prisma.contaPagar.findMany({
      where: novos, orderBy: [{ criadoEm: "asc" }, { numero: "asc" }],
      select: { ...BASE, valorTotal: true, pagamentos: PAGAMENTOS_COM_ENCARGO, lancamentoId: true, fornecedor: true, fornecedorCadastro: { select: { nome: true } }, criadoPor: { select: { nome: true } } },
    }),
    folhaOculta(empresaId, op.semFolha),
  ]);
  const saida = new Map<string, LancamentoDepois>();
  for (const c of receitas) {
    if (diaDaReceita(c).slice(0, 7) !== mes) continue;
    const valor = c.status === "PARCELADO" ? c.parcelas.reduce((s, p) => s + centavosDe(p.valor), 0) : centavosDe(c.valor);
    saida.set(c.id, {
      id: c.id, tipo: "RECEITA", numero: c.numero, descricao: c.descricao, pessoa: nomeDoCliente(c.cliente), valor: reaisDe(valor),
      em: c.criadoEm.toISOString(), quem: c.eventos[0]?.usuario?.nome ?? null, href: hrefContaReceber(c.id),
    });
  }
  for (const c of despesas) {
    if (diaDaDespesa(c).slice(0, 7) !== mes || folha.has(c.id)) continue;
    const raiz = c.lancamentoId ?? c.id, ja = saida.get(raiz), valor = valorLancadoPagar(c);
    if (ja) { ja.valor = reaisDe(centavosDe(ja.valor) + centavosDe(valor)); continue; }
    saida.set(raiz, {
      id: raiz, tipo: "DESPESA", numero: c.lancamentoId ? c.numero.replace(/\/\d+$/, "") : c.numero, descricao: c.descricao,
      pessoa: c.fornecedorCadastro?.nome ?? c.fornecedor, valor, em: c.criadoEm.toISOString(), quem: c.criadoPor?.nome ?? null, href: hrefContaPagar(raiz),
    });
  }
  return [...saida.values()].sort((a, b) => b.em.localeCompare(a.em));
}

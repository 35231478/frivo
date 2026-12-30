import { falhaNaRotina } from "@/lib/rotinas/servidor";
import { enquantoDerTempo } from "@/lib/rotinas/tempo";
import { valoresVigentes, valorProprioDaConta } from "@/lib/contratos/valor-parcela-server";
import { detalheSoEstaParcela } from "@/lib/contratos/valor-contrato";
import { mesesDaTroca } from "@/lib/contratos/troca-repeticao";
import { contasDaTroca } from "@/lib/contratos/troca-repeticao-server";
import { empresasComModulo, temModulo } from "@/lib/modulos/servidor";
import { Prisma, type StatusContaReceber } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { soEmUso } from "@/lib/rotinas/servidor";
import { faturamentoDaOrigem, orcamentoJaFaturado, travarParaFaturar } from "@/lib/faturamento-os";
import { aFaturar, chaveMesBR } from "@/lib/financeiro/a-faturar";
import { formatarData, formatarMoeda } from "@/lib/utils";
import { diaCivilPassou, diaCivilUTC, hojeDiaCivil, inicioMesDiaCivil, partesBR } from "@/lib/fuso";
import { calcularVencimento } from "@/lib/medicao-helpers";
import { condVencidaSemAviso, whereListaPagar, whereListaReceber } from "@/lib/listas/filtros";
import { filtrosPainel } from "@/lib/financeiro/painel-links";
import { lerPeriodo } from "@/lib/periodo";
import { PAGAMENTO_VALENDO } from "@/lib/financeiro/pagamento-pagar";
import { saldoPrevisto } from "@/lib/financeiro/fluxo-caixa";
import { linhasMedicaoCompleta, rotuloMedicao, numeroFatura } from "@/lib/faturamento/fatura";
import { cancelarParcelas, faixasDeDias, reajustarParcelas, recebidoNoPeriodo, saldoDoAgregado } from "@/lib/financeiro/parcelas-server";
import { redistribuirRateioDaConta } from "@/lib/financeiro/rateio-receber-server";
import { proximoNumero } from "@/lib/numeracao-server";
import { agendarPush, comLoteDePush, notificarOsCancelada } from "@/lib/push/eventos";
import { travaFaturarOs } from "@/lib/pedido-cliente/server";
import {
  type CobrancaContrato, camposDaCobranca, competenciasDoContrato, contratoCobraNaCompetencia, detalheCancelamento, mudouClassificacao, detalheReaberta, eventoDoContrato, mudancasDaCobranca,
  descricaoDaCobranca, passoCobranca, planoSincronizacao, repeticaoDoPasso, valorMensalDe, vencimentoDaCompetencia,
} from "@/lib/financeiro/contrato-previsao";
import { categoriaDaReceitaId, categoriaPadraoId } from "@/lib/financeiro/plano-categorias-server";
import { soDeProdutos } from "@/lib/financeiro/plano-categorias";
import { mensalidadesDaFatura } from "@/lib/contratos/itens";
import { ErroMesFechado, comMesAberto, exigirMesAberto, mesFechadoDasContas, recusaComo } from "@/lib/financeiro/mes-fechado-server";

type Db = Prisma.TransactionClient | typeof prisma;

/** P2002 = a trava única do banco (C6/C7) pegou uma corrida: a conta já existe */
const ehDuplicada = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

/**
 * Cria (de forma idempotente) uma conta a receber a partir de uma medição.
 * Se já existir conta vinculada à medição, retorna a existente.
 * Trava (b): roda numa transação com a medição TRANCADA — dois "Aprovar" ao mesmo tempo esperam na
 * fila e o segundo encontra a conta do primeiro; o índice único do banco é a última barreira.
 * Trava (c): a previsão (PREVISTO) do orçamento que a medição fatura VIRA a cobrança da medição
 * (em vez de nascer outra conta para o mesmo serviço).
 */
export async function gerarContaReceberDaMedicao(medicaoId: string) {
  try {
    return await prisma.$transaction((tx) => contaDaMedicao(tx, medicaoId), { timeout: 20_000 });
  } catch (e) {
    if (!ehDuplicada(e)) throw e;
    // A corrida de dois "Aprovar": a conta do outro já existe. Sem ela, o P2002 era outra coisa: falha alto (QA-49)
    const conta = await prisma.contaReceber.findFirst({ where: { medicaoId, status: { not: "CANCELADO" } }, orderBy: { criadoEm: "asc" } });
    if (!conta) throw new ErroCobrancaMedicao(MSG_SEM_CONTA);
    return conta;
  }
}

/**
 * QA-49/QA-50: a medição não ganhou a sua conta a receber. Antes, o erro era engolido e a medição seguia aprovada e
 * "paga" sem dinheiro nenhum no caixa; agora a aprovação para, e a mensagem diz por quê.
 */
export class ErroCobrancaMedicao extends Error {}
const MSG_SEM_CONTA = "A conta a receber desta fatura não foi criada. Nada foi aprovado: confira a competência do contrato e tente de novo.";

/**
 * A cobrança da medição dentro da transação de quem a aprova (aprovar e criar a conta são uma coisa só: se a conta
 * não nasce, a aprovação também não acontece).
 */
export async function cobrarMedicaoNaTransacao(tx: Prisma.TransactionClient, medicaoId: string) {
  const conta = await contaDaMedicao(tx, medicaoId);
  if (!conta) throw new ErroCobrancaMedicao(MSG_SEM_CONTA);
  return conta;
}

/** Valor que a conta da medição cobra: valor da nota (líquido de desconto) − retenções marcadas */
export function valorACobrarDaMedicao(m: { valorLiquido: unknown; valorRetencoes?: unknown }) {
  return Math.round((Number(m.valorLiquido) - Number(m.valorRetencoes ?? 0)) * 100) / 100;
}

/** Orçamentos que a medição fatura: direto (item) ou pela OS gerada deles (itens copiados) */
export async function orcamentosDaMedicao(tx: Db, m: { itens: { orcamentoId: string | null; ordemServicoId: string | null }[]; relatorios: { ordemServicoId: string }[] }) {
  const osIds = [...new Set([...m.itens.map((i) => i.ordemServicoId), ...m.relatorios.map((r) => r.ordemServicoId)].filter(Boolean))] as string[];
  const origens = osIds.length
    ? (await tx.ordemServico.findMany({ where: { id: { in: osIds }, orcamentoOrigemId: { not: null } }, select: { orcamentoOrigemId: true } })).map((o) => o.orcamentoOrigemId)
    : [];
  return [...new Set([...m.itens.map((i) => i.orcamentoId), ...origens].filter(Boolean))] as string[];
}

/** Previsões (PREVISTO, ainda sem medição) dos orçamentos que a medição fatura — candidatas a virar a cobrança */
async function previsoesDeOrcamento(tx: Db, m: { id: string; empresaId: string; clienteId: string }, orcamentoIds: string[]) {
  if (!orcamentoIds.length) return [];
  return tx.contaReceber.findMany({
    where: {
      empresaId: m.empresaId, clienteId: m.clienteId, orcamentoId: { in: orcamentoIds }, medicaoId: null, contratoId: null,
      excluidaEm: null, status: "PREVISTO", OR: [{ boletoStatus: null }, { boletoStatus: { not: "EMITIDO" } }],
    },
    orderBy: { criadoEm: "asc" },
  });
}

/** Motivo gravado nas previsões absorvidas (é por ele que o cancelamento da medição as revive) */
export const motivoFaturadaNaMedicao = (numero: string) => `Faturada na medição ${numero}`;

/** As previsões de orçamento cobertas pela conta da medição deixam de valer (o valor está na conta da medição) */
async function absorverPrevisoes(tx: Db, m: { empresaId: string; numero: string }, cobranca: { id: string; numero: string }, previsoes: { id: string }[]) {
  for (const p of previsoes) {
    if (p.id === cobranca.id) continue;
    await tx.contaReceber.update({
      where: { id: p.id },
      data: { status: "CANCELADO", canceladaEm: new Date(), motivoCancelamento: motivoFaturadaNaMedicao(m.numero) },
    });
    await tx.contaReceberEvento.create({
      data: { empresaId: m.empresaId, contaReceberId: p.id, tipo: "CANCELADA", detalhe: `Cobrada na conta ${cobranca.numero} (fatura ${numeroFatura(m.numero)}).` },
    });
  }
}

/** Situações em que a conta não acompanha mais a medição */
const CONTA_FECHADA = ["RECEBIDO", "CANCELADO", "PARCELADO", "PERDA", "RENEGOCIADO"] as const;

type MedicaoParaConta = {
  id: string; empresaId: string; clienteId: string; numero: string; tipo: string; mes: number | null; ano: number | null;
  dataVencimento: Date | null; valorTotal: unknown; valorLiquido: unknown; cliente: { cpfCnpj: string | null } | null;
};

/**
 * QA-33: medição do cliente com MAIS DE UM contrato na competência. Cada contrato fica com a sua conta,
 * com a parte dele: a mensalidade (linha "Contrato N — ..."), os serviços e materiais das OS dele. O que
 * não é de nenhum contrato (orçamentos da fatura única) vai na conta do primeiro. Os valores seguem a
 * proporção do bruto menos o desconto do próprio contrato, para a soma das contas ser o valor a cobrar da medição
 * (desconto e retenções inclusos).
 * Contrato da medição sem conta: nasce a dele; se a competência já tem outra conta (lançada à parte), a parte
 * dele vai numa conta própria, sem a competência, com um aviso para conferir. null = medição de um contrato só.
 */
async function repartirPorContrato(
  tx: Prisma.TransactionClient, m: MedicaoParaConta, alvo: { status: StatusContaReceber; valor: number }, previsoes: { id: string }[],
) {
  if (!m.mes || !m.ano || (m.tipo !== "MENSAL_FIXO" && m.tipo !== "FATURA_UNICA")) return null;
  const { mes, ano } = m;
  const itens = await tx.medicaoItem.findMany({
    where: { medicaoId: m.id },
    select: { descricao: true, quantidade: true, valorTotal: true, ordemServicoId: true, orcamentoId: true, osItemId: true, ordemServico: { select: { contratoId: true } }, osItem: { select: { ordemServico: { select: { contratoId: true } } } } },
    orderBy: { ordem: "asc" },
  });
  const contratos = await tx.contrato.findMany({
    where: { empresaId: m.empresaId, clienteId: m.clienteId },
    select: {
      id: true, numero: true, periodicidade: true, intervaloMeses: true, nfseReferencia: true, descricaoNFSe: true, valorMensal: true, servicoId: true, descontoTipo: true, desconto: true,
      itens: { orderBy: [{ ordem: "asc" }, { criadoEm: "asc" }] },
      categoriaId: true, centroCustoId: true, contaBancariaId: true, formaPagamento: true, observacoesPagamento: true,
    },
  });
  const ligadas = await tx.contaReceber.findMany({ where: { medicaoId: m.id, excluidaEm: null }, orderBy: { criadoEm: "asc" } });
  // As linhas de mensalidade: as que não vieram de OS, orçamento nem material
  const mensais = itens.filter((i) => !i.ordemServicoId && !i.orcamentoId && !i.osItemId);
  const ligados = [...new Set(ligadas.flatMap((c) => (c.contratoId ? [c.contratoId] : [])))];
  const achado = mensalidadesDaFatura(mensais.map((i) => ({ descricao: i.descricao, quantidade: Number(i.quantidade), valorTotal: Number(i.valorTotal) })), contratos, ligados, ano, mes);
  const daLinha = (it: (typeof itens)[number]) => achado.contratoDa[mensais.indexOf(it)] ?? null;

  // Os contratos da medição: os das contas ligadas a ela e os das linhas de mensalidade, nessa ordem
  const daMedicao: string[] = [];
  for (const id of [...ligados, ...itens.map(daLinha)]) if (id && !daMedicao.includes(id)) daMedicao.push(id);
  if (daMedicao.length < 2) return null;

  const bruto = new Map(daMedicao.map((id) => [id, 0]));
  let semContrato = 0;
  for (const it of itens) {
    const id = daLinha(it) ?? it.ordemServico?.contratoId ?? it.osItem?.ordemServico.contratoId ?? null;
    if (id && bruto.has(id)) bruto.set(id, bruto.get(id)! + Number(it.valorTotal));
    else semContrato += Number(it.valorTotal);
  }
  // O desconto de cada contrato é só dele (o que a medição tem a mais segue a proporção). Descontos tirados à mão: só a proporção
  const doDesconto = daMedicao.map((id) => achado.desconto.get(id) ?? 0);
  if (Math.round(doDesconto.reduce((s, v) => s + v, 0) * 100) <= Math.round((Number(m.valorTotal) - Number(m.valorLiquido)) * 100)) {
    daMedicao.forEach((id, k) => bruto.set(id, bruto.get(id)! - doDesconto[k]));
  }
  // Linha de mensalidade com o texto mudado à mão: é dos contratos que ficaram sem linha, pelo valor de cada um. O resto, do primeiro
  const semLinha = ligados.filter((id) => !achado.contratoDa.includes(id)).map((id) => ({ id, valor: Number(contratos.find((c) => c.id === id)?.valorMensal ?? 0) }));
  const valorSemLinha = semLinha.reduce((s, c) => s + c.valor, 0);
  const mudadas = valorSemLinha > 0 ? mensais.reduce((s, it) => (daLinha(it) ? s : s + Number(it.valorTotal)), 0) : 0;
  for (const c of semLinha) if (mudadas) bruto.set(c.id, bruto.get(c.id)! + (mudadas * c.valor) / valorSemLinha);
  bruto.set(daMedicao[0], bruto.get(daMedicao[0])! + semContrato - mudadas);
  const base = [...bruto.values()].reduce((s, v) => s + v, 0);
  if (base <= 0) return null;

  // A conta de cada contrato: a ligada pelo contrato, ou a avulsa que leva a descrição da cobrança dele
  const mm = String(mes).padStart(2, "0");
  const alvos: { conta: { id: string; numero: string; status: string; dataVencimento: Date | null }; parte: number }[] = [];
  let distribuido = 0;
  for (const [i, id] of daMedicao.entries()) {
    const ct = contratos.find((c) => c.id === id)!;
    const descricao = descricaoDaCobranca(ct, ano, mes);
    const parte = i === daMedicao.length - 1
      ? Math.round((alvo.valor - distribuido) * 100) / 100
      : Math.round((alvo.valor * bruto.get(id)!) / base * 100) / 100;
    distribuido += parte;
    let conta = ligadas.find((c) => c.contratoId === id) ?? ligadas.find((c) => !c.contratoId && c.descricao === descricao);
    if (!conta) {
      const ocupada = await tx.contaReceber.findFirst({ where: { contratoId: id, refAno: ano, refMes: mes }, select: { numero: true, status: true } });
      conta = await tx.contaReceber.create({
        data: {
          empresaId: m.empresaId, clienteId: m.clienteId, medicaoId: m.id, descricao, valor: parte, status: alvo.status,
          dataVencimento: m.dataVencimento, clienteCnpj: m.cliente?.cpfCnpj ?? null,
          // PR2: a classificação e o pagamento do contrato (sem categoria no contrato, a padrão)
          ...camposDaCobranca(ct, ct.categoriaId ? null : await categoriaPadraoId(tx, m.empresaId, "CONTRATO")),
          ...(ocupada
            ? { numero: await proximoNumeroContaReceber(m.empresaId, tx), dataCompetencia: competenciaDaFatura(m) }
            : { contratoId: id, refAno: ano, refMes: mes, numero: `${ct.numero}/${ano}${mm}` }),
        },
      });
      if (ocupada) {
        await tx.contaReceberEvento.create({
          data: {
            empresaId: m.empresaId, contaReceberId: conta.id, tipo: "CRIADA",
            detalhe: ocupada.status === "CANCELADO"
              ? `Parte do contrato ${ct.numero} na fatura ${numeroFatura(m.numero)}. A conta ${ocupada.numero} desta competência (${mm}/${ano}) estava cancelada.`
              : `Parte do contrato ${ct.numero} na fatura ${numeroFatura(m.numero)}. A competência ${mm}/${ano} deste contrato já tem a conta ${ocupada.numero}: confira se não é cobrança em dobro.`,
          },
        });
      }
    }
    alvos.push({ conta, parte });
  }

  for (const { conta, parte } of alvos) {
    if ((CONTA_FECHADA as readonly string[]).includes(conta.status)) continue;
    await tx.contaReceber.update({ where: { id: conta.id }, data: { status: alvo.status, valor: parte, dataVencimento: m.dataVencimento ?? conta.dataVencimento } });
  }
  await absorverPrevisoes(tx, m, alvos[0].conta, previsoes);
  return tx.contaReceber.findUnique({ where: { id: alvos[0].conta.id } });
}

/**
 * A competência da cobrança que não ocupa o mês de um contrato (fatura avulsa, Adicional): o mês da fatura, no dia em que
 * ela é gerada; fatura de outro mês, no último dia dele. Sem isto a DRE e a Margem usavam o vencimento, e o serviço de
 * dezembro que vence em janeiro virava receita de janeiro, longe do custo dele.
 */
export function competenciaDaFatura(m: { mes: number | null; ano: number | null }, hoje: Date = hojeDiaCivil()): Date {
  if (!m.mes || !m.ano || (hoje.getUTCFullYear() === m.ano && hoje.getUTCMonth() + 1 === m.mes)) return hoje;
  return diaCivilUTC(m.ano, m.mes, 0);
}

async function contaDaMedicao(tx: Prisma.TransactionClient, medicaoId: string) {
  const m = await tx.medicao.findUnique({ where: { id: medicaoId }, select: { empresaId: true, clienteId: true } });
  if (!m) return null;
  // As contas que a cobrança pode mexer: as da medição e as previsões do cliente que ela pode adotar
  const receber = { OR: [{ medicaoId }, { lancamento: { medicaoId } }, { clienteId: m.clienteId, medicaoId: null, status: "PREVISTO" as const }] };
  return recusaComo((msg) => new ErroCobrancaMedicao(msg), () => comMesAberto(tx, m.empresaId, { receber }, () => contaDaMedicaoSemTrava(tx, medicaoId)));
}

async function contaDaMedicaoSemTrava(tx: Prisma.TransactionClient, medicaoId: string) {
  await tx.$queryRaw`SELECT id FROM medicoes WHERE id = ${medicaoId} FOR UPDATE`;
  const medicao = await tx.medicao.findUnique({
    where: { id: medicaoId },
    include: {
      cliente: { select: { cpfCnpj: true } },
      itens: { select: { orcamentoId: true, ordemServicoId: true, tipo: true } },
      relatorios: { select: { ordemServicoId: true } },
    },
  });
  if (!medicao) return null;

  // Status da conta acompanha o estágio da medição: se a NF já foi emitida,
  // a conta já está liberada para recebimento (corrige o perfil AUTOMATICO,
  // que cria a medição direto em NF_EMITIDA).
  const status =
    medicao.status === "PAGO" ? "RECEBIDO" :
    medicao.status === "NF_EMITIDA" || medicao.status === "BOLETO_GERADO" ? "A_RECEBER" :
    "PREVISTO";
  const valor = valorACobrarDaMedicao(medicao);
  const previsoes = await previsoesDeOrcamento(tx, medicao, await orcamentosDaMedicao(tx, medicao));

  // C6/D3: a previsão do contrato JÁ É a conta da medição mensal — promove em vez de criar
  // outra (fim da cobrança em dobro PREVISTO × medição). Quando for uma só, o valor passa a
  // ser o da medição (cobre desconto e adicionais consolidados).
  const vinculadas = await tx.contaReceber.findMany({
    // Em perda também não acompanha mais a medição (quem desfaz é o "Reverter perda")
    where: { medicaoId, status: { notIn: ["RECEBIDO", "CANCELADO", "PARCELADO", "PERDA", "RENEGOCIADO"] } },
    orderBy: { criadoEm: "asc" },
  });
  // Conta da medição já PARCELADA: a cobrança está nas parcelas — elas acompanham o estágio da medição
  // (previstas → a receber) e o total (reajuste na proporção, se ainda nenhuma se mexeu)
  const parcelada = await tx.contaReceber.findFirst({ where: { medicaoId, status: "PARCELADO", excluidaEm: null } });
  if (parcelada && !vinculadas.length) {
    if (status === "A_RECEBER") await tx.contaReceber.updateMany({ where: { lancamentoId: parcelada.id, status: "PREVISTO" }, data: { status: "A_RECEBER" } });
    if (Number(parcelada.valor) !== valor) await reajustarParcelas(tx, { empresaId: medicao.empresaId, lancamentoId: parcelada.id, novoTotal: valor, motivo: `Valor da ${rotuloMedicao(medicao).replace(/^\S/, (c) => c.toLowerCase())}` });
    return parcelada;
  }
  // QA-33: cliente com mais de um contrato na medição — cada contrato na conta dele, nunca tudo na conta de um só
  if (!medicao.contratoId) {
    const repartida = await repartirPorContrato(tx, medicao, { status, valor }, previsoes);
    if (repartida) return repartida;
  }
  if (vinculadas.length > 0) {
    for (const c of vinculadas) {
      await tx.contaReceber.update({
        where: { id: c.id },
        data: {
          status,
          dataVencimento: medicao.dataVencimento ?? c.dataVencimento,
          ...(vinculadas.length === 1 ? { valor } : {}),
        },
      });      // Rateio (PR 3): o valor novo da conta leva o rateio dela junto, na proporção (sem rateio, nada muda)
      if (vinculadas.length === 1 && Number(c.valor) !== valor) await redistribuirRateioDaConta(tx, { empresaId: medicao.empresaId, contaId: c.id, novoTotal: valor });
    }
    // Uma conta só leva o valor da medição inteira (inclui os orçamentos da fatura única)
    if (vinculadas.length === 1) await absorverPrevisoes(tx, medicao, vinculadas[0], previsoes);
    return tx.contaReceber.findFirst({ where: { medicaoId }, orderBy: { criadoEm: "asc" } });
  }
  const jaRecebida = await tx.contaReceber.findFirst({ where: { medicaoId } });
  if (jaRecebida) return jaRecebida;

  // QA-49: só a cobrança da competência (Mensal fixo, Fatura única) ocupa o mês do contrato. A Adicional é um serviço
  // a mais: nem adota a previsão da mensalidade nem leva o mês (refMes/refAno), senão bate na conta da mensalidade
  const daCompetencia = !!(medicao.contratoId && medicao.mes && medicao.ano && medicao.tipo !== "ADICIONAL");

  // Medição mensal de contrato sem conta ligada ainda: ADOTA a previsão da competência
  // (contrato + mês/ano) em vez de criar uma segunda conta para o mesmo mês.
  if (daCompetencia && medicao.contratoId && medicao.mes && medicao.ano) {
    const previsao = await tx.contaReceber.findFirst({
      where: { contratoId: medicao.contratoId, refAno: medicao.ano, refMes: medicao.mes, status: "PREVISTO", medicaoId: null },
    });
    if (previsao) {
      const conta = await tx.contaReceber.update({
        where: { id: previsao.id },
        data: { medicaoId: medicao.id, status, valor, dataVencimento: medicao.dataVencimento ?? previsao.dataVencimento },
      });
      await absorverPrevisoes(tx, medicao, conta, previsoes);
      return conta;
    }
  }

  // C6 (c): o orçamento aprovado já tinha uma previsão — ela VIRA a cobrança desta medição
  if (previsoes.length) {
    const [adotada] = previsoes;
    const conta = await tx.contaReceber.update({
      where: { id: adotada.id },
      data: {
        medicaoId: medicao.id, status, valor, dataVencimento: medicao.dataVencimento ?? adotada.dataVencimento,
        ...(!adotada.dataCompetencia && !(adotada.refMes && adotada.refAno) && { dataCompetencia: competenciaDaFatura(medicao) }),
      },
    });
    await tx.contaReceberEvento.create({
      data: {
        empresaId: medicao.empresaId, contaReceberId: conta.id, tipo: "FATURADA",
        detalhe: `Previsão do orçamento virou a cobrança da ${rotuloMedicao(medicao).replace(/^\S/, (c) => c.toLowerCase())} (${formatarMoeda(Number(adotada.valor))} → ${formatarMoeda(valor)}).`,
      },
    });
    await absorverPrevisoes(tx, medicao, conta, previsoes);
    return conta;
  }

  // A competência já ocupada por outra conta (QA-50: a mensalidade já cobrada): a medição cobraria o mês em dobro.
  // Conta viva = recusa alto. Conta cancelada ou excluída = a medição cobra numa conta sem o mês (o índice único do
  // banco não deixa duas contas na mesma competência), com o registro do porquê.
  let ocupaMes = daCompetencia;
  let canceladaAntes: string | null = null;
  if (daCompetencia) {
    const ocupada = await tx.contaReceber.findFirst({
      where: { contratoId: medicao.contratoId!, refAno: medicao.ano!, refMes: medicao.mes! },
      select: { numero: true, status: true, excluidaEm: true, contrato: { select: { numero: true } } },
    });
    if (ocupada && ocupada.status !== "CANCELADO" && !ocupada.excluidaEm) {
      const competencia = `${String(medicao.mes).padStart(2, "0")}/${medicao.ano}`;
      throw new ErroCobrancaMedicao(`A competência ${competencia} do contrato ${ocupada.contrato?.numero ?? ""} já foi cobrada na conta ${ocupada.numero}. Nada foi aprovado: cancele esta fatura ou, para cobrar um serviço a mais, faça uma fatura do tipo Adicional.`);
    }
    if (ocupada) { ocupaMes = false; canceladaAntes = ocupada.numero; }
  }

  const numero = await proximoNumeroContaReceber(medicao.empresaId, tx);

  const criada = await tx.contaReceber.create({
    data: {
      empresaId: medicao.empresaId,
      clienteId: medicao.clienteId,
      medicaoId: medicao.id,
      contratoId: medicao.contratoId ?? null,
      refMes: ocupaMes ? medicao.mes : null,
      refAno: ocupaMes ? medicao.ano : null,
      dataCompetencia: ocupaMes ? null : competenciaDaFatura(medicao),
      numero,
      descricao: medicao.descricao || `Fatura ${numeroFatura(medicao.numero)}`,
      valor,
      status,
      dataVencimento: medicao.dataVencimento,
      clienteCnpj: medicao.cliente?.cpfCnpj ?? null,
      categoriaId: await categoriaDaReceitaId(tx, medicao.empresaId, "MEDICAO", medicao.itens.length > 0 && medicao.itens.every((i) => i.tipo === "PRODUTO")),
    },
  });
  if (canceladaAntes) {
    await tx.contaReceberEvento.create({
      data: {
        empresaId: medicao.empresaId, contaReceberId: criada.id, tipo: "CRIADA",
        detalhe: `Cobrança da ${rotuloMedicao(medicao).replace(/^\S/, (c) => c.toLowerCase())}. A conta ${canceladaAntes} desta competência (${String(medicao.mes).padStart(2, "0")}/${medicao.ano}) estava cancelada.`,
      },
    });
  }
  return criada;
}

/**
 * Próximo número de conta a receber (CR-AAAA-NNNN) pelo contador da empresa, sob trava. Com `db` =
 * transação, dentro dela; com o prisma solto, numa transação curta só para isso.
 */
export function proximoNumeroContaReceber(empresaId: string, db: Db = prisma) {
  return db === prisma ? prisma.$transaction((tx) => proximoNumero(tx, empresaId, "conta_receber")) : proximoNumero(db as Prisma.TransactionClient, empresaId, "conta_receber");
}

/**
 * Cria (de forma idempotente) uma conta a receber a partir de um orçamento aprovado.
 * Trava (c): orçamento trancado na transação; se ele (ou a OS gerada dele) JÁ entrou numa medição
 * viva, não nasce previsão nenhuma — a cobrança é a da medição.
 */
export async function gerarContaReceberDoOrcamento(orcamentoId: string) {
  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM orcamentos WHERE id = ${orcamentoId} FOR UPDATE`;
      const existente = await tx.contaReceber.findFirst({ where: { orcamentoId } });
      if (existente) return existente;

      const orcamento = await tx.orcamento.findUnique({
        where: { id: orcamentoId }, include: { _count: { select: { servicos: true, produtos: true, despesas: { where: { frete: false } } } } },
      });
      if (!orcamento) return null;
      const { servicos, produtos, despesas: outrasDespesas } = orcamento._count;
      // CO3: proposta de CONTRATO assinada não vira conta avulsa — quem fatura o contrato são as
      // previsões mensais criadas quando o contrato é gerado (senão o mesmo dinheiro entra 2×).
      if (orcamento.tipo === "PROPOSTA_CONTRATO") return null;
      if (await orcamentoJaFaturado(orcamentoId, tx)) return null;

      await exigirMesAberto(tx, orcamento.empresaId, [orcamento.validadeEm]);
      const numero = await proximoNumeroContaReceber(orcamento.empresaId, tx);

      return tx.contaReceber.create({
        data: {
          empresaId: orcamento.empresaId,
          clienteId: orcamento.clienteId,
          orcamentoId: orcamento.id,
          numero,
          descricao: `Orçamento ${orcamento.codigo} — ${orcamento.nome}`,
          valor: orcamento.totalGeral,
          status: "PREVISTO",
          dataVencimento: orcamento.validadeEm,
          categoriaId: await categoriaDaReceitaId(tx, orcamento.empresaId, "ORCAMENTO", soDeProdutos({ servicos, produtos, outrasDespesas })),
        },
      });
    }, { timeout: 20_000 });
  } catch (e) {
    if (!ehDuplicada(e)) throw e;
    return prisma.contaReceber.findFirst({ where: { orcamentoId, status: { not: "CANCELADO" } } });
  }
}

/** Por que o contrato não prevê mais esta competência (saiu de Ativo ou da vigência); null quando ainda prevê */
function motivoSemPrevisao(ct: { numero: string; status: string; dataInicio: Date; dataFim: Date | null }, c: { refAno: number | null; refMes: number | null }): string | null {
  // O suspenso ou encerrado ainda cobra o mês em que parou e os de antes (previsoesQueSaemDoContrato): a fatura
  // cancelada de uma dessas competências volta a ser a previsão, para ser faturada de novo
  const parouDepois = ct.status !== "CANCELADO" && c.refAno != null && c.refMes != null && !competenciaDepoisDeHoje(c.refAno, c.refMes);
  if (!contratoGeraFinanceiro(ct.status) && !parouDepois) return `o contrato ${ct.numero} não está ativo`;
  if (c.refAno && c.refMes && !contratoCobraNaCompetencia(ct.dataInicio, ct.dataFim, c.refAno, c.refMes)) return `a competência está fora da vigência do contrato ${ct.numero}`;
  return null;
}

/**
 * Medição cancelada (F4): as contas voltam ao que eram antes dela, para o serviço poder ser refaturado.
 * - de CONTRATO: volta a ser a previsão da competência (desligada, valor da mensalidade) — C6. Contrato que saiu de
 *   Ativo ou da vigência não prevê mais: a conta fica cancelada;
 * - previsão de ORÇAMENTO que virou a cobrança: volta a ser a previsão do orçamento (total dele);
 * - previsões de orçamento que ela absorveu: revivem;
 * - conta criada só para esta medição: cancelada.
 */
export function desfazerContasDaMedicao(m: { id: string; numero: string; empresaId: string }, usuarioId: string | null | undefined, db: Prisma.TransactionClient) {
  return comMesAberto(db, m.empresaId, {
    receber: { OR: [{ medicaoId: m.id }, { lancamento: { medicaoId: m.id } }, { motivoCancelamento: motivoFaturadaNaMedicao(m.numero) }] },
  }, () => desfazerContasDaMedicaoSemTrava(m, usuarioId, db));
}

async function desfazerContasDaMedicaoSemTrava(m: { id: string; numero: string; empresaId: string }, usuarioId: string | null | undefined, db: Prisma.TransactionClient) {
  const evento = (contaReceberId: string, tipo: string, detalhe: string) =>
    db.contaReceberEvento.create({ data: { empresaId: m.empresaId, contaReceberId, tipo, detalhe, usuarioId: usuarioId ?? null } });
  const vinculadas = await db.contaReceber.findMany({
    where: { medicaoId: m.id, status: { notIn: ["RECEBIDO", "CANCELADO"] } },
    include: { contrato: { select: { id: true, numero: true, status: true, dataInicio: true, dataFim: true, valorMensal: true } }, orcamento: { select: { totalGeral: true } } },
  });
  // P5: a previsão que volta vale o SALDO a faturar do orçamento (o que as outras faturas vivas, parciais, ainda
  // não cobrem) — nunca o total cheio por cima de uma parte já faturada
  const saldoDoOrcamento = async (orcamentoId: string, total: unknown) =>
    (await faturamentoDaOrigem(db, { orcamentoId }, Number(total), m.id)).saldo;
  // A previsão que volta: o valor combinado só para ela ou o do contrato na competência dela (não o de um reajuste que
  // só vale depois)
  const valorDaPrevisao = async (c: (typeof vinculadas)[number]) => {
    const proprio = await valorProprioDaConta(db, c.id);
    if (proprio != null) return proprio;
    if (c.contrato?.valorMensal == null) return c.valor;
    return c.refAno && c.refMes ? (await valoresVigentes(db, [c.contrato]))(c.contrato.id, c.refAno, c.refMes) : c.contrato.valorMensal;
  };
  for (const c of vinculadas) {
    // Conta parcelada (quem chama já recusou se alguma parcela teve dinheiro/boleto): as parcelas são
    // canceladas e o lançamento segue a regra da origem, como uma conta comum
    if (c.status === "PARCELADO") await cancelarParcelas(db, { lancamentoId: c.id, empresaId: m.empresaId, motivo: `Fatura ${numeroFatura(m.numero)} cancelada`, usuarioId });
    const paradoPor = c.contrato ? motivoSemPrevisao(c.contrato, c) : null;
    if (c.contratoId && paradoPor) {
      // O contrato já não cobra esta competência: a previsão não volta (seria receita que ninguém vai faturar). Fica
      // cancelada em nome do contrato, solta da fatura, e revive sozinha se ele voltar a ativo
      const motivo = `Fatura ${numeroFatura(m.numero)} cancelada: ${paradoPor}`;
      await db.contaReceber.update({
        where: { id: c.id },
        data: { medicaoId: null, status: "CANCELADO", canceladaEm: new Date(), motivoCancelamento: motivo, valor: await valorDaPrevisao(c) },
      });
      await evento(c.id, "CANCELADA", detalheCancelamento(motivo));
    } else if (c.contratoId) {
      await db.contaReceber.update({
        where: { id: c.id },
        data: { medicaoId: null, status: "PREVISTO", valor: await valorDaPrevisao(c) },
      });
    } else if (c.orcamentoId) {
      const saldo = await saldoDoOrcamento(c.orcamentoId, c.orcamento?.totalGeral ?? c.valor);
      if (saldo > 0) {
        await db.contaReceber.update({
          where: { id: c.id },
          data: { medicaoId: null, status: "PREVISTO", valor: saldo },
        });
        await evento(c.id, "REABERTA", `Fatura ${numeroFatura(m.numero)} cancelada: volta a ser a previsão do orçamento.`);
      } else {
        // Outra medição viva já cobre o orçamento inteiro: nada a prever
        await db.contaReceber.update({
          where: { id: c.id },
          data: { status: "CANCELADO", canceladaEm: new Date(), motivoCancelamento: `Fatura ${numeroFatura(m.numero)} cancelada` },
        });
        await evento(c.id, "CANCELADA", `Fatura ${numeroFatura(m.numero)} cancelada.`);
      }
    } else {
      await db.contaReceber.update({
        where: { id: c.id },
        data: { status: "CANCELADO", canceladaEm: new Date(), motivoCancelamento: `Fatura ${numeroFatura(m.numero)} cancelada` },
      });
      await evento(c.id, "CANCELADA", `Fatura ${numeroFatura(m.numero)} cancelada.`);
    }
  }
  const absorvidas = await db.contaReceber.findMany({
    where: { empresaId: m.empresaId, status: "CANCELADO", excluidaEm: null, motivoCancelamento: motivoFaturadaNaMedicao(m.numero) },
    select: { id: true, orcamentoId: true, valor: true, orcamento: { select: { totalGeral: true } } },
  });
  for (const a of absorvidas) {
    const saldo = a.orcamentoId ? await saldoDoOrcamento(a.orcamentoId, a.orcamento?.totalGeral ?? a.valor) : Number(a.valor);
    if (saldo <= 0) continue; // outra medição viva já cobre o orçamento: a previsão fica cancelada
    // O orçamento já tem outra conta viva: esta fica cancelada. Conferido antes de gravar: dentro da transação do
    // cancelamento, a trava única do banco (P2002) derrubaria tudo o que já foi desfeito
    const outraViva = a.orcamentoId
      ? await db.contaReceber.count({ where: { orcamentoId: a.orcamentoId, id: { not: a.id }, status: { not: "CANCELADO" }, excluidaEm: null } })
      : 0;
    if (outraViva) continue;
    await db.contaReceber.update({ where: { id: a.id }, data: { status: "PREVISTO", canceladaEm: null, motivoCancelamento: null, valor: saldo } });
    await evento(a.id, "REABERTA", `Fatura ${numeroFatura(m.numero)} cancelada: volta a ser a previsão do orçamento.`);
  }
}

/**
 * Cria (de forma idempotente) uma medição financeira a partir de um relatório
 * aprovado. O status segue o perfil de faturamento do cliente:
 * - COM_APROVACAO (perfil 1) → AGUARDANDO_PC
 * - AUTOMATICO (perfil 2)    → NF_EMITIDA (preparado para integração de NF)
 * - FATURA_UNICA (perfil 3)  → RASCUNHO (aguarda agrupamento do mês)
 * - sem perfil               → PC_RECEBIDO (libera NF)
 */
export async function criarMedicaoDeRelatorio(relatorioId: string) {
  const relatorio = await prisma.relatorioOs.findUnique({
    where: { id: relatorioId },
    include: { ordemServico: { include: { cliente: true } }, medicao: { select: { id: true, status: true } } },
  });
  if (!relatorio) return null;
  // F3: relatório COMUM de atividade aprovado NÃO fatura nada (a medição de R$ 0 que ele
  // criava, de tipo mensal, calava o gerar-mes e a mensalidade do mês sumia em silêncio).
  if (relatorio.escopo !== "MEDICAO_COMPLETA") return null;
  const valorFinanceiro = relatorio.valorFinanceiro ? Number(relatorio.valorFinanceiro) : 0;
  if (valorFinanceiro <= 0) return null;
  const cliente = relatorio.ordemServico.cliente;
  const perfil = cliente.tipoFaturamento;
  // Trava (a): relatório e OS trancados na transação. Medição VIVA já vinculada → devolve;
  // CANCELADA → cria outra no lugar (F4). A OS já numa OUTRA medição viva (botão "Gerar medição",
  // medição manual, fatura única) → não nasce a segunda cobrança.
  const r = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM relatorios_os WHERE id = ${relatorioId} FOR UPDATE`;
    const atual = await tx.relatorioOs.findUnique({ where: { id: relatorioId }, select: { medicao: { select: { id: true, status: true } } } });
    if (atual?.medicao && atual.medicao.status !== "CANCELADA") {
      return { medicao: await tx.medicao.findUnique({ where: { id: atual.medicao.id } }), nova: false };
    }
    const travadas = await travarParaFaturar(tx, { osIds: [relatorio.ordemServicoId] });
    if (travadas.os.length) {
      console.warn("[faturamento] OS já faturada; relatório não gera outra medição", relatorio.ordemServicoId, travadas.os[0].medicao.numero);
      return { medicao: null, nova: false };
    }

    // OS de garantia não gera cobrança (lib/garantia/regras): marcada depois que o link saiu, a aprovação do cliente vale e não fatura
    if ((await tx.ordemServico.findUnique({ where: { id: relatorio.ordemServicoId }, select: { emGarantia: true } }))?.emGarantia) return { medicao: null, nova: false };

    // Pedido do cliente (lib/pedido-cliente): a OS que ainda espera o pedido não deixa a fatura seguir para a nota —
    // ela nasce "Aguardando pedido" (a NFS-e só sai de fatura liberada) e segue sozinha quando o pedido chegar
    const semPedido = await travaFaturarOs(relatorio.empresaId, relatorio.ordemServicoId);
    const status =
      semPedido && perfil !== "FATURA_UNICA" ? "AGUARDANDO_PC" :
      perfil === "COM_APROVACAO" ? "AGUARDANDO_PC" :
      perfil === "AUTOMATICO" ? "NF_EMITIDA" :
      perfil === "FATURA_UNICA" ? "RASCUNHO" :
      "PC_RECEBIDO";

    const valor = relatorio.valorFinanceiro ? Number(relatorio.valorFinanceiro) : 0;
    // Número pelo contador da empresa, sob trava
    const numero = await proximoNumero(tx, relatorio.empresaId, "medicao");
    const vencimento = calcularVencimento(cliente.diaFaturamento, relatorio.mesReferencia, relatorio.anoReferencia);
    // E5: as PEÇAS (itens PRODUTO executados da OS) saem como linhas de produto; o serviço do período fica com o resto.
    // O material incluso já está no valor do serviço e nunca aparece. Sem peça, a medição é a de sempre (uma linha).
    const pecas = await tx.osItemOrcamento.findMany({
      where: { ordemServicoId: relatorio.ordemServicoId, executado: true, tipo: "PRODUTO" }, orderBy: [{ ordem: "asc" }, { id: "asc" }],
      select: { descricao: true, quantidade: true, valorUnitario: true, valorTotal: true, produtoId: true },
    });
    // Relatório único (d): o número mostrado é o da OS (o REL-n fica só no banco)
    const linhas = linhasMedicaoCompleta(relatorio.ordemServico.numero, valor, relatorio.ordemServicoId, pecas);

    const medicao = await tx.medicao.create({
      data: {
        empresaId: relatorio.empresaId,
        clienteId: relatorio.ordemServico.clienteId,
        contratoId: relatorio.contratoId,
        numero,
        // Medição de contrato é a mensalidade (MENSAL_FIXO); sem contrato é serviço avulso
        // (ADICIONAL) e NÃO pode calar o gerar-mes da mensalidade do cliente (F3/I25)
        tipo: relatorio.contratoId ? "MENSAL_FIXO" : "ADICIONAL",
        mes: relatorio.mesReferencia,
        ano: relatorio.anoReferencia,
        descricao: `Relatório ${relatorio.ordemServico.numero}`,
        status: status as any,
        valorTotal: valor,
        valorLiquido: valor,
        dataAprovacao: new Date(),
        dataVencimento: vencimento,
        tokenPublico: crypto.randomUUID(),
        itens: {
          create: linhas.map((l, ordem) => ({
            tipo: l.tipo, descricao: l.descricao, quantidade: l.quantidade, valorUnitario: l.valorUnitario, valorTotal: l.valorTotal,
            produtoId: l.produtoId ?? null, ordemServicoId: l.ordemServicoId ?? null, ordem,
          })),
        },
      },
    });

    await tx.relatorioOs.update({ where: { id: relatorioId }, data: { medicaoId: medicao.id } });
    // A conta nasce junto, exceto quando aguarda agrupamento (perfil fatura única): recusada, a medição também não fica
    if (perfil !== "FATURA_UNICA") await cobrarMedicaoNaTransacao(tx, medicao.id);
    return { medicao, nova: true };
  }, { timeout: 20_000 });
  return r.medicao;
}

// ─────────────────────────────────────────────
// CONTRATOS → PREVISÃO DE CONTAS A RECEBER
// ─────────────────────────────────────────────

/**
 * CO2: só contrato ATIVO movimenta o financeiro e a recorrência. Cancelado, vencido,
 * em renovação, aguardando assinatura, suspenso ou encerrado NÃO geram previsão nem OS.
 */
export function contratoGeraFinanceiro(status: string | null | undefined): boolean {
  return status === "ATIVO";
}

export { competenciasDoContrato } from "@/lib/financeiro/contrato-previsao";

/**
 * Gera (de forma idempotente) a previsão de contas a receber de um contrato.
 * D3: a cobrança do contrato é SEMPRE mensal (valor fixo por mês), independente da
 * frequência das visitas (CO1). C6: cada previsão nasce LIGADA ao contrato e à
 * competência (uma por contrato × mês — unique no banco). Só contrato ATIVO gera (CO2).
 * Cria apenas competências de hoje em diante. Retorna a quantidade criada (ou revivida).
 */
/** Os campos da cobrança sem a observação (a observação tem regra própria: a digitada no financeiro não é apagada) */
const semObservacao = <T extends { observacao: unknown }>({ observacao: _o, ...resto }: T) => resto;

export async function gerarPrevisaoContratoContasReceber(contratoId: string, usuarioId?: string | null): Promise<number> {
  const contrato = await prisma.contrato.findUnique({
    where: { id: contratoId },
    include: { cliente: { select: { cpfCnpj: true, diaFaturamento: true } } },
  });
  if (!contrato) return 0;
  // Escrita entrelaçada (Contrato → Financeiro): previsão NOVA só com o módulo Financeiro ligado — o
  // contrato nasce e muda do mesmo jeito. Religado, o cron completa o horizonte (sem retroativo).
  // (Ajustar e cancelar as previsões que já existem — sincronizar/encerrar — continua: é manter o
  // dado antigo fiel ao contrato, nunca criar conta nova.)
  if (!(await temModulo(contrato.empresaId, "financeiro"))) return 0;
  const valor = valorMensalDe(contrato);
  const passo = passoCobranca(contrato);
  if (valor <= 0) return 0;
  if (!contratoGeraFinanceiro(contrato.status)) return 0;

  const hojeBR = partesBR(); // competência corrente pelo mês de Brasília

  // Categoria da mensalidade: a categoria padrão "Mensalidade de contrato" (Categorias financeiras › Configurar
  // categorias padrão). O SQL do plano de categorias ligou esse padrão à categoria "Contrato" de cada empresa que
  // tinha uma — a regra de antes, agora configurável. Sem padrão, fica só o texto, como sempre foi.
  const catContrato = await categoriaPadraoId(prisma, contrato.empresaId, "CONTRATO");

  const vigente = await valoresVigentes(prisma, [contrato]);
  // Trocou a repetição no meio da vigência: o mês já coberto por uma cobrança feita não ganha outra, e a avulsa do ritmo
  // antigo que a suspensão cancelou volta com a retomada, pelo valor dela (lib/contratos/troca-repeticao)
  const { cobertos, avulsos } = mesesDaTroca(contrato, (await contasDaTroca(prisma, [contrato])).get(contrato.id) ?? [], { comCanceladas: true });
  const competencias = [
    ...competenciasDoContrato(contrato.dataInicio, contrato.dataFim, undefined, passo).filter((c) => !cobertos.has(c.ano * 12 + c.mes - 1)).map((c) => ({ ...c, avulsa: 0 })),
    ...[...avulsos].map(([i, meses]) => ({ ano: Math.floor(i / 12), mes: (i % 12) + 1, avulsa: meses })),
  ];
  let criadas = 0;
  // Da competência CORRENTE em diante (o mês atual ainda vai ser faturado pelo gerar-mes; meses já passados não nascem)
  const aGerar = competencias.filter(({ ano, mes }) => ano > hojeBR.ano || (ano === hojeBR.ano && mes - 1 >= hojeBR.mes));
  if (!aGerar.length) return 0;
  const numeroDe = (ano: number, mes: number) => `${contrato.numero}/${ano}${String(mes).padStart(2, "0")}`;
  // Idempotência: pela competência ligada (C6) e, para dados antigos, pelo numero. Lidas de uma vez, não uma por mês
  const jaTem = await prisma.contaReceber.findMany({
    where: {
      OR: [
        { contratoId: contrato.id, refAno: { not: null }, refMes: { not: null } },
        // A cobrança de um contrato já excluído (sem contrato, com a competência gravada) não segura a do que nasceu com o mesmo número
        { empresaId: contrato.empresaId, clienteId: contrato.clienteId, numero: { in: aGerar.map((c) => numeroDe(c.ano, c.mes)) }, NOT: { contratoId: null, refAno: { not: null }, excluidaEm: { not: null } } },
      ],
    },
    select: { id: true, status: true, medicaoId: true, canceladaEm: true, excluidaEm: true, observacao: true, contratoId: true, refAno: true, refMes: true, clienteId: true, numero: true },
  });
  const novas: Prisma.ContaReceberCreateManyInput[] = [];
  const agora = Date.now();
  for (const { ano, mes, avulsa } of aGerar) {
    const venc = vencimentoDaCompetencia(contrato, ano, mes, contrato.cliente?.diaFaturamento);

    const numero = numeroDe(ano, mes);
    const existente = jaTem.find((c) => c.contratoId === contrato.id && c.refAno === ano && c.refMes === mes)
      ?? jaTem.find((c) => c.clienteId === contrato.clienteId && c.numero === numero);
    if (existente) {
      // Contrato reativado / de novo na vigência (CO2): a previsão que o CONTRATO cancelou
      // REVIVE — não nasce uma segunda linha (a competência é única por contrato). A que a
      // pessoa cancelou à mão continua cancelada.
      if (existente.status === "CANCELADO" && !existente.medicaoId && !existente.excluidaEm && await canceladaPeloContrato(existente)) {
        const proprio = await valorProprioDaConta(prisma, existente.id);
        if (avulsa && proprio == null) continue; // a de antes desta regra: o valor do ritmo antigo não está guardado
        const comoCobra = avulsa ? { ...contrato, ...repeticaoDoPasso(avulsa) } : contrato;
        const r = await prisma.contaReceber.updateMany({
          where: { id: existente.id, status: "CANCELADO", medicaoId: null },
          data: {
            // FX-11: o valor combinado só para esta parcela volta com ela
            status: "PREVISTO", valor: proprio ?? vigente(contrato.id, ano, mes), dataVencimento: venc, canceladaEm: null, motivoCancelamento: null, descricao: descricaoDaCobranca(comoCobra, ano, mes),
            // PR2: volta com a classificação e o pagamento de hoje do contrato. A observação digitada no financeiro fica;
            // a que o encerramento antigo escrevia (motivo) sai, e no lugar vazio entra a observação de pagamento do contrato
            ...semObservacao(camposDaCobranca(contrato, catContrato)),
            ...(!existente.observacao || !existente.canceladaEm ? { observacao: camposDaCobranca(contrato, null).observacao } : {}),
          },
        });
        if (r.count) {
          await prisma.contaReceberEvento.create({
            data: { empresaId: contrato.empresaId, contaReceberId: existente.id, tipo: "REABERTA", detalhe: detalheReaberta(contrato.numero), usuarioId: usuarioId ?? null },
          });
          criadas++;
        }
      }
      continue;
    }

    novas.push({
      empresaId: contrato.empresaId,
      clienteId: contrato.clienteId,
      contratoId: contrato.id,
      refAno: ano,
      refMes: mes,
      numero,
      descricao: descricaoDaCobranca(contrato, ano, mes),
      valor: vigente(contrato.id, ano, mes),
      status: "PREVISTO",
      dataVencimento: venc,
      // PR2: a categoria do contrato (ou a padrão), centro de custo, conta, forma e observação de pagamento
      ...camposDaCobranca(contrato, catContrato),
      clienteCnpj: contrato.cliente?.cpfCnpj ?? null,
      // Gravadas juntas, seguem na ordem dos meses
      criadoEm: new Date(agora + novas.length),
    });
  }
  // C6: a competência é única por contrato. Duas gerações ao mesmo tempo (o horizonte rolante do cron e um salvar do
  // contrato) → a que chega depois pula o mês que a outra já criou
  if (novas.length) criadas += (await prisma.contaReceber.createMany({ data: novas, skipDuplicates: true })).count;

  return criadas;
}

/**
 * PR4 — horizonte rolante: contrato ATIVO **sem data de fim** mantém sempre ~12 meses de previsão à frente.
 * Roda no cron diário: cria só as competências que faltam na janela (a mesma geração do salvar do contrato:
 * periodicidade, vigência, dia de faturamento, competência única C6). Contrato com data de fim já nasce
 * com tudo até o fim e fica como está. Erro num contrato não para os outros.
 *
 * A exceção: a proposta convertida até 23/12 nascia sem previsão nenhuma. A que tem data de fim, ainda vigente e só com
 * contas vindas de fatura (ou nem isso) ganha aqui as que faltam; com uma previsão que seja, fica como está.
 */
const CONVERTIDO_SEM_PREVISAO = (): Prisma.ContratoWhereInput => ({
  origemOrcamentoId: { not: null }, dataFim: { gte: hojeDiaCivil() }, contasReceber: { none: { medicaoId: null } },
});
export async function rolarHorizonteDePrevisoes(o: { empresaId?: string } = {}) {
  const todosContratos = await prisma.contrato.findMany({
    where: { ...(o.empresaId ? { empresaId: o.empresaId } : {}), status: "ATIVO", valorMensal: { gt: 0 }, OR: [{ dataFim: null }, CONVERTIDO_SEM_PREVISAO()] },
    select: { id: true, empresaId: true },
    orderBy: { criadoEm: "asc" },
  });
  // Loja de Módulos: a previsão é do CONTRATO no FINANCEIRO — empresa com qualquer um dos dois desligado fica de
  // fora da rodada. Religando, a rodada seguinte gera só o horizonte que falta (é idempotente), sem retroativo.
  const empresas = await soEmUso(todosContratos.map((c) => c.empresaId));
  const ligadas = new Set(await empresasComModulo(await empresasComModulo(empresas, "contratos"), "financeiro"));
  const contratos = todosContratos.filter((c) => ligadas.has(c.empresaId));
  let previsoes = 0;
  let falhas = 0;
  for (const c of enquantoDerTempo(contratos)) {
    try {
      previsoes += await gerarPrevisaoContratoContasReceber(c.id, null);
    } catch (e) {
      falhas++;
      console.error("[horizonte] contrato", c.id, (e as Error)?.message);
      await falhaNaRotina(c.empresaId, e);
    }
  }
  return { contratos: contratos.length, previsoes, falhas };
}

/**
 * A previsão cancelada foi cancelada PELO CONTRATO? Sem data de cancelamento é a do
 * encerramento antigo (que só escrevia na observação) — revive como sempre reviveu. Com data,
 * só se o último cancelamento na linha do tempo foi escrito pelo contrato.
 */
async function canceladaPeloContrato(c: { id: string; canceladaEm: Date | null }) {
  if (!c.canceladaEm) return true;
  const ultimo = await prisma.contaReceberEvento.findFirst({
    where: { contaReceberId: c.id, tipo: "CANCELADA" }, orderBy: { criadoEm: "desc" }, select: { detalhe: true },
  });
  return eventoDoContrato(ultimo?.detalhe);
}

/** As previsões do contrato que ainda são só previsão: nada faturado, nenhum boleto vivo, não excluída */
export const previsoesAbertasDoContrato = (contratoId: string): Prisma.ContaReceberWhereInput => ({
  contratoId, status: "PREVISTO", medicaoId: null, lancamentoId: null, excluidaEm: null,
  OR: [{ boletoStatus: null }, { boletoStatus: { not: "EMITIDO" } }],
});

/** A competência (ano, mês 1-12) é depois do mês corrente de Brasília? */
function competenciaDepoisDeHoje(ano: number, mes: number, agora: Date = new Date()) {
  const p = partesBR(agora);
  return ano > p.ano || (ano === p.ano && mes > p.mes + 1);
}

/**
 * As previsões que a saída de Ativo cancela. Como no Conta Azul ("as próximas vendas que seriam geradas após a parcela
 * atual serão excluídas"): a cobrança do mês corrente e as dos meses passados ainda não faturadas FICAM (o serviço foi
 * prestado e o Faturar o mês ainda cobra); só as dos meses seguintes saem. Antes saíam todas, e o mês em que o contrato
 * foi suspenso ou encerrado, se ainda não estava faturado, nunca era cobrado. Cancelado (o contrato que não vale)
 * continua cancelando todas.
 */
export function previsoesQueSaemDoContrato(contratoId: string, status: string | null | undefined, agora: Date = new Date()): Prisma.ContaReceberWhereInput {
  const abertas = previsoesAbertasDoContrato(contratoId);
  if (status === "CANCELADO") return abertas;
  const p = partesBR(agora);
  const ano = p.ano, mes = p.mes + 1;
  return { AND: [abertas, { OR: [{ refAno: null }, { refAno: { gt: ano } }, { refAno: ano, refMes: { gt: mes } }] }] };
}

/** As previsões que a saída de Ativo deixa (a parcela atual e as de antes, ainda não faturadas) */
export function previsoesQueFicamDoContrato(contratoId: string, status: string | null | undefined, agora: Date = new Date()): Prisma.ContaReceberWhereInput {
  if (status === "CANCELADO") return { id: { in: [] } };
  return { AND: [previsoesAbertasDoContrato(contratoId), { NOT: previsoesQueSaemDoContrato(contratoId, status, agora) }] };
}

/**
 * Cancela UMA previsão em nome do contrato: status + data + motivo + evento na linha do tempo.
 * A escrita confere de novo que ainda é previsão pura (se o gerar-mes ligou a conta a uma
 * medição, ou saiu um boleto, no meio do caminho, ela fica como está). Devolve se cancelou.
 */
async function cancelarPrevisaoDoContrato(c: { id: string; empresaId: string }, motivo: string, usuarioId?: string | null) {
  return prisma.$transaction((tx) => comMesAberto(tx, c.empresaId, { receber: { id: c.id } }, async () => {
    const r = await tx.contaReceber.updateMany({
      where: { id: c.id, status: "PREVISTO", medicaoId: null, OR: [{ boletoStatus: null }, { boletoStatus: { not: "EMITIDO" } }] },
      data: { status: "CANCELADO", canceladaEm: new Date(), motivoCancelamento: motivo },
    });
    if (!r.count) return false;
    await tx.contaReceberEvento.create({
      data: { empresaId: c.empresaId, contaReceberId: c.id, tipo: "CANCELADA", detalhe: detalheCancelamento(motivo), usuarioId: usuarioId ?? null },
    });
    return true;
    // A previsão de um mês fechado fica como está: o mês não muda por causa do contrato
  })).catch((e) => { if (e instanceof ErroMesFechado) return false; throw e; });
}

/**
 * Contrato EDITADO (continua ATIVO): as previsões ainda abertas acompanham o contrato.
 * - fora da nova vigência (ou contrato sem valor mensal) → canceladas, com motivo e evento;
 * - da competência corrente em diante → valor e/ou vencimento novos, só no que mudou
 *   (`antes` × contrato atual), com evento "Editada" dizendo de quanto para quanto.
 * `reajuste`: o valor novo vai só às competências de `desde` em diante e só às parcelas que seguiam o contrato (a que tem
 * valor combinado, diferente do contrato, fica como está). `preservadas`: quantas ficaram.
 * Nada que já virou cobrança (medição, boleto, recebimento) muda. Depois disto, o
 * `gerarPrevisaoContratoContasReceber` cria os meses que entraram na vigência.
 */
export async function sincronizarPrevisoesDoContrato(contratoId: string, antes: CobrancaContrato, usuarioId?: string | null, reajuste?: { desde: { ano: number; mes: number } }) {
  const contrato = await prisma.contrato.findUnique({ where: { id: contratoId }, include: { cliente: { select: { diaFaturamento: true } } } });
  if (!contrato || !contratoGeraFinanceiro(contrato.status)) return { atualizadas: 0, canceladas: 0, preservadas: 0, troca: { cobertos: [], avulsos: [] } };
  const abertas = await prisma.contaReceber.findMany({
    where: previsoesAbertasDoContrato(contratoId),
    select: { id: true, refAno: true, refMes: true, valor: true, dataVencimento: true, descricao: true },
    orderBy: [{ refAno: "asc" }, { refMes: "asc" }],
  });
  const hojeBR = partesBR();
  const troca = mesesDaTroca(contrato, (await contasDaTroca(prisma, [contrato])).get(contrato.id) ?? []);
  const avulsos = new Set(troca.avulsos.keys());
  const plano = planoSincronizacao(abertas, contrato, mudancasDaCobranca(antes, contrato, contrato.cliente?.diaFaturamento), { ano: hojeBR.ano, mes: hojeBR.mes + 1 }, contrato.cliente?.diaFaturamento,
    reajuste && { desde: reajuste.desde, valorAnterior: valorMensalDe(antes) }, { cobertos: new Set(troca.cobertos.keys()), avulsos });
  // A avulsa do ritmo antigo guarda o valor dela (a fatura cancelada e a retomada devolvem este, e não o da grade nova)
  const daTroca = abertas.filter((p) => p.refAno != null && p.refMes != null && avulsos.has(p.refAno * 12 + p.refMes - 1));
  for (const p of daTroca) {
    if (Number(p.valor) === valorMensalDe(contrato) || (await valorProprioDaConta(prisma, p.id)) != null) continue;
    await prisma.contaReceberEvento.create({
      data: { empresaId: contrato.empresaId, contaReceberId: p.id, tipo: "EDITADA", detalhe: detalheSoEstaParcela(contrato.numero, valorMensalDe(contrato), Number(p.valor)), usuarioId: usuarioId ?? null },
    });
  }

  let canceladas = 0;
  for (const c of plano.cancelar) {
    if (await cancelarPrevisaoDoContrato({ id: c.id, empresaId: contrato.empresaId }, c.motivo, usuarioId)) canceladas++;
  }
  let atualizadas = 0;
  for (const a of plano.atualizar) {
    const feito = await prisma.$transaction(async (tx) => {
      const r = await tx.contaReceber.updateMany({
        where: { id: a.id, status: "PREVISTO", medicaoId: null, OR: [{ boletoStatus: null }, { boletoStatus: { not: "EMITIDO" } }] },
        data: { ...(a.valor !== undefined ? { valor: a.valor } : {}), ...(a.dataVencimento ? { dataVencimento: a.dataVencimento } : {}) },
      });
      if (!r.count) return false;
      await tx.contaReceberEvento.create({
        data: { empresaId: contrato.empresaId, contaReceberId: a.id, tipo: "EDITADA", detalhe: a.detalhe, usuarioId: usuarioId ?? null },
      });
      return true;
    });
    if (feito) atualizadas++;
  }
  // PR2: mudou a classificação ou o pagamento → as previsões que ficam (abertas, sem medição) levam os novos
  if (mudouClassificacao(antes, contrato)) {
    const catPadrao = contrato.categoriaId ? null : await categoriaPadraoId(prisma, contrato.empresaId, "CONTRATO");
    const saem = new Set(plano.cancelar.map((c) => c.id));
    // As de mês fechado ficam com a classificação que tinham
    const fechadas = await mesFechadoDasContas(contrato.empresaId, "receber", abertas.map((p) => p.id));
    const ids = abertas.map((p) => p.id).filter((id) => !saem.has(id) && !fechadas.has(id));
    if (ids.length) {
      const campos = camposDaCobranca(contrato, catPadrao);
      await prisma.contaReceber.updateMany({ where: { id: { in: ids }, status: "PREVISTO", medicaoId: null }, data: semObservacao(campos) });
      // A observação só troca onde ainda está a do contrato (ou vazia): a que alguém digitou no financeiro fica
      const anterior = antes.observacoesPagamento?.trim() || null;
      if (anterior !== campos.observacao) {
        await prisma.contaReceber.updateMany({
          where: { id: { in: ids }, status: "PREVISTO", medicaoId: null, OR: [{ observacao: null }, ...(anterior ? [{ observacao: anterior }] : [])] },
          data: { observacao: campos.observacao },
        });
      }
    }
  }
  // D1/D5: mudou a periodicidade ou a referência da nota → o "Ref." das previsões que ficam acompanha
  const mudouPeriodo = passoCobranca(antes) !== passoCobranca(contrato)
    || (antes.nfseReferencia ?? "CORRENTE") !== contrato.nfseReferencia;
  const canceladasIds = new Set([...plano.cancelar, ...daTroca].map((c) => c.id));
  for (const p of mudouPeriodo ? abertas : []) {
    if (p.refAno == null || p.refMes == null || canceladasIds.has(p.id)) continue;
    const descricao = descricaoDaCobranca(contrato, p.refAno, p.refMes);
    if (p.descricao === descricao) continue;
    await prisma.contaReceber.updateMany({ where: { id: p.id, status: "PREVISTO", medicaoId: null }, data: { descricao } });
  }
  // Os meses já cobertos que ainda interessam a quem trocou: do atual em diante, dentro da vigência
  const cobertos = [...troca.cobertos.keys()].filter((i) => i >= hojeBR.ano * 12 + hojeBR.mes && contratoCobraNaCompetencia(contrato.dataInicio, contrato.dataFim, Math.floor(i / 12), (i % 12) + 1, passoCobranca(contrato)));
  return { atualizadas, canceladas, preservadas: plano.preservadas, troca: { cobertos, avulsos: [...avulsos] } };
}

/**
 * OS futuras e intocadas do contrato: AGENDADA, nenhuma atividade fora de AGENDADA, nenhuma atividade
 * passada, nada no financeiro (a trava osJaFaturada é por medição viva — aqui basta nenhum item).
 * São as que a saída de ATIVO cancela; o impacto mostrado antes usa o MESMO filtro.
 */
const osFuturasIntocadasDoContrato = (contratoId: string, agora: Date): Prisma.OrdemServicoWhereInput => ({
  contratoId,
  status: "AGENDADA",
  medicaoItens: { none: {} },
  atividades: { none: { OR: [{ status: { not: "AGENDADA" } }, { dataAgendada: { lt: agora } }] } },
});

/** As OS dos avisos em ordem de data (por número, OS-10 vinha antes de OS-2) */
const EM_ORDEM_DE_DATA: Prisma.OrdemServicoOrderByWithRelationInput[] = [{ previsaoConclusao: "asc" }, { criadoEm: "asc" }];

/**
 * O que a saída de ATIVO faria AGORA (o modal de troca de status mostra antes de confirmar): as OS
 * futuras e intocadas que seriam canceladas, as previsões em aberto (quantas e quanto) e as OS que
 * já andaram e seguem. Mesmos filtros de `encerrarFinanceiroDoContrato`, só que sem gravar nada.
 */
export async function impactoSaidaDoContrato(contratoId: string, novoStatus: string, agora = new Date()) {
  const [osACancelar, previsoes, ficam, emitidas, abertas] = await Promise.all([
    prisma.ordemServico.findMany({ where: osFuturasIntocadasDoContrato(contratoId, agora), select: { numero: true }, orderBy: EM_ORDEM_DE_DATA }),
    prisma.contaReceber.aggregate({ where: previsoesQueSaemDoContrato(contratoId, novoStatus, agora), _count: { _all: true }, _sum: { valor: true } }),
    prisma.contaReceber.aggregate({ where: previsoesQueFicamDoContrato(contratoId, novoStatus, agora), _count: { _all: true }, _sum: { valor: true } }),
    prisma.contaReceber.aggregate({ where: { contratoId, excluidaEm: null, status: { in: ["A_RECEBER", "ATRASADO"] } }, _count: { _all: true }, _sum: { valor: true, valorRecebido: true } }),
    prisma.ordemServico.findMany({
      where: { contratoId, status: { notIn: ["CONCLUIDA", "CANCELADA"] }, NOT: osFuturasIntocadasDoContrato(contratoId, agora) },
      select: { numero: true, status: true, atividades: { where: { status: { not: "AGENDADA" } }, select: { id: true }, take: 1 } }, orderBy: EM_ORDEM_DE_DATA,
    }),
  ]);
  // A agendada em que ninguém mexeu e que não vai ser cancelada está com a data passada: não andou, só ficou para trás
  const ficouParaTras = (o: (typeof abertas)[number]) => o.status === "AGENDADA" && !o.atividades.length;
  const osSeguem = abertas.filter((o) => !ficouParaTras(o)), osAtrasadas = abertas.filter(ficouParaTras);
  return {
    osACancelar: osACancelar.map((o) => o.numero),
    previsoes: previsoes._count._all,
    valorPrevisoes: Number(previsoes._sum.valor ?? 0),
    ficam: ficam._count._all,
    valorFicam: Number(ficam._sum.valor ?? 0),
    emitidas: emitidas._count._all,
    valorEmitidas: Number(emitidas._sum.valor ?? 0) - Number(emitidas._sum.valorRecebido ?? 0),
    osSeguem: osSeguem.map((o) => o.numero),
    osAtrasadas: osAtrasadas.map((o) => o.numero),
  };
}

/**
 * CO2: quando o contrato deixa de estar ATIVO (cancelado, encerrado, suspenso, vencido, excluído…),
 * a receita fantasma é limpa: cancela as previsões (PREVISTO) ainda não faturadas do
 * contrato — com motivo e evento na linha do tempo — e as OS AGENDADAS futuras e intocadas
 * (sem execução e sem financeiro). Nada recebido/faturado é alterado. Retorna o que foi cancelado.
 */
export async function encerrarFinanceiroDoContrato(contratoId: string, motivo = "Contrato deixou de estar ativo", usuarioId?: string) {
  const agora = new Date();
  const ct = await prisma.contrato.findUnique({ where: { id: contratoId }, select: { status: true } });
  const abertas = await prisma.contaReceber.findMany({ where: previsoesQueSaemDoContrato(contratoId, ct?.status, agora), select: { id: true, empresaId: true } });
  let previsoesCanceladas = 0;
  for (const c of abertas) {
    if (await cancelarPrevisaoDoContrato(c, motivo, usuarioId)) previsoesCanceladas++;
  }

  const candidatas = await prisma.ordemServico.findMany({ where: osFuturasIntocadasDoContrato(contratoId, agora), select: { id: true, empresaId: true } });
  await comLoteDePush(async () => { for (const os of candidatas) {
    await prisma.ordemServico.update({ where: { id: os.id }, data: { status: "CANCELADA" } });
    // OS futura que o contrato deixou de ter: os técnicos escalados recebem o push "OS cancelada"
    agendarPush(() => notificarOsCancelada(os.empresaId, os.id, motivo));
    if (usuarioId) {
      await prisma.osHistorico.create({
        data: {
          ordemServicoId: os.id, usuarioId, acao: ACAO_OS_CANCELADA_PELO_CONTRATO, detalhes: motivo,
          alteracoes: { origem: "contrato", mudancas: [{ campo: "Status da OS", antes: "Agendada", depois: "Cancelada" }] },
        },
      });
    }
  } });
  return { previsoesCanceladas, osCanceladas: candidatas.length };
}

/**
 * A ação que só a saída de ATIVO grava no histórico da OS (o cancelamento manual grava "OS inativada
 * (cancelada)"; o PUT da OS, "Status alterado"). É por ela que a volta a ATIVO acha o que reabrir.
 */
const ACAO_OS_CANCELADA_PELO_CONTRATO = "OS cancelada";

/**
 * As OS que a saída de ATIVO cancelou e que ainda dá para devolver à agenda: canceladas, do contrato,
 * nada no financeiro e nenhuma atividade passada ou que tenha andado (o mesmo "futura e intocada" da
 * saída, só que com a OS cancelada). A última linha do histórico tem de ser o cancelamento pelo
 * contrato: se alguém mexeu na OS depois, ela fica como está.
 */
async function osCanceladasPeloContrato(contratoId: string, agora: Date) {
  const candidatas = await prisma.ordemServico.findMany({
    where: { ...osFuturasIntocadasDoContrato(contratoId, agora), status: "CANCELADA" },
    select: { id: true, numero: true, historico: { orderBy: { criadoEm: "desc" }, take: 1, select: { acao: true } } },
    orderBy: EM_ORDEM_DE_DATA,
  });
  return candidatas.filter((o) => o.historico[0]?.acao === ACAO_OS_CANCELADA_PELO_CONTRATO);
}

/**
 * O que a entrada em ATIVO faria AGORA (o modal mostra antes de confirmar): as OS que voltam para a agenda, quantas
 * canceladas pelo contrato ficam como estão porque a data já passou e as cobranças: as que entram na previsão (do mês
 * atual em diante) e, no contrato que nunca cobrou (o que esperava a assinatura), os meses que já passaram.
 */
export async function impactoVoltaDoContrato(contratoId: string, agora = new Date()) {
  const [cobrancas, voltam, antesDoCancelamento, passadas] = await Promise.all([
    cobrancasDaEntradaEmAtivo(contratoId, agora),
    osCanceladasPeloContrato(contratoId, agora),
    cobrancasDeAntesDoCancelamento(contratoId, agora),
    prisma.ordemServico.count({
      where: {
        contratoId, status: "CANCELADA", medicaoItens: { none: {} },
        atividades: { some: { dataAgendada: { lt: agora } } },
        historico: { some: { acao: ACAO_OS_CANCELADA_PELO_CONTRATO } },
      },
    }),
  ]);
  return { osVoltam: voltam.map((o) => o.numero), osPassadas: passadas, ...cobrancas,
    cobrancasVoltam: antesDoCancelamento.length, valorCobrancas: antesDoCancelamento.reduce((s, c) => s + Number(c.valor), 0) };
}

/** As competências que `gerarPrevisaoContratoContasReceber` criaria ou devolveria, e as de antes do mês atual que ela não cria */
async function cobrancasDaEntradaEmAtivo(contratoId: string, agora: Date) {
  const nada = { previstas: null, semPrevisao: null };
  // sem-empresa: o contrato foi conferido por quem abre a janela da situação
  const c = await prisma.contrato.findUnique({ where: { id: contratoId } });
  const valor = c ? valorMensalDe(c) : 0;
  if (!c || valor <= 0 || !(await temModulo(c.empresaId, "financeiro"))) return nada;
  // sem-empresa: as contas do contrato conferido acima
  const contas = await prisma.contaReceber.findMany({
    where: { contratoId, refAno: { not: null }, refMes: { not: null } },
    select: { id: true, refAno: true, refMes: true, status: true, medicaoId: true, valor: true, canceladaEm: true, excluidaEm: true },
  });
  const p = partesBR(agora), atual = p.ano * 12 + p.mes;
  const indice = (x: { ano: number; mes: number }) => x.ano * 12 + x.mes - 1;
  const daCompetencia = new Map(contas.map((x) => [indice({ ano: x.refAno!, mes: x.refMes! }), x]));
  const grade = competenciasDoContrato(c.dataInicio, c.dataFim, undefined, passoCobranca(c));
  let desde: { ano: number; mes: number } | null = null, quantas = 0, total = 0;
  for (const comp of grade.filter((x) => indice(x) >= atual)) {
    const conta = daCompetencia.get(indice(comp));
    if (conta && (conta.status !== "CANCELADO" || conta.medicaoId || conta.excluidaEm || !(await canceladaPeloContrato(conta)))) continue;
    desde ??= comp; quantas++; total += conta ? Number(conta.valor) : valor;
  }
  const passadas = contas.length ? [] : grade.filter((x) => indice(x) < atual);
  return {
    previstas: desde ? { quantas, valor: Math.round(total * 100) / 100, desde } : null,
    semPrevisao: passadas.length ? { quantas: passadas.length, valor: Math.round(passadas.length * valor * 100) / 100, de: passadas[0], ate: passadas.at(-1)! } : null,
  };
}

/**
 * O contrato cancelado por engano e ativado de novo: as cobranças que o cancelamento tirou do mês dele e dos meses de
 * antes, ainda não faturadas. O serviço foi prestado: suspenso ou encerrado, elas teriam ficado (previsoesQueSaemDoContrato).
 * As do mês corrente em diante voltam por `gerarPrevisaoContratoContasReceber`; as do tempo em que ele esteve cancelado, não.
 */
async function cobrancasDeAntesDoCancelamento(contratoId: string, agora: Date) {
  // sem-empresa: o contrato foi conferido por quem chama
  const saida = await prisma.contratoHistoricoStatus.findFirst({ where: { contratoId }, orderBy: { createdAt: "desc" }, select: { statusNovo: true } });
  if (saida?.statusNovo !== "CANCELADO") return [];
  const hoje = partesBR(agora);
  // sem-empresa: as contas do contrato conferido por quem chama
  const contas = await prisma.contaReceber.findMany({
    where: { contratoId, status: "CANCELADO", medicaoId: null, lancamentoId: null, excluidaEm: null, refAno: { not: null }, refMes: { not: null }, canceladaEm: { not: null } },
    select: { id: true, empresaId: true, valor: true, refAno: true, refMes: true, canceladaEm: true }, orderBy: [{ refAno: "asc" }, { refMes: "asc" }],
  });
  // Só as que saíram no último cancelamento (saem todas juntas), não as de um cancelamento antigo
  const ultima = Math.max(0, ...contas.map((c) => c.canceladaEm!.getTime()));
  const n = (ano: number, mes: number) => ano * 12 + mes;
  const voltam: typeof contas = [];
  for (const c of contas) {
    if (ultima - c.canceladaEm!.getTime() > 10 * 60_000) continue;
    const ref = n(c.refAno!, c.refMes!), corte = partesBR(c.canceladaEm!);
    if (ref <= n(corte.ano, corte.mes + 1) && ref < n(hoje.ano, hoje.mes + 1) && await canceladaPeloContrato(c)) voltam.push(c);
  }
  const fechadas = voltam.length ? await mesFechadoDasContas(voltam[0].empresaId, "receber", voltam.map((c) => c.id)) : new Map<string, string>();
  return voltam.filter((c) => !fechadas.has(c.id));
}

/** Devolve a Previsto as cobranças de `cobrancasDeAntesDoCancelamento` (chamar ANTES de gravar a volta no histórico). O mês fechado fica como está */
export async function devolverCobrancasDoCancelamento(contratoId: string, numero: string, usuarioId?: string | null, agora = new Date()): Promise<number> {
  let voltaram = 0;
  for (const c of await cobrancasDeAntesDoCancelamento(contratoId, agora)) {
    voltaram += await prisma.$transaction((tx) => comMesAberto(tx, c.empresaId, { receber: { id: c.id } }, async () => {
      // sem-empresa: a conta veio da leitura do contrato, acima
      const r = await tx.contaReceber.updateMany({ where: { id: c.id, status: "CANCELADO", medicaoId: null }, data: { status: "PREVISTO", canceladaEm: null, motivoCancelamento: null } });
      if (r.count) await tx.contaReceberEvento.create({ data: { empresaId: c.empresaId, contaReceberId: c.id, tipo: "REABERTA", detalhe: detalheReaberta(numero), usuarioId: usuarioId ?? null } });
      return r.count;
    })).catch(() => 0);
  }
  return voltaram;
}

/**
 * Contrato voltou a ATIVO: as OS futuras que a saída de ATIVO cancelou voltam para a agenda (Agendada),
 * como as previsões que ela cancelou revivem em `gerarPrevisaoContratoContasReceber`. Sem isso o plano de
 * manutenção parava em silêncio: o cronograma conta a execução daquela OS como gerada e não a cria de novo.
 * As de data passada ficam canceladas (o mês parado não volta). Retorna quantas voltaram.
 */
export async function reabrirOsDoContrato(contratoId: string, motivo: string, usuarioId: string, agora = new Date()) {
  const voltam = await osCanceladasPeloContrato(contratoId, agora);
  let reabertas = 0;
  for (const os of voltam) {
    const r = await prisma.ordemServico.updateMany({ where: { id: os.id, status: "CANCELADA" }, data: { status: "AGENDADA" } });
    if (!r.count) continue;
    reabertas++;
    await prisma.osHistorico.create({
      data: {
        ordemServicoId: os.id, usuarioId, acao: "OS de volta à agenda", detalhes: motivo,
        alteracoes: { origem: "contrato", mudancas: [{ campo: "Status da OS", antes: "Cancelada", depois: "Agendada" }] },
      },
    });
  }
  return reabertas;
}

// ─────────────────────────────────────────────
// CONTAS A PAGAR
// ─────────────────────────────────────────────

/** Próximo número de conta a pagar (CP-AAAA-NNNN) pelo contador da empresa, sob trava (ver proximoNumeroContaReceber) */
export function proximoNumeroContaPagar(empresaId: string, db: Db = prisma) {
  return db === prisma ? prisma.$transaction((tx) => proximoNumero(tx, empresaId, "conta_pagar")) : proximoNumero(db as Prisma.TransactionClient, empresaId, "conta_pagar");
}

/**
 * Recalcula valorPago, saldoRestante, status e dataPagamento a partir dos pagamentos (dentro de uma transação, passe o `db`).
 * O pagamento estornado (D10) fica fora: é como se não tivesse sido feito.
 */
export async function recalcularContaPagar(contaPagarId: string, db: Db = prisma) {
  const conta = await db.contaPagar.findUnique({
    where: { id: contaPagarId },
    include: { pagamentos: { where: PAGAMENTO_VALENDO, orderBy: { dataPagamento: "desc" } } },
  });
  if (!conta) return null;
  if (conta.status === "CANCELADO") return conta;

  const valorTotal = Number(conta.valorTotal);
  const valorPago = conta.pagamentos.reduce((s, p) => s + Number(p.valor), 0);
  const saldoRestante = Math.max(0, valorTotal - valorPago);
  const venceu = diaCivilPassou(conta.dataVencimento); // só depois do dia de Brasília

  let status: "PENDENTE" | "PAGO_PARCIAL" | "PAGO_TOTAL" | "VENCIDO";
  if (saldoRestante <= 0.001) status = "PAGO_TOTAL";
  else if (valorPago > 0) status = "PAGO_PARCIAL";
  else status = venceu ? "VENCIDO" : "PENDENTE";

  return db.contaPagar.update({
    where: { id: contaPagarId },
    data: {
      valorPago,
      saldoRestante,
      status,
      dataPagamento: status === "PAGO_TOTAL" ? (conta.pagamentos[0]?.dataPagamento ?? new Date()) : null,
    },
  });
}

/**
 * Status da conta a receber LIBERADA depois de trocar o vencimento (auditoria 05/12, F3): a mesma
 * regra de recalcularContaPagar (VENCIDO ↔ PENDENTE acompanha a data). Adiada para hoje ou depois,
 * a ATRASADO volta a A_RECEBER; antecipada para um dia que já passou, a A_RECEBER vira ATRASADO (o
 * que marcarContasReceberVencidas faria na próxima leitura). Os outros status não mudam por data.
 */
export function statusReceberPeloVencimento<S extends string>(status: S, dataVencimento: Date | string | null | undefined, agora: Date = new Date()): S | "A_RECEBER" | "ATRASADO" {
  if (status !== "A_RECEBER" && status !== "ATRASADO") return status;
  return diaCivilPassou(dataVencimento, agora) ? "ATRASADO" : "A_RECEBER";
}

// ─────────────────────────────────────────────
// DASHBOARD FINANCEIRO
// ─────────────────────────────────────────────

/**
 * Marca como ATRASADO as contas a receber LIBERADAS (A_RECEBER) vencidas. PREVISTO não
 * vira ATRASADO (C6/F5): previsão de contrato ainda não faturada não é cobrança vencida —
 * era isso que marcava o cliente como inadimplente e enchia o portal de "boletos vencidos".
 * Único lugar da regra: dashboard e lista usam esta função.
 */
export async function marcarContasReceberVencidas(empresaId: string) {
  // Vencimento é dia civil: vence quando o dia de Brasília passou (não às 21h da véspera)
  return prisma.contaReceber.updateMany({
    where: { empresaId, status: "A_RECEBER", dataVencimento: { lt: hojeDiaCivil() } },
    data: { status: "ATRASADO" },
  });
}

/** Agregações para o dashboard financeiro: cards do mês, série de 6 meses e alertas. */
export async function resumoFinanceiro(empresaId: string) {
  // Tudo pelo calendário de Brasília; vencimento/recebimento/pagamento são dias civis
  const agora = new Date();
  const inicioMes = inicioMesDiaCivil(agora);
  const fimMes = new Date(inicioMesDiaCivil(agora, 1).getTime() - 1);
  const hojeIni = hojeDiaCivil(agora);

  // Marca contas vencidas (receber e pagar)
  await marcarContasReceberVencidas(empresaId);
  await prisma.contaPagar.updateMany({
    where: { empresaId, status: "PENDENTE", dataVencimento: { lt: hojeIni } },
    data: { status: "VENCIDO" },
  });

  // Varredura 16/12 (itens 6 a 8): cada número com link conta pelo MESMO where da lista que o link abre
  // (lib/financeiro/painel-links): o número do card e as linhas da lista não se separam
  const f = filtrosPainel(agora);
  const naLista = (sp: Record<string, string>) => ({ AND: [whereListaReceber(empresaId, sp, lerPeriodo(sp, agora, { permitirTodos: true }), agora)] });
  const naListaPagar = (sp: Record<string, string>) => ({ AND: [whereListaPagar(empresaId, sp, lerPeriodo(sp, agora, { permitirTodos: true }), agora)] });

  const [
    aReceberMes, recebidoMes, contasRecebidasMes, vencidoReceber, aPagarMesAgg, pagasVencidas,
    vencemHojeReceber, vencemHojePagar,
  ] = await Promise.all([
    // Em aberto pelo SALDO (a baixa parcial já entrou: valor − valorRecebido)
    prisma.contaReceber.aggregate({ where: naLista(f.aReceberMes), _sum: { valor: true, valorRecebido: true }, _count: true }),
    // Recebido pela data de cada recebimento (parcial ou total) + as recebidas antigas
    recebidoNoPeriodo(empresaId, { gte: inicioMes, lte: fimMes }),
    // As contas desse dinheiro (a que recebeu duas vezes no mês conta uma vez): as linhas que o link mostra
    prisma.contaReceber.count({ where: naLista(f.recebidoMes) }),
    prisma.contaReceber.aggregate({ where: naLista(f.vencidoReceber), _sum: { valor: true, valorRecebido: true }, _count: true }),
    // A mesma "em aberto" do Previsto do fluxo de caixa (lib/financeiro/fluxo-caixa), pelo saldo restante
    prisma.contaPagar.aggregate({ where: naListaPagar(f.aPagarMes), _sum: { saldoRestante: true }, _count: true }),
    // auditoria 05/12, F8: a mesma condição do card "Vencidos" da lista que o card abre (inclui a paga
    // em parte já vencida), pelo saldo restante (CAMPO_CARD_PAGAR.VENCIDO)
    prisma.contaPagar.aggregate({ where: naListaPagar(f.vencidoPagar), _sum: { saldoRestante: true }, _count: true }),
    prisma.contaReceber.count({ where: naLista(f.vencemHojeReceber) }),
    prisma.contaPagar.count({ where: naListaPagar(f.vencemHojePagar) }),
  ]);

  // Série de 6 meses (entradas recebidas x saídas pagas): FIN-14, os 6 meses de uma vez (antes, um mês por vez),
  // junto com as vencidas sem aviso (FIN-12: a mesma condição do filtro da lista que o alerta abre)
  const [semNotificacao, meses] = await Promise.all([
    prisma.contaReceber.count({ where: { empresaId, excluidaEm: null, ...condVencidaSemAviso(agora) } }),
    Promise.all([5, 4, 3, 2, 1, 0].map(async (i) => {
      const ini = inicioMesDiaCivil(agora, -i);
      const fim = new Date(inicioMesDiaCivil(agora, -i + 1).getTime() - 1);
      const [ent, sai] = await Promise.all([
        recebidoNoPeriodo(empresaId, { gte: ini, lte: fim }),
        prisma.pagamentoContaPagar.aggregate({ where: { contaPagar: { empresaId, status: { not: "CANCELADO" } }, OR: faixasDeDias({ gte: ini, lte: fim }).map((f) => ({ dataPagamento: f })), ...PAGAMENTO_VALENDO }, _sum: { valor: true } }),
      ]);
      return {
        mes: formatarData(ini, "MMM"),
        ref: formatarData(ini, "yyyy-MM"), // o ano e o nome completo no gráfico (lib/financeiro/grafico-meses)
        entradas: ent.valor,
        saidas: Number(sai._sum.valor ?? 0),
      };
    })),
  ]);

  const num = (v: any) => Number(v ?? 0);
  // Opção A (P3): os orçamentos aprovados "a faturar" do mês (sem conta desde a P2) entram na previsão
  // no lugar da conta Prevista que a aprovação criava — mesmo número no card e no saldo
  const mesAtual = chaveMesBR(agora);
  const faturar = await aFaturar(empresaId, { de: mesAtual, ate: mesAtual }, agora);
  const contasAReceberMes = saldoDoAgregado(aReceberMes);
  const totalAReceberMes = Math.round((contasAReceberMes + faturar.valor) * 100) / 100;
  const totalAPagarMes = num(aPagarMesAgg._sum?.saldoRestante);

  return {
    aReceberMes: {
      valor: totalAReceberMes, qtd: aReceberMes._count,
      /** Só as contas em aberto do mês (sem o "a faturar") */
      contas: contasAReceberMes,
      aFaturar: { valor: faturar.valor, qtd: faturar.qtd },
    },
    recebidoMes: { valor: recebidoMes.valor, qtd: contasRecebidasMes },
    vencidoReceber: { valor: saldoDoAgregado(vencidoReceber), qtd: vencidoReceber._count },
    aPagarMes: { valor: totalAPagarMes, qtd: aPagarMesAgg._count },
    pagasVencidas: { valor: num(pagasVencidas._sum?.saldoRestante), qtd: pagasVencidas._count },
    // FIN-10: a regra do Saldo previsto (lib/financeiro/fluxo-caixa)
    saldoPrevisto: saldoPrevisto({ aReceber: contasAReceberMes, atrasado: 0, aFaturar: faturar.valor, aPagar: totalAPagarMes }),
    meses,
    alertas: {
      vencemHoje: vencemHojeReceber + vencemHojePagar,
      vencemHojeReceber, vencemHojePagar,
      vencidasSemNotificacao: semNotificacao,
    },
  };
}

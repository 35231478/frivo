/**
 * "Faturar" (faturamento avulso) — servidor. A empresa vem sempre de quem chama (sessão).
 * Reusa a engine da medição: cria a Medicao ADICIONAL marcada `avulsa`, já LIBERADA para a nota
 * (sem a aprovação do cliente, D3), com os itens ligados à origem, e gera a conta a receber pelo
 * líquido (cobrarMedicaoNaTransacao, na mesma transação — a previsão do orçamento vira a cobrança, sem duplicar).
 * Travas C6/C7: origem trancada na transação (travarOrigens) e o saldo lido ali dentro.
 * Retenções: herdadas do cadastro dos serviços da nota (ajustáveis depois no "Editar").
 *
 * P5 — faturamento parcial: "Faturar parcial" fatura PARTE da origem (valor ou percentual do total); cada parte é
 * uma fatura própria (número, NFS-e, conta a receber, retenções sobre a parte). O "Faturar" (tudo) fatura o saldo:
 * sem parcial antes, é a fatura cheia de sempre; depois de uma parcial, é o resto (também marcado parcial).
 * Saldo zerado → "existente" (abre a última fatura). Cancelar uma fatura devolve o valor dela ao saldo sozinho:
 * o faturado é a soma das faturas vivas.
 */

import { prisma } from "@/lib/prisma";
import { lerPorPartes } from "@/lib/ler-por-partes";
import { ErroCobrancaMedicao, cobrarMedicaoNaTransacao } from "@/lib/financeiro-server";
import { ErroConta, parcelarConta } from "@/lib/financeiro/parcelas-server";
import { dividirEmParcelas, MAX_PARCELAS } from "@/lib/financeiro/parcelas";
import { faturamentoDaOrigem, itensFaturaveisDaOs, medicoesDaOrigem, travarOrigens } from "@/lib/faturamento-os";
import { msgCobradoPelaObra, obrasQueCobram } from "@/lib/projetos/obra-que-cobra-server";
import { registrarEvento } from "@/lib/orcamentos/ciclo-server";
import { chaveDiaCivil, chaveHojeBR, partesBR } from "@/lib/fuso";
import { retencoesHerdadas } from "@/lib/financeiro/retencoes-server";
import { acertarVendaDaFatura } from "@/lib/estoque/venda-server";
import { proximoNumero } from "@/lib/numeracao-server";
import { travaFaturarOrcamento, travaFaturarOs } from "@/lib/pedido-cliente/server";
import { travaFaturarCampoDaOs } from "@/lib/os/material-campo-cobranca-server";
import { rotuloDaOs } from "@/lib/os/aceite";
import { formatarMoeda } from "@/lib/utils";
import { JANELA_DINHEIRO_MS, msgRepetida, REPETIDA } from "@/lib/ao-mesmo-tempo/repetida";
import type { Prisma } from "@prisma/client";
import type { ParcelaPlano } from "@/lib/financeiro/parcelas";
import { lerPlano, planoComEntradaDoOrcamento, planoNaConta } from "@/lib/orcamentos/venda";
import { comMesAberto, ErroMesFechado } from "@/lib/financeiro/mes-fechado-server";
import { classificacaoDaConta } from "@/lib/orcamentos/venda-server";
import {
  faturaDaOs, faturaDoOrcamento, faturaParcial, motivoNaoFaturarOrcamento, motivoNaoFaturarOs, numeroFatura, percentualDoTotal,
  rotuloParcial, SELECT_ORC, validarParcial, vencimentoAvulso, type Fatura, type PedidoParcial,
} from "@/lib/faturamento/fatura";

export interface FaturaResumo { id: string; numero: string }
export interface ParteFaturada { percentual: number; valor: number; saldoRestante: number }
export type ResultadoFaturar =
  | { tipo: "nao-encontrado" }
  | { tipo: "bloqueado"; erro: string; repetida?: true }
  | { tipo: "vazio"; erro: string }
  | { tipo: "existente"; fatura: FaturaResumo }
  | { tipo: "criada"; fatura: FaturaResumo; parcelas?: number; avisoParcelas?: string; avisoEstoque?: string; parcial?: ParteFaturada };

/** "Faturar em N×": o servidor divide o valor FINAL da conta (líquido − retenções) a partir do 1º vencimento */
export interface ParcelamentoFaturar {
  quantidade: number;
  /** Sem data: o vencimento da fatura (dia de faturamento do cliente), senão daqui a 30 dias */
  primeiroVencimento?: string | null;
}

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/** A mesma parte desta origem, já faturada hoje: quem faturou e a hora (a origem está travada por quem chama) */
async function parteRepetida(tx: Tx, origem: { orcamentoId?: string; osId?: string }, valorLiquido: number): Promise<string | null> {
  const igual = await tx.medicao.findFirst({
    where: {
      faturaParcial: true, valorLiquido, status: { not: "CANCELADA" }, criadoEm: { gte: new Date(Date.now() - JANELA_DINHEIRO_MS) },
      itens: { some: origem.osId ? { ordemServicoId: origem.osId } : { orcamentoId: origem.orcamentoId } },
    },
    orderBy: { criadoEm: "desc" }, select: { criadoEm: true },
  });
  if (!igual) return null;
  const feito = origem.osId
    ? await tx.osHistorico.findFirst({ where: { ordemServicoId: origem.osId, acao: "OS faturada" }, orderBy: { criadoEm: "desc" }, select: { usuario: { select: { nome: true } } } })
    : await tx.orcamentoEvento.findFirst({ where: { orcamentoId: origem.orcamentoId, tipo: "FATURADO" }, orderBy: { criadoEm: "desc" }, select: { usuario: { select: { nome: true } } } });
  return msgRepetida(`Fatura parcial de ${formatarMoeda(valorLiquido)}`, feito?.usuario?.nome, igual.criadoEm);
}

interface Origem {
  empresaId: string;
  usuarioId: string;
  clienteId: string;
  /** COM-1: o vendedor da venda (do orçamento ou da OS) vai para a fatura */
  vendedorId?: string | null;
  diaFaturamento: number | null;
  /** Descrição da fatura cheia ("Orçamento ORC-… — nome" / "OS … — título") */
  descricao: string;
  /** A fatura CHEIA de hoje (o total da origem é o líquido dela) */
  fatura: Fatura;
  origem: { orcamentoId?: string; osId?: string };
  /** O número do pedido do cliente da origem (vai na fatura e na discriminação da NFS-e) */
  pcNumero?: string | null;
  /** Registro na origem (histórico da OS / linha do tempo do orçamento), dentro da transação */
  registrar: (tx: Tx, numero: string, detalhe: string) => Promise<unknown>;
  parcelamento?: ParcelamentoFaturar | null;
  /** "Faturar parcial": a parte pedida (valor ou percentual do total). Ausente = "Faturar" (o saldo) */
  parcial?: PedidoParcial | null;
  /** Nova venda: a classificação que a conta leva e os vencimentos escolhidos (só na fatura cheia) */
  classificacao?: Prisma.ContaReceberUncheckedUpdateInput;
  plano?: ParcelaPlano[] | null;
}

async function criarFatura(o: Origem): Promise<ResultadoFaturar> {
  try {
    return await criarFaturaComConta(o);
  } catch (e) {
    if (e instanceof ErroCobrancaMedicao) return { tipo: "bloqueado", erro: e.message };
    throw e;
  }
}

async function criarFaturaComConta(o: Origem): Promise<ResultadoFaturar> {
  const agora = partesBR();
  const r = await prisma.$transaction(async (tx) => {
    await travarOrigens(tx, { osIds: o.origem.osId ? [o.origem.osId] : [], orcamentoIds: o.origem.orcamentoId ? [o.origem.orcamentoId] : [] });
    const fat = await faturamentoDaOrigem(tx, o.origem, o.fatura.valorLiquido);
    // Medição de contrato/manual viva cobrindo a origem, ou saldo zerado: leva à existente (nunca cobra 2×)
    if (fat.outra) return { tipo: "existente" as const, fatura: { id: fat.outra.id, numero: fat.outra.numero } };
    if (fat.saldo <= 0 && fat.ultima) return { tipo: "existente" as const, fatura: { id: fat.ultima.id, numero: fat.ultima.numero } };

    // Quanto desta vez: a parte pedida (validada contra o saldo) ou o saldo inteiro
    let valor = fat.saldo;
    if (o.parcial) {
      const v = validarParcial({ total: fat.total, saldo: fat.saldo }, o.parcial);
      if (!v.ok) return { tipo: "bloqueado" as const, erro: v.erro };
      valor = v.valor;
    }
    // É parcial quando não fecha a origem inteira de uma vez (parte pedida menor que o saldo, ou já houve parte antes)
    const ehParcial = valor < fat.saldo - 0.005 || fat.faturado > 0;
    const percentual = percentualDoTotal(valor, fat.total);
    const fatura = ehParcial ? faturaParcial(o.fatura, valor, rotuloParcial(percentual)) : o.fatura;
    if (!fatura.linhas.length || fatura.valorLiquido <= 0) return { tipo: "vazio" as const, erro: "Nada a faturar nesta parte." };
    if (o.parcial && !o.parcial.confirmarRepetida) {
      const repetida = await parteRepetida(tx, o.origem, fatura.valorLiquido);
      if (repetida) return { tipo: "bloqueado" as const, erro: repetida, ...REPETIDA };
    }
    const descricao = (ehParcial ? `Parcial ${rotuloParcial(percentual).replace(/^parcial /, "")} — ${o.descricao}` : o.descricao).slice(0, 300);
    // Retenções herdadas dos serviços, sobre o valor desta fatura (parcial: proporcional, pela mesma regra)
    const ret = await retencoesHerdadas(o.empresaId, { valorTotal: fatura.valorTotal, valorLiquido: fatura.valorLiquido, linhas: fatura.linhas }, { clienteId: o.clienteId });

    // Número pelo contador da empresa, sob trava (a mesma de toda medição/fatura)
    const numero = await proximoNumero(tx, o.empresaId, "medicao");
    const criada = await tx.medicao.create({
      data: {
        empresaId: o.empresaId, clienteId: o.clienteId, vendedorId: o.vendedorId ?? null, numero, tipo: "ADICIONAL", avulsa: true,
        faturaParcial: ehParcial, percentualFaturado: ehParcial ? percentual : null,
        mes: agora.mes + 1, ano: agora.ano, descricao,
        // D3: o avulso vai direto para a nota (a aprovação do cliente é só da medição de contrato)
        status: "PC_RECEBIDO", dataAprovacao: new Date(), pcNumero: o.pcNumero ?? null, pcRecebidoEm: o.pcNumero ? new Date() : null,
        // O plano da venda primeiro; à vista com o vencimento escolhido (hoje só o chat manda); sem eles, o do cliente
        dataVencimento: o.plano?.length && !ehParcial ? new Date(`${o.plano[0].vencimento}T00:00:00.000Z`)
          : o.parcelamento?.quantidade === 1 && o.parcelamento.primeiroVencimento ? new Date(`${o.parcelamento.primeiroVencimento}T00:00:00.000Z`)
          : vencimentoAvulso(o.diaFaturamento, { ano: agora.ano, mes0: agora.mes, dia: agora.dia }),
        valorTotal: fatura.valorTotal, descontoValor: fatura.descontoValor, valorLiquido: fatura.valorLiquido,
        // Retenções herdadas dos serviços: a conta a receber/boleto sai pelo líquido
        ...ret.campos, valorRetencoes: ret.total,
        tokenPublico: crypto.randomUUID(),
        itens: {
          create: fatura.linhas.map((l, ordem) => ({
            tipo: l.tipo, descricao: l.descricao, quantidade: l.quantidade, valorUnitario: l.valorUnitario, valorTotal: l.valorTotal,
            servicoId: l.servicoId ?? null, produtoId: l.produtoId ?? null, orcamentoId: l.orcamentoId ?? null,
            ordemServicoId: l.ordemServicoId ?? null, ordem, ...ret.itens[ordem],
          })),
        },
      },
      select: { id: true, numero: true },
    });
    const saldoRestante = Math.round((fat.saldo - fatura.valorLiquido) * 100) / 100;
    await o.registrar(tx, criada.numero, `Fatura ${numeroFatura(criada.numero)}${ehParcial ? ` (${rotuloParcial(percentual)})` : ""}`);
    // QA-38: o produto vendido sem OS sai do estoque agora (o da OS sai no consumo dela)
    // A conta nasce junto: recusada (mês fechado), a fatura também não fica
    const daVenda = await cobrarMedicaoNaTransacao(tx, criada.id);
    // Nova venda: categoria, centro de custo, conta, forma, competência e observação, antes de dividir (as parcelas copiam)
    const classificacao = o.classificacao;
    if (classificacao && Object.keys(classificacao).length)
      await comMesAberto(tx, o.empresaId, { receber: { id: daVenda.id } }, () => tx.contaReceber.update({ where: { id: daVenda.id }, data: classificacao }));
    const avisos = await acertarVendaDaFatura(tx, { empresaId: o.empresaId, usuarioId: o.usuarioId }, criada.id);
    return {
      tipo: "criada" as const, fatura: criada, conta: daVenda, ...(avisos.length ? { avisoEstoque: avisos.join(" ") } : {}),
      ...(ehParcial ? { parcial: { percentual, valor: fatura.valorLiquido, saldoRestante } } : {}),
    };
  }, { timeout: 20_000 }).catch((e) => {
    // A competência da venda é de um mês fechado: nada nasce, e a tela diz por quê
    if (e instanceof ErroMesFechado) return { tipo: "bloqueado" as const, erro: e.message };
    throw e;
  });

  if (r.tipo !== "criada") return r;
  // A conta a receber pelo líquido já nasceu com a fatura, na mesma transação
  const { conta, ...resultado } = r;
  // Parcelada no próprio Faturar: o valor final da conta dividido em N parcelas mensais. A fatura já
  // existe: se o parcelamento for recusado, ela fica inteira e o aviso volta para a tela
  // Os vencimentos escolhidos na venda valem como estão, no valor final da conta (com retenção, na proporção)
  const plano = o.plano && o.plano.length > 1 && !r.parcial ? o.plano : null;
  const parc: ParcelamentoFaturar | null | undefined = plano ? { quantidade: plano.length } : o.parcelamento;
  if (parc && parc.quantidade > 1) {
    try {
      const qtd = Math.min(MAX_PARCELAS, Math.floor(parc.quantidade));
      await prisma.$transaction((tx) => parcelarConta(tx, {
        empresaId: o.empresaId, contaId: conta.id, usuarioId: o.usuarioId,
        parcelas: plano ? planoNaConta(plano, Number(conta.valor)) : dividirEmParcelas(Number(conta.valor), qtd, parc.primeiroVencimento || (conta.dataVencimento ? chaveDiaCivil(conta.dataVencimento) : chaveHojeBR(30))),
      }), { timeout: 20_000 });
      return { ...resultado, parcelas: qtd };
    } catch (e) {
      if (!(e instanceof ErroConta)) throw e;
      return { ...resultado, avisoParcelas: `Fatura criada sem parcelar: ${e.message}` };
    }
  }
  return resultado;
}


/**
 * Os vencimentos escolhidos no formulário. No orçamento, o cliente pode aprovar depois do primeiro vencimento: aí valem a
 * condição de pagamento e a regra de sempre, contadas da aprovação, para a cobrança não nascer vencida.
 * Com entrada, o plano vale sempre: só o que já venceu passa para hoje (o mesmo que o cliente lê no link).
 */
function planoNaAprovacao(o: { dataVenda: Date | null; parcelasPlano: unknown }, total: number) {
  const comEntrada = planoComEntradaDoOrcamento(o, total, chaveHojeBR());
  if (comEntrada) return comEntrada;
  const plano = lerPlano(o.parcelasPlano);
  return plano && !o.dataVenda && plano[0].vencimento < chaveHojeBR() ? null : plano;
}

/**
 * Faturar o orçamento aprovado (com ou sem OS): os itens como o cliente aprovou. `parcial`: só a parte pedida.
 * `usarPlano` (a aprovação): os vencimentos escolhidos na venda. No Faturar manual, quem fatura escolhe as
 * parcelas; sem escolha, o orçamento com entrada sai com a entrada e as parcelas combinadas.
 */
export async function faturarOrcamento(p: { empresaId: string; usuarioId: string; orcamentoId: string; parcelamento?: ParcelamentoFaturar | null; parcial?: PedidoParcial | null; usarPlano?: boolean }): Promise<ResultadoFaturar> {
  // As conferências são só leitura e saem juntas; as recusas seguem na ordem de sempre
  const [orc, lidas, obras, semPedido, campo] = await Promise.all([
    lerPorPartes({ where: { id: p.orcamentoId, empresaId: p.empresaId }, select: SELECT_ORC } satisfies Prisma.OrcamentoFindFirstArgs, (a) => prisma.orcamento.findFirst(a), 2),
    medicoesDaOrigem(prisma, { orcamentoId: p.orcamentoId }),
    obrasQueCobram(p.empresaId, [p.orcamentoId]),
    travaFaturarOrcamento(p.empresaId, p.orcamentoId),
    prisma.ordemServico.findFirst({ where: { orcamentoOrigemId: p.orcamentoId, empresaId: p.empresaId }, select: { id: true } })
      .then((os) => (os ? travaFaturarCampoDaOs(os.id) : null)),
  ]);
  if (!orc) return { tipo: "nao-encontrado" };
  const fatura = faturaDoOrcamento(orc);
  // Já faturado por inteiro (direto ou pela OS gerada dele): leva à fatura, antes de qualquer outra regra
  const fat = await faturamentoDaOrigem(prisma, { orcamentoId: orc.id }, fatura.valorLiquido, undefined, lidas);
  if (fat.outra) return { tipo: "existente", fatura: { id: fat.outra.id, numero: fat.outra.numero } };
  if (fat.saldo <= 0 && fat.ultima) return { tipo: "existente", fatura: { id: fat.ultima.id, numero: fat.ultima.numero } };
  const motivo = motivoNaoFaturarOrcamento(orc);
  if (motivo) return { tipo: "bloqueado", erro: motivo };
  // O orçamento virou obra e ela já lançou a cobrança: faturar aqui cobraria o cliente duas vezes
  const obra = obras.get(orc.id);
  if (obra) return { tipo: "bloqueado", erro: msgCobradoPelaObra(obra.numero) };
  // O cliente exige o pedido dele e o orçamento ainda não tem (nem foi liberado): não fatura (lib/pedido-cliente)
  if (semPedido) return { tipo: "bloqueado", erro: semPedido };
  // Leva I.2: com a OS gerada, o material lançado em campo ("Cobrado à parte") espera a conferência — a mesma trava da OS
  if (campo) return { tipo: "bloqueado", erro: campo };
  if (!fatura.linhas.length || fatura.valorLiquido <= 0) return { tipo: "vazio", erro: "Nada a faturar: o orçamento não tem itens com valor." };
  return criarFatura({
    empresaId: p.empresaId, usuarioId: p.usuarioId, clienteId: orc.clienteId, vendedorId: orc.vendedorId, diaFaturamento: orc.cliente.diaFaturamento,
    descricao: `${orc.dataVenda ? "Venda" : "Orçamento"} ${orc.codigo} — ${orc.nome}`.slice(0, 300), fatura, origem: { orcamentoId: orc.id }, pcNumero: orc.pedidoCliente?.numero ?? null,
    parcelamento: p.parcelamento, parcial: p.parcial, classificacao: classificacaoDaConta(orc), plano: p.parcial ? null : p.usarPlano ? planoNaAprovacao(orc, fatura.valorLiquido) : p.parcelamento ? null : planoComEntradaDoOrcamento(orc, fatura.valorLiquido, chaveHojeBR()),
    registrar: (tx, _numero, detalhe) => registrarEvento({ empresaId: p.empresaId, orcamentoId: orc.id, tipo: "FATURADO", detalhe, usuarioId: p.usuarioId }, tx),
  });
}

/** Faturar a OS concluída (sem contrato): itens executados + adicionais "Cobrar" com preço. `parcial`: só a parte pedida */
export async function faturarOs(p: {
  empresaId: string; usuarioId: string; osId: string; parcelamento?: ParcelamentoFaturar | null; parcial?: PedidoParcial | null;
  /** Competência, categoria, forma e conta escolhidas por quem fatura (já conferidas): valem no lugar das do orçamento */
  classificacao?: Prisma.ContaReceberUncheckedUpdateInput;
}): Promise<ResultadoFaturar> {
  const os = await prisma.ordemServico.findFirst({
    where: { id: p.osId, empresaId: p.empresaId },
    select: { id: true, numero: true, status: true, contratoId: true, emGarantia: true, clienteId: true, descricao: true, vendedorId: true, orcamentoOrigemId: true, orcamentoOrigem: { select: { vendedorId: true, dataVenda: true, categoriaId: true, centroCustoId: true, contaBancariaId: true, formaPagamento: true, parcelasPlano: true, observacaoPagamento: true } }, cliente: { select: { diaFaturamento: true } }, pedidoCliente: { select: { numero: true } } },
  });
  if (!os) return { tipo: "nao-encontrado" };
  const { itens, adicionais } = await itensFaturaveisDaOs(os.id);
  // O serviço do catálogo: o do orçamento de origem ou o próprio da OS avulsa (E3.3b)
  const fatura = faturaDaOs(os.id, itens.map((i) => ({ ...i, servicoId: i.orcamentoServico?.servicoId ?? i.servicoId ?? null })), adicionais.map((a) => ({ descricao: a.descricao, valor: a.valor })));
  // Já faturada por inteiro (a OS passa a "Faturada" depois): leva à fatura, antes de qualquer outra regra
  const fat = await faturamentoDaOrigem(prisma, { osId: os.id }, fatura.valorLiquido);
  if (fat.outra) return { tipo: "existente", fatura: { id: fat.outra.id, numero: fat.outra.numero } };
  if (fat.saldo <= 0 && fat.ultima) return { tipo: "existente", fatura: { id: fat.ultima.id, numero: fat.ultima.numero } };
  const motivo = motivoNaoFaturarOs(os);
  if (motivo) return { tipo: "bloqueado", erro: motivo };
  const obra = os.orcamentoOrigemId ? (await obrasQueCobram(p.empresaId, [os.orcamentoOrigemId])).get(os.orcamentoOrigemId) : null;
  if (obra) return { tipo: "bloqueado", erro: msgCobradoPelaObra(obra.numero) };
  // O cliente exige o pedido dele e a OS ainda não tem (nem foi liberada): não fatura (lib/pedido-cliente)
  const semPedido = await travaFaturarOs(p.empresaId, os.id);
  if (semPedido) return { tipo: "bloqueado", erro: semPedido };
  // Leva I.2: material lançado em campo ("Cobrado à parte") espera a conferência do escritório
  const campo = await travaFaturarCampoDaOs(os.id);
  if (campo) return { tipo: "bloqueado", erro: campo };
  if (!fatura.linhas.length || fatura.valorLiquido <= 0) {
    return { tipo: "vazio", erro: "Nada a faturar: marque os itens executados (ou os adicionais \"Cobrar\" com preço)." };
  }
  const titulo = (os.descricao ?? "").split("\n")[0].trim();
  return criarFatura({
    empresaId: p.empresaId, usuarioId: p.usuarioId, clienteId: os.clienteId, vendedorId: os.vendedorId ?? os.orcamentoOrigem?.vendedorId ?? null, diaFaturamento: os.cliente.diaFaturamento,
    descricao: `${rotuloDaOs(os.numero)}${titulo ? ` — ${titulo}` : ""}`.slice(0, 300), fatura, origem: { osId: os.id }, pcNumero: os.pedidoCliente?.numero ?? null,
    parcelamento: p.parcelamento, parcial: p.parcial, classificacao: { ...(os.orcamentoOrigem && classificacaoDaConta(os.orcamentoOrigem)), ...p.classificacao },
    // Sem parcelas escolhidas, a entrada combinada no orçamento de origem, no valor desta OS
    plano: p.parcial || p.parcelamento || !os.orcamentoOrigem ? null : planoComEntradaDoOrcamento(os.orcamentoOrigem, fatura.valorLiquido, chaveHojeBR()),
    registrar: (tx, _numero, detalhe) => tx.osHistorico.create({
      data: { ordemServicoId: os.id, usuarioId: p.usuarioId, acao: "OS faturada", detalhes: detalhe },
    }),
  });
}

/** O faturamento da origem para a tela (orçamento): total da fatura cheia, faturado, saldo e as faturas */
export async function faturamentoDoOrcamento(orcamentoId: string, empresaId: string) {
  const orc = await prisma.orcamento.findFirst({ where: { id: orcamentoId, empresaId }, select: SELECT_ORC });
  if (!orc) return null;
  const total = orc.tipo === "COMUM" ? faturaDoOrcamento(orc).valorLiquido : 0;
  return faturamentoDaOrigem(prisma, { orcamentoId }, total);
}

/** O faturamento da origem para a tela (OS avulsa): total = itens executados + adicionais "Cobrar" de hoje */
export async function faturamentoDaOs(osId: string, op: { aoConcluir?: boolean } = {}) {
  const { itens, adicionais } = await itensFaturaveisDaOs(osId, op);
  const total = faturaDaOs(osId, itens.map((i) => ({ ...i, servicoId: i.orcamentoServico?.servicoId ?? i.servicoId ?? null })), adicionais.map((a) => ({ descricao: a.descricao, valor: a.valor }))).valorLiquido;
  return faturamentoDaOrigem(prisma, { osId }, total);
}

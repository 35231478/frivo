/**
 * Operacional e financeiro num sistema só (Field, op05): o orçamento APROVADO, pelo escritório ("Cliente aprovou")
 * ou pelo cliente no link, gera sozinho a OS e a conta a receber, sem ninguém redigitar nada. Usa os mesmos
 * caminhos dos botões manuais, que continuam valendo:
 *  - a OS: `gerarOsDoOrcamento` (cliente, local, itens, vendedor e pedido do cliente do orçamento). Nasce aberta,
 *    sem técnico e sem data: entra na fila "Sem técnico" e o escritório agenda. Já tem OS: não cria outra;
 *  - a cobrança: `faturarOrcamento` (a fatura avulsa liberada e a conta a receber pelo líquido, no vencimento do
 *    cliente). Só com o módulo Financeiro ligado. Já faturado (direto ou pela OS): não cobra de novo.
 *
 * O que não der (proposta de contrato, cliente que exige pedido, módulo desligado, orçamento sem valor) não
 * desfaz a aprovação: fica anotado na linha do tempo do orçamento com o motivo, e o botão manual continua lá.
 */
import { prisma } from "@/lib/prisma";
import { temModulo } from "@/lib/modulos/servidor";
import { gerarOsDoOrcamento } from "@/lib/orcamentos/gerar-os-server";
import { faturarOrcamento } from "@/lib/faturamento/faturar-server";
import { chaveDiaCivil, chaveHojeBR } from "@/lib/fuso";
import { vendaAVista } from "@/lib/orcamentos/condicao-pagamento";
import { vencimentoSugerido } from "@/lib/orcamentos/venda";
import { registrarEvento } from "@/lib/orcamentos/ciclo-server";
import { resolverTecnicos } from "@/lib/atividade-tecnicos";
import { sincronizarStatusOs } from "@/lib/os/sincronizar-status";
import type { ExecucaoPreparada } from "@/lib/os/abertura";
import { resumoAutomatico, type PassoAutomatico } from "@/lib/orcamentos/aprovado";

export interface ResultadoAprovado { os: PassoAutomatico; cobranca: PassoAutomatico }

/** A 1ª atividade da OS automática: sem técnico, sem data (o escritório agenda pela OS ou pelo Calendário) */
async function execucaoSemTecnico(empresaId: string, servicos: { descricao: string }[]): Promise<ExecucaoPreparada> {
  const tecnicos = await resolverTecnicos(empresaId, { tecnicoIds: [], responsavelId: null, equipeId: null }, null, { exigir: false });
  // Um serviço só: a visita leva o nome dele (é o que o técnico vê no app e o cliente lê no relatório)
  const titulo = (servicos.length === 1 && servicos[0].descricao.trim().slice(0, 120)) || "Atendimento";
  return { titulo, tipoOsId: null, prazoExecucaoDias: null, dataAgendada: null, semHorario: false, duracaoMin: null, tecnicos, veiculoId: null };
}

/**
 * Chamar DEPOIS da aprovação gravada. `quemId`: quem registrou (escritório); nulo = o cliente pelo link, e a OS e a
 * fatura ficam em nome do vendedor (ou de quem criou o orçamento). Nunca lança: cada passo devolve o que fez.
 */
export async function aoAprovarOrcamento(empresaId: string, orcamentoId: string, quemId: string | null): Promise<ResultadoAprovado> {
  const [orc, cfg, comOrdens, comFinanceiro] = await Promise.all([
    prisma.orcamento.findFirst({
      where: { id: orcamentoId, empresaId },
      select: { id: true, tipo: true, status: true, vendedorId: true, criadoPorId: true, parcelas: true, formaPagamento: true, dataVenda: true, cliente: { select: { diaFaturamento: true } }, servicos: { select: { descricao: true }, take: 2 } },
    }),
    // Configurações › Orçamentos: cada passo pode ser desligado (sem a linha da configuração, valem os de fábrica: ligados)
    prisma.configuracao.findUnique({ where: { empresaId }, select: { aprovacaoGeraOs: true, aprovacaoGeraCobranca: true } }),
    temModulo(empresaId, "ordens"), temModulo(empresaId, "financeiro"),
  ]);
  if (!orc || orc.status !== "APROVADO") return { os: { feito: "nao", motivo: "O orçamento não está aprovado." }, cobranca: { feito: "nao", motivo: "O orçamento não está aprovado." } };
  if (orc.tipo !== "COMUM") {
    const motivo = "Proposta de contrato: vira contrato em Converter em contrato.";
    return { os: { feito: "nao", motivo }, cobranca: { feito: "nao", motivo } };
  }
  const usuarioId = quemId ?? orc.vendedorId ?? orc.criadoPorId;
  const geraOs = cfg?.aprovacaoGeraOs ?? true;
  const geraCobranca = cfg?.aprovacaoGeraCobranca ?? true;

  let os: PassoAutomatico;
  // O ajuste da OS nova (status, ocorrências) não toca em nada da cobrança: corre junto com ela, e as duas são esperadas
  let ajuste: Promise<unknown> = Promise.resolve();
  const falhou = (e: unknown): PassoAutomatico => {
    console.error("[orcamento aprovado] OS automática", orcamentoId, e);
    return { feito: "nao", motivo: "Não foi possível gerar a OS. Use Gerar OS." };
  };
  try {
    if (!geraOs) os = { feito: "nao", motivo: "Desligado em Configurações. Use Gerar OS." };
    else if (!comOrdens) os = { feito: "nao", motivo: "O módulo de OS está desligado." };
    else {
      const r = await gerarOsDoOrcamento({ empresaId, usuarioId, orcamentoId, execucao: await execucaoSemTecnico(empresaId, orc.servicos) });
      if (r.tipo === "criada") {
        ajuste = sincronizarStatusOs(r.os.id, empresaId, usuarioId).catch((e) => { os = falhou(e); });
        os = { feito: "criada", numero: r.os.numero, id: r.os.id };
      } else if (r.tipo === "existente") os = { feito: "existente", numero: r.os.numero, id: r.os.id };
      else os = { feito: "nao", motivo: r.tipo === "bloqueado" ? r.erro : "Orçamento não encontrado. Atualize a página." };
    }
  } catch (e) {
    os = falhou(e);
  }

  let cobranca: PassoAutomatico;
  try {
    if (!geraCobranca) cobranca = { feito: "nao", motivo: "Desligado em Configurações. Use Faturar." };
    else if (!comFinanceiro) cobranca = { feito: "nao", motivo: "O módulo Financeiro está desligado." };
    else {
      // Venda avulsa parcelada (22/12): a conta sai já dividida nas parcelas do orçamento (a 1ª no vencimento de sempre)
      // À vista, como no Conta Azul: vence no dia da venda (o da aprovação, no orçamento), ou no dia de faturamento do
      // cliente que tem um. Vale na aprovação: o que já foi aprovado e cobrado não muda. O vencimento escolhido na venda manda
      const parcelamento = orc.parcelas && orc.parcelas > 1 ? { quantidade: orc.parcelas }
        : vendaAVista(orc.formaPagamento, orc.parcelas)
          ? { quantidade: 1, primeiroVencimento: vencimentoSugerido(orc.dataVenda ? chaveDiaCivil(orc.dataVenda)! : chaveHojeBR(), 1, orc.cliente.diaFaturamento) }
          : null;
      const r = await faturarOrcamento({ empresaId, usuarioId, orcamentoId, parcelamento, usarPlano: true });
      if (r.tipo === "criada") cobranca = { feito: "criada", numero: r.fatura.numero, id: r.fatura.id };
      else if (r.tipo === "existente") cobranca = { feito: "existente", numero: r.fatura.numero, id: r.fatura.id };
      else cobranca = { feito: "nao", motivo: r.tipo === "nao-encontrado" ? "Orçamento não encontrado. Atualize a página." : r.erro };
    }
  } catch (e) {
    console.error("[orcamento aprovado] cobrança automática", orcamentoId, e);
    cobranca = { feito: "nao", motivo: "Não foi possível gerar a cobrança. Use Faturar." };
  }

  await ajuste;
  // O que a aprovação fez (ou por que não fez), na linha do tempo do orçamento
  await registrarEvento({ empresaId, orcamentoId, tipo: "APROVADO_AUTOMATICO", detalhe: resumoAutomatico({ os, cobranca }), usuarioId: quemId }).catch(() => undefined);
  return { os, cobranca };
}

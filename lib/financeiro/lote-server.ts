import type { FormaPagamento } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatarData, formatarMoeda } from "@/lib/utils";
import { diaCivilDeChave } from "@/lib/fuso";
import { recalcularContaPagar, statusReceberPeloVencimento } from "@/lib/financeiro-server";
import { ehRenegociacao } from "@/lib/financeiro/renegociacao-server";
import { ErroConta, registrarRecebimento, travarConta } from "@/lib/financeiro/parcelas-server";
import { excluirContaReceber, registrarEventoCR } from "@/lib/financeiro/conta-receber-server";
import { saldoDaConta } from "@/lib/financeiro/parcelas";
import { descreverAlteracoes } from "@/lib/financeiro/conta-receber-gestao";
import { estornarRecebimento } from "@/lib/financeiro/perda-estorno-server";
import { excluirContaPagarNaTx } from "@/lib/financeiro/excluir-lancamento-server";
import { ACOES_LOTE_TRAVADAS, MSG_LOTE_CONCILIADA, contasConciliadas } from "@/lib/financeiro/conciliacao-guarda";
import { temBaixaAntiga } from "@/lib/financeiro/perda-estorno";
import { lerRateio, redistribuirRateioDaConta } from "@/lib/financeiro/rateio-receber-server";
import { acompanharValorNoRateioPagar, lerRateioPagar } from "@/lib/financeiro/rateio-pagar-server";
import { estornarPagamentoPagar } from "@/lib/financeiro/pagamento-pagar-server";
import { registrarEventoCP } from "@/lib/financeiro/conta-pagar-evento-server";
import { temRateio } from "@/lib/financeiro/rateio";
import { vencimentoOriginalAoTrocar } from "@/lib/financeiro/vencimento-original";
import {
  chaveDoVencimento, datasNovas, ehAprovacao, motivoEmAberto, motivoLotePagar, motivoLoteReceber, resumoLote, type AcaoLote, type ItemLote, type ParamsVencimento,
} from "@/lib/financeiro/acoes-lote";
import { motivosDoVale } from "@/lib/folha/vales-server";
import { ErroMesFechado, comMesAberto, exigirBaixaEmMesAberto } from "@/lib/financeiro/mes-fechado-server";
import { baseDaAprovacao, exigeAprovacao, situacaoAprovacao, voltarParaAprovacao } from "@/lib/financeiro/aprovacao-pagamento-server";

/**
 * Ações em lote nas contas — o servidor. Um pedido = UMA transação: as elegíveis são feitas todas
 * juntas; as outras entram em `ignoradas` com o motivo (não é erro). Se algo inesperado falhar no
 * meio, a transação volta inteira e nada fica feito pela metade (a rota avisa). As regras por conta
 * são as da ação individual (lib/financeiro/acoes-lote → conta-receber-gestao), reavaliadas aqui com
 * a conta trancada, por cima do que a tela já mostrou.
 */

export interface PedidoLote {
  empresaId: string;
  usuarioId: string;
  acao: AcaoLote;
  ids: string[];
  /** "baixar": data (dia civil), forma e conta bancária (no pagar, sem ela = a conta de pagamento de cada conta) */
  data?: string | null;
  formaPagamento?: FormaPagamento | null;
  contaBancariaId?: string | null;
  banco?: string | null;
  /** "baixar" no pagar: os juros e a multa de cada conta (id → R$), somados ao saldo dela, como no pagamento da linha */
  encargos?: Record<string, number> | null;
  /** "vencimento" (no receber, `vencimento.campo` = "previsao" muda a previsão de recebimento) */
  vencimento?: ParamsVencimento | null;
  /**
   * "cancelar": vai para o histórico (receber) e para o motivo do cancelamento da conta (receber e pagar).
   * "emAberto": o motivo do estorno de cada recebimento (sem texto, o padrão do lote)
   */
  motivo?: string | null;
  /** "valor": o valor novo */
  valor?: number | null;
  /** "conta": o nome da conta nova (no receber vai para `banco`, como no Editar da linha) */
  nomeConta?: string | null;
}

export interface ItemFeito { id: string; numero: string; detalhe: string }
export interface ResultadoLote {
  feitas: ItemFeito[];
  ignoradas: { id: string; numero: string; motivo: string }[];
  /** "baixar": o que foi baixado (soma dos saldos e, no pagar, dos juros) */
  total: number;
  /** Contas quitadas na baixa (para a confirmação por e-mail, depois do commit) */
  quitadas: string[];
}

const SUFIXO = " (ação em lote)";
const NAO_ENCONTRADA = "Conta não encontrada. Atualize a página.";
const PRAZO_TX_MS = 55_000;

/** Devolve as linhas pedidas na ordem dos ids, com "não encontrada" para o que não é da empresa */
function naOrdem<T extends { id: string }>(ids: string[], linhas: T[]) {
  const mapa = new Map(linhas.map((l) => [l.id, l]));
  return ids.map((id) => ({ id, linha: mapa.get(id) ?? null }));
}

/* ───────── Contas a Receber ───────── */
const dataBR = (chave: string | null) => (chave ? formatarData(diaCivilDeChave(chave)!) : "—");

export async function executarLoteReceber(p: PedidoLote): Promise<ResultadoLote> {
  const ids = [...new Set(p.ids)];
  return prisma.$transaction(async (tx) => {
    // Tranca as contas do lote (na ordem dos ids: dois lotes com as mesmas contas não se cruzam)
    for (const id of ids) await travarConta(tx, id);
    const linhas = await tx.contaReceber.findMany({
      where: { id: { in: ids }, empresaId: p.empresaId, excluidaEm: null },
      include: {
        notasFiscais: { select: { status: true } }, notasProduto: { select: { status: true } },
        // Definir como em aberto: os recebimentos que ainda valem (cada um passa pelo estorno da linha)
        recebimentos: { where: { estornadoEm: null }, orderBy: [{ data: "desc" }, { criadoEm: "desc" }], select: { id: true, origem: true, estornadoEm: true } },
        contaBancaria: { select: { nome: true } },
      },
    });
    const itens: ItemLote[] = [];
    type Regra = (typeof linhas)[number] & { notas: { status: string }[]; renegociacao: boolean; rateio: Awaited<ReturnType<typeof lerRateio>> | null };
    const contas = new Map<string, Regra>();
    const extra = { valor: p.valor ?? null };
    for (const { id, linha } of naOrdem(ids, linhas)) {
      if (!linha) { itens.push({ id, numero: id, motivo: NAO_ENCONTRADA, saldo: 0 }); continue; }
      // Alterar valor: o rateio da conta vai para o valor novo (a mesma conta do Editar da linha)
      const rateio = p.acao === "valor" ? await lerRateio(tx, linha.id) : null;
      // Excluir: a nota de produto prende tanto quanto a de serviço (a mesma trava do Excluir da linha)
      const notas = p.acao === "excluir" ? [...linha.notasFiscais, ...linha.notasProduto] : linha.notasFiscais;
      const regra = { ...linha, notas, renegociacao: await ehRenegociacao(tx, linha), rateio };
      contas.set(id, regra);
      itens.push({ id, numero: linha.numero, motivo: motivoLoteReceber(p.acao, regra, p.vencimento ?? undefined, p.contaBancariaId, extra), saldo: saldoDaConta(linha) });
    }
    // Conta com baixa conciliada com o extrato do banco: só a descrição muda (lib/financeiro/conciliacao-guarda)
    if (ACOES_LOTE_TRAVADAS.has(p.acao)) {
      const conciliadas = await contasConciliadas(tx, p.empresaId, "receber", ids);
      for (const it of itens) if (!it.motivo && conciliadas.has(it.id)) it.motivo = MSG_LOTE_CONCILIADA;
    }
    const resumo = resumoLote(itens);
    const feitas: ItemFeito[] = [];
    const quitadas: string[] = [];
    let total = 0;

    const umaConta = async (item: (typeof resumo.elegiveis)[number]) => {
      const c = contas.get(item.id)!;
      if (p.acao === "baixar") {
        try {
          const r = await registrarRecebimento(tx, {
            empresaId: p.empresaId, contaId: c.id, data: diaCivilDeChave(p.data!)!, formaPagamento: p.formaPagamento ?? null,
            contaBancariaId: p.contaBancariaId ?? null, origem: "MANUAL", observacao: `Baixa em lote`, usuarioId: p.usuarioId,
          });
          if (r.quitou) quitadas.push(c.id);
          total = Math.round((total + r.valor) * 100) / 100;
          feitas.push({ id: c.id, numero: c.numero, detalhe: `${formatarMoeda(r.valor)} em ${formatarData(diaCivilDeChave(p.data!)!)}` });
        } catch (e) {
          // A regra já foi conferida acima; se mesmo assim a baixa recusou, a conta sai como ignorada (sem derrubar o lote)
          if (e instanceof ErroConta) { resumo.ignoradas.push({ ...item, motivo: e.message }); return; }
          throw e;
        }
      } else if (p.acao === "emAberto") {
        // O MESMO estorno da linha ("Estornar recebimento"), para cada recebimento que vale; sem histórico de
        // recebimentos, a baixa antiga. Conta a conta, cada estorno grava o evento e reabre a medição de origem
        const alvos: (string | null)[] = c.recebimentos.length ? c.recebimentos.map((r) => r.id) : temBaixaAntiga(c) ? [null] : [];
        if (!alvos.length) { resumo.ignoradas.push({ ...item, motivo: "Nenhum recebimento para estornar." }); return; }
        let estornado = 0;
        let recusou: string | null = null;
        for (const [k, recebimentoId] of alvos.entries()) {
          try {
            const r = await estornarRecebimento(tx, { empresaId: p.empresaId, contaId: c.id, recebimentoId, motivo: motivoEmAberto(p.motivo), usuarioId: p.usuarioId, lote: true });
            estornado = Math.round((estornado + r.valor) * 100) / 100;
          } catch (e) {
            // Recusou antes de gravar qualquer estorno da conta: ela fica de fora; no meio, o lote inteiro volta
            if (e instanceof ErroConta && k === 0) { recusou = e.message; break; }
            throw e;
          }
        }
        if (recusou) { resumo.ignoradas.push({ ...item, motivo: recusou }); return; }
        total = Math.round((total + estornado) * 100) / 100;
        feitas.push({ id: c.id, numero: c.numero, detalhe: `Estorno de ${formatarMoeda(estornado)}: volta a faltar` });
      } else if (p.acao === "vencimento") {
        const novas = datasNovas(p.vencimento!, { vencimento: c.dataVencimento, previsao: c.previsaoRecebimento });
        const partes: string[] = [];
        // auditoria 05/12, F3: A_RECEBER ↔ ATRASADO acompanha a data nova (como em contas a pagar, abaixo)
        const dataNova = novas.vencimento ? diaCivilDeChave(novas.vencimento)! : null;
        if (dataNova) partes.push(`Vencimento: ${dataBR(chaveDoVencimento(c.dataVencimento))} → ${dataBR(novas.vencimento)}`);
        // PR 6: a previsão não mexe no status, no vencimento nem no boleto
        if (novas.previsao) partes.push(`Previsão de recebimento: ${dataBR(chaveDoVencimento(c.previsaoRecebimento))} → ${dataBR(novas.previsao)}`);
        await tx.contaReceber.update({ where: { id: c.id }, data: {
          ...(dataNova && { dataVencimento: dataNova, status: statusReceberPeloVencimento(c.status, dataNova), ...vencimentoOriginalAoTrocar(c, dataNova) }),
          ...(novas.previsao && { previsaoRecebimento: diaCivilDeChave(novas.previsao)! }),
        } });
        const texto = partes.join(" · ");
        await registrarEventoCR({ empresaId: p.empresaId, contaReceberId: c.id, tipo: "EDITADA", detalhe: texto + SUFIXO, usuarioId: p.usuarioId }, tx);
        feitas.push({ id: c.id, numero: c.numero, detalhe: texto });
      } else if (p.acao === "valor") {
        // O Editar da linha: com rateio, as linhas vão para o valor novo, na proporção (e os campos de sempre seguem a
        // maior); a regra pura já tirou a conta cujo rateio não fecha
        const motivo = await redistribuirRateioDaConta(tx, { empresaId: p.empresaId, contaId: c.id, novoTotal: p.valor! });
        if (motivo) { resumo.ignoradas.push({ ...item, motivo }); return; }
        await tx.contaReceber.update({ where: { id: c.id }, data: { valor: p.valor! } });
        const texto = descreverAlteracoes({ valor: Number(c.valor) }, { valor: p.valor! });
        await registrarEventoCR({ empresaId: p.empresaId, contaReceberId: c.id, tipo: "EDITADA", detalhe: texto + SUFIXO, usuarioId: p.usuarioId }, tx);
        feitas.push({ id: c.id, numero: c.numero, detalhe: texto });
      } else if (p.acao === "conta") {
        // O Editar da linha: a conta (por id) e o nome dela em `banco` (texto, histórico e busca da lista)
        await tx.contaReceber.update({ where: { id: c.id }, data: { contaBancariaId: p.contaBancariaId!, banco: p.nomeConta ?? null } });
        const texto = descreverAlteracoes({ contaBancaria: c.contaBancaria?.nome ?? c.banco ?? null }, { contaBancaria: p.nomeConta ?? null });
        await registrarEventoCR({ empresaId: p.empresaId, contaReceberId: c.id, tipo: "EDITADA", detalhe: texto + SUFIXO, usuarioId: p.usuarioId }, tx);
        feitas.push({ id: c.id, numero: c.numero, detalhe: texto });
      } else if (p.acao === "cancelar") {
        // Mesmo guarda da rota individual: só UM pedido cancela (status aberto e nada recebido)
        const virou = await tx.contaReceber.updateMany({
          where: { id: c.id, empresaId: p.empresaId, excluidaEm: null, status: { notIn: ["RECEBIDO", "CANCELADO", "PARCELADO", "PERDA", "RENEGOCIADO"] }, valorRecebido: 0 },
          data: { status: "CANCELADO", canceladaEm: new Date(), motivoCancelamento: p.motivo!.trim() },
        });
        if (!virou.count) { resumo.ignoradas.push({ ...item, motivo: "Esta conta já foi cancelada ou alterada. Atualize a página." }); return; }
        await registrarEventoCR({ empresaId: p.empresaId, contaReceberId: c.id, tipo: "CANCELADA", detalhe: p.motivo!.trim() + SUFIXO, usuarioId: p.usuarioId }, tx);
        feitas.push({ id: c.id, numero: c.numero, detalhe: "Cancelada" });
      } else if (p.acao === "excluir") {
        // O MESMO Excluir da linha: exclusão lógica (sai das listas e dos totais; o registro e o histórico ficam)
        try {
          if (!(await excluirContaReceber(tx, { empresaId: p.empresaId, conta: c, usuarioId: p.usuarioId, justificativa: "Ação em lote" }))) {
            resumo.ignoradas.push({ ...item, motivo: "Esta conta já foi excluída." }); return;
          }
        } catch (e) {
          if (e instanceof ErroConta) { resumo.ignoradas.push({ ...item, motivo: e.message }); return; }
          throw e;
        }
        feitas.push({ id: c.id, numero: c.numero, detalhe: "Excluída" });
      }
    };
    // A conta de um mês fechado sai como ignorada, com o motivo, sem nada gravado; as outras seguem
    for (const item of resumo.elegiveis) {
      const antes = { feitas: feitas.length, quitadas: quitadas.length, total };
      try {
        await comMesAberto(tx, p.empresaId, { receber: { id: item.id } }, () => umaConta(item));
      } catch (e) {
        if (!(e instanceof ErroMesFechado)) throw e;
        feitas.length = antes.feitas; quitadas.length = antes.quitadas; total = antes.total;
        resumo.ignoradas.push({ ...item, motivo: e.message });
      }
    }
    return { feitas, quitadas, total, ignoradas: resumo.ignoradas.map((i) => ({ id: i.id, numero: i.numero, motivo: i.motivo! })) };
  }, { timeout: PRAZO_TX_MS });
}

/* ───────── Contas a Pagar ───────── */
/**
 * P7: as ações do Conta Azul. Cada uma faz o que a linha faz: o pagamento e o estorno pelos mesmos caminhos
 * (pagamento-pagar-server), o valor e a conta como no Editar (rateio na proporção; a regra da repetição não muda),
 * o agendado só marca (quando e quem), sem mexer em saldo, status ou cards.
 */
export async function executarLotePagar(p: PedidoLote): Promise<ResultadoLote> {
  const ids = [...new Set(p.ids)];
  return prisma.$transaction(async (tx) => {
    for (const id of ids) await tx.$queryRaw`SELECT id FROM contas_pagar WHERE id = ${id} FOR UPDATE`;
    const linhas = await tx.contaPagar.findMany({
      where: { id: { in: ids }, empresaId: p.empresaId },
      // Definir como em aberto: os pagamentos que ainda valem, do mais novo para o mais antigo
      include: { despesaCampo: { select: { id: true } }, _count: { select: { despesasReembolso: true } }, pagamentos: { where: { estornadoEm: null }, orderBy: [{ dataPagamento: "desc" }, { criadoEm: "desc" }], select: { id: true, estornadoEm: true, jurosMulta: true, desconto: true } } },
    });
    // Aprovar pagamento: com a exigência ligada, a baixa só pega a aprovada (a mesma trava do pagamento da linha)
    const exige = await exigeAprovacao(p.empresaId, tx);
    const itens: ItemLote[] = [];
    type Regra = (typeof linhas)[number] & { rateio: Awaited<ReturnType<typeof lerRateioPagar>> | null };
    const contas = new Map<string, Regra>();
    const extra = { valor: p.valor ?? null };
    for (const { id, linha } of naOrdem(ids, linhas)) {
      if (!linha) { itens.push({ id, numero: id, motivo: NAO_ENCONTRADA, saldo: 0 }); continue; }
      const regra = {
        ...linha, rateio: p.acao === "valor" ? await lerRateioPagar(tx, linha.id) : null,
        situacaoAprovacao: situacaoAprovacao(exige, linha), lancadaPorMim: linha.criadoPorId === p.usuarioId,
      };
      contas.set(id, regra);
      itens.push({ id, numero: linha.numero, motivo: motivoLotePagar(p.acao, regra, p.vencimento ?? undefined, p.contaBancariaId, extra), saldo: Number(linha.saldoRestante) });
    }
    // Conta com baixa conciliada com o extrato do banco: só a descrição muda (lib/financeiro/conciliacao-guarda)
    if (ACOES_LOTE_TRAVADAS.has(p.acao)) {
      const conciliadas = await contasConciliadas(tx, p.empresaId, "pagar", ids);
      for (const it of itens) if (!it.motivo && conciliadas.has(it.id)) it.motivo = MSG_LOTE_CONCILIADA;
    }
    // O vale que uma folha gerada já descontou não cancela nem baixa de valor (lib/folha/vales-server)
    if (p.acao === "cancelar" || p.acao === "valor") {
      const vales = await motivosDoVale(tx, p.empresaId, ids, p.acao === "valor" ? { valor: Number(p.valor) } : { cancelar: true });
      for (const it of itens) it.motivo ??= vales.get(it.id) ?? null;
    }
    const resumo = resumoLote(itens);
    const feitas: ItemFeito[] = [];
    let total = 0;
    // Conta de onde sai: a escolhida no lote (já conferida na rota) ou a conta de pagamento de cada conta.
    // O nome vai para `banco` (histórico), como no pagamento da linha
    const idsSaida = [...new Set([p.contaBancariaId, ...linhas.map((l) => l.contaBancariaId)].filter((x): x is string => !!x))];
    const nomeDaConta = new Map((p.acao === "baixar" && idsSaida.length
      ? await tx.contaBancaria.findMany({ where: { id: { in: idsSaida }, empresaId: p.empresaId }, select: { id: true, nome: true } })
      : []).map((b) => [b.id, b.nome]));

    const umaConta = async (item: (typeof resumo.elegiveis)[number]) => {
      const c = contas.get(item.id)!;
      if (p.acao === "baixar") {
        const data = diaCivilDeChave(p.data!)!;
        const saida = p.contaBancariaId ?? c.contaBancariaId ?? null;
        const juros = Math.round(Number(p.encargos?.[c.id] ?? 0) * 100) / 100, pago = Math.round((item.saldo + juros) * 100) / 100;
        await exigirBaixaEmMesAberto(tx, p.empresaId, data);
        await tx.pagamentoContaPagar.create({
          data: {
            contaPagarId: c.id, valor: pago, jurosMulta: juros > 0 ? juros : null, dataPagamento: data, formaPagamento: p.formaPagamento ?? null,
            contaBancariaId: saida, banco: (saida && nomeDaConta.get(saida)) || p.banco?.trim() || null, observacao: "Baixa em lote",
            usuarioId: p.usuarioId ?? null,
          },
        });
        // Os juros entram no total da conta, como no pagamento da linha (D11): o estorno tira
        if (juros > 0) await tx.contaPagar.update({ where: { id: c.id, empresaId: p.empresaId }, data: { valorTotal: Math.round((Number(c.valorTotal) + juros) * 100) / 100 } });
        await recalcularContaPagar(c.id, tx);
        total = Math.round((total + pago) * 100) / 100;
        feitas.push({ id: c.id, numero: c.numero, detalhe: `${formatarMoeda(pago)} em ${formatarData(data)}${juros > 0 ? `, com ${formatarMoeda(juros)} de juros ou multa` : ""}` });
      } else if (p.acao === "emAberto") {
        // O MESMO estorno da linha ("Estornar pagamento"), para cada pagamento que vale: fica riscado no histórico
        if (!c.pagamentos.length) { resumo.ignoradas.push({ ...item, motivo: "Nenhum pagamento para estornar." }); return; }
        let estornado = 0;
        for (const pg of c.pagamentos) {
          const r = await estornarPagamentoPagar(tx, { empresaId: p.empresaId, contaId: c.id, pagamentoId: pg.id, motivo: motivoEmAberto(p.motivo), usuarioId: p.usuarioId });
          estornado = Math.round((estornado + r.valor) * 100) / 100;
        }
        total = Math.round((total + estornado) * 100) / 100;
        feitas.push({ id: c.id, numero: c.numero, detalhe: `Estorno de ${formatarMoeda(estornado)}: volta a faltar` });
      } else if (p.acao === "agendar" || p.acao === "desagendar") {
        const marca = p.acao === "agendar";
        await tx.contaPagar.update({ where: { id: c.id }, data: { agendadoEm: marca ? new Date() : null, agendadoPorId: marca ? p.usuarioId : null } });
        feitas.push({ id: c.id, numero: c.numero, detalhe: marca ? "Agendada" : "Desmarcada" });
      } else if (p.acao === "aprovar" || p.acao === "recusar") {
        const aprova = p.acao === "aprovar", motivo = aprova ? null : p.motivo!.trim();
        await tx.contaPagar.update({
          where: { id: c.id, empresaId: p.empresaId },
          data: { aprovacao: aprova ? "APROVADA" : "RECUSADA", aprovacaoBase: baseDaAprovacao(c), aprovacaoEm: new Date(), aprovacaoPorId: p.usuarioId, aprovacaoMotivo: motivo },
        });
        await registrarEventoCP({ empresaId: p.empresaId, contaPagarId: c.id, tipo: aprova ? "APROVADA" : "RECUSADA", detalhe: aprova ? formatarMoeda(item.saldo) : motivo, usuarioId: p.usuarioId }, tx);
        feitas.push({ id: c.id, numero: c.numero, detalhe: aprova ? "Aprovada" : "Recusada" });
      } else if (p.acao === "vencimento") {
        const partes: string[] = [];
        const data: { dataVencimento?: Date; previsaoPagamento?: Date; vencimentoOriginal?: Date } = {};
        // Os dois: a previsão vazia, empurrada por dias, fica vazia (a lista mostra o vencimento, que já mudou)
        const { vencimento: depois, previsao: depoisPrev } = datasNovas(p.vencimento!, { vencimento: c.dataVencimento, previsao: c.previsaoPagamento });
        if (depois) {
          data.dataVencimento = diaCivilDeChave(depois)!;
          Object.assign(data, vencimentoOriginalAoTrocar(c, data.dataVencimento));
          partes.push(`Vencimento: ${dataBR(chaveDoVencimento(c.dataVencimento))} → ${dataBR(depois)}`);
        }
        if (depoisPrev) {
          data.previsaoPagamento = diaCivilDeChave(depoisPrev)!;
          partes.push(`Previsão de pagamento: ${dataBR(chaveDoVencimento(c.previsaoPagamento))} → ${dataBR(depoisPrev)}`);
        }
        await tx.contaPagar.update({ where: { id: c.id }, data });
        if (data.dataVencimento) await recalcularContaPagar(c.id, tx); // VENCIDO ↔ PENDENTE acompanha a data nova
        feitas.push({ id: c.id, numero: c.numero, detalhe: partes.join(" · ") });
      } else if (p.acao === "valor") {
        // O Editar da linha: o saldo acompanha (sem pagamento, é o valor novo); com rateio, as linhas vão para o valor
        // novo, na proporção (a regra pura já tirou a conta cujo rateio não fecha). Na repetição, só esta conta muda
        await tx.contaPagar.update({ where: { id: c.id }, data: { valorTotal: p.valor!, saldoRestante: p.valor! } });
        if (c.rateio && temRateio(c.rateio)) await acompanharValorNoRateioPagar(tx, { empresaId: p.empresaId, contaId: c.id, novoTotal: p.valor! });
        await recalcularContaPagar(c.id, tx);
        feitas.push({ id: c.id, numero: c.numero, detalhe: `Valor: ${formatarMoeda(Number(c.valorTotal))} → ${formatarMoeda(p.valor!)}` });
      } else if (p.acao === "conta") {
        // A conta de pagamento (por id). `banco` é o banco do fornecedor: não muda
        await tx.contaPagar.update({ where: { id: c.id }, data: { contaBancariaId: p.contaBancariaId! } });
        feitas.push({ id: c.id, numero: c.numero, detalhe: `Conta: ${p.nomeConta ?? "—"}` });
      } else if (p.acao === "cancelar") {
        // D12: o motivo pedido na tela fica na conta (o mesmo campo do cancelamento na própria conta)
        await tx.contaPagar.update({ where: { id: c.id }, data: { status: "CANCELADO", motivoCancelamento: p.motivo!.trim() } });
        feitas.push({ id: c.id, numero: c.numero, detalhe: "Cancelada" });
      } else if (p.acao === "excluir") {
        // O MESMO Excluir da linha, com as travas dela (compra, folha, despesa de campo, conciliação, vale): a que não pode fica de fora
        try {
          await excluirContaPagarNaTx(tx, { empresaId: p.empresaId, id: c.id, inteiro: true, motivo: "Ação em lote", usuarioId: p.usuarioId });
        } catch (e) {
          if (!(e instanceof ErroConta) || e instanceof ErroMesFechado) throw e;
          resumo.ignoradas.push({ ...item, motivo: e.message }); return;
        }
        feitas.push({ id: c.id, numero: c.numero, detalhe: "Excluída" });
      }
      // Financeiro › Histórico: a edição em lote (o que mudou) e o cancelamento (o motivo) na linha do tempo da despesa
      if (p.acao === "vencimento" || p.acao === "valor" || p.acao === "conta") {
        await registrarEventoCP({ empresaId: p.empresaId, contaPagarId: c.id, tipo: "EDITADA", detalhe: feitas.at(-1)?.detalhe, usuarioId: p.usuarioId }, tx);
      } else if (p.acao === "cancelar") {
        await registrarEventoCP({ empresaId: p.empresaId, contaPagarId: c.id, tipo: "CANCELADA", detalhe: p.motivo, usuarioId: p.usuarioId }, tx);
      }
    };
    // A conta de um mês fechado sai como ignorada, com o motivo, sem nada gravado; as outras seguem
    for (const item of resumo.elegiveis) {
      const antes = { feitas: feitas.length, total };
      // Aprovar e recusar não mudam valor nem data: valem também no mês fechado
      if (ehAprovacao(p.acao)) { await umaConta(item); continue; }
      try {
        await comMesAberto(tx, p.empresaId, { pagar: { id: item.id } }, () => umaConta(item));
      } catch (e) {
        if (!(e instanceof ErroMesFechado)) throw e;
        feitas.length = antes.feitas; total = antes.total;
        resumo.ignoradas.push({ ...item, motivo: e.message });
      }
    }
    // O valor novo tira a aprovação das que mudaram
    if (p.acao === "valor" && feitas.length) await voltarParaAprovacao(p.empresaId, { ids: feitas.map((f) => f.id), usuarioId: p.usuarioId }, tx);
    return {
      feitas, quitadas: [],
      ignoradas: resumo.ignoradas.map((i) => ({ id: i.id, numero: i.numero, motivo: i.motivo! })),
      total: p.acao === "baixar" || p.acao === "emAberto" ? total : 0,
    };
  }, { timeout: PRAZO_TX_MS });
}

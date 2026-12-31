import { prisma } from "@/lib/prisma";
import { formatarData } from "@/lib/utils";
import { ErroConta } from "@/lib/financeiro/parcelas-server";
import { estornarRecebimento } from "@/lib/financeiro/perda-estorno-server";
import { estornarPagamentoPagar } from "@/lib/financeiro/pagamento-pagar-server";
import { MSG_LOTE_CONCILIADA, baixasConciliadas, contasConciliadas } from "@/lib/financeiro/conciliacao-guarda";
import { registrarEventoCR } from "@/lib/financeiro/conta-receber-server";
import { registrarEventoCP } from "@/lib/financeiro/conta-pagar-evento-server";
import { BOLETO_PRENDE_CONTA, motivoEmAberto } from "@/lib/financeiro/acoes-lote";
import { executarLotePagar, executarLoteReceber, type ResultadoLote } from "@/lib/financeiro/lote-server";
import { motivoForaDoLote, separarPorLista, type AcaoLoteExtrato } from "@/lib/financeiro/extrato-acoes";

/**
 * Ações em lote do extrato — o servidor (PR F5). Cada linha marcada vai para a regra da lista dela:
 *  - Definir como quitado e Alterar data prevista: o MESMO lote de Contas a receber e Contas a pagar
 *    (lib/financeiro/lote-server: "baixar" e "vencimento"), uma transação por lista;
 *  - Marcar e Desmarcar como agendado: o MESMO lote de Contas a pagar ("agendar" e "desagendar");
 *  - Definir como em aberto: o MESMO estorno da tela da conta (estornarRecebimento, estornarPagamentoPagar), com o
 *    motivo padrão do lote, numa transação;
 *  - Alterar conta: a conta bancária da conta em aberto ou do recebimento/pagamento, numa transação.
 * Tudo com o `empresaId` da sessão: id de outra empresa sai como "não encontrado". As linhas que não cabem na ação
 * (transferência, saldo inicial, sem acesso a Contas a receber) saem como ignoradas, com o motivo.
 */
export interface PedidoLoteExtrato {
  empresaId: string;
  usuarioId: string;
  podeReceber: boolean;
  acao: AcaoLoteExtrato;
  /** Os ids das linhas do extrato ("ar-…", "r-…", "p-…") */
  linhas: string[];
  /** quitar: o dia do dinheiro; data: a nova data prevista */
  data?: string | null;
  /** quitar: a conta de onde sai ou onde entra (vazia = a de cada lançamento); conta: a nova (obrigatória). Já conferida na rota */
  contaBancariaId?: string | null;
  /** abrir: o motivo do estorno (vazio = o padrão do lote) */
  motivo?: string | null;
}

export interface ResultadoLoteExtrato {
  feitas: { id: string; numero: string; detalhe: string }[];
  ignoradas: { id: string; numero: string; motivo: string }[];
}

const NAO_ENCONTRADO = "Registro não encontrado. Atualize a página.";
const PRAZO_TX_MS = 55_000;
const SUFIXO = " (ação em lote do extrato)";
/** O recebimento que veio da liquidação do boleto fica na conta do boleto (caçada FI4-1) */
export const MSG_RECEBIMENTO_BOLETO = "Recebido pelo boleto: a conta é a do boleto.";

/** Junta o resultado de uma lista ao do extrato, devolvendo os ids de linha ("ar-…") */
function juntar(r: ResultadoLoteExtrato, prefixo: string, de: ResultadoLote) {
  for (const f of de.feitas) r.feitas.push({ ...f, id: prefixo + f.id });
  for (const i of de.ignoradas) r.ignoradas.push({ ...i, id: prefixo + i.id });
}

export async function executarLoteExtrato(p: PedidoLoteExtrato): Promise<ResultadoLoteExtrato & { quitadas: string[] }> {
  const r: ResultadoLoteExtrato & { quitadas: string[] } = { feitas: [], ignoradas: [], quitadas: [] };
  const validas: string[] = [];
  for (const id of [...new Set(p.linhas)]) {
    const motivo = motivoForaDoLote(p.acao, id, p.podeReceber);
    if (motivo) r.ignoradas.push({ id, numero: "", motivo });
    else validas.push(id);
  }
  const g = separarPorLista(validas);
  const base = { empresaId: p.empresaId, usuarioId: p.usuarioId };

  if (p.acao === "quitar" || p.acao === "data") {
    const pedido = p.acao === "quitar"
      ? { ...base, acao: "baixar" as const, data: p.data!, contaBancariaId: p.contaBancariaId ?? null }
      : { ...base, acao: "vencimento" as const, vencimento: { modo: "data" as const, data: p.data! } };
    if (g.receber.length) {
      const feito = await executarLoteReceber({ ...pedido, ids: g.receber });
      juntar(r, "ar-", feito);
      r.quitadas.push(...feito.quitadas);
    }
    if (g.pagar.length) juntar(r, "ap-", await executarLotePagar({ ...pedido, ids: g.pagar }));
    return r;
  }

  // Marcar e Desmarcar como agendado: o MESMO lote do Contas a pagar (P7); só a despesa em aberto
  if (p.acao === "agendar" || p.acao === "desagendar") {
    if (g.pagar.length) juntar(r, "ap-", await executarLotePagar({ ...base, acao: p.acao, ids: g.pagar }));
    return r;
  }

  if (p.acao === "abrir") {
    // Só confirma, como no Conta Azul e no lote de Contas a receber e a pagar: sem texto, o estorno guarda o motivo padrão
    const motivo = motivoEmAberto(p.motivo);
    await prisma.$transaction(async (tx) => {
      const recebimentos = g.recebimentos.length
        ? await tx.contaReceberRecebimento.findMany({ where: { id: { in: g.recebimentos }, empresaId: p.empresaId }, select: { id: true, contaReceberId: true, contaReceber: { select: { numero: true } } } })
        : [];
      const porRecebimento = new Map(recebimentos.map((x) => [x.id, x]));
      for (const id of g.recebimentos) {
        const x = porRecebimento.get(id);
        if (!x) { r.ignoradas.push({ id: `r-${id}`, numero: "", motivo: NAO_ENCONTRADO }); continue; }
        try {
          await estornarRecebimento(tx, { empresaId: p.empresaId, contaId: x.contaReceberId, recebimentoId: id, motivo, usuarioId: p.usuarioId });
          r.feitas.push({ id: `r-${id}`, numero: x.contaReceber.numero, detalhe: "Recebimento estornado" });
        } catch (e) {
          if (e instanceof ErroConta) { r.ignoradas.push({ id: `r-${id}`, numero: x.contaReceber.numero, motivo: e.message }); continue; }
          throw e;
        }
      }
      const antigas = g.antigas.length
        ? await tx.contaReceber.findMany({ where: { id: { in: g.antigas }, empresaId: p.empresaId }, select: { id: true, numero: true } })
        : [];
      const porAntiga = new Map(antigas.map((x) => [x.id, x]));
      for (const id of g.antigas) {
        const x = porAntiga.get(id);
        if (!x) { r.ignoradas.push({ id: `a-${id}`, numero: "", motivo: NAO_ENCONTRADO }); continue; }
        try {
          await estornarRecebimento(tx, { empresaId: p.empresaId, contaId: id, recebimentoId: null, motivo, usuarioId: p.usuarioId });
          r.feitas.push({ id: `a-${id}`, numero: x.numero, detalhe: "Baixa estornada" });
        } catch (e) {
          if (e instanceof ErroConta) { r.ignoradas.push({ id: `a-${id}`, numero: x.numero, motivo: e.message }); continue; }
          throw e;
        }
      }
      const pagamentos = g.pagamentos.length
        ? await tx.pagamentoContaPagar.findMany({ where: { id: { in: g.pagamentos }, contaPagar: { empresaId: p.empresaId } }, select: { id: true, contaPagarId: true, contaPagar: { select: { numero: true } } } })
        : [];
      const porPagamento = new Map(pagamentos.map((x) => [x.id, x]));
      for (const id of g.pagamentos) {
        const x = porPagamento.get(id);
        if (!x) { r.ignoradas.push({ id: `p-${id}`, numero: "", motivo: NAO_ENCONTRADO }); continue; }
        try {
          await estornarPagamentoPagar(tx, { empresaId: p.empresaId, contaId: x.contaPagarId, pagamentoId: id, motivo, usuarioId: p.usuarioId });
          r.feitas.push({ id: `p-${id}`, numero: x.contaPagar.numero, detalhe: "Pagamento estornado" });
        } catch (e) {
          if (e instanceof ErroConta) { r.ignoradas.push({ id: `p-${id}`, numero: x.contaPagar.numero, motivo: e.message }); continue; }
          throw e;
        }
      }
    }, { timeout: PRAZO_TX_MS });
    return r;
  }

  // Alterar conta
  const destino = await prisma.contaBancaria.findFirst({ where: { id: p.contaBancariaId!, empresaId: p.empresaId }, select: { id: true, nome: true } });
  if (!destino) throw new ErroConta(404, "Conta não encontrada. Atualize a página.");
  const nomes = new Map((await prisma.contaBancaria.findMany({ where: { empresaId: p.empresaId }, select: { id: true, nome: true } })).map((c) => [c.id, c.nome]));
  const nome = (id: string | null) => (id && nomes.get(id)) || "(Em branco)";
  const detalhe = (antes: string | null) => `Conta: ${nome(antes)} → ${destino.nome}`;

  await prisma.$transaction(async (tx) => {
    // Conciliado com o extrato do banco: a conta não muda (a linha do banco é de uma conta só; lib/financeiro/conciliacao-guarda)
    const arConciliadas = g.receber.length ? await contasConciliadas(tx, p.empresaId, "receber", g.receber) : new Set<string>();
    const apConciliadas = g.pagar.length ? await contasConciliadas(tx, p.empresaId, "pagar", g.pagar) : new Set<string>();
    const baixasNoBanco = g.recebimentos.length || g.pagamentos.length
      ? await baixasConciliadas(tx, p.empresaId, { recebimentos: g.recebimentos, pagamentos: g.pagamentos }) : new Set<string>();
    if (g.receber.length) {
      const contas = await tx.contaReceber.findMany({ where: { id: { in: g.receber }, empresaId: p.empresaId, excluidaEm: null }, select: { id: true, numero: true, contaBancariaId: true, status: true, boletoStatus: true } });
      const mapa = new Map(contas.map((c) => [c.id, c]));
      for (const id of g.receber) {
        const c = mapa.get(id);
        if (!c) { r.ignoradas.push({ id: `ar-${id}`, numero: "", motivo: NAO_ENCONTRADO }); continue; }
        if (c.status === "RECEBIDO" || c.status === "CANCELADO") { r.ignoradas.push({ id: `ar-${id}`, numero: c.numero, motivo: "A conta mudou: já não está em aberto." }); continue; }
        if (arConciliadas.has(id)) { r.ignoradas.push({ id: `ar-${id}`, numero: c.numero, motivo: MSG_LOTE_CONCILIADA }); continue; }
        // Caçada FI4-1: com o boleto emitido, a conta é a do boleto (a baixa automática cai nela), como na lista
        if (c.boletoStatus === "EMITIDO") { r.ignoradas.push({ id: `ar-${id}`, numero: c.numero, motivo: BOLETO_PRENDE_CONTA }); continue; }
        await tx.contaReceber.update({ where: { id }, data: { contaBancariaId: destino.id, banco: destino.nome } });
        await registrarEventoCR({ empresaId: p.empresaId, contaReceberId: id, tipo: "EDITADA", detalhe: detalhe(c.contaBancariaId) + SUFIXO, usuarioId: p.usuarioId }, tx);
        r.feitas.push({ id: `ar-${id}`, numero: c.numero, detalhe: detalhe(c.contaBancariaId) });
      }
    }
    if (g.pagar.length) {
      const contas = await tx.contaPagar.findMany({ where: { id: { in: g.pagar }, empresaId: p.empresaId }, select: { id: true, numero: true, contaBancariaId: true, status: true } });
      const mapa = new Map(contas.map((c) => [c.id, c]));
      for (const id of g.pagar) {
        const c = mapa.get(id);
        if (!c) { r.ignoradas.push({ id: `ap-${id}`, numero: "", motivo: NAO_ENCONTRADO }); continue; }
        if (c.status === "PAGO_TOTAL" || c.status === "CANCELADO") { r.ignoradas.push({ id: `ap-${id}`, numero: c.numero, motivo: "A conta mudou: já não está em aberto." }); continue; }
        if (apConciliadas.has(id)) { r.ignoradas.push({ id: `ap-${id}`, numero: c.numero, motivo: MSG_LOTE_CONCILIADA }); continue; }
        await tx.contaPagar.update({ where: { id }, data: { contaBancariaId: destino.id } });
        // Caçada FI4-2: a troca fica na linha do tempo da despesa, como no receber e no lote da lista
        await registrarEventoCP({ empresaId: p.empresaId, contaPagarId: id, tipo: "EDITADA", detalhe: detalhe(c.contaBancariaId) + SUFIXO, usuarioId: p.usuarioId }, tx);
        r.feitas.push({ id: `ap-${id}`, numero: c.numero, detalhe: detalhe(c.contaBancariaId) });
      }
    }
    if (g.recebimentos.length) {
      const lista = await tx.contaReceberRecebimento.findMany({ where: { id: { in: g.recebimentos }, empresaId: p.empresaId }, select: { id: true, contaBancariaId: true, estornadoEm: true, data: true, origem: true, contaReceberId: true, contaReceber: { select: { numero: true } } } });
      const mapa = new Map(lista.map((x) => [x.id, x]));
      for (const id of g.recebimentos) {
        const x = mapa.get(id);
        if (!x) { r.ignoradas.push({ id: `r-${id}`, numero: "", motivo: NAO_ENCONTRADO }); continue; }
        if (x.estornadoEm) { r.ignoradas.push({ id: `r-${id}`, numero: x.contaReceber.numero, motivo: "Recebimento estornado." }); continue; }
        if (baixasNoBanco.has(id)) { r.ignoradas.push({ id: `r-${id}`, numero: x.contaReceber.numero, motivo: MSG_LOTE_CONCILIADA }); continue; }
        // Caçada FI4-1: a liquidação do boleto entrou na conta do boleto (o banco movimentou essa); não se troca
        if (x.origem === "BOLETO") { r.ignoradas.push({ id: `r-${id}`, numero: x.contaReceber.numero, motivo: MSG_RECEBIMENTO_BOLETO }); continue; }
        await tx.contaReceberRecebimento.update({ where: { id }, data: { contaBancariaId: destino.id } });
        const texto = `${detalhe(x.contaBancariaId)} (recebimento de ${formatarData(x.data)})`;
        await registrarEventoCR({ empresaId: p.empresaId, contaReceberId: x.contaReceberId, tipo: "EDITADA", detalhe: texto + SUFIXO, usuarioId: p.usuarioId }, tx);
        r.feitas.push({ id: `r-${id}`, numero: x.contaReceber.numero, detalhe: texto });
      }
    }
    if (g.pagamentos.length) {
      const lista = await tx.pagamentoContaPagar.findMany({ where: { id: { in: g.pagamentos }, contaPagar: { empresaId: p.empresaId } }, select: { id: true, contaBancariaId: true, estornadoEm: true, dataPagamento: true, contaPagarId: true, contaPagar: { select: { numero: true } } } });
      const mapa = new Map(lista.map((x) => [x.id, x]));
      for (const id of g.pagamentos) {
        const x = mapa.get(id);
        if (!x) { r.ignoradas.push({ id: `p-${id}`, numero: "", motivo: NAO_ENCONTRADO }); continue; }
        if (x.estornadoEm) { r.ignoradas.push({ id: `p-${id}`, numero: x.contaPagar.numero, motivo: "Pagamento estornado." }); continue; }
        if (baixasNoBanco.has(id)) { r.ignoradas.push({ id: `p-${id}`, numero: x.contaPagar.numero, motivo: MSG_LOTE_CONCILIADA }); continue; }
        await tx.pagamentoContaPagar.update({ where: { id }, data: { contaBancariaId: destino.id, banco: destino.nome } });
        const texto = `${detalhe(x.contaBancariaId)} (pagamento de ${formatarData(x.dataPagamento)})`;
        await registrarEventoCP({ empresaId: p.empresaId, contaPagarId: x.contaPagarId, tipo: "EDITADA", detalhe: texto + SUFIXO, usuarioId: p.usuarioId }, tx);
        r.feitas.push({ id: `p-${id}`, numero: x.contaPagar.numero, detalhe: texto });
      }
    }
  }, { timeout: PRAZO_TX_MS });
  return r;
}

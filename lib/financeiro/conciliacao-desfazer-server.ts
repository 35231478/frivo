/**
 * Desfazer a conciliação com as 3 opções do Conta Azul — lado do banco (regras e textos em lib/financeiro/conciliacao-desfazer).
 * Sempre só da empresa de quem chama. A prévia diz o que cada opção faz e o que impede cada uma; o desfazer confere de
 * novo, dentro da transação, e faz tudo junto: a linha do banco volta para as pendentes, e a baixa é estornada e o
 * lançamento excluído (receita e despesa) pelos caminhos de sempre. Se uma parte falha, nada fica.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil } from "@/lib/fuso";
import { ErroConta } from "@/lib/financeiro/parcelas-server";
import { ErroRefEmpresa } from "@/lib/ref-empresa";
import { desfazerLinha } from "@/lib/financeiro/conciliacao-guarda";
import { tarifasDaLinha } from "@/lib/financeiro/conciliacao-tarifa-server";
import { estornarRecebimento } from "@/lib/financeiro/perda-estorno-server";
import { estornarPagamentoPagar } from "@/lib/financeiro/pagamento-pagar-server";
import { excluirContaReceber } from "@/lib/financeiro/conta-receber-server";
import { excluirTransferencia } from "@/lib/financeiro/transferencias-server";
import { ehRenegociacao } from "@/lib/financeiro/renegociacao-server";
import { motivoNaoEstornar, motivoTextoInvalido } from "@/lib/financeiro/perda-estorno";
import { motivoNaoEstornarPagamento } from "@/lib/financeiro/pagamento-pagar";
import { motivoNaoExcluir } from "@/lib/financeiro/conta-receber-gestao";
import { movimentoDoExtrato, MSG_CONCILIACAO as MSG, MSG_CONCILIACAO_F11 as MSG_F11 } from "@/lib/financeiro/conciliacao";
import { LIGACAO_VALENDO, type Resultado } from "@/lib/financeiro/conciliacao-server";
import {
  bloqueiosDoDesfazer, MSG_DESFAZER, msgOrigemProtegida, origemProtegidaDespesa, origemProtegidaReceita,
  type LancamentoDesfazer, type ModoDesfazer, type PreviaDesfazer,
} from "@/lib/financeiro/conciliacao-desfazer";
import { excluirComAlcanceNaTx, excluirContaPagarNaTx, impedeExcluirPagarSemBaixas, repeticaoDaConta } from "@/lib/financeiro/excluir-lancamento-server";
import type { AlcanceExcluir } from "@/lib/financeiro/excluir-lancamento";
import { ErroMesFechado } from "@/lib/financeiro/mes-fechado-server";

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;

const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);
const falha = (status: number, erro: string) => ({ ok: false as const, status, erro });

const SELECT_LIGACAO = {
  id: true,
  recebimento: {
    select: {
      id: true, valor: true, origem: true, estornadoEm: true,
      contaReceber: {
        select: {
          id: true, numero: true, descricao: true, valor: true, valorRecebido: true, status: true, boletoStatus: true, excluidaEm: true,
          canceladaEm: true, motivoCancelamento: true, medicaoId: true, orcamentoId: true, contratoId: true, projetoId: true, lancamentoId: true,
          notasFiscais: { select: { status: true } }, notasProduto: { select: { status: true } },
        },
      },
    },
  },
  pagamento: {
    select: {
      id: true, valor: true, estornadoEm: true,
      contaPagar: {
        select: {
          id: true, numero: true, descricao: true, status: true, notaCompraId: true,
          despesaCampo: { select: { id: true } }, _count: { select: { despesasReembolso: true } },
          pagamentos: { where: { estornadoEm: null }, select: { id: true } },
        },
      },
    },
  },
  transferencia: { select: { id: true, descricao: true, valor: true } },
} satisfies Prisma.ConciliacaoSelect;

type Ligacao = Prisma.ConciliacaoGetPayload<{ select: typeof SELECT_LIGACAO }>;

/** O lançamento da ligação, com o que impede voltar para em aberto e excluir */
async function lancamentoDaLigacao(db: Db, empresaId: string, l: Ligacao, podeReceber: boolean): Promise<LancamentoDesfazer | null> {
  if (l.recebimento) {
    const r = l.recebimento, c = r.contaReceber;
    const estornar = !podeReceber ? MSG_DESFAZER.semAcessoReceber : motivoNaoEstornar(c, r);
    // Depois do estorno desta baixa: o que sobra recebido (outra baixa trava a exclusão)
    const resta = cent(c.valorRecebido) - cent(r.valor);
    const origem = origemProtegidaReceita(c);
    const excluir = estornar
      ?? (origem ? msgOrigemProtegida(origem) : null)
      ?? (resta > 0 ? MSG_DESFAZER.outroRecebimento : null)
      ?? motivoNaoExcluir({
        ...c, status: c.status === "RECEBIDO" ? "A_RECEBER" : c.status, valorRecebido: 0,
        notas: [...c.notasFiscais, ...c.notasProduto], renegociacao: await ehRenegociacao(db, c),
      });
    return { tipo: "RECEITA", id: c.id, baixaId: r.id, numero: c.numero, descricao: c.descricao, valor: Number(r.valor), estornar, excluir };
  }
  if (l.pagamento) {
    const pg = l.pagamento, c = pg.contaPagar;
    const estornar = motivoNaoEstornarPagamento(c, pg);
    const origem = origemProtegidaDespesa({ notaCompraId: c.notaCompraId, despesaCampo: !!c.despesaCampo, reembolsoDeCampo: c._count.despesasReembolso > 0 });
    const excluir = estornar
      ?? (origem ? msgOrigemProtegida(origem) : null)
      ?? (c.pagamentos.some((p) => p.id !== pg.id) ? MSG_DESFAZER.outroPagamento : null)
      ?? await impedeExcluirPagarSemBaixas(db, empresaId, c.id);
    return { tipo: "DESPESA", id: c.id, baixaId: pg.id, numero: c.numero, descricao: c.descricao, valor: Number(pg.valor), estornar, excluir };
  }
  if (l.transferencia) {
    const t = l.transferencia;
    return { tipo: "TRANSFERENCIA", id: t.id, baixaId: null, numero: "", descricao: t.descricao, valor: Number(t.valor), estornar: MSG_DESFAZER.transferenciaSemBaixa, excluir: null };
  }
  return null;
}

/** A linha da empresa com as ligações que ainda valem e o que cada opção faria */
async function montarPrevia(db: Db, empresaId: string, itemId: string, podeReceber: boolean): Promise<(PreviaDesfazer & { situacao: string }) | null> {
  const item = await db.extratoItem.findFirst({
    where: { id: itemId, empresaId },
    select: {
      id: true, data: true, valor: true, descricao: true, situacao: true, contaBancaria: { select: { nome: true } },
      conciliacoes: { where: { empresaId, ...LIGACAO_VALENDO }, select: SELECT_LIGACAO, orderBy: { criadoEm: "asc" } },
    },
  });
  if (!item) return null;
  const lancamentos = (await Promise.all(item.conciliacoes.map((l) => lancamentoDaLigacao(db, empresaId, l, podeReceber)))).filter((l): l is LancamentoDesfazer => !!l);
  const transferencias = lancamentos.filter((l) => l.tipo === "TRANSFERENCIA").map((l) => l.id);
  const outrasLinhas = transferencias.length
    ? await db.conciliacao.count({ where: { empresaId, desfeitaEm: null, transferenciaId: { in: transferencias }, extratoItemId: { not: item.id } } })
    : 0;
  return {
    situacao: item.situacao,
    linha: { itemId: item.id, dia: chaveDiaCivil(item.data), valor: Number(item.valor), descricao: item.descricao, conta: item.contaBancaria.nome },
    lancamentos,
    bloqueio: bloqueiosDoDesfazer(lancamentos),
    outrasLinhas,
    tarifa: (await tarifasDaLinha(db, empresaId, item.id)).reduce((s, r) => s + cent(r.tarifa), 0) / 100,
  };
}

/** A linha do banco ligada ao movimento do extrato ("r-", "p-", "ts-" ou "te-" e o id); na transferência, a do lado da conta */
export async function itemDoMovimento(empresaId: string, movimento: string, db: Db = prisma): Promise<string | null> {
  const m = movimentoDoExtrato(movimento);
  if (!m) return null;
  const lado = m.transferenciaId
    ? await db.transferenciaConta.findFirst({ where: { id: m.transferenciaId, empresaId }, select: { contaOrigemId: true, contaDestinoId: true } })
    : null;
  const lig = await db.conciliacao.findFirst({
    where: {
      empresaId, desfeitaEm: null,
      ...(m.recebimentoId && { recebimentoId: m.recebimentoId }),
      ...(m.pagamentoId && { pagamentoId: m.pagamentoId }),
      ...(m.transferenciaId && { transferenciaId: m.transferenciaId, extratoItem: { contaBancariaId: (m.lado === "SAIDA" ? lado?.contaOrigemId : lado?.contaDestinoId) ?? "-" } }),
    },
    select: { extratoItemId: true },
  });
  return lig?.extratoItemId ?? null;
}

/** A prévia da janela Desfazer conciliação: a linha do banco, os lançamentos ligados e o que impede cada opção */
export async function previaDesfazer(p: { empresaId: string; itemId: string; podeReceber: boolean }, db: Db = prisma): Promise<Resultado<{ previa: PreviaDesfazer }>> {
  const r = await montarPrevia(db, p.empresaId, p.itemId, p.podeReceber);
  if (!r) return falha(404, MSG.itemNaoEncontrado);
  if (r.situacao !== "CONCILIADO") return falha(409, MSG_F11.naoConciliado);
  // O lançamento que se repete: o Desfazer e excluir pergunta o alcance, como o Excluir das listas
  const unico = r.lancamentos.length === 1 && !r.bloqueio.EXCLUIR ? r.lancamentos[0] : null;
  const repeticao = unico && unico.tipo !== "TRANSFERENCIA" ? await repeticaoDaConta(db, p.empresaId, unico.tipo === "RECEITA" ? "receber" : "pagar", unico.id, { livre: true }) : null;
  if (unico && repeticao) unico.repeticao = repeticao;
  return { ok: true, previa: { linha: r.linha, lancamentos: r.lancamentos, bloqueio: r.bloqueio, outrasLinhas: r.outrasLinhas, tarifa: r.tarifa } };
}

export interface ResultadoDesfazer { itemId: string; modo: ModoDesfazer; estornados: number; excluidos: number; outrasLinhas: number; ficaram?: { numero: string; motivo: string }[] }

/**
 * Desfaz a conciliação da linha do banco no modo escolhido (MANTER, ESTORNAR ou EXCLUIR), numa transação só. ESTORNAR e
 * EXCLUIR gravam o motivo no estorno e na exclusão (sem um, "Conciliação desfeita") e conferem de novo o que a prévia mostrou: um lançamento que não
 * pode trava a opção inteira. A exclusão da transferência desfaz também a linha da outra conta (as duas voltam para as
 * pendentes). `alcance`, no EXCLUIR do lançamento que se repete: as outras ocorrências saem junto.
 */
export async function desfazerComModo(
  p: { empresaId: string; usuarioId: string | null; itemId: string; modo: ModoDesfazer; motivo?: string | null; alcance?: AlcanceExcluir; podeReceber: boolean },
  agora = new Date(), db: typeof prisma = prisma,
): Promise<Resultado<ResultadoDesfazer>> {
  if (p.modo !== "MANTER" && p.motivo?.trim()) {
    const invalido = motivoTextoInvalido(p.motivo, "o motivo");
    if (invalido) return falha(400, invalido);
  }
  const motivo = (p.motivo ?? "").trim().slice(0, 500) || MSG_DESFAZER.motivoPadrao;
  try {
    const r = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM extrato_itens WHERE id = ${p.itemId} AND empresa_id = ${p.empresaId} FOR UPDATE`;
      const previa = await montarPrevia(tx, p.empresaId, p.itemId, p.podeReceber);
      if (!previa) throw new ErroConta(404, MSG.itemNaoEncontrado);
      const ligadas = await tx.conciliacao.count({ where: { extratoItemId: p.itemId, empresaId: p.empresaId, desfeitaEm: null } });
      if (!ligadas && previa.situacao !== "CONCILIADO") throw new ErroConta(409, MSG_F11.naoConciliado);
      if (p.modo !== "MANTER") {
        const bloqueio = previa.bloqueio[p.modo];
        if (bloqueio) throw new ErroConta(409, bloqueio);
      }

      await desfazerLinha(tx, p.empresaId, p.itemId, p.usuarioId, agora);
      const res: ResultadoDesfazer = { itemId: p.itemId, modo: p.modo, estornados: 0, excluidos: 0, outrasLinhas: 0 };
      if (p.modo === "MANTER") return res;

      for (const l of previa.lancamentos) {
        if (l.tipo === "RECEITA") {
          await estornarRecebimento(tx, { empresaId: p.empresaId, contaId: l.id, recebimentoId: l.baixaId, motivo, usuarioId: p.usuarioId });
          res.estornados++;
        } else if (l.tipo === "DESPESA") {
          await estornarPagamentoPagar(tx, { empresaId: p.empresaId, contaId: l.id, pagamentoId: l.baixaId!, motivo, usuarioId: p.usuarioId });
          res.estornados++;
        }
      }
      if (p.modo === "ESTORNAR") return res;

      const [unico, ...outros] = previa.lancamentos;
      if (p.alcance && p.alcance !== "esta" && unico && !outros.length && unico.tipo !== "TRANSFERENCIA") {
        const r = await excluirComAlcanceNaTx(tx, { empresaId: p.empresaId, id: unico.id, lado: unico.tipo === "RECEITA" ? "receber" : "pagar", alcance: p.alcance, motivo, usuarioId: p.usuarioId });
        return { ...res, excluidos: r.excluidas, ficaram: r.ficaram };
      }
      const feitas = new Set<string>();
      for (const l of previa.lancamentos) {
        if (feitas.has(`${l.tipo}:${l.id}`)) continue;
        feitas.add(`${l.tipo}:${l.id}`);
        if (l.tipo === "RECEITA") await excluirReceita(tx, p.empresaId, l.id, p.usuarioId, motivo);
        else if (l.tipo === "DESPESA") await excluirDespesa(tx, p.empresaId, l.id, p.usuarioId, motivo);
        else res.outrasLinhas += await excluirTransferenciaConciliada(tx, p.empresaId, l.id, p.usuarioId, agora);
        res.excluidos++;
      }
      return res;
    }, { timeout: 60_000 });
    return { ok: true, ...r };
  } catch (e) {
    if (e instanceof ErroConta) return falha(e.status, e.message);
    if (e instanceof ErroRefEmpresa) return falha(400, e.message);
    throw e;
  }
}

/** A receita, já sem a baixa: as regras do Excluir de sempre e a exclusão lógica (o evento leva o motivo) */
async function excluirReceita(tx: Tx, empresaId: string, id: string, usuarioId: string | null, motivo: string) {
  const conta = await tx.contaReceber.findFirst({ where: { id, empresaId }, include: { notasFiscais: { select: { status: true } }, notasProduto: { select: { status: true } } } });
  if (!conta) throw new ErroConta(404, MSG.parNaoEncontrado);
  const m = motivoNaoExcluir({ ...conta, notas: [...conta.notasFiscais, ...conta.notasProduto], renegociacao: await ehRenegociacao(tx, conta) });
  if (m) throw new ErroConta(409, `${conta.numero}: ${m}`);
  await excluirContaReceber(tx, { empresaId, usuarioId, justificativa: motivo, conta });
}

/** A despesa, já sem o pagamento: o Excluir lançamento de sempre, com as travas dele (a parcela, como na receita, só pela lista) */
async function excluirDespesa(tx: Tx, empresaId: string, id: string, usuarioId: string | null, motivo: string) {
  const conta = await tx.contaPagar.findFirst({ where: { id, empresaId }, select: { numero: true } });
  if (!conta) throw new ErroConta(404, MSG.parNaoEncontrado);
  const m = await impedeExcluirPagarSemBaixas(tx, empresaId, id);
  if (m) throw new ErroConta(409, `${conta.numero}: ${m}`);
  try {
    await excluirContaPagarNaTx(tx, { empresaId, id, inteiro: true, motivo, usuarioId });
  } catch (e) {
    if (e instanceof ErroMesFechado || !(e instanceof ErroConta)) throw e;
    throw new ErroConta(e.status, `${conta.numero}: ${e.message}`);
  }
}

/** A transferência: desfaz a conciliação da linha da outra conta (se houver) e exclui. Devolve quantas linhas voltaram. */
async function excluirTransferenciaConciliada(tx: Tx, empresaId: string, id: string, usuarioId: string | null, agora: Date) {
  const outras = await tx.conciliacao.findMany({ where: { empresaId, transferenciaId: id, desfeitaEm: null }, select: { extratoItemId: true } });
  const itens = [...new Set(outras.map((o) => o.extratoItemId))];
  for (const itemId of itens) await desfazerLinha(tx, empresaId, itemId, usuarioId, agora);
  const r = await excluirTransferencia(empresaId, id, usuarioId, agora, tx);
  if (!r.ok) throw new ErroConta(r.status, r.erro);
  return itens.length;
}

/**
 * A VENDA da NF-e, para o cancelar da nota perguntar "só a nota" ou "a nota e a venda, com o financeiro". A venda é a
 * origem da nota: a conta a receber ou o orçamento aprovado, com a fatura e as contas dele.
 *
 * As regras são as que o Frivo já tem para cada parte: a conta (motivoNaoCancelar), a fatura (as mesmas travas e o mesmo
 * desfazer do Cancelar da fatura, com a volta do estoque) e o orçamento (cancelarOrcamento). Conta com recebimento ou
 * boleto ativo não é cancelada: a venda inteira fica bloqueada, com o motivo, e a pessoa cancela só a nota.
 *
 * Nada muda quando a pessoa pede: a escolha fica gravada na nota e só é aplicada depois de a SEFAZ confirmar, uma vez.
 * Se algo mudou nesse meio tempo (o cliente pagou), a venda fica como está e o motivo aparece na nota.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatarMoeda } from "@/lib/utils";
import { cancelarOrcamento } from "@/lib/acoes-massa/regras";
import { acertarVendaDaFatura } from "@/lib/estoque/venda-server";
import { rotuloMedicao } from "@/lib/faturamento/fatura";
import { desfazerContasDaMedicao } from "@/lib/financeiro-server";
import { motivoNaoCancelar } from "@/lib/financeiro/conta-receber-gestao";
import { registrarEventoCR } from "@/lib/financeiro/conta-receber-server";
import { exigirSemConciliacao } from "@/lib/financeiro/conciliacao-guarda";
import { msgMesFechado } from "@/lib/financeiro/mes-fechado";
import { comMesAberto, mesFechadoDasContas } from "@/lib/financeiro/mes-fechado-server";
import { cancelarParcelas, cobrancasQueTravamMedicao, ErroConta, travarMedicaoComCobrancas } from "@/lib/financeiro/parcelas-server";
import { ehRenegociacao } from "@/lib/financeiro/renegociacao-server";
import { impactoOrcamento } from "@/lib/inativacao-server";
import { rotuloSerieNf } from "@/lib/nfe/nota-nfe";
import { registrarEvento } from "@/lib/orcamentos/ciclo-server";

/** O efeito gravado na nota: cancelar a venda com o financeiro */
export const EFEITO_VENDA = "VENDA";

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;

/** O que o perfil de quem pede pode cancelar */
export interface PodeCancelar { conta: boolean; fatura: boolean; orcamento: boolean }

interface NotaDaVenda { id: string; contaReceberId: string | null; orcamentoId: string | null }

/** Nota que ainda vale: enquanto existir outra na venda, a venda não some */
const VALEM = ["ENVIANDO", "PROCESSANDO", "CONCLUIDO"];
const TRAVA_CONTA: Prisma.EnumStatusContaReceberFilter = { notIn: ["RECEBIDO", "CANCELADO", "PARCELADO", "PERDA", "RENEGOCIADO"] };

async function carregar(db: Db, empresaId: string, nota: NotaDaVenda) {
  const [conta, orcamento] = await Promise.all([
    nota.contaReceberId ? db.contaReceber.findFirst({ where: { id: nota.contaReceberId, empresaId, excluidaEm: null }, select: { id: true, medicaoId: true } }) : null,
    nota.orcamentoId ? db.orcamento.findFirst({ where: { id: nota.orcamentoId, empresaId }, select: { id: true, codigo: true, status: true } }) : null,
  ]);
  const viva = { status: { not: "CANCELADA" as const } };
  // As faturas da venda: as que levam o orçamento (ou a OS que nasceu dele) e a da própria conta
  const doOrcamento = orcamento ? { OR: [{ orcamentoId: orcamento.id }, { ordemServico: { is: { orcamentoOrigemId: orcamento.id } } }] } : null;
  const faturas = await db.medicao.findMany({
    where: { empresaId, ...viva, OR: [...(doOrcamento ? [{ itens: { some: doOrcamento } }] : []), ...(conta?.medicaoId ? [{ id: conta.medicaoId }] : [])] },
    select: {
      id: true, numero: true, avulsa: true, tipo: true, contratoId: true,
      itens: { select: { orcamentoId: true, ordemServico: { select: { orcamentoOrigemId: true } } } },
    },
    orderBy: { numero: "asc" },
  });
  const ids = faturas.map((f) => f.id);
  const ligadas: Prisma.ContaReceberWhereInput[] = [
    ...(conta ? [{ id: conta.id }] : []), ...(orcamento ? [{ orcamentoId: orcamento.id }] : []), ...(ids.length ? [{ medicaoId: { in: ids } }] : []),
  ];
  const contas = ligadas.length ? await db.contaReceber.findMany({
    where: { empresaId, excluidaEm: null, status: { not: "CANCELADO" }, OR: [...ligadas, { lancamento: { is: { OR: ligadas } } }] },
    select: {
      id: true, numero: true, status: true, valor: true, valorRecebido: true, boletoStatus: true, excluidaEm: true, lancamentoId: true,
      medicaoId: true, orcamentoId: true, contratoId: true, contrato: { select: { numero: true } },
    },
    orderBy: { numero: "asc" },
  }) : [];
  return { conta, orcamento, faturas, contas };
}
type Venda = Awaited<ReturnType<typeof carregar>>;

/** "fatura 21", no meio da frase */
const aFatura = (f: Venda["faturas"][number]) => rotuloMedicao(f).replace(/^F/, "f");

/** Por que a venda não pode ser cancelada agora (null = pode). As contas primeiro: é o dinheiro que manda */
async function bloqueioDaVenda(db: Db, empresaId: string, nota: NotaDaVenda, v: Venda): Promise<string | null> {
  if (!v.conta && !v.contas.length && (!v.orcamento || v.orcamento.status === "CANCELADO")) return "A venda desta nota já está cancelada.";
  for (const c of v.contas) {
    if (c.status === "PARCELADO") continue; // o dinheiro está nas parcelas, que também estão aqui
    if (c.status === "RECEBIDO" || Number(c.valorRecebido) > 0) return `A conta ${c.numero} já tem recebimento.`;
    // Mais rígido que o Cancelar da conta: o boleto vencido também segura, porque o banco ainda pode recebê-lo
    if (c.boletoStatus && c.boletoStatus !== "CANCELADO") return `A conta ${c.numero} tem boleto ativo. Cancele o boleto antes.`;
    if (c.contratoId) return `A conta ${c.numero} é do contrato ${c.contrato?.numero ?? ""}. Cancele a fatura pelo contrato.`.replace("  ", " ");
    const m = motivoNaoCancelar({ ...c, renegociacao: await ehRenegociacao(db, c) });
    if (m) return `Conta ${c.numero}: ${m}`;
  }
  for (const f of v.faturas) {
    if (f.contratoId) return `A ${aFatura(f)} é de contrato. Cancele a fatura por lá.`;
    if (v.orcamento && f.itens.some((i) => i.orcamentoId !== v.orcamento!.id && i.ordemServico?.orcamentoOrigemId !== v.orcamento!.id)) {
      return `A ${aFatura(f)} cobra outros itens além desta venda. Cancele a fatura por lá.`;
    }
  }
  const [nfse, outra] = await Promise.all([
    db.notaFiscal.findFirst({
      where: { empresaId, status: { in: ["ENVIANDO", "PROCESSANDO", "CONCLUIDO"] }, OR: [{ contaReceberId: { in: v.contas.map((c) => c.id) } }, { medicaoId: { in: v.faturas.map((f) => f.id) } }] },
      select: { numero: true },
    }),
    db.notaFiscalProduto.findFirst({
      where: {
        empresaId, id: { not: nota.id }, status: { in: VALEM },
        OR: [{ contaReceberId: { in: v.contas.map((c) => c.id) } }, ...(v.orcamento ? [{ orcamentoId: v.orcamento.id }] : [])],
      },
      select: { serie: true, numero: true },
    }),
  ]);
  if (nfse) return `A venda tem a NFS-e ${nfse.numero ?? "em emissão"}. Cancele a NFS-e antes.`;
  if (outra) return `A venda tem outra NF-e (${rotuloSerieNf(outra.serie, outra.numero)}). Cancele essa nota antes.`;
  return null;
}

/** As travas do orçamento que não são do financeiro: contrato gerado e OS em andamento */
const bloqueioDoOrcamento = async (empresaId: string, v: Venda) =>
  v.orcamento && v.orcamento.status !== "CANCELADO" ? (await impactoOrcamento(v.orcamento.id, empresaId, { semFinanceiro: true }))?.bloqueio ?? null : null;

/** A venda com conta de um mês fechado: a gravação recusaria (comMesAberto); a pergunta já diz antes */
async function bloqueioDoMes(empresaId: string, v: Venda): Promise<string | null> {
  const meses = [...new Set((await mesFechadoDasContas(empresaId, "receber", v.contas.map((c) => c.id))).values())].sort();
  return meses.length ? msgMesFechado(meses) : null;
}

const semPermissao = (v: Venda, pode: PodeCancelar): string | null =>
  v.contas.length && !pode.conta ? "Seu perfil não cancela contas a receber."
    : v.faturas.length && !pode.fatura ? "Seu perfil não cancela faturas."
      : v.orcamento && v.orcamento.status !== "CANCELADO" && !pode.orcamento ? "Seu perfil não cancela este orçamento." : null;

export interface VendaParaCancelar { itens: string[]; bloqueio: string | null }

/** O que seria cancelado junto com a nota, para a pergunta; null quando a nota não tem venda (a devolução) */
export async function vendaParaCancelar(empresaId: string, nota: NotaDaVenda, pode: PodeCancelar): Promise<VendaParaCancelar | null> {
  if (!nota.contaReceberId && !nota.orcamentoId) return null;
  const v = await carregar(prisma, empresaId, nota);
  const itens = [
    ...(v.orcamento && v.orcamento.status !== "CANCELADO" ? [`Orçamento ${v.orcamento.codigo}`] : []),
    ...v.faturas.map((f) => rotuloMedicao(f)),
    ...v.contas.filter((c) => c.status !== "PARCELADO").map((c) => `Conta a receber ${c.numero} · ${formatarMoeda(Number(c.valor))}`),
  ];
  return { itens, bloqueio: semPermissao(v, pode) ?? (await bloqueioDaVenda(prisma, empresaId, nota, v)) ?? (await bloqueioDoMes(empresaId, v)) ?? (await bloqueioDoOrcamento(empresaId, v)) };
}

const recusar = (m: string): never => { throw new ErroConta(409, m); };

/**
 * Aplica o que foi escolhido no pedido, depois de a SEFAZ confirmar o cancelamento da nota. Uma vez só: a marca e as
 * mudanças vão na mesma transação. Chamada de novo a cada consulta, não faz nada se já foi aplicada.
 */
export async function aplicarCancelamentoDaVenda(notaId: string, usuarioId: string | null): Promise<void> {
  const nota = await prisma.notaFiscalProduto.findUnique({
    where: { id: notaId },
    select: {
      id: true, empresaId: true, status: true, serie: true, numero: true, contaReceberId: true, orcamentoId: true, canceladaPorId: true,
      cancelamentoEfeitos: true, cancelamentoEfeitosEm: true,
    },
  });
  if (!nota || nota.status !== "CANCELADO" || nota.cancelamentoEfeitosEm || !nota.cancelamentoEfeitos.includes(EFEITO_VENDA)) return;
  const { empresaId } = nota;
  // Quem pediu o cancelamento; a consulta pode ser de outra pessoa
  const autor = nota.canceladaPorId ?? usuarioId;
  const motivo = `NF-e ${rotuloSerieNf(nota.serie, nota.numero)} cancelada com a venda`;
  const pegar = (db: Db) => db.notaFiscalProduto.updateMany({ where: { id: nota.id, status: "CANCELADO", cancelamentoEfeitosEm: null }, data: { cancelamentoEfeitosEm: new Date() } });
  const anotar = (db: Db, status: "CANCELADA" | "MANTIDA", mensagem: string) =>
    db.notaFiscalProdutoEvento.create({ data: { notaId: nota.id, usuarioId: autor, tipo: "VENDA", status, mensagem } });

  let orcamento: { id: string; codigo: string } | null = null;
  try {
    const antes = await carregar(prisma, empresaId, nota);
    const travaOrcamento = await bloqueioDoOrcamento(empresaId, antes);
    if (travaOrcamento) recusar(travaOrcamento);
    const aplicou = await prisma.$transaction(async (tx) => {
      if (!(await pegar(tx)).count) return false;
      // As contas trancadas antes de conferir: a baixa ou o boleto que chega no mesmo instante espera
      for (const f of antes.faturas) await travarMedicaoComCobrancas(tx, f.id);
      for (const c of [...antes.contas].sort((a, b) => (a.id < b.id ? -1 : 1))) await tx.$queryRaw`SELECT 1 FROM contas_receber WHERE id = ${c.id} FOR UPDATE`;
      const v = await carregar(tx, empresaId, nota);
      const bloqueio = await bloqueioDaVenda(tx, empresaId, nota, v);
      if (bloqueio) recusar(bloqueio);
      await exigirSemConciliacao(tx, { empresaId, alvo: { contasReceber: v.contas.map((c) => c.id) }, acao: "cancelar" });

      // Mês fechado não muda: a venda fica como está e o motivo aparece na nota
      await comMesAberto(tx, empresaId, { receber: { id: { in: v.contas.map((c) => c.id) } } }, async () => {
        for (const f of v.faturas) {
          if ((await cobrancasQueTravamMedicao(f.id, tx)).length) recusar(`A ${aFatura(f)} já tem recebimento ou boleto.`);
          await tx.medicao.update({ where: { id: f.id }, data: { status: "CANCELADA" } });
          await desfazerContasDaMedicao({ id: f.id, numero: f.numero, empresaId }, autor, tx);
          await acertarVendaDaFatura(tx, { empresaId, usuarioId: autor }, f.id);
        }
        // O que sobrou em pé: as contas sem fatura e as que voltaram a ser previsão do orçamento
        const sobrou = (await carregar(tx, empresaId, nota)).contas;
        for (const c of sobrou.filter((x) => !x.lancamentoId)) {
          if (c.status === "PARCELADO") await cancelarParcelas(tx, { lancamentoId: c.id, empresaId, motivo, usuarioId: autor });
          const r = await tx.contaReceber.updateMany({
            where: {
              id: c.id, empresaId, excluidaEm: null, valorRecebido: 0, status: c.status === "PARCELADO" ? "PARCELADO" as const : TRAVA_CONTA,
              OR: [{ boletoStatus: null }, { boletoStatus: "CANCELADO" }],
            },
            data: { status: "CANCELADO", canceladaEm: new Date(), motivoCancelamento: motivo },
          });
          if (!r.count) recusar(`A conta ${c.numero} mudou enquanto a nota era cancelada.`);
          await registrarEventoCR({ empresaId, contaReceberId: c.id, tipo: "CANCELADA", detalhe: motivo, usuarioId: autor }, tx);
        }
      });
      if (v.orcamento && v.orcamento.status !== "CANCELADO") {
        orcamento = v.orcamento;
        // Vale só se o servidor cair antes do passo seguinte: o registro de baixo é o que fica
        await anotar(tx, "MANTIDA", `O financeiro foi cancelado, mas o orçamento ${v.orcamento.codigo} não. Cancele o orçamento pela tela dele.`);
      } else await anotar(tx, "CANCELADA", "Venda cancelada com a nota.");
      return true;
    }, { timeout: 30_000 });
    if (!aplicou) return;
  } catch (e) {
    if (!(e instanceof ErroConta)) {
      // Falha inesperada: nada foi gravado e a marca voltou. A próxima consulta tenta de novo
      console.error("[nfe] cancelar a venda da nota", nota.id, e);
      return;
    }
    if ((await pegar(prisma)).count) await anotar(prisma, "MANTIDA", `A nota foi cancelada, mas a venda não. ${e.message}`);
    return;
  }

  const o = orcamento as { id: string; codigo: string } | null;
  if (!o) return;
  // O financeiro já saiu; o orçamento segue a regra dele, com a mesma linha do tempo do Cancelar da tela
  const r = await cancelarOrcamento(o.id, { empresaId, usuarioId: autor ?? "", usuarioNome: "" }).catch((e) => {
    console.error("[nfe] cancelar o orçamento da nota", nota.id, e);
    return { ok: false as const, motivo: "Cancele o orçamento pela tela dele." };
  });
  if (r.ok) await registrarEvento({ empresaId, orcamentoId: o.id, tipo: "STATUS", usuarioId: autor, detalhe: `Cancelado: ${motivo}` });
  await anotar(prisma, r.ok ? "CANCELADA" : "MANTIDA", r.ok ? "Venda cancelada com a nota." : `O financeiro foi cancelado, mas o orçamento ${o.codigo} não. ${r.motivo}`);
}

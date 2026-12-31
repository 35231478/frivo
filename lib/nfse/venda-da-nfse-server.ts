/**
 * A VENDA da NFS-e, para o cancelar da nota perguntar "só a nota" ou "a nota e a venda", como no Conta Azul. A venda é a
 * fatura de onde a nota saiu, com as contas a receber dela; o orçamento da venda avulsa sai junto quando nada o prende.
 *
 * As regras são as que o Frivo já tem para cada parte: o Cancelar da fatura (as mesmas travas, o mesmo desfazer das contas
 * e a volta do estoque), o Cancelar da conta (motivoNaoCancelar) e o do orçamento (cancelarOrcamento). A OS e o contrato
 * continuam: o serviço pode ser faturado de novo.
 *
 * Venda paga, conciliada com o banco ou com boleto ativo não é cancelada por aqui: a escolha fica bloqueada, com o motivo,
 * e a pessoa cancela só a nota. Nada muda no pedido: a escolha fica gravada na nota e só é aplicada depois de a prefeitura
 * confirmar, uma vez. Se algo mudou nesse meio tempo (o cliente pagou), a venda fica inteira e o motivo aparece na nota.
 */
import { MSG_PAGO_PELO_BOLETO } from "@/lib/financeiro/perda-estorno";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatarMoeda } from "@/lib/utils";
import { cancelarOrcamento } from "@/lib/acoes-massa/regras";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { acertarVendaDaFatura } from "@/lib/estoque/venda-server";
import { rotuloMedicao } from "@/lib/faturamento/fatura";
import { desfazerContasDaMedicao } from "@/lib/financeiro-server";
import { emDuvida } from "@/lib/financeiro/boleto-pedido";
import { contasConciliadas, exigirSemConciliacao } from "@/lib/financeiro/conciliacao-guarda";
import { motivoNaoCancelar } from "@/lib/financeiro/conta-receber-gestao";
import { registrarEventoCR } from "@/lib/financeiro/conta-receber-server";
import { msgMesFechado } from "@/lib/financeiro/mes-fechado";
import { comMesAberto, mesFechadoDasContas } from "@/lib/financeiro/mes-fechado-server";
import { cancelarParcelas, cobrancasQueTravamMedicao, ErroConta, travarMedicaoComCobrancas } from "@/lib/financeiro/parcelas-server";
import { ehRenegociacao } from "@/lib/financeiro/renegociacao-server";
import { impactoOrcamento } from "@/lib/inativacao-server";
import { EFEITO_VENDA, EVENTO_VENDA, PREFIXO_ORCAMENTO, type VendaParaCancelar } from "@/lib/nfse/cancelamento";
import { registrarEvento } from "@/lib/orcamentos/ciclo-server";

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;

/** O que o perfil de quem pede pode cancelar, a mesma permissão da tela de cada parte */
export interface PodeCancelarVenda { fatura: boolean; conta: boolean; orcamento: (id: string) => Promise<boolean> }

interface NotaDaVenda { id: string; contaReceberId: string | null; medicaoId: string | null }

const VALEM = ["ENVIANDO", "PROCESSANDO", "CONCLUIDO"];
const NAO_CANCELA: Prisma.EnumStatusContaReceberFilter = { notIn: ["RECEBIDO", "CANCELADO", "PARCELADO", "PERDA", "RENEGOCIADO"] };

async function carregar(db: Db, empresaId: string, nota: NotaDaVenda) {
  const daNota = nota.contaReceberId
    ? await db.contaReceber.findFirst({ where: { id: nota.contaReceberId, empresaId, excluidaEm: null }, select: { id: true, medicaoId: true } }) : null;
  const medicaoId = nota.medicaoId ?? daNota?.medicaoId ?? null;
  const fatura = medicaoId ? await db.medicao.findFirst({
    where: { id: medicaoId, empresaId, status: { not: "CANCELADA" } },
    select: {
      id: true, numero: true, avulsa: true, status: true, contrato: { select: { numero: true } },
      itens: {
        select: {
          orcamento: { select: { id: true, codigo: true, status: true } },
          ordemServico: { select: { id: true, numero: true, chamadoNumero: true, orcamentoOrigem: { select: { id: true, codigo: true, status: true } } } },
        },
      },
    },
  }) : null;
  const ligadas: Prisma.ContaReceberWhereInput[] = [...(daNota ? [{ id: daNota.id }] : []), ...(fatura ? [{ medicaoId: fatura.id }] : [])];
  const contas = ligadas.length ? await db.contaReceber.findMany({
    where: { empresaId, excluidaEm: null, status: { not: "CANCELADO" }, OR: [...ligadas, { lancamento: { is: { OR: ligadas } } }] },
    select: {
      id: true, numero: true, status: true, valor: true, valorRecebido: true, boletoStatus: true, boletoPedidoSituacao: true, excluidaEm: true,
      lancamentoId: true, medicaoId: true, orcamentoId: true, contratoId: true,
    },
    orderBy: { numero: "asc" },
  }) : [];
  const orcamentos = new Map<string, { id: string; codigo: string }>();
  for (const i of fatura?.itens ?? []) for (const o of [i.orcamento, i.ordemServico?.orcamentoOrigem]) if (o && o.status !== "CANCELADO") orcamentos.set(o.id, o);
  return { fatura, contas, orcamentos: [...orcamentos.values()] };
}
type Venda = Awaited<ReturnType<typeof carregar>>;

/** "fatura 21", no meio da frase */
const aFatura = (f: NonNullable<Venda["fatura"]>) => rotuloMedicao(f).replace(/^\S/, (l) => l.toLowerCase());

/** Por que a venda não pode ser cancelada agora (null = pode). O dinheiro primeiro */
async function bloqueioDaVenda(db: Db, empresaId: string, nota: NotaDaVenda, v: Venda): Promise<string | null> {
  if (!v.fatura && !v.contas.length) return "A venda desta nota já está cancelada.";
  const conciliadas = await contasConciliadas(db, empresaId, "receber", v.contas.map((c) => c.id));
  for (const c of v.contas) {
    if (c.boletoStatus === "PAGO") return `Conta ${c.numero}: ${MSG_PAGO_PELO_BOLETO.replace(/^P/, "p")}`;
    if (conciliadas.has(c.id)) return `A conta ${c.numero} está paga e conciliada com o extrato. Desfaça a conciliação e estorne antes.`;
    if (c.status === "RECEBIDO" || Number(c.valorRecebido) > 0) return `A conta ${c.numero} já tem recebimento. Estorne no Contas a Receber antes.`;
    if (c.status === "PARCELADO") continue; // o dinheiro está nas parcelas, que também estão aqui
    // Mais rígido que o Cancelar da conta: o boleto vencido também segura, porque o banco ainda pode recebê-lo
    if (c.boletoStatus && c.boletoStatus !== "CANCELADO") return `A conta ${c.numero} tem boleto ativo. Cancele o boleto antes.`;
    if (emDuvida(c.boletoPedidoSituacao)) return `O banco ainda não confirmou o boleto da conta ${c.numero}. Procure no banco antes.`;
    const m = motivoNaoCancelar({ ...c, renegociacao: await ehRenegociacao(db, c) });
    if (m) return `Conta ${c.numero}: ${m}`;
  }
  if (v.fatura?.status === "PAGO") return `A ${aFatura(v.fatura)} está paga. Estorne o recebimento antes.`;
  const contas = v.contas.map((c) => c.id);
  const [outra, nfe] = await Promise.all([
    db.notaFiscal.findFirst({
      where: { empresaId, id: { not: nota.id }, status: { in: VALEM }, OR: [{ contaReceberId: { in: contas } }, ...(v.fatura ? [{ medicaoId: v.fatura.id }] : [])] },
      select: { numero: true },
    }),
    db.notaFiscalProduto.findFirst({ where: { empresaId, status: { in: VALEM }, contaReceberId: { in: contas } }, select: { numero: true } }),
  ]);
  if (outra) return `A venda tem outra NFS-e (${outra.numero ?? "em emissão"}). Cancele essa nota antes.`;
  if (nfe) return `A venda tem a NF-e ${nfe.numero ?? "em emissão"}. Cancele a NF-e antes.`;
  return null;
}

/** A venda com conta de um mês fechado: a gravação recusaria (comMesAberto); a pergunta já diz antes */
async function bloqueioDoMes(empresaId: string, v: Venda): Promise<string | null> {
  const meses = [...new Set((await mesFechadoDasContas(empresaId, "receber", v.contas.map((c) => c.id))).values())].sort();
  return meses.length ? msgMesFechado(meses) : null;
}

const semPermissao = (v: Venda, pode: PodeCancelarVenda): string | null =>
  v.fatura ? (pode.fatura ? null : "Seu perfil não cancela faturas.") : v.contas.length && !pode.conta ? "Seu perfil não cancela contas a receber." : null;

/** O orçamento só sai com a venda quando ela era tudo o que ele tinha: sem OS, contrato, outra fatura ou outra cobrança */
async function orcamentoSaiJunto(empresaId: string, v: Venda, id: string): Promise<boolean> {
  if ((await impactoOrcamento(id, empresaId, { semFinanceiro: true }))?.bloqueio) return false;
  const daVenda = v.contas.map((c) => c.id);
  const [outraFatura, outraConta, nfe] = await Promise.all([
    prisma.medicao.count({ where: { empresaId, id: { not: v.fatura?.id ?? "" }, status: { not: "CANCELADA" }, itens: { some: { OR: [{ orcamentoId: id }, { ordemServico: { is: { orcamentoOrigemId: id } } }] } } } }),
    prisma.contaReceber.count({ where: { empresaId, orcamentoId: id, id: { notIn: daVenda }, excluidaEm: null, status: { notIn: ["CANCELADO", "PREVISTO"] } } }),
    prisma.notaFiscalProduto.count({ where: { empresaId, orcamentoId: id, status: { in: VALEM } } }),
  ]);
  return !outraFatura && !outraConta && !nfe;
}

/** O que sairia junto com a nota, para a pergunta; null quando a nota não tem venda */
export async function vendaDaNfse(empresaId: string, nota: NotaDaVenda, pode: PodeCancelarVenda): Promise<(VendaParaCancelar & { orcamentos: string[] }) | null> {
  if (!nota.contaReceberId && !nota.medicaoId) return null;
  const v = await carregar(prisma, empresaId, nota);
  const bloqueio = semPermissao(v, pode) ?? (await bloqueioDaVenda(prisma, empresaId, nota, v)) ?? (await bloqueioDoMes(empresaId, v));
  const saem: Venda["orcamentos"] = [];
  const ficam: string[] = [];
  for (const o of v.orcamentos) {
    if (!bloqueio && (await pode.orcamento(o.id)) && (await orcamentoSaiJunto(empresaId, v, o.id))) saem.push(o);
    else ficam.push(`Orçamento ${o.codigo}`);
  }
  if (v.fatura?.contrato) ficam.push(`Contrato ${v.fatura.contrato.numero}`);
  const ordens = new Map((v.fatura?.itens ?? []).flatMap((i) => (i.ordemServico ? [[i.ordemServico.id, i.ordemServico.chamadoNumero ?? i.ordemServico.numero] as const] : [])));
  ficam.push(...[...ordens.values()].map((n) => `OS ${n}`));
  return {
    itens: [
      ...(v.fatura ? [rotuloMedicao(v.fatura)] : []),
      ...v.contas.filter((c) => c.status !== "PARCELADO").map((c) => `Conta a receber ${c.numero} · ${formatarMoeda(Number(c.valor))}`),
      ...saem.map((o) => `Orçamento ${o.codigo}`),
    ],
    ficam, bloqueio, orcamentos: saem.map((o) => o.id),
  };
}

const recusar = (m: string): never => { throw new ErroConta(409, m); };

/**
 * Aplica o que foi escolhido no pedido, depois de a prefeitura confirmar o cancelamento da nota. Uma vez só: a marca e as
 * mudanças vão na mesma transação. Chamada de novo (a rotina), não faz nada se já foi aplicada.
 */
export async function aplicarCancelamentoDaVenda(notaId: string, usuarioId: string | null): Promise<void> {
  const nota = await prisma.notaFiscal.findUnique({
    where: { id: notaId },
    select: {
      id: true, empresaId: true, status: true, numero: true, contaReceberId: true, medicaoId: true, cancelamentoPedidoPor: true,
      cancelamentoEfeitos: true, cancelamentoEfeitosEm: true,
    },
  });
  if (!nota || nota.status !== "CANCELADO" || nota.cancelamentoEfeitosEm || !nota.cancelamentoEfeitos.includes(EFEITO_VENDA)) return;
  const { empresaId } = nota;
  // Quem pediu o cancelamento; a consulta pode ser de outra pessoa ou da rotina
  const autor = nota.cancelamentoPedidoPor ?? usuarioId;
  const motivo = `NFS-e ${nota.numero ? `nº ${nota.numero} ` : ""}cancelada com a venda`;
  const pegar = (db: Db) => db.notaFiscal.updateMany({ where: { id: nota.id, status: "CANCELADO", cancelamentoEfeitosEm: null }, data: { cancelamentoEfeitosEm: new Date() } });
  const anotar = (db: Db, status: "CANCELADA" | "MANTIDA", mensagem: string) =>
    db.notaFiscalEvento.create({ data: { notaId: nota.id, usuarioId: autor, tipo: EVENTO_VENDA, status, mensagem: mensagem.slice(0, 1000) } });

  const pedidos = nota.cancelamentoEfeitos.filter((e) => e.startsWith(PREFIXO_ORCAMENTO)).map((e) => e.slice(PREFIXO_ORCAMENTO.length));
  let orcamentos: Venda["orcamentos"] = [];
  try {
    const aplicou = await prisma.$transaction(async (tx) => {
      if (!(await pegar(tx)).count) return false;
      // As contas e a fatura trancadas antes de conferir: a baixa ou o boleto que chega no mesmo instante espera
      const antes = await carregar(tx, empresaId, nota);
      if (antes.fatura) await travarMedicaoComCobrancas(tx, antes.fatura.id);
      for (const id of antes.contas.map((c) => c.id).sort()) await tx.$queryRaw`SELECT 1 FROM contas_receber WHERE id = ${id} FOR UPDATE`;
      const v = await carregar(tx, empresaId, nota);
      const bloqueio = await bloqueioDaVenda(tx, empresaId, nota, v);
      if (bloqueio) recusar(bloqueio);
      await exigirSemConciliacao(tx, { empresaId, alvo: { contasReceber: v.contas.map((c) => c.id) }, acao: "cancelar" });

      // Mês fechado não muda: a venda fica como está e o motivo aparece na nota
      await comMesAberto(tx, empresaId, { receber: { id: { in: v.contas.map((c) => c.id) } } }, async () => {
        const f = v.fatura;
        if (f) {
          if ((await cobrancasQueTravamMedicao(f.id, tx)).length) recusar(`A ${aFatura(f)} já tem recebimento ou boleto.`);
          await tx.medicao.update({ where: { id: f.id }, data: { status: "CANCELADA" } });
          await desfazerContasDaMedicao({ id: f.id, numero: f.numero, empresaId }, autor, tx);
          await acertarVendaDaFatura(tx, { empresaId, usuarioId: autor }, f.id);
          await registrarTrilha({ empresaId, usuarioId: autor, grupo: "FATURA", acao: `Cancelou a ${rotuloMedicao(f)}`, mudancas: [`Motivo: ${motivo}`] }, tx);
          return;
        }
        // Nota sem fatura: só a conta a receber (e as parcelas dela)
        for (const c of v.contas.filter((x) => !x.lancamentoId || !v.contas.some((y) => y.id === x.lancamentoId))) {
          if (c.status === "PARCELADO") await cancelarParcelas(tx, { lancamentoId: c.id, empresaId, motivo, usuarioId: autor });
          const r = await tx.contaReceber.updateMany({
            where: {
              id: c.id, empresaId, excluidaEm: null, valorRecebido: 0, status: c.status === "PARCELADO" ? "PARCELADO" as const : NAO_CANCELA,
              OR: [{ boletoStatus: null }, { boletoStatus: "CANCELADO" }],
            },
            data: { status: "CANCELADO", canceladaEm: new Date(), motivoCancelamento: motivo },
          });
          if (!r.count) recusar(`A conta ${c.numero} mudou enquanto a nota era cancelada.`);
          await registrarEventoCR({ empresaId, contaReceberId: c.id, tipo: "CANCELADA", detalhe: motivo, usuarioId: autor }, tx);
        }
      });
      orcamentos = v.orcamentos.filter((o) => pedidos.includes(o.id));
      // Com orçamento, vale só se o servidor cair antes do passo seguinte: o registro de baixo é o que fica
      if (orcamentos.length) await anotar(tx, "MANTIDA", `A fatura e as contas foram canceladas, mas o orçamento ${orcamentos.map((o) => o.codigo).join(", ")} não. Cancele o orçamento pela tela dele.`);
      else await anotar(tx, "CANCELADA", "Venda cancelada com a nota.");
      return true;
    }, { timeout: 30_000 });
    if (!aplicou) return;
  } catch (e) {
    if (!(e instanceof ErroConta)) {
      // Falha inesperada: nada foi gravado e a marca voltou. A rotina tenta de novo
      console.error("[nfse] cancelar a venda da nota", nota.id, e);
      return;
    }
    if ((await pegar(prisma)).count) await anotar(prisma, "MANTIDA", `A nota foi cancelada, mas a venda não. ${e.message}`);
    return;
  }
  if (!orcamentos.length) return;

  // A fatura já saiu e a conta voltou a ser a previsão; o orçamento segue a regra dele, que cancela a previsão junto
  const recusas: string[] = [];
  for (const o of orcamentos) {
    const r = await cancelarOrcamento(o.id, { empresaId, usuarioId: autor ?? "", usuarioNome: "" }).catch((e) => {
      console.error("[nfse] cancelar o orçamento da nota", nota.id, e);
      return { ok: false as const, motivo: "Cancele o orçamento pela tela dele." };
    });
    if (r.ok) await registrarEvento({ empresaId, orcamentoId: o.id, tipo: "STATUS", usuarioId: autor, detalhe: `Cancelado: ${motivo}` });
    else recusas.push(`O orçamento ${o.codigo} não foi cancelado. ${r.motivo}`);
  }
  await anotar(prisma, recusas.length ? "MANTIDA" : "CANCELADA", recusas.length ? `A fatura e as contas foram canceladas. ${recusas.join(" ")}` : "Venda cancelada com a nota.");
}

import type { Prisma } from "@prisma/client";
import { formatarMoeda } from "@/lib/utils";
import { faturaTemBoletoVivo } from "@/lib/financeiro/fatura-boleto-server";
import { situacaoDaFaturaAprovada } from "@/lib/pedido-cliente/server";

/**
 * O caminho de volta do recebimento (o avesso de `quitarOrigem`, em parcelas-server): a conta, a fatura e a medição da
 * obra voltam a como estavam antes da baixa. 36ª volta da caçada.
 */
type Tx = Prisma.TransactionClient;
type Origem = {
  id: string; lancamentoId: string | null; medicaoId: string | null; projetoMedicaoId: string | null;
  contratoId: string | null; refAno: number | null; refMes: number | null; orcamentoId: string | null; projetoParcelaId: string | null;
};
const CAMPOS = {
  id: true, lancamentoId: true, medicaoId: true, projetoMedicaoId: true,
  contratoId: true, refAno: true, refMes: true, orcamentoId: true, projetoParcelaId: true,
} as const;
const MAX_CADEIA = 10;

/** A parcela não guarda de onde veio: quem sabe é o lançamento dela */
async function origemDaConta(tx: Tx, c: Origem): Promise<Origem> {
  if (!c.lancamentoId) return c;
  return (await tx.contaReceber.findUnique({ where: { id: c.lancamentoId }, select: CAMPOS })) ?? c;
}

/**
 * A situação da conta que volta a ficar em aberto. A cobrança que ainda não tem nota (fatura sem nota, mensalidade do
 * contrato, orçamento aprovado, parcela da obra) era "Previsto" antes da baixa e volta a ser. Como "A receber", a
 * mensalidade recebida e estornada contava como mês já cobrado, e o Faturar o mês pulava o contrato.
 */
export async function situacaoDaContaReaberta(tx: Tx, conta: Origem & { boletoId: string | null }): Promise<"PREVISTO" | "A_RECEBER"> {
  const o = await origemDaConta(tx, conta);
  if (o.medicaoId) {
    const m = await tx.medicao.findUnique({ where: { id: o.medicaoId }, select: { status: true } });
    if (!m || !["AGUARDANDO_PC", "PC_RECEBIDO", "APROVADA"].includes(m.status)) return "A_RECEBER";
    // O boleto da fatura da OS saiu antes da nota: a conta já estava liberada
    return conta.boletoId ? "A_RECEBER" : "PREVISTO";
  }
  return (o.contratoId && o.refAno && o.refMes) || o.orcamentoId || o.projetoParcelaId ? "PREVISTO" : "A_RECEBER";
}

/** O passo da fatura antes de paga: boleto, nota ou, sem nota, à espera do pedido do cliente ou liberada para a nota */
async function passoAntesDePaga(tx: Tx, id: string, m: { nfNumero: string | null; boletoUrl: string | null; avulsa: boolean; pcNumero: string | null }) {
  // Boleto antes da nota (fatura da OS): o passo continua sendo a nota
  if (m.avulsa && !m.nfNumero && !m.boletoUrl) return "PC_RECEBIDO" as const;
  if (await faturaTemBoletoVivo(tx, { id, boletoUrl: m.boletoUrl })) return "BOLETO_GERADO" as const;
  if (m.nfNumero) return "NF_EMITIDA" as const;
  if (m.avulsa || m.pcNumero) return "PC_RECEBIDO" as const;
  return (await situacaoDaFaturaAprovada(id, tx)).status;
}

type Estorno = { usuarioId?: string | null; motivo: string; valor: number; numero: string };

/**
 * A fatura e a medição da obra que estavam pagas por esta conta deixam de estar. Vale também para a conta de uma
 * renegociação: as cobranças renegociadas nela deixam de estar quitadas. true = alguma voltou.
 */
export async function reabrirOrigem(tx: Tx, conta: Origem, p: Estorno, prof = 0): Promise<boolean> {
  const o = await origemDaConta(tx, conta);
  let voltou = false;
  if (o.medicaoId) {
    const m = await tx.medicao.findUnique({ where: { id: o.medicaoId }, select: { status: true, nfNumero: true, boletoUrl: true, avulsa: true, pcNumero: true } });
    if (m?.status === "PAGO") {
      await tx.medicao.update({ where: { id: o.medicaoId }, data: { status: await passoAntesDePaga(tx, o.medicaoId, m), dataPagamento: null } });
      voltou = true;
    }
  }
  if (o.projetoMedicaoId && (await reabrirMedicaoDaObra(tx, o.projetoMedicaoId, p))) voltou = true;
  if (prof >= MAX_CADEIA) return voltou;
  const renegociadas = await tx.contaReceber.findMany({ where: { renegociadaEmId: o.id, status: "RENEGOCIADO" }, select: CAMPOS });
  for (const r of renegociadas) if (await reabrirOrigem(tx, r, p, prof + 1)) voltou = true;
  return voltou;
}

/** O-4 (PR C): a medição da obra recebida por esta cobrança volta a FATURADA, com a trilha */
async function reabrirMedicaoDaObra(tx: Tx, id: string, p: Estorno) {
  const n = await tx.projetoMedicao.updateMany({ where: { id, situacao: "RECEBIDA" }, data: { situacao: "FATURADA" } });
  if (!n.count) return false;
  const m = await tx.projetoMedicao.findUniqueOrThrow({ where: { id }, select: { empresaId: true, projetoId: true, numero: true } });
  const usuarioNome = p.usuarioId ? (await tx.usuario.findUnique({ where: { id: p.usuarioId }, select: { nome: true } }))?.nome ?? "Financeiro" : "Financeiro";
  const detalhes = `Estorno de ${formatarMoeda(p.valor)} na conta ${p.numero}: volta a faturada. Motivo: ${p.motivo}`;
  const comum = { empresaId: m.empresaId, usuarioId: p.usuarioId ?? null, usuarioNome };
  await tx.projetoMedicaoEvento.create({ data: { ...comum, medicaoId: id, acao: "Estorno", detalhes } });
  await tx.projetoHistorico.create({ data: { ...comum, projetoId: m.projetoId, acao: "MEDICAO", detalhes: `Medição ${m.numero}: ${detalhes}` } });
  return true;
}

/**
 * A cobrança do orçamento trocada pelo plano da obra que nasce dele (a regra da tela está em troca-da-cobranca.ts).
 * A troca corre na transação que cria a obra: a fatura é conferida de novo com as contas trancadas, cancelada pelo mesmo
 * caminho do botão Cancelar, e as parcelas viram as linhas do plano (Entrada e parcelas). Se algo recusa, nada muda.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { pode, type Permissoes } from "@/lib/permissoes";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { chaveDiaCivil, chaveHojeBR } from "@/lib/fuso";
import { formatarMoeda } from "@/lib/utils";
import { cancelarFatura } from "@/lib/faturamento/cancelar-fatura-server";
import { numeroFatura, rotuloMedicao } from "@/lib/faturamento/fatura";
import { medicoesDaOrigem, travarOrigens } from "@/lib/faturamento-os";
import { emDuvida } from "@/lib/financeiro/boleto-pedido";
import { temDocumentoFiscal } from "@/lib/financeiro/conta-receber-gestao";
import { cancelarConta } from "@/lib/projetos/conta-prevista-server";
import { gravarPlano } from "@/lib/projetos/recebimento-server";
import { planoSchema } from "@/lib/projetos/recebimento";
import { ErroProjeto, type QuemFez } from "@/lib/projetos/servidor";
import type { CobrancaDoOrcamento } from "@/lib/projetos/troca-da-cobranca";

type Db = Prisma.TransactionClient | typeof prisma;
const r2 = (n: number) => Math.round(n * 100) / 100;

const SELECT_COBRANCA = {
  status: true, valor: true, valorBruto: true, valorRecebido: true, dataVencimento: true, boletoStatus: true, boletoPedidoSituacao: true,
  notasFiscais: { select: { status: true } }, notasProduto: { select: { status: true } }, _count: { select: { renegociadas: true } },
} satisfies Prisma.ContaReceberSelect;
const NOTA_DESFEITA = new Set(["REJEITADO", "CANCELADO", "DENEGADO"]);

export const MSG_SEM_PERMISSAO_TROCA = "Trocar a cobrança pede Financeiro › Faturamento de contratos e Obras › Medições.";
/** A troca cancela uma fatura e grava o plano da obra: pede as duas permissões, as mesmas de fazer isso à mão */
export const podeTrocarCobranca = (u: { permissoes?: unknown; role?: string | null }) =>
  pode(u.permissoes as Permissoes, "financeiro", "medicoes", u.role ?? undefined) && pode(u.permissoes as Permissoes, "projetos", "medicoes", u.role ?? undefined);

/** As cobranças da fatura que valem: a conta ou, parcelada, as parcelas dela */
const contasDaFatura = (db: Db, empresaId: string, medicaoId: string) => db.contaReceber.findMany({
  where: { empresaId, excluidaEm: null, status: { notIn: ["CANCELADO", "PARCELADO"] }, OR: [{ medicaoId }, { lancamento: { medicaoId } }] },
  orderBy: [{ dataVencimento: "asc" }, { numero: "asc" }], select: SELECT_COBRANCA,
});

/** Por que a fatura não está mais intacta; null = sem boleto, sem nota e sem recebimento */
async function motivoDaFatura(db: Db, empresaId: string, medicaoId: string, contas: Awaited<ReturnType<typeof contasDaFatura>>): Promise<string | null> {
  const m = await db.medicao.findUniqueOrThrow({ where: { id: medicaoId, empresaId }, select: { status: true, nfNumero: true, notasFiscais: { select: { status: true } }, _count: { select: { nfs: true } } } });
  if (m.status === "PAGO" || contas.some((c) => c.status === "RECEBIDO" || Number(c.valorRecebido ?? 0) > 0)) return "A fatura já tem recebimento.";
  if (contas.some((c) => c.boletoStatus === "EMITIDO" || c.boletoStatus === "PAGO" || emDuvida(c.boletoPedidoSituacao) || c.boletoPedidoSituacao === "ENVIANDO")) return "A fatura já tem boleto.";
  if (m.nfNumero || m._count.nfs || temDocumentoFiscal(m.notasFiscais) || contas.some((c) => temDocumentoFiscal(c.notasFiscais) || c.notasProduto.some((n) => !NOTA_DESFEITA.has(n.status)))) return "A fatura já tem nota fiscal.";
  if (contas.some((c) => c.status === "PERDA" || c.status === "RENEGOCIADO" || c._count.renegociadas)) return "A cobrança foi renegociada ou lançada como perda.";
  if (!contas.length || contas.some((c) => !c.dataVencimento)) return "A fatura não tem conta a receber com vencimento.";
  return null;
}

/** A cobrança viva do orçamento, para a janela Gerar obra; null = ainda não foi cobrado */
export async function cobrancaDoOrcamento(empresaId: string, orcamentoId: string, db: Db = prisma): Promise<CobrancaDoOrcamento | null> {
  if (!(await db.orcamento.count({ where: { id: orcamentoId, empresaId } }))) return null;
  const faturas = await medicoesDaOrigem(db, { orcamentoId });
  if (!faturas.length) return null;
  const numeros = faturas.length === 1 ? rotuloMedicao(faturas[0]) : `Faturas ${faturas.map((f) => numeroFatura(f.numero)).join(", ")}`;
  const valor = r2(faturas.reduce((s, f) => s + Number(f.valorLiquido), 0));
  const unica = faturas.length === 1 && faturas[0].avulsa && !faturas[0].faturaParcial ? faturas[0] : null;
  if (!unica) return { medicaoId: null, numeros, valor, parcelas: 1, motivo: "O orçamento foi faturado em partes ou junto com outra cobrança." };
  const contas = await contasDaFatura(db, empresaId, unica.id);
  const motivo = await motivoDaFatura(db, empresaId, unica.id, contas);
  return { medicaoId: motivo ? null : unica.id, numeros, valor, parcelas: contas.length, motivo };
}

/** Troca a fatura pelo plano da obra que acabou de nascer, na mesma transação */
export async function trocarCobrancaPeloPlano(tx: Prisma.TransactionClient, p: { empresaId: string; orcamentoId: string; medicaoId: string; obra: { id: string; numero: string } }, quem: QuemFez) {
  await travarOrigens(tx, { orcamentoIds: [p.orcamentoId] });
  const medicao = await tx.medicao.findFirst({ where: { id: p.medicaoId, empresaId: p.empresaId }, select: { id: true, numero: true, avulsa: true, valorLiquido: true, cliente: { select: { nome: true } } } });
  if (!medicao) throw new ErroProjeto(null, "Fatura não encontrada. Atualize a página.", 404);
  // As contas trancadas antes de conferir: a baixa ou o boleto do mesmo instante espera
  await tx.$queryRaw`SELECT id FROM contas_receber WHERE medicao_id = ${medicao.id} OR lancamento_id IN (SELECT id FROM contas_receber WHERE medicao_id = ${medicao.id}) ORDER BY id FOR UPDATE`;
  const atual = await cobrancaDoOrcamento(p.empresaId, p.orcamentoId, tx);
  if (atual?.medicaoId !== medicao.id) throw new ErroProjeto(null, `${atual?.motivo ?? "A cobrança do orçamento mudou."} A troca não foi feita. Atualize a página.`, 409);
  const contas = await contasDaFatura(tx, p.empresaId, medicao.id);
  // O plano é pelo valor cobrado do cliente: a retenção é de cada nota, quando ela sair
  const linhas = contas.map((c) => ({ tipo: "PARCELA" as const, vencimento: chaveDiaCivil(c.dataVencimento!) ?? chaveHojeBR(), valor: 0, bruto: Number(c.valor) }));
  const soma = r2(linhas.reduce((s, l) => s + l.bruto, 0)), total = Number(medicao.valorLiquido);
  let resta = total;
  linhas.forEach((l, i) => { l.valor = i === linhas.length - 1 ? r2(resta) : r2((l.bruto / soma) * total); resta = r2(resta - l.valor); });

  const r = await cancelarFatura(tx, { empresaId: p.empresaId, usuarioId: quem.usuarioId, medicao });
  if (r.recusa) throw new ErroProjeto(null, r.recusa.erro, 409);
  // A previsão do orçamento que volta com o cancelamento sai também: quem cobra agora é a obra
  const previsoes = await tx.contaReceber.findMany({ where: { empresaId: p.empresaId, orcamentoId: p.orcamentoId, medicaoId: null, projetoId: null, status: "PREVISTO", excluidaEm: null }, select: { id: true } });
  for (const c of previsoes) await cancelarConta(tx, p.empresaId, c.id, `Cobrada pela obra ${p.obra.numero}`, quem.usuarioId);

  const plano = planoSchema.parse({ plano: "ENTRADA_PARCELAS", linhas: linhas.map((l) => ({ tipo: l.tipo, vencimento: l.vencimento, valor: l.valor })) });
  await gravarPlano(tx, p.empresaId, p.obra.id, plano, quem);
  await registrarTrilha({
    empresaId: p.empresaId, usuarioId: quem.usuarioId, grupo: "FATURA", acao: `Cancelou a ${rotuloMedicao(medicao)}`,
    mudancas: [`Cliente: ${medicao.cliente.nome}`, `Valor: ${formatarMoeda(total)}`, `Cobrança trocada pelo plano da obra ${p.obra.numero}`],
  }, tx);
}

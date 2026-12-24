/**
 * "Emitir boleto" na própria fatura (medição): emite no banco o boleto de cada cobrança da fatura que pode
 * receber boleto (A receber ou atrasada, sem boleto), pelo mesmo núcleo da conta a receber e da rotina dos
 * contratos (emitirBoletoDaConta: conta trancada, multa e juros da empresa, e-mail ao cliente). Antes a fatura
 * só tinha "Registrar boleto gerado", que guardava um link digitado à mão e não chamava o banco.
 */
import { prisma } from "@/lib/prisma";
import { BoletoEmEspera, emitirBoletoDaConta, ErroBoleto, motivoSemBoleto, type OpcoesBoleto } from "@/lib/financeiro/boleto-server";
import { cobrancasDaMedicao } from "@/lib/financeiro/parcelas-server";
import { emailDesligado, medicaoComNf } from "@/lib/faturamento/rotina-contratos";

export interface BoletosDaFatura {
  /** Números das cobranças que ganharam boleto agora */
  emitidas: string[];
  /** Números das que já tinham boleto (nada a emitir) */
  jaTinham: string[];
  /** "CR-12: motivo" das que tiveram boleto e o e-mail ao cliente não saiu */
  emailNaoSaiu: string[];
  /** "CR-12: motivo" das que o banco ainda não confirmou (só com a chave do pedido confirmado) */
  emEspera?: string[];
}

export async function emitirBoletosDaMedicao(
  empresaId: string, medicaoId: string, o: Pick<OpcoesBoleto, "usuarioId" | "podeMudarEncargos">,
): Promise<BoletosDaFatura> {
  const m = await prisma.medicao.findFirst({ where: { id: medicaoId, empresaId }, select: { id: true, status: true } });
  if (!m) throw new ErroBoleto("Fatura não encontrada. Atualize a página.", 404);
  // A cobrança só libera com a nota (a mesma regra da rotina dos contratos)
  if (!medicaoComNf(m.status)) throw new ErroBoleto("Emita ou registre a nota fiscal antes do boleto: a cobrança só libera com a nota.");

  const cobrancas = await prisma.contaReceber.findMany({
    where: { ...cobrancasDaMedicao(m.id), empresaId, excluidaEm: null, status: { in: ["A_RECEBER", "ATRASADO"] } },
    select: { id: true, numero: true, status: true, boletoId: true, boletoStatus: true },
    orderBy: [{ parcelaNumero: "asc" }, { criadoEm: "asc" }],
  });
  if (!cobrancas.length) throw new ErroBoleto("Esta fatura não tem cobrança em aberto para emitir boleto.");

  const r: BoletosDaFatura = { emitidas: [], jaTinham: [], emailNaoSaiu: [] };
  for (const c of cobrancas) {
    if (motivoSemBoleto(c)) { r.jaTinham.push(c.numero); continue; }
    try {
      const e = await emitirBoletoDaConta(empresaId, c.id, { usuarioId: o.usuarioId, podeMudarEncargos: o.podeMudarEncargos, medicaoId: m.id });
      r.emitidas.push(c.numero);
      if (!e.email.ok && !emailDesligado(e.email.erro)) r.emailNaoSaiu.push(`${c.numero}: ${e.email.erro ?? "motivo desconhecido"}`);
    } catch (e) {
      if (!(e instanceof ErroBoleto)) throw e;
      if (e instanceof BoletoEmEspera) { (r.emEspera ??= []).push(`${c.numero}: ${e.message}`); continue; }
      if (e.message.startsWith("Já existe um boleto")) { r.jaTinham.push(c.numero); continue; } // a tela ou a rotina emitiu no meio
      // Parou no meio (parcelas): diz o que já saiu, para ninguém emitir de novo à mão
      throw r.emitidas.length ? new ErroBoleto(`${e.message} Já emitidos: ${r.emitidas.join(", ")}.`, e.status) : e;
    }
  }
  // A fatura passa a "Boleto gerado" (o mesmo passo do registro à mão)
  if (m.status === "NF_EMITIDA" && (r.emitidas.length || !r.emEspera)) await prisma.medicao.updateMany({ where: { id: m.id, status: "NF_EMITIDA" }, data: { status: "BOLETO_GERADO" } });
  return r;
}

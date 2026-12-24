/**
 * "Emitir boletos" das ações em lote (Contas a Receber): emite no banco o boleto de cada conta marcada que pode ter,
 * pelo MESMO núcleo da linha, da fatura e da rotina dos contratos (emitirBoletoDaConta: conta trancada, órfão
 * cancelado, multa e juros da empresa, evento e e-mail ao cliente). Uma conta por vez, cada uma na sua transação: a
 * que o banco recusa fica de fora com o motivo e não desfaz as outras (o boleto que saiu no banco já existe).
 * Só contas da empresa de quem pede; a de outra empresa responde como inexistente.
 */
import { prisma } from "@/lib/prisma";
import { emitirBoletoDaConta, ErroBoleto } from "@/lib/financeiro/boleto-server";
import { motivoNaoEmitirBoleto } from "@/lib/financeiro/acoes-lote";
import { emailDesligado } from "@/lib/faturamento/rotina-contratos";
import { formatarData } from "@/lib/utils";
import { bloqueioDeTodosOsBancos } from "@/lib/bancos";

export interface ResultadoBoletosLote {
  feitas: { id: string; numero: string; detalhe: string }[];
  ignoradas: { id: string; numero: string; motivo: string }[];
  /** Sempre 0: a janela não soma emissão (o campo é o do resultado comum do lote) */
  total: number;
}

export async function emitirBoletosDoLote(empresaId: string, ids: string[], usuarioId: string): Promise<ResultadoBoletosLote> {
  // Nenhum banco emite (desligado ou certificado vencido): a janela mostra a causa e nada é chamado. Com um dos dois
  // parado, só as contas dele ficam de fora, cada uma com o motivo
  const bloqueio = await bloqueioDeTodosOsBancos(empresaId);
  if (bloqueio) throw new ErroBoleto(bloqueio);
  const unicos = [...new Set(ids)];
  const contas = await prisma.contaReceber.findMany({
    where: { id: { in: unicos }, empresaId },
    select: { id: true, numero: true, status: true, boletoId: true, boletoStatus: true, excluidaEm: true },
  });
  const porId = new Map(contas.map((c) => [c.id, c]));
  const r: ResultadoBoletosLote = { feitas: [], ignoradas: [], total: 0 };
  for (const id of unicos) {
    const c = porId.get(id);
    if (!c) { r.ignoradas.push({ id, numero: "—", motivo: "Conta não encontrada. Atualize a página." }); continue; }
    const motivo = motivoNaoEmitirBoleto(c);
    if (motivo) { r.ignoradas.push({ id, numero: c.numero, motivo }); continue; }
    try {
      const e = await emitirBoletoDaConta(empresaId, c.id, { usuarioId });
      const venc = e.conta.boletoVencimento ? formatarData(e.conta.boletoVencimento) : null;
      const email = e.email.ok ? "e-mail enviado" : emailDesligado(e.email.erro) ? null : `e-mail não saiu: ${e.email.erro ?? "motivo desconhecido"}`;
      r.feitas.push({ id, numero: c.numero, detalhe: [venc && `vence ${venc}`, email].filter(Boolean).join(" · ") || "boleto emitido" });
    } catch (e) {
      if (!(e instanceof ErroBoleto)) {
        // Erro inesperado: a conta fica de fora com uma frase limpa (o detalhe técnico fica no log, sem credencial)
        console.error("[lote-boletos] falha ao emitir", c.id, e instanceof Error ? e.message : e);
        r.ignoradas.push({ id, numero: c.numero, motivo: "Boleto não emitido: tente de novo pela conta." });
        continue;
      }
      r.ignoradas.push({ id, numero: c.numero, motivo: e.message });
    }
  }
  return r;
}

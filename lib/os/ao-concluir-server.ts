import { gerarRelatoriosDaOs } from "@/lib/relatorio-server";
import { garantirAceite, relatorioAutomaticoAoCliente } from "@/lib/os/aceite-server";
import { pendenciaAoConcluir } from "@/lib/orcamentos/pendencia-server";
import { relatoriosDaOsConcluida } from "@/lib/relatorio-envio/server";

/**
 * A OS acabou de concluir (pelo automático das atividades ou pelo escritório): um jeito só para o que vem junto.
 *  1. os relatórios da OS (idempotente);
 *  2. o aceite do cliente, pendente (idempotente; não trava o faturamento);
 *  3. o relatório ao cliente por e-mail, se a empresa ligou "OS concluída" (lib/os/aceite-server);
 *  4. leva 05/12 (R2): o relatório de cada atividade aos contatos marcados, se a empresa escolheu "Envio do relatório"
 *     automático (lib/relatorio-envio; com "conferir antes", o padrão, nada sai);
 *  5. R5: o "Orçamento a fazer", se o tipo pede ou o técnico pediu (lib/orcamentos/pendencia-server).
 * Nada aqui trava a conclusão: cada passo que falha só fica no log.
 */
export async function aoConcluirOs(osId: string, empresaId: string, usuarioId: string | null): Promise<void> {
  try { await gerarRelatoriosDaOs(osId, empresaId); }
  catch (e) { console.error("Falha ao gerar relatórios automáticos da OS", e); }
  try { await garantirAceite(osId, empresaId); }
  catch (e) { console.error("Falha ao abrir o aceite do cliente da OS", e); }
  try { await relatorioAutomaticoAoCliente(osId, empresaId, usuarioId); }
  catch (e) { console.error("Falha no relatório automático ao cliente", e); }
  try { await relatoriosDaOsConcluida(osId, empresaId, usuarioId); }
  catch (e) { console.error("Falha no envio automático do relatório da atividade", e); }
  // R5: o "Orçamento a fazer" (o tipo pede ou o técnico pediu; lib/orcamentos/pendencia-server)
  try { await pendenciaAoConcluir(osId, empresaId); }
  catch (e) { console.error("Falha ao abrir o orçamento a fazer da OS", e); }
}

import { gerarRelatoriosDaOs } from "@/lib/relatorio-server";
import { garantirAceite, relatorioAutomaticoAoCliente } from "@/lib/os/aceite-server";

/**
 * A OS acabou de concluir (pelo automático das atividades ou pelo escritório): um jeito só para o que vem junto.
 *  1. os relatórios da OS (idempotente);
 *  2. o aceite do cliente, pendente (idempotente; não trava o faturamento);
 *  3. o relatório ao cliente por e-mail, se a empresa ligou "OS concluída" (lib/os/aceite-server).
 * Nada aqui trava a conclusão: cada passo que falha só fica no log.
 */
export async function aoConcluirOs(osId: string, empresaId: string, usuarioId: string | null): Promise<void> {
  try { await gerarRelatoriosDaOs(osId, empresaId); }
  catch (e) { console.error("Falha ao gerar relatórios automáticos da OS", e); }
  try { await garantirAceite(osId, empresaId); }
  catch (e) { console.error("Falha ao abrir o aceite do cliente da OS", e); }
  try { await relatorioAutomaticoAoCliente(osId, empresaId, usuarioId); }
  catch (e) { console.error("Falha no relatório automático ao cliente", e); }
}

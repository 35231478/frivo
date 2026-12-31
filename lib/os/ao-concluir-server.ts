import { gerarRelatoriosDaOs } from "@/lib/relatorio-server";
import { garantirAceite } from "@/lib/os/aceite-server";
import { pendenciaAoConcluir } from "@/lib/orcamentos/pendencia-server";
import { relatoriosAoConcluir } from "@/lib/relatorio-envio/espera-server";
import { notificarRelatorioParaAssinar } from "@/lib/push/eventos";
import { after } from "next/server";

/**
 * A OS acabou de concluir (pelo automático das atividades ou pelo escritório): um jeito só para o que vem junto.
 *  1. os relatórios da OS (idempotente);
 *  2. o aceite do cliente, pendente (idempotente; não trava o faturamento);
 *  3. leva 05/12 (R2): o relatório de cada atividade aos contatos marcados, se a empresa escolheu "Envio do relatório"
 *     automático (lib/relatorio-envio; com "conferir antes", o padrão, nada sai). CF-06: é a escolha única do envio
 *     ao concluir; a antiga "OS concluída" (outro e-mail, o cliente recebia dois) vale como "Automático" e não manda mais;
 *  4. R5: o "Orçamento a fazer", se o tipo pede ou o técnico pediu (lib/orcamentos/pendencia-server);
 *     O 3 fala com o provedor de e-mail e, como o 5, roda depois da resposta;
 *  5. G3: o resumo da OS refeito com os dados finais (o resumo do técnico incluído), se a OS mudou e ninguém escreveu
 *     à mão. Roda depois da resposta (o técnico não espera a IA); fora de um pedido (testes), roda aqui mesmo.
 * Nada aqui trava a conclusão: cada passo que falha só fica no log.
 */
export async function aoConcluirOs(osId: string, empresaId: string, usuarioId: string | null): Promise<void> {
  // Nenhum dos três depende do outro: gravam juntos
  await Promise.all([
    gerarRelatoriosDaOs(osId, empresaId).catch((e) => console.error("Falha ao gerar relatórios automáticos da OS", e)),
    garantirAceite(osId, empresaId).catch((e) => console.error("Falha ao abrir o aceite do cliente da OS", e)),
    // R5: o "Orçamento a fazer" (o tipo pede ou o técnico pediu; lib/orcamentos/pendencia-server)
    pendenciaAoConcluir(osId, empresaId).catch((e) => console.error("Falha ao abrir o orçamento a fazer da OS", e)),
  ]);
  // G3: o resumo da OS com os dados finais (sem a IA, nada muda e o relatório usa o resumo do técnico)
  const refazerResumo = () => import("@/lib/ia/resumo-os")
    .then(({ atualizarResumoDaOs }) => atualizarResumoDaOs(osId, empresaId, { usuarioId, origem: "conclusão da OS" }))
    .catch((e) => console.error("Falha ao refazer o resumo da OS na conclusão", e));
  // O e-mail ao cliente e o resumo pela IA não seguram quem concluiu: o relatório já está gravado
  const enviarRelatorios = () => relatoriosAoConcluir(osId, empresaId, usuarioId)
    .then(() => undefined, (e) => console.error("Falha no envio automático do relatório da atividade", e));
  // O modelo exige responsável técnico: o aviso para ele revisar e assinar
  const avisarRt = () => notificarRelatorioParaAssinar(empresaId, osId).catch((e) => console.error("Falha ao avisar o responsável técnico", e));
  const depois = async () => { await enviarRelatorios(); await avisarRt(); await refazerResumo(); };
  try { after(depois); } catch { await depois(); }
}

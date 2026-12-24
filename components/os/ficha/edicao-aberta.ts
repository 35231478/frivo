import { confirmar } from "@/components/ui/avisos";
import { TEXTO_SAIR_SEM_SALVAR } from "@/lib/ui/sair-sem-salvar";

/** A edição que está no lugar da Geral marca a área com este atributo enquanto há algo digitado e não salvo */
export const EDICAO_COM_ALTERACOES = "data-edicao-com-alteracoes";

/**
 * Sair da edição sem salvar (a seta "‹ Geral", o X e o Esc da OS): com alterações, pergunta antes. O aviso comum
 * (ProtegerSaida) não serve aqui: ele guarda uma entrada no histórico, e o X da OS volta pelo histórico.
 */
export function sairDaEdicao(ir: () => void) {
  if (!document.querySelector(`[${EDICAO_COM_ALTERACOES}]`)) return ir();
  void confirmar({ ...TEXTO_SAIR_SEM_SALVAR, perigo: true }).then((ok) => { if (ok) ir(); });
}

/** O arquivo da ART antes de sair do navegador: a foto vai reduzida e o que não cabe no envio é recusado na hora. */
import { MSG_ARQUIVO_ART_GRANDE, TAMANHO_MAX_ARQUIVO_ART } from "@/lib/arts/art";
import { arquivoLeve } from "@/lib/arquivo-leve";

export async function prepararArquivoArt(arquivo: File | null): Promise<{ arquivo: File | null; erro?: undefined } | { erro: string }> {
  if (!arquivo) return { arquivo: null };
  // 2400 px no lado maior: o texto miúdo da ART fotografada continua legível
  const pronto = await arquivoLeve(arquivo, 2400);
  return pronto.size > TAMANHO_MAX_ARQUIVO_ART ? { erro: MSG_ARQUIVO_ART_GRANDE } : { arquivo: pronto };
}

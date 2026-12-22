import { carregarEmitente } from "@/lib/nfse/emitente-server";
import { blocosFiscais } from "@/lib/nfse/status-notas-server";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import { LABEL_AMBIENTE } from "@/lib/nfse/regras";
import { situacaoDaEmissao } from "@/lib/nfse/situacao-emissao";

/** A situação da emissão para a central de notas: só leitura do que está guardado (nada vai ao emissor) */
export async function situacaoEmissaoDaEmpresa(empresaId: string) {
  const emitente = await carregarEmitente(empresaId);
  const s = situacaoDaEmissao(await blocosFiscais(empresaId, emitente), hrefSecaoConfig("dados-fiscais"));
  return { ...s, ambiente: emitente.emitente ? LABEL_AMBIENTE[emitente.emitente.ambiente] : null, hrefConfig: hrefSecaoConfig("dados-fiscais") };
}
export type SituacaoEmissaoTela = Awaited<ReturnType<typeof situacaoEmissaoDaEmpresa>>;

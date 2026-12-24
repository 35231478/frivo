/**
 * Frente F, item 4: o REAJUSTE EM LOTE (como no CA) na tela "Reajustes a aplicar". A pessoa marca os contratos e aplica
 * todos de uma vez; cada um passa pela mesma rota e pelas mesmas conferências do "Aplicar" da linha (o valor esperado
 * evita aplicar sobre um valor que mudou no meio do caminho). Regra pura: a tela e os testes.
 */
import { percentualVale } from "@/lib/contratos/reajuste";
import { formatarMoeda } from "@/lib/utils";

interface LinhaLote { contratoId: string; situacao: "PENDENTE" | "ADIADO" | "EM_BREVE"; valorAtual: number; valorNovo: number; aplicavel?: boolean }

/** Só o que pode ser aplicado entra no lote: o aniversário chegou (ou é no mês que vem), com o percentual e o aceite que o contrato pede */
export const aplicavelNoLote = (l: Pick<LinhaLote, "situacao" | "aplicavel">) => l.aplicavel ?? l.situacao !== "EM_BREVE";

/** As linhas marcadas que podem ir no lote, na ordem da tela */
export const linhasDoLote = <T extends LinhaLote>(linhas: readonly T[], marcados: ReadonlySet<string>): T[] =>
  linhas.filter((l) => marcados.has(l.contratoId) && aplicavelNoLote(l));

const centavos = (v: number) => Math.round(v * 100);

/** A diferença por mês somada do lote, em reais (soma em centavos, sem erro de arredondamento); negativa = o lote diminui */
export const aumentoDoLote = (linhas: readonly Pick<LinhaLote, "valorAtual" | "valorNovo">[]) =>
  linhas.reduce((t, l) => t + centavos(l.valorNovo) - centavos(l.valorAtual), 0) / 100;

/** A pergunta da confirmação: quantos contratos, quanto a mais (ou a menos) por mês e quantos dos marcados ficam de fora */
export function textoConfirmacaoLote(linhas: readonly Pick<LinhaLote, "valorAtual" | "valorNovo">[], deFora = 0): string {
  const n = linhas.length, aumento = aumentoDoLote(linhas);
  const qual = n === 1 ? "1 contrato" : `${n} contratos`;
  return `Aplicar o reajuste em ${qual}: ${formatarMoeda(Math.abs(aumento))} ${aumento < 0 ? "a menos" : "a mais"} por mês, somados. O valor novo vale só para as cobranças futuras; o já cobrado não muda.${deFora ? ` ${deFora === 1 ? "1 marcado fica" : `${deFora} marcados ficam`} de fora: falta o percentual, o aceite ou a renovação.` : ""}`;
}

/** O aviso do fim: quantos foram aplicados e quantos não (o motivo de cada um vai num aviso próprio) */
export function textoResultadoLote(aplicados: number, falhas: number): string {
  const ok = aplicados === 1 ? "1 reajuste aplicado" : `${aplicados} reajustes aplicados`;
  if (!falhas) return `${ok}.`;
  return `${ok}; ${falhas === 1 ? "1 não foi aplicado" : `${falhas} não foram aplicados`}.`;
}

/** O que falta para aplicar, em palavras da linha */
export const TEXTO_FALTA = { PERCENTUAL: "Falta o percentual", RENOVACAO: "Renovar antes", ACEITE: "Falta o aceite" } as const;

/**
 * De vários marcados, o percentual vale só para os do índice escolhido e os que ainda não têm um: informar o INPC não
 * troca o índice de quem é IPCA. Num contrato só, a pessoa pode trocar o índice dele.
 */
export const marcadosDoIndice = <T extends { indice: string | null }>(marcados: readonly T[], indice: string): T[] =>
  marcados.length === 1 ? [...marcados] : marcados.filter((l) => !l.indice || l.indice === indice);

/** O aviso de uma ação em lote: "3 contratos com o percentual informado; 1 não foi: CT-7: motivo." */
export function textoDoLote(r: { feitos: number; falhas: readonly { numero: string; erro: string }[] }, um: string, varios: string): string {
  const ok = r.feitos === 1 ? `1 ${um}` : `${r.feitos} ${varios}`;
  if (!r.falhas.length) return `${ok}.`;
  const [f] = r.falhas;
  return `${ok}; ${r.falhas.length === 1 ? "1 não foi" : `${r.falhas.length} não foram`}. ${f.numero}: ${f.erro}`;
}

/** "4,5" ou "4.5" → 4.5; "-3,32" → -3.32; null quando não é percentual (diferente de zero, até 99,99) */
export function lerPercentual(texto: string): number | null {
  const n = Math.round(Number(texto.trim().replace("%", "").replace("−", "-").replace(",", ".")) * 1000) / 1000;
  return texto.trim() && percentualVale(n) ? n : null;
}

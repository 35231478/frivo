/**
 * Frente F, item 4: o REAJUSTE EM LOTE (como no CA) na tela "Reajustes a aplicar". A pessoa marca os contratos e aplica
 * todos de uma vez; cada um passa pela mesma rota e pelas mesmas conferências do "Aplicar" da linha (o valor esperado
 * evita aplicar sobre um valor que mudou no meio do caminho). Regra pura: a tela e os testes.
 */
import { formatarMoeda } from "@/lib/utils";

interface LinhaLote { contratoId: string; situacao: "PENDENTE" | "ADIADO" | "EM_BREVE"; valorAtual: number; valorNovo: number }

/** Só o que já fez aniversário entra no lote (o "Em breve" ainda não pode ser aplicado) */
export const aplicavelNoLote = (l: Pick<LinhaLote, "situacao">) => l.situacao !== "EM_BREVE";

/** As linhas marcadas que podem ir no lote, na ordem da tela */
export const linhasDoLote = <T extends LinhaLote>(linhas: readonly T[], marcados: ReadonlySet<string>): T[] =>
  linhas.filter((l) => marcados.has(l.contratoId) && aplicavelNoLote(l));

const centavos = (v: number) => Math.round(v * 100);

/** O aumento por mês somado do lote, em reais (soma em centavos, sem erro de arredondamento) */
export const aumentoDoLote = (linhas: readonly Pick<LinhaLote, "valorAtual" | "valorNovo">[]) =>
  linhas.reduce((t, l) => t + centavos(l.valorNovo) - centavos(l.valorAtual), 0) / 100;

/** A pergunta da confirmação: quantos contratos e quanto a mais por mês */
export function textoConfirmacaoLote(linhas: readonly Pick<LinhaLote, "valorAtual" | "valorNovo">[]): string {
  const n = linhas.length;
  const qual = n === 1 ? "1 contrato" : `${n} contratos`;
  return `Aplicar o reajuste em ${qual}: ${formatarMoeda(aumentoDoLote(linhas))} a mais por mês, somados. O valor novo vale só para as cobranças futuras; o já cobrado não muda.`;
}

/** O aviso do fim: quantos foram aplicados e quantos não (o motivo de cada um vai num aviso próprio) */
export function textoResultadoLote(aplicados: number, falhas: number): string {
  const ok = aplicados === 1 ? "1 reajuste aplicado" : `${aplicados} reajustes aplicados`;
  if (!falhas) return `${ok}.`;
  return `${ok}; ${falhas === 1 ? "1 não foi aplicado" : `${falhas} não foram aplicados`}.`;
}

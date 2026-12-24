/**
 * Revisão do relatório ao cliente (REL-4453, R13): a CONCLUSÃO e o PRÓXIMO PASSO AUTOMÁTICOS, montados das situações
 * dos equipamentos (as mesmas linhas da tabela do resumo: lib/relatorio-os/resumo-equipamentos). Puro.
 *
 *   "31 equipamentos higienizados e funcionando. 1 parado: Sala dos professores, elétrica desativada."
 *   Próximo passo: "orçamento de reparo do equipamento parado"
 *
 * O escritório pode escrever outro texto (Conteúdo do relatório, na aba Relatórios da OS): o que ele escreve vale; em
 * branco, sai o automático. A seção "Conclusão e próximo passo" (Configurações › Impressão da OS) desliga os dois.
 */
import type { Participio, SituacaoEquipamento } from "@/lib/relatorio-os/situacao";
import { ficouFuncionando, type LinhaResumo } from "@/lib/relatorio-os/resumo-equipamentos";

export interface ConclusaoAutomatica { texto: string; proximoPasso: string | null }

/** Quantos equipamentos com pendência entram pelo nome; os demais viram "e mais N" */
export const MAX_ITENS_CONCLUSAO = 5;

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const semPonto = (t: string) => t.trim().replace(/[.;:,\s]+$/, "");
/** "Elétrica desativada" → "elétrica desativada" (a sigla fica: "CO2 alto") */
const minuscula = (t: string) => (/^\p{Lu}\p{Ll}/u.test(t) ? t[0].toLocaleLowerCase("pt-BR") + t.slice(1) : t);

/** "Sala dos professores, elétrica desativada" (sem sala, o nome do equipamento; sem achado, o que precisa) */
function item(l: LinhaResumo, nome: string): string {
  const detalhe = [...l.encontrado, l.precisa].map((t) => semPonto(t ?? "")).find(Boolean);
  return [semPonto(l.sala ?? nome), detalhe && minuscula(detalhe)].filter(Boolean).join(", ");
}

function lista(ls: LinhaResumo[], nomes: Record<string, string>): string {
  const nomeados = ls.slice(0, MAX_ITENS_CONCLUSAO).map((l) => item(l, nomes[l.id] ?? "Equipamento"));
  const resto = ls.length - nomeados.length;
  return [...nomeados, ...(resto > 0 ? [`e mais ${resto}`] : [])].join("; ");
}

/**
 * A conclusão das linhas do resumo (na ordem dele: parados, em atenção, normais). Sem linhas: null. Sem a situação
 * (seção "Situação por equipamento" desligada): só o total ("32 equipamentos higienizados."). O próximo passo só
 * existe quando há equipamento parado ou em atenção.
 */
export function conclusaoAutomatica(linhas: readonly LinhaResumo[], nomes: Record<string, string>, participio: Participio): ConclusaoAutomatica | null {
  const n = linhas.length;
  if (!n) return null;
  const total = plural(n, participio[0], participio[1]);
  if (linhas.every((l) => !l.situacao)) return { texto: `${total}.`, proximoPasso: null };

  const de = (s: SituacaoEquipamento) => linhas.filter((l) => l.situacao === s);
  const normais = de("FUNCIONANDO").length, parados = de("PARADO"), atencao = de("COM_RESTRICAO");
  // Medição fora do esperado num equipamento marcado Normal: sai o total, sem o "e funcionando" (o relatório mostra a medição)
  const algumFora = linhas.some((l) => l.situacao === "FUNCIONANDO" && !ficouFuncionando(l));
  const frases = [
    normais && !algumFora ? `${plural(normais, participio[0], participio[1])} e funcionando.` : `${total}.`,
    parados.length ? `${plural(parados.length, "parado", "parados")}: ${lista(parados, nomes)}.` : null,
    atencao.length ? `${atencao.length} em atenção: ${lista(atencao, nomes)}.` : null,
  ];
  const pendentes = parados.length + atencao.length;
  const proximoPasso = !pendentes ? null
    : pendentes > 1 ? `orçamento de reparo dos ${pendentes} equipamentos com pendência`
    : `orçamento de reparo do equipamento ${parados.length ? "parado" : "em atenção"}`;
  return { texto: frases.filter(Boolean).join(" "), proximoPasso };
}

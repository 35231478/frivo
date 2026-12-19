/**
 * REABRIR OS, item 4 (pedido do Edione, 19/12; caso da OS-4479: o técnico concluiu no app com 1 de vários aparelhos
 * feito). O Concluir do app mostra quantos equipamentos foram registrados nesta visita e, quando a OS pede mais do que
 * isso, pede uma SEGUNDA confirmação antes de concluir:
 *  - a OS tem "Equipamentos previstos" (quantidadePrevista) maior que os registrados; ou
 *  - o texto da OS ou da visita diz "todos os aparelhos" (ou equipamentos, splits, máquinas...) e os registrados são
 *    menos que os equipamentos da unidade (sem a lista da unidade no aparelho, pergunta sempre).
 * Regra PURA, no aparelho (sem sinal também). Não trava: o técnico confirma e conclui como antes.
 */

/** "todos os aparelhos", "todas as evaporadoras", "todos os splits da sala"... */
const TODOS = /\btod[oa]s\s+(?:os|as)\s+(?:\d+\s+)?(?:aparelhos?|equipamentos?|m[aá]quinas?|splits?|evaporadoras?|condensadoras?|ares?(?:[-\s]condicionados?)?|unidades?|cassetes?|fan[-\s]?coils?)\b/i;

/** O texto da OS ou da visita pede todos os aparelhos? */
export function pedeTodosOsAparelhos(...textos: (string | null | undefined)[]): boolean {
  return textos.some((t) => !!t && TODOS.test(t));
}

/** Os equipamentos registrados nesta visita: os marcados como atendidos */
export function registradosNaVisita(equipamentos: readonly { feito: boolean }[] | undefined): number {
  return (equipamentos ?? []).filter((e) => e.feito).length;
}

const equip = (n: number) => (n === 1 ? "1 equipamento" : `${n} equipamentos`);

/** "Equipamentos registrados nesta visita: 1 de 6 previstos" (o previsto só quando a OS tem) */
export function textoRegistrados(registrados: number, previsto?: number | null): string {
  return previsto != null && previsto > 0
    ? `Equipamentos registrados nesta visita: ${registrados} de ${previsto} ${previsto === 1 ? "previsto" : "previstos"}`
    : `Equipamentos registrados nesta visita: ${registrados}`;
}

export interface EntradaConferencia {
  registrados: number;
  /** "Equipamentos previstos" da OS (null/ausente = não informado) */
  previsto?: number | null;
  /** Descrição da OS, orientação do escritório e título da visita */
  textos?: (string | null | undefined)[];
  /** Equipamentos da unidade que o aparelho conhece (null/ausente = não sabe) */
  naUnidade?: number | null;
}

/** Por que pedir a segunda confirmação (null = conclui direto, como antes) */
export function motivoSegundaConfirmacao(e: EntradaConferencia): string | null {
  const { registrados, previsto } = e;
  if (previsto != null && previsto > registrados) {
    return `A OS prevê ${equip(previsto)} e ${registrados === 1 ? "só 1 foi registrado" : registrados === 0 ? "nenhum foi registrado" : `só ${registrados} foram registrados`} nesta visita.`;
  }
  if (pedeTodosOsAparelhos(...(e.textos ?? []))) {
    const naUnidade = e.naUnidade != null && e.naUnidade > 0 ? e.naUnidade : null;
    if (naUnidade !== null && registrados >= naUnidade) return null;
    const unidade = naUnidade !== null ? ` (a unidade tem ${equip(naUnidade)})` : "";
    return `A OS pede todos os aparelhos${unidade} e ${registrados === 1 ? "1 foi registrado" : registrados === 0 ? "nenhum foi registrado" : `${registrados} foram registrados`} nesta visita.`;
  }
  return null;
}

export const TITULO_SEGUNDA_CONFIRMACAO = "Concluir com menos equipamentos?";
export const TEXTO_SEGUNDA_CONFIRMACAO = "Se ainda falta atender algum, volte e registre. Concluir mesmo assim fecha a visita.";

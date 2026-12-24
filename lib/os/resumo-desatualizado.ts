/**
 * RESUMO DESATUALIZADO (pedido do Edione, 24/12). Em dupla, o registro do colega sem sinal chega depois da conclusão e o
 * resumo já escrito diz "não atendido". O escritório vê o aviso na OS e atualiza com um toque; até lá, nada muda no que o
 * cliente recebeu: nem o resumo, nem o equipamento na lista de atendidos do relatório.
 *
 * O equipamento conta quando foi marcado como atendido depois da conclusão da atividade (a hora em que ela chegou ao
 * servidor, não a do toque) e depois da última atualização do resumo. Só vale para o resumo que cita um não atendido.
 * Puro; o banco fica em resumo-desatualizado-server.
 */
export const ACAO_RESUMO_ATUALIZADO = "Resumo da conclusão atualizado";
/** A lista de atividades da OS acompanha o texto novo sem recarregar */
export const EVENTO_RESUMO_ATUALIZADO = "frivo:resumo-atualizado";
const NAO_ATENDIDO = /n[ãa]o\s+(?:\p{L}+\s+){0,2}atendid/iu;

export const citaNaoAtendido = (texto: string | null | undefined) => NAO_ATENDIDO.test(texto ?? "");

export interface VinculoDaAtividade { feito: boolean; feitoEm?: Date | null }
/** Vale conferir no histórico? (barato: a maioria das atividades para aqui) */
export function podeEstarDesatualizado(a: { status: string; resumo?: string | null; concluidaEm?: Date | null; equipamentos: readonly VinculoDaAtividade[] }): boolean {
  return a.status === "CONCLUIDA" && citaNaoAtendido(a.resumo) && !!a.concluidaEm
    && a.equipamentos.some((v) => v.feito && !!v.feitoEm && v.feitoEm > a.concluidaEm!);
}

/** Atendido depois de `desde` (a conclusão recebida ou a última atualização do resumo). Sem essa hora, nenhum */
export const chegouDepois = (v: VinculoDaAtividade, desde: Date | null) => v.feito && !!v.feitoEm && !!desde && v.feitoEm > desde;

const semEspaco = (t: string) => t.replace(/\s+/g, " ").trim();
/**
 * O resumo novo. `gravado` igual ao que o app montaria sem os que chegaram (`baseAntiga`): vale o texto montado de novo.
 * Escrito pelo técnico ou pela IA: o texto dele fica, sai só a frase do não atendido e entra quem foi atendido depois.
 */
export function resumoAtualizado(p: { gravado: string; baseAntiga: string; baseNova: string; chegaram: readonly string[]; aindaNao: string | null }): string {
  if (semEspaco(p.gravado) === semEspaco(p.baseAntiga)) return p.baseNova;
  const linhas = p.gravado.split("\n").map((l) => l.split(/(?<=[.!?])\s+/).filter((f) => !citaNaoAtendido(f)).join(" ").trim());
  const depois = p.chegaram.length ? `Atendido depois da conclusão: ${p.chegaram.join("; ")}.` : null;
  return [...linhas, depois, p.aindaNao].filter(Boolean).join("\n");
}

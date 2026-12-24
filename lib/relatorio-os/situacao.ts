/**
 * R4 (teste de campo 05/12): a SITUAÇÃO de cada equipamento ao fim do atendimento e a CONTAGEM do resumo do relatório.
 * Puro: servidor, tela, PDF e testes.
 *
 * Gravada em atividade_equipamentos.situacao (texto, sem enum): o app do técnico grava, o escritório preenche ou corrige
 * na OS. Para o cliente, três palavras: Normal, Atenção, Parado.
 *
 * Revisão do Edione (vistoria OS-4474): o resumo mostra a situação de TODO equipamento atendido. A gravada vale; sem
 * ela, sai do checklist (`situacaoEfetiva`): algum item em Atenção ou medição fora do esperado = Atenção; senão,
 * Normal. "Parado" só quando alguém informou (o checklist não diz que o aparelho parou).
 */

export type SituacaoEquipamento = "FUNCIONANDO" | "COM_RESTRICAO" | "PARADO";
export const SITUACOES_EQUIPAMENTO: readonly SituacaoEquipamento[] = ["FUNCIONANDO", "COM_RESTRICAO", "PARADO"];

export const ROTULO_SITUACAO: Record<SituacaoEquipamento, string> = {
  FUNCIONANDO: "Normal",
  COM_RESTRICAO: "Atenção",
  PARADO: "Parado",
};

/** O valor gravado → a situação; qualquer outra coisa (vazio, antigo, errado) = não informada */
export const situacaoValida = (v: unknown): SituacaoEquipamento | null =>
  typeof v === "string" && (SITUACOES_EQUIPAMENTO as readonly string[]).includes(v) ? (v as SituacaoEquipamento) : null;

/** Com defeito = atenção ou parado */
export const comDefeito = (s: SituacaoEquipamento | null) => s === "COM_RESTRICAO" || s === "PARADO";

/** A situação que o relatório mostra: a informada; sem ela, pelo checklist (algo em atenção = Atenção; senão, Normal) */
export const situacaoEfetiva = (informada: SituacaoEquipamento | null | undefined, algoEmAtencao: boolean): SituacaoEquipamento =>
  informada ?? (algoEmAtencao ? "COM_RESTRICAO" : "FUNCIONANDO");

/** A ordem do resumo: parados, depois em atenção, depois os normais */
export const PESO_SITUACAO: Record<SituacaoEquipamento, number> = { PARADO: 0, COM_RESTRICAO: 1, FUNCIONANDO: 2 };

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** O particípio da linha de totais pelo serviço: ["equipamento vistoriado", "equipamentos vistoriados"] */
export type Participio = readonly [string, string];
export const PARTICIPIO_PADRAO: Participio = ["equipamento atendido", "equipamentos atendidos"];

/**
 * A linha de totais do resumo, CONTADA POR SITUAÇÃO (revisão do REL-4453): "32 equipamentos higienizados · 1 parado",
 * "3 equipamentos vistoriados · 2 em atenção · 1 parado · 1 não atendido". Cada equipamento entra numa situação só (o
 * parado não conta também como "com defeito"). NUNCA mostra contagem zerada: o que é zero não entra (sem nenhum
 * atendido nem não atendido, a linha fica vazia). Os não atendidos só vêm do resumo do Concluir no app.
 */
export function textoContagem(c: { atendidos: number; emAtencao: number; parados: number; naoAtendidos?: number }, participio: Participio = PARTICIPIO_PADRAO): string {
  const nao = c.naoAtendidos ?? 0;
  if (c.atendidos <= 0 && nao <= 0) return "";
  return [
    c.atendidos > 0 && plural(c.atendidos, participio[0], participio[1]),
    c.emAtencao > 0 && `${c.emAtencao} em atenção`,
    c.parados > 0 && plural(c.parados, "parado", "parados"),
    nao > 0 && plural(nao, "não atendido", "não atendidos"),
  ].filter(Boolean).join(" · ");
}

/**
 * A observação do técnico que SÓ REPETE A SITUAÇÃO do equipamento ("Em funcionamento" num equipamento Normal; "Parado"
 * num parado) não acrescenta nada à coluna "Encontrado e o que precisa": sai (revisão do REL-4453). Sem acento, sem caixa
 * e sem pontuação; frases curtas de quem só confirmou o estado.
 */
const SO_A_SITUACAO: Record<SituacaoEquipamento, readonly string[]> = {
  FUNCIONANDO: [
    "normal", "ok", "funcionando", "em funcionamento", "funcionando normalmente", "funcionando normal", "funcionando ok",
    "equipamento funcionando", "equipamento em funcionamento", "equipamento funcionando normalmente", "equipamento ok",
    "equipamento normal", "em perfeito funcionamento", "em perfeito estado", "operando normalmente", "operando", "em operacao",
    "sem defeito", "sem defeitos", "sem anormalidades", "sem anormalidade", "sem alteracoes", "sem alteracao", "tudo ok",
  ],
  COM_RESTRICAO: ["atencao", "em atencao", "com restricao", "funcionando com restricao"],
  PARADO: ["parado", "equipamento parado", "nao funciona", "nao esta funcionando", "inoperante", "fora de operacao", "desligado"],
};
const semMarcas = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export function soRepeteSituacao(texto: string, situacao: SituacaoEquipamento | null): boolean {
  if (!situacao) return false;
  return SO_A_SITUACAO[situacao].includes(semMarcas(texto));
}

/**
 * O defeito encontrado e consertado na mesma visita, na observação do equipamento: "Resolvido: compressor em curto"
 * (o app escreve ao voltar para Normal: lib/tecnico/situacao-equipamento › trocaComDefeito). No resumo para o cliente,
 * vira uma linha própria, e não um problema em aberto.
 */
export const PREFIXO_RESOLVIDO = "Resolvido:";
export const ehResolvido = (texto: string) => texto.trimStart().startsWith(PREFIXO_RESOLVIDO);

/** O escopo: "Atendidos 3 de 11 equipamentos da localização" (só quando o total faz sentido) */
export function textoEscopo(atendidos: number, totalDaLocalizacao: number | null): string | null {
  if (!totalDaLocalizacao || atendidos <= 0 || atendidos > totalDaLocalizacao) return null;
  return `Atendidos ${atendidos} de ${plural(totalDaLocalizacao, "equipamento", "equipamentos")} do local`;
}

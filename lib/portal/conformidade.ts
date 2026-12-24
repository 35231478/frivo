/**
 * PORTAL, RODADA 3 (PR 3): a CONFORMIDADE do PMOC na língua do cliente e do fiscal do contrato (regra pura: sem banco).
 *
 * A preventiva é devida no MÊS DE COMPETÊNCIA (o "AAAA-MM" da execução do cronograma, lib/pmoc-cronograma), não no dia
 * que o cronograma sugeriu. Feita dentro do mês, está em dia. A empresa pode dar uma tolerância de N dias depois do fim
 * do mês (Configurações › Portal do cliente; 0 = só o mês, o padrão).
 *
 * O atraso nunca some, mas também não vira o vermelho de "Atrasada":
 *  - fora do prazo, com a OS remarcada para uma data que ainda vem: "Preventiva de novembro, reagendada para 12/12";
 *  - fora do prazo, sem data nova: "A agendar" (âmbar);
 *  - se o gestor marcou o atraso como causa do cliente, o motivo aparece em palavras do cliente
 *    ("Aguardando liberação do local"). Nunca o texto livre da justificativa.
 *
 * A preventiva atrasada deixa de pesar quando uma preventiva de um mês DEPOIS dela foi feita no mesmo equipamento: o
 * equipamento foi mantido. Ela continua no relatório do mês dela.
 */
import { dataBR } from "@/lib/pmoc";

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** Os limites da tolerância na tela de Configurações */
export const TOLERANCIA_MAXIMA_DIAS = 31;

/** No histórico de Configurações, a troca da tolerância: o relatório de mês encerrado lê daqui a que valia na época */
export const ACAO_TOLERANCIA = "Alterou a tolerância da preventiva";
export const mudancaDaTolerancia = (antes: number, depois: number) => `Tolerância da preventiva (dias): ${antes} → ${depois}`;
/** O valor de antes da troca gravada; null = o texto não é de uma troca */
export function toleranciaAntesDaTroca(detalhe: string | null): number | null {
  const m = detalhe?.startsWith(ACAO_TOLERANCIA) ? /^Tolerância da preventiva \(dias\): (\d+) → \d+$/m.exec(detalhe) : null;
  return m ? Number(m[1]) : null;
}

/** A execução do cronograma, do jeito que a regra precisa */
export interface PreventivaParaConformidade {
  /** A competência: "AAAA-MM" */
  periodo: string;
  /** O dia da agenda da OS ("AAAA-MM-DD"); sem agenda, o que o cronograma previu */
  dia: string;
  /** O técnico atendeu o equipamento (ou a OS foi concluída com ele) */
  feita: boolean;
  /** Quando foi atendido ("AAAA-MM-DD"), quando se sabe */
  feitaEm?: string | null;
  /** A OS da execução: aberta, concluída, cancelada, ou nenhuma (ainda não gerada, ou apagada) */
  os: "ABERTA" | "CONCLUIDA" | "CANCELADA" | null;
  /** O motivo do atraso (código de lib/os/prazo-execucao), só quando o gestor marcou como causa do cliente */
  motivoCliente: string | null;
}

/**
 * FEITA: atendida no prazo; FEITA_FORA: atendida depois do prazo; PREVISTA: ainda no prazo (inclui a do mês corrente);
 * REAGENDADA: fora do prazo, com a OS remarcada para hoje ou depois; A_AGENDAR: fora do prazo, sem data que ainda vem;
 * CANCELADA: a OS foi cancelada antes de vencer (não conta).
 */
export type SituacaoPreventiva = "FEITA" | "FEITA_FORA" | "PREVISTA" | "REAGENDADA" | "A_AGENDAR" | "CANCELADA";

/** O último dia em que a preventiva da competência ainda está em dia ("AAAA-MM-DD"): o fim do mês mais a tolerância */
export function prazoDaCompetencia(periodo: string, toleranciaDias = 0): string {
  const [a, m] = periodo.split("-").map(Number);
  // dia 0 do mês seguinte = o último dia deste; + a tolerância
  return new Date(Date.UTC(a, m, Math.max(0, Math.trunc(toleranciaDias)))).toISOString().slice(0, 10);
}

export function situacaoDaPreventiva(p: PreventivaParaConformidade, hoje: string, toleranciaDias = 0): SituacaoPreventiva {
  const prazo = prazoDaCompetencia(p.periodo, toleranciaDias);
  if (p.feita) return p.feitaEm && p.feitaEm > prazo ? "FEITA_FORA" : "FEITA";
  // Ainda no prazo: a OS cancelada não conta (como em lib/pmoc-cumprimento); a concluída sem este equipamento ainda deve
  if (hoje <= prazo) return p.os === "CANCELADA" ? "CANCELADA" : "PREVISTA";
  return p.os === "ABERTA" && p.dia >= hoje ? "REAGENDADA" : "A_AGENDAR";
}

export type EstadoConformidade = "EM_DIA" | "REAGENDADA" | "A_AGENDAR";

export interface ConformidadeEquipamento {
  estado: EstadoConformidade;
  /** A competência da preventiva fora do prazo ("AAAA-MM"; null quando em dia) */
  competencia: string | null;
  /** A data nova da preventiva fora do prazo ("AAAA-MM-DD") */
  reagendadaPara: string | null;
  /** O motivo, em palavras do cliente, quando o atraso é causa dele */
  motivo: string | null;
  /** A próxima preventiva ("AAAA-MM-DD", de hoje em diante; null = sem data) */
  proxima: string | null;
}

/** A conformidade de UM equipamento pelas execuções do cronograma dele (de todos os planos publicados) */
export function conformidadeDoEquipamento(preventivas: readonly PreventivaParaConformidade[], hoje: string, toleranciaDias = 0): ConformidadeEquipamento {
  const comSituacao = preventivas.map((p) => ({ p, s: situacaoDaPreventiva(p, hoje, toleranciaDias) }));
  const ultimaFeita = comSituacao.filter((x) => x.s === "FEITA" || x.s === "FEITA_FORA").reduce((m, x) => (x.p.periodo > m ? x.p.periodo : m), "");
  // A mais antiga fora do prazo que nenhuma preventiva posterior já cobriu
  const fora = comSituacao
    .filter((x) => (x.s === "REAGENDADA" || x.s === "A_AGENDAR") && x.p.periodo >= ultimaFeita)
    .sort((a, b) => a.p.periodo.localeCompare(b.p.periodo) || a.p.dia.localeCompare(b.p.dia))[0];
  const futuras = comSituacao.filter((x) => (x.s === "PREVISTA" || x.s === "REAGENDADA") && x.p.dia >= hoje).map((x) => x.p.dia).sort();
  const proxima = futuras[0] ?? null;
  if (!fora) return { estado: "EM_DIA", competencia: null, reagendadaPara: null, motivo: null, proxima };
  return {
    estado: fora.s === "REAGENDADA" ? "REAGENDADA" : "A_AGENDAR",
    competencia: fora.p.periodo,
    reagendadaPara: fora.s === "REAGENDADA" ? fora.p.dia : null,
    motivo: motivoParaOCliente(fora.p.motivoCliente),
    proxima,
  };
}

/**
 * O motivo do atraso por causa do cliente, como o cliente lê. Só os códigos (nunca o texto livre do gestor); o motivo
 * que não tem uma frase própria fica no genérico.
 */
const MOTIVO_CLIENTE: Record<string, string> = {
  ACESSO_NEGADO: "Aguardando liberação do local",
  CLIENTE_AUSENTE: "Aguardando responsável no local",
  PECA_FALTANDO: "Aguardando peça do cliente",
};
export const MOTIVO_CLIENTE_GENERICO = "Aguardando o cliente";
export const motivoParaOCliente = (codigo: string | null | undefined): string | null =>
  codigo ? MOTIVO_CLIENTE[codigo] ?? MOTIVO_CLIENTE_GENERICO : null;

/** "novembro" (o ano só quando não é o de hoje: "novembro de 2025") */
export function mesDaCompetencia(periodo: string, hoje: string): string {
  const [a, m] = periodo.split("-");
  const mes = MESES[Number(m) - 1] ?? m;
  return a === hoje.slice(0, 4) ? mes : `${mes} de ${a}`;
}

/** "12/12" */
export const diaEMes = (dia: string) => dataBR(dia).slice(0, 5);

/** O texto da preventiva fora do prazo: o principal e a linha de apoio (sem frase com verbo, sem travessão) */
export function textoDaConformidade(c: Pick<ConformidadeEquipamento, "estado" | "competencia" | "reagendadaPara">, hoje: string): { principal: string; apoio: string | null } {
  if (c.estado === "EM_DIA" || !c.competencia) return { principal: "Em dia", apoio: null };
  const preventiva = `Preventiva de ${mesDaCompetencia(c.competencia, hoje)}`;
  if (c.estado === "REAGENDADA" && c.reagendadaPara) return { principal: `${preventiva}, reagendada para ${diaEMes(c.reagendadaPara)}`, apoio: null };
  return { principal: "A agendar", apoio: preventiva };
}

/** O topo: "PMOC em dia: 8 de 16" e a data da próxima preventiva. `total` = os equipamentos que estão no PMOC */
export function resumoDoPmoc(lista: readonly { pmoc: Pick<ConformidadeEquipamento, "estado" | "proxima"> | null }[]): { emDia: number; total: number; proxima: string | null } {
  const noPmoc = lista.filter((e) => e.pmoc).map((e) => e.pmoc!);
  const datas = noPmoc.map((c) => c.proxima).filter((d): d is string => !!d).sort();
  return { emDia: noPmoc.filter((c) => c.estado === "EM_DIA").length, total: noPmoc.length, proxima: datas[0] ?? null };
}

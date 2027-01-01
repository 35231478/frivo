/**
 * NOVA OS: as regras da tela, sem React e sem banco. As atividades que nascem com a OS (até 20, como no Field), o dia que
 * a primeira já traz e o que falta em cada uma.
 */
import { chaveDiaBR, deLocalBR, partesBR } from "@/lib/fuso";
import { horaPadraoAgenda } from "@/lib/calendario/hora-padrao";

/** Quantas atividades a OS pode ter já na abertura */
export const MAX_ATIVIDADES_ABERTURA = 20;

/** O tipo é obrigatório na Nova OS do escritório, como no Field; no app do colaborador continua opcional */
export const MSG_SEM_TIPO_OS = "Selecione o tipo de OS.";
/** O tamanho da descrição da OS na tela (o contador) */
export const DESCRICAO_OS_MAX = 10_000;

/**
 * A 1ª atividade já vem para hoje. A hora é a padrão da empresa; se ela já passou, a próxima meia hora cheia (a visita
 * nunca nasce no passado). Depois das 23:30, 23:59.
 */
export function agendaDeHoje(agora: Date, horaPadrao: string): string {
  const dia = chaveDiaBR(agora);
  const padrao = deLocalBR(`${dia}T${horaPadraoAgenda(horaPadrao)}`)!;
  if (padrao > agora) return padrao.toISOString();
  const { hora, minuto } = partesBR(agora);
  const minutos = Math.min((Math.floor((hora * 60 + minuto) / 30) + 1) * 30, 23 * 60 + 59);
  const dois = (n: number) => String(n).padStart(2, "0");
  return deLocalBR(`${dia}T${dois(Math.floor(minutos / 60))}:${dois(minutos % 60)}`)!.toISOString();
}

/** O dia combinado com o cliente ("AAAA-MM-DD") na hora padrão da empresa; o que já passou (ou é hoje) fica para hoje */
export function agendaDoDia(dia: string | null | undefined, agora: Date, horaPadrao: string): string {
  if (!dia || dia <= chaveDiaBR(agora)) return agendaDeHoje(agora, horaPadrao);
  return deLocalBR(`${dia}T${horaPadraoAgenda(horaPadrao)}`)!.toISOString();
}

/** "90" → 90; vazio, zero ou o que não é número → null */
export function lerDuracao(texto: string): number | null {
  const n = Math.round(Number(texto));
  return texto.trim() && Number.isFinite(n) && n > 0 ? n : null;
}

/** A legenda da foto anexada na abertura: o nome do arquivo sem a extensão */
export function legendaDoArquivo(nome: string): string {
  const base = nome.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[_\s]+/g, " ").trim();
  return base.length >= 3 ? base.slice(0, 120) : "Foto da abertura da OS";
}

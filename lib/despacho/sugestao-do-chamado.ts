/**
 * CHAMADO QUE SE RESOLVE (visão de 26/12): quem e quando para a solicitação do cliente, já com o motivo. Regra pura; o servidor
 * (./sugestao-do-chamado-server) lê a agenda e usa as contas que já existem: a fila de visitas dá a hora, e "quem pode ir", a distância.
 *
 * A ordem das opções:
 *  0. urgente com a empresa fechada: quem está de plantão (D-75, ./plantao), antes de todos;
 *  1. chega dentro do prazo do contrato, quando ele promete um;
 *  2. a equipe do contrato, só nos tipos de OS que a usam (corretiva não: vale quem está livre e perto);
 *  3. o dia mais cedo e, com prioridade alta, a hora mais cedo;
 *  4. o mais perto, pela faixa de deslocamento; na mesma faixa, quem já atende o cliente;
 *  5. a distância, a hora, a carga do dia e o nome.
 * Nada é agendado aqui: a pessoa confirma.
 */
import { formatarDistancia } from "@/lib/geo";
import { minutosPorDistancia } from "@/lib/calendario/sugestao-horario";

/** As prioridades que chamam o plantão fora do expediente */
const PRIORIDADES_DE_PLANTAO: readonly string[] = ["URGENTE", "CRITICO"];
/** O chamado chama o plantão? O "Urgente" que o cliente marca no portal vira prioridade Alta: também chama, se ninguém a mudou */
export const chamaPlantao = (os: { prioridade: string; urgenciaCliente?: string | null }) =>
  PRIORIDADES_DE_PLANTAO.includes(os.prioridade) || (os.prioridade === "ALTA" && os.urgenciaCliente === "URGENTE");

/** A principal e até duas alternativas */
export const MAX_OPCOES = 3;

export interface PrazoDoChamado { comparecerAte: Date | null; resolverAte: Date | null }

export interface ConcorrenteDoChamado {
  executor: { tipo: "tecnico" | "equipe"; id: string; nome: string };
  tecnicoIds: string[];
  dia: string;
  inicioMin: number;
  inicio: Date;
  fim: Date;
  km: number | null;
  noDia: number;
  /** Concluiu visita neste cliente nos últimos 12 meses */
  jaAtende: boolean;
  /** Só nos tipos de OS que usam a equipe do contrato */
  doContrato: "titular" | "reserva" | null;
  /** A hora é do plantão da pessoa */
  plantao?: boolean;
}

/** O que a tela recebe */
export interface OpcaoDoChamado {
  executor: ConcorrenteDoChamado["executor"];
  tecnicoIds: string[];
  dia: string;
  hora: string;
  motivo: string;
  /** null: o contrato não promete prazo */
  noPrazo: boolean | null;
}
export interface SugestaoDoChamado {
  opcoes: OpcaoDoChamado[];
  /** "05/01/2027 às 14:00": até quando o contrato promete comparecer (ou resolver) */
  prazo: string | null;
}

/** null = sem prazo prometido */
export function cumprePrazo(c: Pick<ConcorrenteDoChamado, "inicio" | "fim">, p: PrazoDoChamado): boolean | null {
  if (!p.comparecerAte && !p.resolverAte) return null;
  return (!p.comparecerAte || c.inicio <= p.comparecerAte) && (!p.resolverAte || c.fim <= p.resolverAte);
}

const PESO_CONTRATO = { titular: 0, reserva: 1 } as const;
const contrato = (c: ConcorrenteDoChamado) => (c.doContrato ? PESO_CONTRATO[c.doContrato] : 2);
const faixa = (km: number | null) => (km === null ? Infinity : minutosPorDistancia(km));
const dif = (a: number, b: number) => (a === b ? 0 : a < b ? -1 : 1);

export function ordenarConcorrentes(lista: readonly ConcorrenteDoChamado[], op: { urgente: boolean; prazo: PrazoDoChamado }): ConcorrenteDoChamado[] {
  const fora = (c: ConcorrenteDoChamado) => Number(cumprePrazo(c, op.prazo) === false);
  return [...lista].sort((a, b) => Number(!!b.plantao) - Number(!!a.plantao) || fora(a) - fora(b) || contrato(a) - contrato(b) || a.dia.localeCompare(b.dia)
    || (op.urgente ? a.inicioMin - b.inicioMin : 0)
    || dif(faixa(a.km), faixa(b.km)) || Number(b.jaAtende) - Number(a.jaAtende) || dif(a.km ?? Infinity, b.km ?? Infinity)
    || a.inicioMin - b.inicioMin || a.noDia - b.noDia || a.executor.nome.localeCompare(b.executor.nome, "pt-BR"));
}

/** O motivo em uma linha: "Já atende o cliente, a 2,3 km, atende Corretiva, cabe na jornada, dentro do prazo do contrato" */
export function motivoDoConcorrente(c: ConcorrenteDoChamado, op: { tipoOs: string | null; jornadaPropria: boolean; prazo: PrazoDoChamado }): string {
  const partes = [
    c.plantao ? "de plantão" : null,
    c.doContrato === "titular" ? "equipe do contrato" : c.doContrato === "reserva" ? "reserva do contrato" : null,
    c.jaAtende ? "já atende o cliente" : null,
    c.km === null ? null : `a ${formatarDistancia(c.km)}`,
    op.tipoOs ? `atende ${op.tipoOs}` : null,
    c.plantao ? null : op.jornadaPropria ? "cabe na jornada" : "cabe no expediente",
    cumprePrazo(c, op.prazo) ? "dentro do prazo do contrato" : null,
  ].filter((x): x is string => !!x).join(", ");
  return partes.charAt(0).toUpperCase() + partes.slice(1);
}

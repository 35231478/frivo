/**
 * FICHA DA OS, parte 6 — A OS GRANDE (contrato, PMOC: dezenas de equipamentos em várias visitas). Regra pura.
 *
 * Na OS pequena nada muda. Na grande (mais de LIMITE_LISTA equipamentos nas visitas), a lista longa não pode esconder
 * o que precisa de alguém:
 *  - "PRECISA DE VOCÊ", no alto do atendimento: o equipamento em Atenção, Parado ou Não atendido, e o que tem um
 *    adicional a decidir (A avaliar), de todas as visitas que já começaram;
 *  - na visita com muitos equipamentos, o FILTRO (Todos, Precisam de você, Feitos, A fazer) e a BUSCA (sala, TAG,
 *    QR, marca), e a lista mostra os primeiros, com "e mais N";
 *  - as visitas CONCLUÍDAS vêm recolhidas (o cabeçalho diz "14 de 14 feitos"); abre a que está em andamento, ou,
 *    sem nenhuma, a última concluída.
 */
import type { EstadoEquipamento } from "@/lib/tecnico/estado-do-equipamento";

/** Mais que isto de equipamentos (na visita, ou na OS) é "grande" */
export const LIMITE_LISTA = 8;

export type FiltroEquipamento = "todos" | "precisa" | "feitos" | "afazer";
export const FILTROS_EQUIPAMENTO: readonly { id: FiltroEquipamento; rotulo: string }[] = [
  { id: "todos", rotulo: "Todos" }, { id: "precisa", rotulo: "Precisam de você" }, { id: "feitos", rotulo: "Feitos" }, { id: "afazer", rotulo: "A fazer" },
];

/** O que a regra lê da linha do equipamento (lib/os/ficha/atendimento › LinhaDaVisita) */
export interface LinhaEquip { equipamentoId: string; estado: EstadoEquipamento; sala: string; linha: string }

const ESTADO_PRECISA: ReadonlySet<EstadoEquipamento> = new Set(["atencao", "parado", "nao-atendido"]);

/** O equipamento precisa de alguém do escritório: o estado pede, ou há um adicional dele a decidir */
export const precisaDeVoce = (l: Pick<LinhaEquip, "equipamentoId" | "estado">, aDecidir: ReadonlySet<string>) =>
  ESTADO_PRECISA.has(l.estado) || aDecidir.has(l.equipamentoId);

/** O grupo do filtro: cada equipamento em um só (os três somam o "Todos") */
export function grupoDoEquipamento(l: Pick<LinhaEquip, "equipamentoId" | "estado">, aDecidir: ReadonlySet<string>): Exclude<FiltroEquipamento, "todos"> {
  if (precisaDeVoce(l, aDecidir)) return "precisa";
  return l.estado === "feito" ? "feitos" : "afazer";
}

export function contarEquipamentos(linhas: readonly Pick<LinhaEquip, "equipamentoId" | "estado">[], aDecidir: ReadonlySet<string>): Record<FiltroEquipamento, number> {
  const n: Record<FiltroEquipamento, number> = { todos: linhas.length, precisa: 0, feitos: 0, afazer: 0 };
  for (const l of linhas) n[grupoDoEquipamento(l, aDecidir)]++;
  return n;
}

/** Sem acento, sem caixa e com um espaço só: "uti", "UTÍ" e "Uti  2" acham "UTI 2" */
const normal = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

/** O filtro e a busca (na sala e na linha curta: tipo, marca, TAG ou QR), na ordem da visita */
export function filtrarEquipamentos<T extends LinhaEquip>(linhas: readonly T[], filtro: FiltroEquipamento, busca: string, aDecidir: ReadonlySet<string>): T[] {
  const q = normal(busca);
  return linhas.filter((l) => (filtro === "todos" || grupoDoEquipamento(l, aDecidir) === filtro) && (!q || normal(`${l.sala} ${l.linha}`).includes(q)));
}

/** A visita como a tela da OS a tem (o que esta regra lê dela) */
export interface VisitaDaOs {
  id: string;
  status: string;
  dataAgendada?: string | Date | null;
  concluidaEm?: string | Date | null;
  /** O lote de equipamentos da visita (só o tamanho importa aqui) */
  equipamentos?: readonly unknown[] | null;
}

const iniciada = (a: Pick<VisitaDaOs, "status">) => a.status === "EM_ANDAMENTO" || a.status === "CONCLUIDA";
const quantos = (a: VisitaDaOs) => (a.status === "CANCELADA" ? 0 : a.equipamentos?.length ?? 0);

/** A OS é grande: mais que LIMITE_LISTA equipamentos nas visitas (sem as canceladas) */
export const ehOsGrande = (visitas: readonly VisitaDaOs[]) => visitas.reduce((s, a) => s + quantos(a), 0) > LIMITE_LISTA;

/**
 * "14 de 14 feitos" no cabeçalho da visita; null = sem equipamento. O atendido que ficou em Atenção ou Parado conta como
 * feito, como no app do colaborador ("Equipamentos registrados"): quem precisa de alguém está no "Precisa de você".
 */
export function feitosDaVisita(linhas: readonly (Pick<LinhaEquip, "estado"> & { atendido?: boolean })[]): { feitos: number; total: number; texto: string } | null {
  const total = linhas.length;
  if (!total) return null;
  const feitos = linhas.filter((l) => l.estado === "feito" || (l.atendido && (l.estado === "atencao" || l.estado === "parado"))).length;
  return { feitos, total, texto: `${feitos} de ${total} ${total === 1 ? "feito" : "feitos"}` };
}

/** Um equipamento que precisa de alguém, com a visita onde ele está */
export interface Pendente<T extends LinhaEquip> { linha: T; atividadeId: string; aDecidir: number }

/**
 * O bloco "Precisa de você": das visitas que começaram (na ordem da tela), os equipamentos que precisam de alguém,
 * com quantos adicionais dele estão a decidir. O mesmo equipamento em duas visitas aparece nas duas (são dois atendimentos).
 */
export function pendentesDaOs<T extends LinhaEquip>(
  visitas: readonly { atividadeId: string; linhas: readonly T[] }[],
  adicionais: readonly { equipamentoId?: string | null; atividadeId?: string | null; statusCobranca?: string | null }[],
): Pendente<T>[] {
  const out: Pendente<T>[] = [];
  for (const v of visitas) {
    const aDecidir = new Map<string, number>();
    for (const a of adicionais) {
      if (a.atividadeId === v.atividadeId && a.equipamentoId && a.statusCobranca === "A_AVALIAR") aDecidir.set(a.equipamentoId, (aDecidir.get(a.equipamentoId) ?? 0) + 1);
    }
    const ids = new Set(aDecidir.keys());
    for (const l of v.linhas) if (precisaDeVoce(l, ids)) out.push({ linha: l, atividadeId: v.atividadeId, aDecidir: aDecidir.get(l.equipamentoId) ?? 0 });
  }
  return out;
}

/** Os equipamentos da visita com adicional a decidir (A avaliar), para o filtro "Precisam de você" */
export const aDecidirDaVisita = (adicionais: readonly { equipamentoId?: string | null; statusCobranca?: string | null }[]) =>
  new Set(adicionais.filter((a) => a.statusCobranca === "A_AVALIAR" && a.equipamentoId).map((a) => a.equipamentoId as string));

const tempo = (d: string | Date | null | undefined) => (d ? new Date(d).getTime() : 0);

/**
 * As visitas que abrem sozinhas. Como sempre, as que já começaram (o atendimento delas aparece); na OS grande com mais
 * de uma visita começada, as concluídas vêm recolhidas: abre a em andamento, ou, sem nenhuma, a última concluída.
 */
export function visitasAbertasDeInicio(visitas: readonly VisitaDaOs[]): string[] {
  const comecadas = visitas.filter(iniciada);
  if (comecadas.length <= 1 || !ehOsGrande(visitas)) return comecadas.map((a) => a.id);
  const andamento = comecadas.filter((a) => a.status === "EM_ANDAMENTO");
  if (andamento.length) return andamento.map((a) => a.id);
  const ultima = [...comecadas].sort((a, b) => tempo(b.concluidaEm ?? b.dataAgendada) - tempo(a.concluidaEm ?? a.dataAgendada))[0];
  return [ultima.id];
}

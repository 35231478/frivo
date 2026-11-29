/**
 * REEMBOLSO — o CONTEXTO e os SINAIS DE ATENÇÃO da despesa de campo (regras PURAS). Quem aprova decide sem abrir
 * outras telas: onde o colaborador estava (a despesa foi lançada durante a atividade? numa pausa? quanto depois?) e o
 * que merece um segundo olhar. Um sinal NÃO bloqueia nada: só tira a despesa da aprovação em massa.
 */
import { partesBR } from "@/lib/fuso";
import { faixaNoturna, minutosDaHora, type DiaSemana, type FaixaJornada } from "@/lib/colaborador/jornada";
import { formatarDistancia, haversine } from "@/lib/geo";

export const SINAIS = {
  SEM_OS: "Sem OS",
  FORA_HORARIO: "Fora do horário da atividade e da jornada",
  ACIMA_LIMITE: "Acima do limite por despesa",
  ACIMA_LIMITE_DIA: "Acima do limite do dia",
  POSSIVEL_DUPLICADA: "Possível duplicada",
  LANCADA_DEPOIS: "Lançada muitos dias depois",
  CLIENTE_REEMBOLSA: "Cliente reembolsa despesas",
  SEM_FOTO: "Sem a foto do cupom",
} as const;
export type SinalId = keyof typeof SINAIS;
export interface Sinal { id: SinalId; texto: string; detalhe: string }

/** Folga em volta da atividade e da jornada (o abastecimento a caminho, o almoço logo depois) */
export const FOLGA_MIN = 120;

export interface AtividadeNoDia {
  iniciadaEm: Date | null; concluidaEm: Date | null;
  pausas: { inicio: Date; fim: Date | null; motivo: string }[];
}

export type Momento =
  | { tipo: "DURANTE" } | { tipo: "PAUSA"; motivo: string }
  | { tipo: "ANTES"; minutos: number } | { tipo: "DEPOIS"; minutos: number } | { tipo: "SEM_REGISTRO" };

/** Onde a hora do lançamento cai na atividade: durante, numa pausa, antes do início ou depois da conclusão. */
export function momentoNaAtividade(lancadaEm: Date, a: AtividadeNoDia | null): Momento {
  if (!a || !a.iniciadaEm) return { tipo: "SEM_REGISTRO" };
  const t = lancadaEm.getTime();
  if (t < a.iniciadaEm.getTime()) return { tipo: "ANTES", minutos: Math.round((a.iniciadaEm.getTime() - t) / 60_000) };
  if (a.concluidaEm && t > a.concluidaEm.getTime()) return { tipo: "DEPOIS", minutos: Math.round((t - a.concluidaEm.getTime()) / 60_000) };
  const p = a.pausas.find((x) => t >= x.inicio.getTime() && (x.fim === null || t <= x.fim.getTime()));
  return p ? { tipo: "PAUSA", motivo: p.motivo } : { tipo: "DURANTE" };
}

const tempo = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}`);
/** "Lançada durante a atividade" / "… numa pausa (Almoço)" / "… 2 h antes do início" / "… 40 min depois da conclusão" */
export function textoMomento(m: Momento): string {
  switch (m.tipo) {
    case "DURANTE": return "Lançada durante a atividade";
    case "PAUSA": return `Lançada numa pausa da atividade (${m.motivo})`;
    case "ANTES": return `Lançada ${tempo(m.minutos)} antes do início da atividade`;
    case "DEPOIS": return `Lançada ${tempo(m.minutos)} depois da conclusão da atividade`;
    default: return "A atividade não tem início registrado";
  }
}

const DIA_DA_SEMANA: DiaSemana[] = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SAB"];
/** A hora (Brasília) cai na jornada do dia, com a folga? Sem jornada cadastrada = null (não dá para julgar). */
export function dentroDaJornada(lancadaEm: Date, faixas: readonly FaixaJornada[]): boolean | null {
  if (!faixas.length) return null;
  const p = partesBR(lancadaEm);
  const agora = p.hora * 60 + p.minuto;
  // PJ4.2 (decisão 10): a madrugada de uma faixa noturna (22:00–06:00) é da faixa do dia ANTERIOR
  const ontem = faixas.find((x) => x.dias.includes(DIA_DA_SEMANA[(p.diaSemana + 6) % 7]));
  const sOntem = ontem && faixaNoturna(ontem) ? minutosDaHora(ontem.saida) : null;
  if (sOntem !== null && agora <= sOntem + FOLGA_MIN) return true;
  const f = faixas.find((x) => x.dias.includes(DIA_DA_SEMANA[p.diaSemana]));
  if (!f) return false;
  const e = minutosDaHora(f.entrada), s = minutosDaHora(f.saida);
  if (e === null || s === null) return null;
  // A noturna de hoje: da entrada (com a folga) até a meia-noite; a do dia, como sempre
  if (s < e) return agora >= e - FOLGA_MIN;
  return agora >= e - FOLGA_MIN && agora <= s + FOLGA_MIN;
}

/** Distância da posição do app (na hora do lançamento) ao endereço da OS; null = falta um dos dois */
export function distanciaAteOs(pos: { lat: number | null; lng: number | null }, os: { lat: number | null; lng: number | null }): number | null {
  if (pos.lat == null || pos.lng == null || os.lat == null || os.lng == null) return null;
  return haversine(pos.lat, pos.lng, os.lat, os.lng);
}
export const textoDistancia = (km: number | null) => (km === null ? null : `${formatarDistancia(km)} do endereço da OS`);

const diasEntre = (diaA: string, diaB: string) => Math.round((Date.parse(`${diaB}T12:00:00Z`) - Date.parse(`${diaA}T12:00:00Z`)) / 86_400_000);
const chaveBR = (d: Date) => { const p = partesBR(d); return `${p.ano}-${String(p.mes + 1).padStart(2, "0")}-${String(p.dia).padStart(2, "0")}`; };
const moeda = (v: number) => `R$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export interface EntradaSinais {
  temOs: boolean;
  /** A hora do lançamento no aparelho (a antiga: a hora em que chegou) */
  lancadaEm: Date;
  /** O dia da despesa, "AAAA-MM-DD" */
  data: string;
  atividade: AtividadeNoDia | null;
  jornada: readonly FaixaJornada[];
  excesso: { porDespesa: number | null; porDia: number | null };
  /** Outras despesas do mesmo colaborador, mesmo valor, mesma categoria e mesmo dia (não recusadas) */
  duplicadas: number;
  diasAtrasoSinal: number;
  clienteReembolsa: boolean;
  temFoto: boolean;
}

/** Os sinais, na ordem em que a tela mostra (vazio = pode ir na aprovação em massa). */
export function sinaisDaDespesa(e: EntradaSinais): Sinal[] {
  const s: Sinal[] = [];
  const add = (id: SinalId, detalhe: string) => s.push({ id, texto: SINAIS[id], detalhe });
  if (!e.temOs) add("SEM_OS", "Lançada fora de uma OS.");
  if (!e.temFoto) add("SEM_FOTO", "Sem o cupom para conferir.");
  if (e.excesso.porDespesa !== null) add("ACIMA_LIMITE", `O limite da categoria é ${moeda(e.excesso.porDespesa)} por despesa.`);
  if (e.excesso.porDia !== null) add("ACIMA_LIMITE_DIA", `Com as outras do dia, passa de ${moeda(e.excesso.porDia)} na categoria.`);
  if (e.duplicadas > 0) add("POSSIVEL_DUPLICADA", `${e.duplicadas === 1 ? "Outra despesa" : `${e.duplicadas} outras despesas`} do colaborador com o mesmo valor, tipo e dia.`);
  // Fora do horário: longe da atividade (mais que a folga) E fora da jornada. Sem atividade: só a jornada.
  const m = momentoNaAtividade(e.lancadaEm, e.atividade);
  const longeDaAtividade = m.tipo === "SEM_REGISTRO" || ((m.tipo === "ANTES" || m.tipo === "DEPOIS") && m.minutos > FOLGA_MIN);
  const naJornada = dentroDaJornada(e.lancadaEm, e.jornada);
  if (longeDaAtividade && naJornada === false) add("FORA_HORARIO", m.tipo === "SEM_REGISTRO" ? "Lançada fora da jornada do colaborador." : `${textoMomento(m)} e fora da jornada.`);
  const atraso = diasEntre(e.data, chaveBR(e.lancadaEm));
  if (atraso >= e.diasAtrasoSinal) add("LANCADA_DEPOIS", `Lançada ${atraso} dias depois da despesa.`);
  if (e.clienteReembolsa) add("CLIENTE_REEMBOLSA", "O cliente desta OS reembolsa despesas: repasse a ele (nada é faturado sozinho).");
  return s;
}

/** A despesa pode entrar na aprovação/recusa em massa? Só sem NENHUM sinal: com sinal, uma a uma, olhando. */
export const semSinalDeAtencao = (sinais: readonly Sinal[]) => sinais.length === 0;

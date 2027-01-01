/**
 * QUEM PODE IR numa urgência ("Técnicos mais perto" da OS, no Mapa): ao lado da distância, a habilidade (as competências do
 * cadastro no tipo da OS, a mesma trava de quem executa em lib/atividade-tecnicos) e o horário (o que a pessoa tem no dia).
 * Só informa e ordena: ninguém é escalado aqui. Regra pura; os dados vêm de lib/operacao/candidatos-server.
 */
import { DIAS_SEMANA, faixaNoturna, faixasDoColaborador, minutosDaHora } from "@/lib/colaborador/jornada";
import { chaveDiaBR, horaBR } from "@/lib/fuso";
import { motivoDaAusencia } from "@/lib/operacao/ausencia";
import { ordenarPorDistancia, type PontoDaOs } from "@/lib/operacao/mais-perto";
import { frescor } from "@/lib/tecnico/posicao";
import type { AtividadeDoDia } from "@/lib/operacao/atividades-do-dia-server";

export interface Candidato {
  /** Faz o tipo da OS; `null` quando a OS está sem tipo (não há como dizer) */
  competente: boolean | null;
  especialidades: string[];
  /** "férias", "não trabalha no dia" ou "expediente das 06:00 às 12:00"; vazio = trabalhando agora */
  fora: string | null;
  /** O que a pessoa tem agora e em seguida */
  horario: string;
  livre: boolean;
}

type Pessoa = Parameters<typeof motivoDaAusencia>[0];

/** Fora agora, pelo cadastro: a ausência do dia ou o horário da jornada (sem jornada ou com escala, não há como dizer) */
export function foraAgora(p: Pessoa, agora: Date): string | null {
  const dia = chaveDiaBR(agora), motivo = motivoDaAusencia(p, dia);
  if (motivo || p.jornadaEscala) return motivo;
  const semana = DIAS_SEMANA[(new Date(`${dia}T12:00:00Z`).getUTCDay() + 6) % 7];
  const faixas = faixasDoColaborador(p).filter((f) => (f.dias as readonly string[]).includes(semana)), min = minutosDaHora(horaBR(agora))!;
  if (!faixas.length) return null;
  const dentro = faixas.some((f) => { const e = minutosDaHora(f.entrada), s = minutosDaHora(f.saida); return e === null || s === null || (min >= e && (faixaNoturna(f) || min < s)); });
  return dentro ? null : `expediente das ${faixas[0].entrada} às ${faixas[0].saida}`;
}

const ABERTAS = new Set(["PENDENTE", "AGENDADA", "IMPEDIDA"]);

/** "Livre até 15:00", "Em atendimento, previsto até 14:30"… A própria OS da urgência não conta. */
export function horarioAgora(atividades: AtividadeDoDia[], tecnicoId: string, osId: string, agora: Date): { horario: string; livre: boolean } {
  const dele = atividades.filter((a) => a.osId !== osId && a.tecnicoIds.includes(tecnicoId));
  const marcadas = dele.filter((a) => ABERTAS.has(a.situacao) && a.inicio && !a.semHorario && !a.desde).sort((x, y) => x.inicio!.localeCompare(y.inicio!));
  const t = agora.getTime(), proxima = marcadas.find((a) => Date.parse(a.inicio!) > t);
  const depois = proxima ? `; próxima às ${horaBR(proxima.inicio!)}` : "";
  const emCurso = dele.find((a) => a.situacao === "EM_ANDAMENTO" && !a.concluidaEm) ?? dele.find((a) => a.situacao === "EM_DESLOCAMENTO");
  if (emCurso?.situacao === "EM_DESLOCAMENTO") return { horario: `A caminho de outra visita${depois}`, livre: false };
  if (emCurso) {
    const fim = emCurso.iniciadaEm && emCurso.duracaoMin ? Date.parse(emCurso.iniciadaEm) + emCurso.duracaoMin * 60_000 : null;
    const previsto = fim && fim > t ? `, previsto até ${horaBR(new Date(fim))}` : emCurso.iniciadaEm && !emCurso.desde ? ` desde ${horaBR(emCurso.iniciadaEm)}` : "";
    return { horario: `Em atendimento${previsto}${depois}`, livre: false };
  }
  const atrasada = marcadas.find((a) => Date.parse(a.inicio!) <= t);
  if (atrasada) return { horario: `Visita das ${horaBR(atrasada.inicio!)} não iniciada${depois}`, livre: false };
  const semHora = dele.filter((a) => ABERTAS.has(a.situacao) && a.semHorario).length;
  return { horario: `${proxima ? `Livre até ${horaBR(proxima.inicio!)}` : "Livre no resto do dia"}${semHora ? ` (${semHora} sem horário)` : ""}`, livre: true };
}

/** Quem pode ser chamado agora: faz o tipo da OS, está trabalhando e tem posição que ainda diz algo */
export const apto = (c: Candidato | undefined, registradoEm: string, agora: number) =>
  !!c && c.competente !== false && !c.fora && frescor(registradoEm, agora) !== "antiga";

/** Primeiro os aptos, do mais perto ao mais longe; depois os demais, na mesma ordem de distância */
export function ordenarCandidatos<T extends { id: string; nome: string; posicao: { lat: number; lng: number; registradoEm: string } }>(
  lista: T[], ponto: Pick<PontoDaOs, "lat" | "lng">, candidatos: Record<string, Candidato>, agora: number,
): T[] {
  const ok = new Set(lista.filter((t) => apto(candidatos[t.id], t.posicao.registradoEm, agora)));
  return [...ordenarPorDistancia(lista.filter((t) => ok.has(t)), ponto), ...ordenarPorDistancia(lista.filter((t) => !ok.has(t)), ponto)];
}

/**
 * OS HORÁRIOS DA EQUIPE NO DIA (24/12: o encarregado, pelo celular) — regra pura, sem banco e sem React.
 *
 * O Frivo não tem ponto eletrônico. O que existe e é mostrado: a jornada do cadastro, a hora em que a pessoa começou
 * (o deslocamento ou a primeira atividade iniciada no dia), onde está agora e a última conclusão. Serve para acompanhar
 * o dia; não é registro de ponto.
 */
import { DIAS_SEMANA, faixasDoColaborador, minutosDaHora } from "@/lib/colaborador/jornada";
import { chaveDiaBR, horaBR } from "@/lib/fuso";
import type { AtividadeDoDia } from "@/lib/operacao/atividades-do-dia-server";

export interface PessoaDaEquipe {
  id: string; nome: string; statusColaborador?: string | null;
  jornadaFaixas?: unknown; jornadaEntrada?: string | null; jornadaSaida?: string | null; jornadaDias?: readonly string[] | null; jornadaEscala?: string | null;
}
export interface HorarioDaPessoa {
  id: string; nome: string;
  /** "Jornada 07:00 às 16:00", "Escala 12x36", "Férias", "Não trabalha neste dia"; null = sem jornada no cadastro */
  jornada: string | null;
  /** A hora do primeiro sinal do dia ("08:12") */
  comecou: string | null;
  /** A última conclusão, quando nada está em aberto ("16:40") */
  terminou: string | null;
  /** A atividade em que está agora */
  agora: { osId: string; numero: string; cliente: string; desde: string | null } | null;
  visitas: number; concluidas: number;
}
type Visita = Pick<AtividadeDoDia, "osId" | "numero" | "cliente" | "tecnicoIds" | "iniciadaEm" | "concluidaEm" | "deslocamento" | "situacao" | "desde">;

const EM_CURSO = new Set(["EM_DESLOCAMENTO", "EM_ANDAMENTO", "PAUSADA", "IMPEDIDA"]);
const diaSemana = (dia: string) => DIAS_SEMANA[(new Date(`${dia}T12:00:00Z`).getUTCDay() + 6) % 7];

export function textoDaJornada(p: PessoaDaEquipe, dia: string): string | null {
  if (p.statusColaborador === "FERIAS") return "Férias";
  if (p.statusColaborador === "AFASTADO") return "Afastado";
  if (p.jornadaEscala) return `Escala ${p.jornadaEscala}`;
  const faixas = faixasDoColaborador(p);
  if (!faixas.length) return null;
  const f = faixas.filter((x) => x.dias.includes(diaSemana(dia)) && x.entrada && x.saida).sort((a, b) => (minutosDaHora(a.entrada) ?? 0) - (minutosDaHora(b.entrada) ?? 0));
  if (!f.length) return faixas.some((x) => x.dias.length) ? "Não trabalha neste dia" : null;
  return `Jornada ${f.map((x) => `${x.entrada} às ${x.saida}`).join(" e ")}`;
}

export function horariosDaEquipe(pessoas: readonly PessoaDaEquipe[], atividades: readonly Visita[], dia: string): HorarioDaPessoa[] {
  const noDia = (iso: string | null | undefined): iso is string => !!iso && chaveDiaBR(iso) === dia;
  return pessoas.map((p) => {
    const dele = atividades.filter((a) => a.situacao !== "CANCELADA" && a.tecnicoIds.includes(p.id));
    const inicios = dele.flatMap((a) => [a.deslocamento?.de, a.iniciadaEm]).filter(noDia).sort();
    const fins = dele.map((a) => a.concluidaEm).filter(noDia).sort();
    const curso = dele.filter((a) => EM_CURSO.has(a.situacao) && !a.concluidaEm).sort((a, b) => (b.iniciadaEm ?? "").localeCompare(a.iniciadaEm ?? ""))[0] ?? null;
    const emAberto = !!curso || dele.some((a) => a.situacao !== "CONCLUIDA" && !a.concluidaEm);
    return {
      id: p.id, nome: p.nome, jornada: textoDaJornada(p, dia),
      comecou: inicios.length ? horaBR(inicios[0]) : null,
      terminou: !emAberto && fins.length ? horaBR(fins[fins.length - 1]) : null,
      agora: curso ? { osId: curso.osId, numero: curso.numero, cliente: curso.cliente, desde: curso.desde ?? (noDia(curso.iniciadaEm) ? horaBR(curso.iniciadaEm) : null) } : null,
      visitas: dele.length, concluidas: dele.filter((a) => a.situacao === "CONCLUIDA").length,
    };
  });
}

/** A linha de baixo do nome: "Começou às 08:12 · 1 de 3 visitas concluídas" */
export function resumoDoHorario(h: HorarioDaPessoa): string {
  if (!h.visitas) return "Sem visita neste dia";
  const inicio = h.comecou ? `Começou às ${h.comecou}` : h.agora ? null : "Ainda não começou";
  return [inicio, h.terminou && `terminou às ${h.terminou}`, `${h.concluidas} de ${h.visitas} ${h.visitas === 1 ? "visita concluída" : "visitas concluídas"}`].filter(Boolean).join(" · ");
}

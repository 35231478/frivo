/**
 * SUGESTÃO DE HORÁRIO da visita (a gaveta do calendário) — regra pura, sem banco.
 *
 * A visita "sem horário" (o cronograma do PMOC e a obra gravam só o dia) ganha uma SUGESTÃO: o primeiro
 * horário livre do técnico dentro do expediente da empresa naquele dia da semana, contando o tempo de
 * deslocamento entre um cliente e outro quando os dois locais têm coordenadas. A sugestão NUNCA é gravada
 * sozinha: a gaveta mostra "Usar 08:30" e só vale quando a pessoa clica e salva.
 *
 *   • Expediente: o da empresa (Configurações › Horário comercial; sem configurar, a JORNADA_PADRAO de
 *     lib/atendimento/prazo). Dia sem expediente = sem sugestão.
 *   • Ocupado: as outras visitas do técnico no dia, do início até início + duração (sem duração, 60 min).
 *     Visita "sem horário" não ocupa hora nenhuma (o meio-dia dela não é compromisso).
 *   • Deslocamento: distância em linha reta (haversine) ÷ velocidade média urbana, arredondado para cima de
 *     15 em 15 min. Conta do local da visita anterior até este e deste até o da visita seguinte. Sem
 *     coordenadas de um dos lados, não há como estimar: conta zero (e o motivo não fala em deslocamento).
 *   • Os horários andam de 15 em 15 min; hoje, nunca antes de agora.
 */
import { haversine } from "@/lib/geo";
import { horaDeMinutos, type Expediente } from "@/lib/atendimento/prazo";

/** Velocidade média assumida no trânsito urbano (km/h), em linha reta — conservadora de propósito */
export const VELOCIDADE_MEDIA_KMH = 30;
/** Duração assumida de uma visita sem duração cadastrada (min) */
export const DURACAO_PADRAO_MIN = 60;
/** Os horários sugeridos andam de 15 em 15 minutos */
export const PASSO_MIN = 15;

export interface Ponto { lat: number | null | undefined; lng: number | null | undefined }
/** Uma visita do técnico no dia: início em minutos desde a meia-noite (Brasília) */
export interface VisitaOcupada { inicioMin: number; duracaoMin?: number | null; local?: Ponto | null }

export const temCoordenada = (p: Ponto | null | undefined): p is { lat: number; lng: number } =>
  !!p && typeof p.lat === "number" && typeof p.lng === "number" && Number.isFinite(p.lat) && Number.isFinite(p.lng) && !(p.lat === 0 && p.lng === 0);

const paraCima = (min: number, passo = PASSO_MIN) => Math.ceil(min / passo) * passo;

/** Minutos para uma distância em linha reta, de 15 em 15; até 200 m é o mesmo endereço (ou o vizinho): não há o que deslocar */
export const minutosPorDistancia = (km: number, kmh = VELOCIDADE_MEDIA_KMH): number => (km < 0.2 ? 0 : paraCima((km / kmh) * 60));

/** Minutos de deslocamento entre dois locais (0 quando falta coordenada de um deles), de 15 em 15 */
export function minutosDeDeslocamento(de: Ponto | null | undefined, para: Ponto | null | undefined, kmh = VELOCIDADE_MEDIA_KMH): number {
  if (!temCoordenada(de) || !temCoordenada(para)) return 0;
  return minutosPorDistancia(haversine(de.lat, de.lng, para.lat, para.lng), kmh);
}

export interface PedidoDeSugestao {
  /** O expediente daquele dia da semana (null = a empresa não trabalha nesse dia) */
  expediente: Expediente | null;
  /** As outras visitas do técnico no dia (com hora marcada) */
  visitas: readonly VisitaOcupada[];
  /** A duração desta visita (sem ela, 60 min) */
  duracaoMin?: number | null;
  /** O local desta visita (a unidade da OS) */
  local?: Ponto | null;
  /** Não sugerir antes disto (minutos desde a meia-noite): hoje, a hora atual */
  aPartirDeMin?: number | null;
  /** Há técnico definido? Sem técnico, a sugestão é só o começo do expediente livre */
  comTecnico?: boolean;
}

export interface SugestaoDeHorario { hora: string; inicioMin: number; deslocamentoMin: number; motivo: string }

/**
 * O primeiro horário livre (HH:mm) em que a visita inteira cabe dentro do expediente, sem encostar nas
 * outras visitas do técnico (com o deslocamento de ida e o de volta para a seguinte). null = não cabe.
 */
export function sugerirHorario(p: PedidoDeSugestao): SugestaoDeHorario | null {
  const exp = p.expediente;
  if (!exp || exp.fim <= exp.inicio) return null;
  const duracao = p.duracaoMin && p.duracaoMin > 0 ? p.duracaoMin : DURACAO_PADRAO_MIN;
  const ocupadas = [...p.visitas].sort((a, b) => a.inicioMin - b.inicioMin);
  const minimo = Math.max(exp.inicio, paraCima(p.aPartirDeMin ?? 0));

  let livreDesde = exp.inicio;
  let anterior: Ponto | null | undefined = null;
  // Cada intervalo entre visitas (e o último, até o fim do expediente), na ordem do dia
  for (let i = 0; i <= ocupadas.length; i++) {
    const seguinte = ocupadas[i] ?? null;
    const ida = anterior ? minutosDeDeslocamento(anterior, p.local) : 0;
    const volta = seguinte ? minutosDeDeslocamento(p.local, seguinte.local) : 0;
    const inicio = paraCima(Math.max(livreDesde + ida, minimo));
    const limite = seguinte ? seguinte.inicioMin - volta : exp.fim;
    if (inicio + duracao <= Math.min(limite, exp.fim)) {
      return { hora: horaDeMinutos(inicio), inicioMin: inicio, deslocamentoMin: ida, motivo: motivoDa(p, exp, ida) };
    }
    if (!seguinte) break;
    const fimDaSeguinte = seguinte.inicioMin + (seguinte.duracaoMin && seguinte.duracaoMin > 0 ? seguinte.duracaoMin : DURACAO_PADRAO_MIN);
    livreDesde = Math.max(livreDesde, fimDaSeguinte);
    anterior = seguinte.local;
  }
  return null;
}

function motivoDa(p: PedidoDeSugestao, exp: Expediente, deslocamentoMin: number): string {
  const janela = `${horaDeMinutos(exp.inicio)}–${horaDeMinutos(exp.fim)}`;
  const base = p.comTecnico === false
    ? `começo do expediente (${janela}); a visita ainda não tem técnico`
    : `primeiro horário livre do técnico no expediente (${janela})`;
  return deslocamentoMin > 0 ? `${base}; +${deslocamentoMin} min de deslocamento desde a visita anterior` : base;
}

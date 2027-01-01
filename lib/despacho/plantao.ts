/**
 * PLANTÃO (D-75): quem tem, na própria jornada (Equipes › Colaborador), horas fora do expediente da empresa. Regra pura, só
 * para o chamado urgente que chega com a empresa fechada: diz em que horas cada pessoa está de plantão até a próxima abertura.
 *  - a faixa vale pelo que passa do expediente em PLANTAO_MIN ou mais: entrar uma hora antes não é plantão;
 *  - a faixa que passa da meia-noite segue no dia seguinte; o intervalo dela fica de fora;
 *  - no feriado, a jornada do expediente está de folga: só conta a faixa que não se cruza com ele (a da noite, por exemplo);
 *  - a escala em texto livre ("12x36") não diz o dia: não conta.
 */
import { expedienteDoDia, type Expediente, type Jornada } from "@/lib/atendimento/prazo";
import { DURACAO_PADRAO_MIN, PASSO_MIN } from "@/lib/calendario/sugestao-horario";
import { diaDaSemana, proximoDiaUtil, somarDias } from "@/lib/calendario/fila-de-visitas";
import { DIAS_SEMANA, minutosDaHora, type FaixaJornada } from "@/lib/colaborador/jornada";

export const PLANTAO_MIN = 120;
const DIA_MIN = 24 * 60;

/** Um pedaço de um dia, em minutos desde a meia-noite */
export interface TrechoDePlantao { dia: string; inicio: number; fim: number }

export function foraDoExpediente(jornada: Jornada, dia: string, min: number): boolean {
  const e = expedienteDoDia(jornada, dia);
  return !e || min < e.inicio || min >= e.fim;
}

const menos = (trechos: readonly Expediente[], x: Expediente): Expediente[] =>
  trechos.flatMap((t) => [{ inicio: t.inicio, fim: Math.min(t.fim, x.inicio) }, { inicio: Math.max(t.inicio, x.fim), fim: t.fim }]).filter((t) => t.fim > t.inicio);
const cruza = (a: Expediente, b: Expediente) => a.inicio < b.fim && b.inicio < a.fim;

/** As horas de plantão da pessoa, de agora até a empresa abrir; só os pedaços em que cabe uma visita */
export function trechosDePlantao(faixas: readonly FaixaJornada[], jornada: Jornada, hoje: string, agoraMin: number): TrechoDePlantao[] {
  if (!foraDoExpediente(jornada, hoje, agoraMin)) return [];
  const deHoje = expedienteDoDia(jornada, hoje);
  const abre = deHoje && agoraMin < deHoje.inicio ? hoje : proximoDiaUtil(hoje, jornada);
  // Minutos contados da meia-noite de hoje. O dia anterior entra pela faixa que passou da meia-noite
  const r: TrechoDePlantao[] = [];
  const dias = (Date.parse(abre) - Date.parse(hoje)) / 86_400_000, ate = dias * DIA_MIN + (expedienteDoDia(jornada, abre)?.inicio ?? 0);
  for (let n = -1; n <= dias; n++) {
    const dia = somarDias(hoje, n), base = n * DIA_MIN, naLinha = (e: Expediente, b = base): Expediente => ({ inicio: b + e.inicio, fim: b + e.fim });
    const expediente = expedienteDoDia(jornada, dia), deSempre = jornada[diaDaSemana(dia)], seguinte = expedienteDoDia(jornada, somarDias(dia, 1));
    const codigo = DIAS_SEMANA[(diaDaSemana(dia) + 6) % 7];
    for (const f of faixas.filter((x) => x.dias.includes(codigo))) {
      const entrada = minutosDaHora(f.entrada), saida = minutosDaHora(f.saida);
      if (entrada === null || saida === null || saida === entrada) continue;
      const depois = (m: number) => (m < entrada ? m + DIA_MIN : m);
      const faixa = { inicio: entrada, fim: depois(saida) };
      if (!expediente && deSempre && cruza(faixa, deSempre)) continue; // feriado
      let fora = [naLinha(faixa)];
      if (expediente) fora = menos(fora, naLinha(expediente));
      if (seguinte) fora = menos(fora, naLinha(seguinte, base + DIA_MIN));
      fora = fora.filter((t) => t.fim - t.inicio >= PLANTAO_MIN);
      const ii = minutosDaHora(f.intervaloInicio), fi = minutosDaHora(f.intervaloFim);
      if (ii !== null && fi !== null) fora = menos(fora, naLinha({ inicio: depois(ii), fim: depois(fi) }));
      for (const t of fora) for (let d = Math.floor(t.inicio / DIA_MIN); d * DIA_MIN < t.fim; d++) {
        // A meia-noite em ponto é o "sem lugar" da fila: o primeiro horário do dia é o passo seguinte
        const inicio = Math.max(t.inicio, agoraMin, d * DIA_MIN + PASSO_MIN) - d * DIA_MIN, fim = Math.min(Math.min(t.fim, ate) - d * DIA_MIN, DIA_MIN);
        if (d >= 0 && fim - inicio >= DURACAO_PADRAO_MIN) r.push({ dia: somarDias(hoje, d), inicio, fim });
      }
    }
  }
  return r.sort((a, b) => a.dia.localeCompare(b.dia) || a.inicio - b.inicio);
}

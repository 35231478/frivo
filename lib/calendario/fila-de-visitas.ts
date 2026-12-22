/**
 * D-20 (22/12) — as visitas que o cronograma gera para o MESMO técnico no mesmo dia entram em fila, pela duração, dentro
 * do expediente da empresa; o que não cabe passa para o próximo dia com expediente. Regra pura (o servidor lê a jornada,
 * a hora padrão e o que o técnico já tem marcado).
 *
 *   • Começa na hora padrão da agenda (ou no início do expediente, o que vier depois).
 *   • Duração: a da visita; sem ela, DURACAO_PADRAO_MIN (a mesma da sugestão de horário).
 *   • Ocupado: as visitas do técnico que já têm hora; equipe = todos os técnicos da visita livres ao mesmo tempo.
 *   • Visita sem técnico não entra na fila: fica na hora padrão do dia, como sempre.
 *   • Dia sem expediente (o cronograma pode manter o sábado): a fila usa o expediente padrão daquele dia.
 *   • Nada cabe em LIMITE_DIAS dias: fica no dia pedido, na hora padrão (nunca some da agenda).
 */
import { DURACAO_PADRAO_MIN, PASSO_MIN } from "@/lib/calendario/sugestao-horario";
import { JORNADA_PADRAO, type Expediente, type Jornada } from "@/lib/atendimento/prazo";

export const LIMITE_DIAS = 31;

export interface VisitaNaFila { chave: string; dia: string; tecnicos: readonly string[]; duracaoMin?: number | null }
export interface Ocupacao { tecnicoId: string; dia: string; inicioMin: number; duracaoMin?: number | null }
export interface Lugar { dia: string; inicioMin: number; passou: boolean }

const duracao = (m: number | null | undefined) => (m && m > 0 ? m : DURACAO_PADRAO_MIN);
const paraCima = (m: number) => Math.ceil(m / PASSO_MIN) * PASSO_MIN;

const diaDaSemana = (dia: string) => { const [a, m, d] = dia.split("-").map(Number); return new Date(Date.UTC(a, m - 1, d)).getUTCDay(); };
export function somarDias(dia: string, n: number): string {
  const [a, m, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
}
const temAlgum = (j: Jornada) => j.some(Boolean);

/** O expediente do dia: o da jornada; sem expediente nesse dia, o padrão (a fila precisa de um fim) */
function expedienteDo(dia: string, jornada: Jornada): Expediente {
  return jornada[diaDaSemana(dia)] ?? JORNADA_PADRAO[diaDaSemana(dia)] ?? { inicio: 8 * 60, fim: 18 * 60 };
}

/** O próximo dia, depois de `dia`, com expediente na jornada */
export function proximoDiaUtil(dia: string, jornada: Jornada): string {
  const j = temAlgum(jornada) ? jornada : JORNADA_PADRAO;
  for (let i = 1; i <= 7; i++) { const d = somarDias(dia, i); if (j[diaDaSemana(d)]) return d; }
  return somarDias(dia, 1);
}

/**
 * O lugar de cada visita (dia e minuto do dia, em Brasília). As visitas são atendidas na ordem em que vêm: quem chama
 * ordena (dia, depois local). `passou` = foi para outro dia porque o expediente encheu.
 */
export function enfileirarVisitas(visitas: readonly VisitaNaFila[], ocupadas: readonly Ocupacao[], jornada: Jornada, horaPadraoMin: number): Map<string, Lugar> {
  const agenda = new Map<string, { ini: number; fim: number }[]>();
  const chaveDia = (t: string, dia: string) => `${t}|${dia}`;
  const marcar = (t: string, dia: string, ini: number, fim: number) => {
    const k = chaveDia(t, dia);
    agenda.set(k, [...(agenda.get(k) ?? []), { ini, fim }]);
  };
  for (const o of ocupadas) marcar(o.tecnicoId, o.dia, o.inicioMin, o.inicioMin + duracao(o.duracaoMin));

  const r = new Map<string, Lugar>();
  for (const v of visitas) {
    if (!v.tecnicos.length) { r.set(v.chave, { dia: v.dia, inicioMin: horaPadraoMin, passou: false }); continue; }
    const dur = duracao(v.duracaoMin);
    let dia = v.dia;
    let lugar: Lugar | null = null;
    for (let tentativa = 0; tentativa < LIMITE_DIAS && !lugar; tentativa++) {
      const e = expedienteDo(dia, jornada);
      const ocupado = v.tecnicos.flatMap((t) => agenda.get(chaveDia(t, dia)) ?? []).sort((a, b) => a.ini - b.ini);
      let ini = paraCima(Math.max(e.inicio, horaPadraoMin));
      // Pula cada compromisso que cruza; pular um pode cair em cima de outro, então repete até ficar livre
      let mudou = true;
      while (mudou) {
        mudou = false;
        for (const o of ocupado) if (ini < o.fim && o.ini < ini + dur) { ini = paraCima(o.fim); mudou = true; }
      }
      // Cabe no expediente, ou é a primeira do dia (uma visita maior que o expediente não fica rodando para sempre)
      if (ini + dur <= e.fim || (!ocupado.length && ini === paraCima(Math.max(e.inicio, horaPadraoMin)))) lugar = { dia, inicioMin: ini, passou: dia !== v.dia };
      else dia = proximoDiaUtil(dia, jornada);
    }
    if (!lugar) lugar = { dia: v.dia, inicioMin: horaPadraoMin, passou: false };
    for (const t of v.tecnicos) marcar(t, lugar.dia, lugar.inicioMin, lugar.inicioMin + dur);
    r.set(v.chave, lugar);
  }
  return r;
}

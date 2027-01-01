/**
 * D-20 (22/12) — as visitas que o cronograma gera para o MESMO técnico no mesmo dia entram em fila, pela duração, dentro
 * da jornada; o que não cabe passa para o próximo dia útil. Regra pura (o servidor lê jornadas, a hora padrão, a folga e
 * o que o técnico já tem marcado).
 *
 *   • Janela do dia: a jornada do técnico (Equipes › Colaborador), com o intervalo dela; sem jornada cadastrada, o
 *     horário comercial da empresa com o almoço padrão da agenda. Equipe = a janela comum a todos (começa no último
 *     início, termina no primeiro fim) e o almoço de cada um ocupa a hora dele.
 *   • Técnico com jornada que não trabalha naquele dia: a visita vai para o próximo dia útil.
 *   • Começa na hora padrão da agenda (ou no início da janela, o que vier depois).
 *   • Duração: a da visita; sem ela, DURACAO_PADRAO_MIN (a mesma da sugestão de horário).
 *   • Entre dois locais diferentes: o deslocamento estimado pelas coordenadas (o mesmo da sugestão de horário); sem a
 *     coordenada de um deles, a folga padrão da agenda. O mesmo local, nada.
 *   • Visita sem técnico não entra na fila: fica na hora padrão do dia, como sempre.
 *   • Dia sem expediente (o cronograma pode manter o sábado): a fila usa o expediente padrão daquele dia.
 *   • Visita maior que a janela inteira: fica no dia pedido, no início da janela (nunca roda para sempre).
 *   • Visita com `limites` (a do PMOC: a vigência do plano) nunca sai deles: o próximo dia útil que passaria do fim vira o
 *     dia útil anterior ao pedido.
 *   • Nada cabe em LIMITE_DIAS dias: fica no dia pedido, na hora padrão (nunca some da agenda).
 */
import { z } from "zod";
import { DURACAO_PADRAO_MIN, PASSO_MIN, minutosDeDeslocamento, temCoordenada } from "@/lib/calendario/sugestao-horario";
import { expedienteDoDia, JORNADA_PADRAO, type Expediente, type Jornada } from "@/lib/atendimento/prazo";

export const LIMITE_DIAS = 31;
/** Folga entre dois locais diferentes quando falta coordenada (min); a empresa troca em Horário comercial */
export const FOLGA_PADRAO_MIN = 30;

/** O local da visita: a unidade da OS (id para saber se é o mesmo lugar; coordenadas para o deslocamento) */
export interface LocalDaVisita { id: string; lat?: number | null; lng?: number | null }
export interface VisitaNaFila { chave: string; dia: string; tecnicos: readonly string[]; duracaoMin?: number | null; local?: LocalDaVisita | null; /** Entre estes dias, inclusive */ limites?: { de: string; ate: string }; /** No lugar da jornada dos técnicos (o plantão) */ janela?: Janela }
export interface Ocupacao { tecnicoId: string; dia: string; inicioMin: number; duracaoMin?: number | null; local?: LocalDaVisita | null }
export interface Lugar { dia: string; inicioMin: number; passou: boolean }
/** A janela de um técnico num dia da semana: início, fim e o intervalo (almoço), em minutos desde a meia-noite */
export interface Janela { inicio: number; fim: number; almoco?: Expediente | null }

export interface OpcoesDaFila {
  /**
   * A janela do técnico no dia da semana (0 = domingo): undefined = sem jornada cadastrada (vale a da empresa);
   * null = tem jornada e não trabalha nesse dia.
   */
  janelaDoTecnico?: (tecnicoId: string, diaDaSemana: number) => Janela | null | undefined;
  /** O almoço de quem não tem intervalo na jornada (null = sem almoço) */
  almocoPadrao?: Expediente | null;
  /** Minutos entre dois locais diferentes quando falta coordenada */
  folgaMin?: number;
  /** Cada visita é uma pergunta à parte ("e se fosse esta pessoa?"): o lugar de uma não ocupa a agenda da outra */
  cadaUmaSozinha?: boolean;
}

const duracao = (m: number | null | undefined) => (m && m > 0 ? m : DURACAO_PADRAO_MIN);
const paraCima = (m: number) => Math.ceil(m / PASSO_MIN) * PASSO_MIN;

export const diaDaSemana = (dia: string) => { const [a, m, d] = dia.split("-").map(Number); return new Date(Date.UTC(a, m - 1, d)).getUTCDay(); };
export function somarDias(dia: string, n: number): string {
  const [a, m, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
}
const temAlgum = (j: Jornada) => j.some(Boolean);

/** O expediente do dia: o da jornada; sem expediente nesse dia, o padrão (a fila precisa de um fim) */
function expedienteDo(dia: string, jornada: Jornada): Expediente {
  return expedienteDoDia(jornada, dia) ?? jornada[diaDaSemana(dia)] ?? JORNADA_PADRAO[diaDaSemana(dia)] ?? { inicio: 8 * 60, fim: 18 * 60 };
}

/** O próximo dia, depois de `dia` (ou antes, com `passo` -1), com expediente na jornada */
export function proximoDiaUtil(dia: string, jornada: Jornada, passo: 1 | -1 = 1): string {
  const j = temAlgum(jornada) ? jornada : JORNADA_PADRAO;
  for (let i = 1; i <= 60; i++) { const d = somarDias(dia, i * passo); if (expedienteDoDia(j, d)) return d; }
  return somarDias(dia, passo);
}

/** Minutos para ir de um local a outro: o mesmo local, nada; com as duas coordenadas, o estimado; sem, a folga */
export function minutosEntreLocais(de: LocalDaVisita | null | undefined, para: LocalDaVisita | null | undefined, folgaMin: number): number {
  if (de && para && de.id === para.id) return 0;
  const a = de ? { lat: de.lat, lng: de.lng } : null, b = para ? { lat: para.lat, lng: para.lng } : null;
  if (temCoordenada(a) && temCoordenada(b)) return minutosDeDeslocamento(a, b);
  return folgaMin;
}

interface Compromisso { ini: number; fim: number; local: LocalDaVisita | null; pausa: boolean }

/**
 * O lugar de cada visita (dia e minuto do dia, em Brasília). As visitas são atendidas na ordem em que vêm: quem chama
 * ordena (dia, depois local). `passou` = foi para outro dia porque a jornada encheu.
 */
export function enfileirarVisitas(
  visitas: readonly VisitaNaFila[], ocupadas: readonly Ocupacao[], jornada: Jornada, horaPadraoMin: number, op: OpcoesDaFila = {},
): Map<string, Lugar> {
  const folga = op.folgaMin ?? FOLGA_PADRAO_MIN;
  const almocoPadrao = op.almocoPadrao === undefined ? null : op.almocoPadrao;
  const agenda = new Map<string, Compromisso[]>();
  const chaveDia = (t: string, dia: string) => `${t}|${dia}`;
  const marcar = (t: string, dia: string, c: Compromisso) => { const k = chaveDia(t, dia); agenda.set(k, [...(agenda.get(k) ?? []), c]); };
  for (const o of ocupadas) marcar(o.tecnicoId, o.dia, { ini: o.inicioMin, fim: o.inicioMin + duracao(o.duracaoMin), local: o.local ?? null, pausa: false });

  /** A janela de um técnico no dia (null = não trabalha nesse dia) */
  const janelaDe = (t: string, dia: string): Janela | null => {
    const propria = op.janelaDoTecnico?.(t, diaDaSemana(dia));
    if (propria === null) return null;
    if (propria) return propria;
    return { ...expedienteDo(dia, jornada), almoco: almocoPadrao };
  };

  const r = new Map<string, Lugar>();
  for (const v of visitas) {
    if (!v.tecnicos.length) { r.set(v.chave, { dia: v.dia, inicioMin: horaPadraoMin, passou: false }); continue; }
    const dur = duracao(v.duracaoMin);
    const local = v.local ?? null;
    let dia = v.dia;
    let lugar: Lugar | null = null;
    // Para a frente até o fim dos limites; daí, para trás a partir do dia pedido. Sem dia que sirva, `dia` fica vazio
    let passo: 1 | -1 = 1;
    const outroDia = () => {
      let d = proximoDiaUtil(dia, jornada, passo);
      if (v.limites && passo === 1 && d > v.limites.ate) { passo = -1; d = proximoDiaUtil(v.dia, jornada, passo); }
      return v.limites && d < v.limites.de ? "" : d;
    };
    for (let tentativa = 0; tentativa < LIMITE_DIAS && !lugar && dia; tentativa++) {
      const janelas = v.janela ? [v.janela] : v.tecnicos.map((t) => janelaDe(t, dia));
      if (janelas.some((j) => !j)) { dia = outroDia(); continue; }
      const inicio = Math.max(...janelas.map((j) => j!.inicio)), fim = Math.min(...janelas.map((j) => j!.fim));
      const primeiro = paraCima(Math.max(inicio, horaPadraoMin));
      // Visita maior que a janela comum: não cabe em dia nenhum; fica no dia pedido, no começo da janela
      if (dur > fim - inicio) { lugar = { dia: v.dia, inicioMin: primeiro, passou: false }; break; }
      const ocupado: Compromisso[] = [
        ...v.tecnicos.flatMap((t) => agenda.get(chaveDia(t, dia)) ?? []),
        ...janelas.flatMap((j) => (j!.almoco ? [{ ini: j!.almoco.inicio, fim: j!.almoco.fim, local: null, pausa: true }] : [])),
      ].sort((a, b) => a.ini - b.ini);
      let ini = primeiro;
      // Pula cada compromisso que cruza, com o caminho de ida e o de volta; pular um pode cair em cima de outro, então
      // repete até ficar livre
      let mudou = true;
      while (mudou) {
        mudou = false;
        for (const o of ocupado) {
          const antes = o.pausa ? 0 : minutosEntreLocais(o.local, local, folga);
          const depois = o.pausa ? 0 : minutosEntreLocais(local, o.local, folga);
          if (ini < o.fim + antes && o.ini < ini + dur + depois) { ini = paraCima(o.fim + antes); mudou = true; }
        }
      }
      if (ini + dur <= fim) lugar = { dia, inicioMin: ini, passou: dia !== v.dia };
      else dia = outroDia();
    }
    if (!lugar) lugar = { dia: v.dia, inicioMin: horaPadraoMin, passou: false };
    if (!op.cadaUmaSozinha) for (const t of v.tecnicos) marcar(t, lugar.dia, { ini: lugar.inicioMin, fim: lugar.inicioMin + dur, local, pausa: false });
    r.set(v.chave, lugar);
  }
  return r;
}

/** O dia da semana da fila (0 = domingo) no código da jornada do colaborador */
const CODIGO_DIA = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SAB"] as const;

/**
 * A janela de um técnico no dia da semana, pela jornada dele (Equipes › Colaborador): undefined = sem jornada que dê
 * para contar (vazia, em escala ou noturna: vale a da empresa); null = não trabalha nesse dia. Sem intervalo na faixa,
 * o almoço padrão da agenda.
 */
export function janelaDaJornada(
  faixas: readonly { dias: readonly string[]; entrada: string; saida: string; intervaloInicio: string | null; intervaloFim: string | null }[],
  dia: number, almocoPadrao: Expediente | null,
): Janela | null | undefined {
  const emMin = (h: string | null) => { const m = /^(\d{2}):(\d{2})$/.exec((h ?? "").trim()); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
  const validas = faixas.filter((f) => { const e = emMin(f.entrada), s = emMin(f.saida); return e !== null && s !== null && s > e; });
  if (!validas.length || validas.length !== faixas.length) return undefined;
  const f = validas.find((x) => x.dias.includes(CODIGO_DIA[dia]));
  if (!f) return null;
  const ii = emMin(f.intervaloInicio), fi = emMin(f.intervaloFim);
  return { inicio: emMin(f.entrada)!, fim: emMin(f.saida)!, almoco: ii !== null && fi !== null && fi > ii ? { inicio: ii, fim: fi } : almocoPadrao };
}

const HORA_FILA = /^([01]\d|2[0-3]):[0-5]\d$/;
/** O almoço padrão não toma o expediente: com o dia inteiro nele, nenhuma visita caberia na fila */
export const ALMOCO_MAX_MIN = 180;
const minutosDaHora = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3));
/** Configurações › Horário comercial › Agenda: a folga entre locais e o almoço padrão (os dois ou nenhum) */
export const filaDaAgendaSchema = z.object({
  folgaMin: z.number({ invalid_type_error: "Informe a folga em minutos." }).int("Informe a folga em minutos inteiros.").min(0, "A folga não pode ser negativa. Informe zero ou mais.").max(240, "A folga vai até 240 minutos."),
  almocoInicio: z.string().regex(HORA_FILA, "Informe o início do almoço no formato hh:mm.").nullable(),
  almocoFim: z.string().regex(HORA_FILA, "Informe o fim do almoço no formato hh:mm.").nullable(),
}).superRefine((d, ctx) => {
  if (!d.almocoInicio !== !d.almocoFim) ctx.addIssue({ code: "custom", path: [d.almocoInicio ? "almocoFim" : "almocoInicio"], message: "Informe o início e o fim do almoço, ou deixe os dois vazios." });
  else if (d.almocoInicio && d.almocoFim && d.almocoFim <= d.almocoInicio) ctx.addIssue({ code: "custom", path: ["almocoFim"], message: "O fim do almoço vem depois do início." });
  else if (d.almocoInicio && d.almocoFim && minutosDaHora(d.almocoFim) - minutosDaHora(d.almocoInicio) > ALMOCO_MAX_MIN) ctx.addIssue({ code: "custom", path: ["almocoFim"], message: "O almoço vai até 3 horas." });
});
export type FilaDaAgenda = z.infer<typeof filaDaAgendaSchema>;

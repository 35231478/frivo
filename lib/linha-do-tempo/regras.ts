/**
 * LINHA DO TEMPO (Operações) — regras puras, sem banco e sem React. Uma linha por técnico, as horas do dia no eixo,
 * cada atividade como uma barra na cor da situação (lib/operacao/situacao) e, antes dela, a barra cinza do
 * deslocamento quando o técnico tocou "A caminho".
 *
 *  - A barra: começou → do início real até a conclusão (ou até agora, se ainda corre); não começou → do horário
 *    agendado até + a duração (sem duração, 60 min: a mesma regra da sugestão de horário da Agenda).
 *  - O eixo: das 6h às 18h (como o Field) e cresce para caber toda atividade e o "agora" do dia.
 *  - Barras que se cruzam na mesma linha descem para uma faixa a mais (nada fica escondido atrás de outra).
 *  - Arrastar anda de 15 em 15 minutos.
 *  - CONFLITO: o horário novo encosta em outra visita com hora marcada do técnico (a mesma ocupação da sugestão de
 *    horário da gaveta: início até início + duração). A tela avisa na confirmação e o servidor só move com o
 *    "mover mesmo assim".
 */
import { DURACAO_PADRAO_MIN, PASSO_MIN } from "@/lib/calendario/sugestao-horario";
import { chaveDiaBR, partesBR } from "@/lib/fuso";

export { DURACAO_PADRAO_MIN, PASSO_MIN };

/** As recusas do mover (a da OS fechada é a mesma do arrastar da Agenda) */
export const MSG_OS_FECHADA = "Não é possível reagendar OS concluída ou cancelada.";
export const MSG_JA_COMECOU = "Atividade já iniciada não muda de horário aqui. Abra a OS para ajustar.";
export const MSG_SEM_TECNICO = "Solte a atividade na linha de um técnico.";

/** O eixo padrão (horas cheias) */
export const HORA_INICIAL_PADRAO = 6;
export const HORA_FINAL_PADRAO = 18;
/** Zoom: quantas vezes a largura da tela o dia ocupa (1 = cabe inteiro) */
export const NIVEIS_ZOOM = [1, 1.5, 2, 3] as const;

/** Minutos desde a meia-noite de Brasília do `dia` ("AAAA-MM-DD"); antes do dia = 0, depois = 1440 */
export function minutosNoDia(instante: string | Date, dia: string): number {
  const chave = chaveDiaBR(instante);
  if (chave < dia) return 0;
  if (chave > dia) return 24 * 60;
  const p = partesBR(instante);
  return p.hora * 60 + p.minuto;
}

export interface BarraBase {
  inicio: string | null;
  semHorario: boolean;
  duracaoMin: number | null;
  iniciadaEm: string | null;
  concluidaEm: string | null;
  situacao: string;
  deslocamento: { de: string; ate: string | null } | null;
}

export interface Intervalo { ini: number; fim: number }

const CORRENDO = ["EM_ANDAMENTO", "IMPEDIDA"];

/** Onde a barra fica no dia (minutos). null = visita "sem horário" ainda não começada (vai para a faixa "Sem horário") */
export function intervaloDaBarra(a: BarraBase, dia: string, agora: Date): Intervalo | null {
  const dur = a.duracaoMin && a.duracaoMin > 0 ? a.duracaoMin : DURACAO_PADRAO_MIN;
  // A execução real cobre o dia? (dia em que começou .. dia em que terminou, ou ainda aberta). Só posição da barra, não é prazo.
  const diaQueTerminou = a.concluidaEm ? chaveDiaBR(a.concluidaEm) : null;
  if (a.iniciadaEm && chaveDiaBR(a.iniciadaEm) <= dia && (diaQueTerminou === null || dia <= diaQueTerminou)) {
    const ini = minutosNoDia(a.iniciadaEm, dia);
    const fimReal = a.concluidaEm ? minutosNoDia(a.concluidaEm, dia)
      : CORRENDO.includes(a.situacao) ? minutosNoDia(agora, dia) : ini + dur;
    return { ini, fim: Math.min(24 * 60, Math.max(fimReal, ini + PASSO_MIN)) };
  }
  if (!a.inicio || a.semHorario) return null;
  const ini = minutosNoDia(a.inicio, dia);
  return { ini, fim: Math.min(24 * 60, ini + dur) };
}

/** A barra cinza do deslocamento (minutos); sem "A caminho" no dia, null. Ainda a caminho: vai até agora */
export function intervaloDoDeslocamento(a: BarraBase, dia: string, agora: Date): Intervalo | null {
  if (!a.deslocamento) return null;
  const ini = minutosNoDia(a.deslocamento.de, dia);
  const fim = minutosNoDia(a.deslocamento.ate ?? agora, dia);
  return fim > ini ? { ini, fim } : null;
}

/** O eixo do dia: 6h–18h, crescendo para caber todo intervalo e o agora (se o dia é hoje) */
export function faixaDeHoras(intervalos: Intervalo[], dia: string, agora: Date): { de: number; ate: number } {
  let de = HORA_INICIAL_PADRAO, ate = HORA_FINAL_PADRAO;
  const todos = [...intervalos];
  if (chaveDiaBR(agora) === dia) { const m = minutosNoDia(agora, dia); todos.push({ ini: m, fim: m }); }
  for (const i of todos) {
    de = Math.min(de, Math.floor(i.ini / 60));
    ate = Math.max(ate, Math.ceil(i.fim / 60));
  }
  return { de: Math.max(0, de), ate: Math.min(24, Math.max(ate, de + 1)) };
}

/** Distribui as barras de UMA linha em faixas: a que cruza com outra desce. Devolve a faixa de cada id e o total */
export function faixasDaLinha(barras: { id: string; ini: number; fim: number }[]): { faixa: Map<string, number>; total: number } {
  const fins: number[] = [];
  const faixa = new Map<string, number>();
  for (const b of [...barras].sort((x, y) => x.ini - y.ini || x.fim - y.fim)) {
    let f = fins.findIndex((fim) => fim <= b.ini);
    if (f < 0) { f = fins.length; fins.push(b.fim); } else fins[f] = b.fim;
    faixa.set(b.id, f);
  }
  return { faixa, total: Math.max(1, fins.length) };
}

/** Arredonda para o passo de 15 min, dentro do dia */
export function encaixar(minutos: number, passo = PASSO_MIN): number {
  return Math.min(24 * 60 - passo, Math.max(0, Math.round(minutos / passo) * passo));
}

/** "HH:mm" de minutos */
export function horaDe(minutos: number): string {
  return `${String(Math.floor(minutos / 60)).padStart(2, "0")}:${String(minutos % 60).padStart(2, "0")}`;
}

export interface VisitaMarcada { id: string; inicioMin: number; duracaoMin: number | null; rotulo: string }

/**
 * As visitas que o novo horário [ini, ini + duração) cruza. Encostar (uma termina quando a outra começa) não é
 * conflito. Sem duração, 60 min — dos dois lados.
 */
export function conflitosNoHorario(outras: VisitaMarcada[], iniMin: number, duracaoMin: number | null): VisitaMarcada[] {
  const fim = iniMin + (duracaoMin && duracaoMin > 0 ? duracaoMin : DURACAO_PADRAO_MIN);
  return outras.filter((o) => {
    const oFim = o.inicioMin + (o.duracaoMin && o.duracaoMin > 0 ? o.duracaoMin : DURACAO_PADRAO_MIN);
    return o.inicioMin < fim && iniMin < oFim;
  });
}

/** "OS-0147 às 09:00" — como o conflito aparece na confirmação */
export function textoDoConflito(c: VisitaMarcada): string {
  return `${c.rotulo} às ${horaDe(c.inicioMin)}`;
}

/** O dia seguinte/anterior ("AAAA-MM-DD") */
export function somarDia(dia: string, delta: number): string {
  const [a, m, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + delta)).toISOString().slice(0, 10);
}

/**
 * O técnico que entra no lugar de quem estava na linha de origem. A atividade com equipe: só aquela pessoa troca
 * (os demais ficam); era o responsável, o novo vira o responsável. Da linha "Sem técnico": o novo é o único.
 */
/** VO-44: a visita mudou depois que a tela de quem arrastou abriu (outra pessoa a passou para outro dia ou técnico) */
export const MSG_LINHA_MUDOU = "Esta atividade foi alterada por outra pessoa. A Linha do tempo foi atualizada; arraste de novo.";

/**
 * VO-44: a tela estava velha? A Linha do tempo só move dentro do dia; a barra saiu da linha `de` (null = "Sem técnico").
 * Se a visita já está noutro dia, ou `de` não é mais de quem executa (ou a "Sem técnico" já tem alguém), a tela mudou.
 */
export function telaVelha(atual: { diaAtual: string | null; executores: readonly string[] }, pedido: { dia: string; de: string | null }): boolean {
  if (atual.diaAtual && atual.diaAtual !== pedido.dia) return true;
  return pedido.de ? !atual.executores.includes(pedido.de) : atual.executores.length > 0;
}

export function trocaDeTecnico(atual: { tecnicoIds: string[]; responsavelId: string | null }, de: string | null, para: string): { tecnicoIds: string[]; responsavelId: string } {
  if (!de || !atual.tecnicoIds.includes(de)) {
    const ids = atual.tecnicoIds.includes(para) ? atual.tecnicoIds : [para, ...atual.tecnicoIds];
    return { tecnicoIds: ids, responsavelId: atual.responsavelId && ids.includes(atual.responsavelId) ? atual.responsavelId : para };
  }
  const ids = [...new Set(atual.tecnicoIds.map((t) => (t === de ? para : t)))];
  const resp = !atual.responsavelId || atual.responsavelId === de ? para : atual.responsavelId;
  return { tecnicoIds: ids, responsavelId: ids.includes(resp) ? resp : para };
}

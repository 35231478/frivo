/**
 * PORTAL DO CLIENTE, RODADA 3 (PR 1): o Início e os Chamados nas palavras do cliente. Regras puras, sem banco:
 *  - a NATUREZA da OS: CHAMADO (o que o cliente abriu e a corretiva) ou VISITA programada (preventiva, PMOC,
 *    recorrente de contrato). Cada OS é uma das duas, nunca as duas: não aparece duas vezes no Início;
 *  - o TÍTULO: o tipo de serviço, o local e o equipamento; o número da OS fica secundário;
 *  - o ESTADO para o cliente: ponto de cor e rótulo (docs/padrao-visual-app-tecnico.md, regra 3);
 *  - "Precisa de você": o que pede uma ação do cliente, uma linha por item.
 * Nada fixo por empresa: os tipos de OS de visita vêm da configuração da própria empresa (contrato e PMOC).
 */
import { ehPreventivaDoCronograma } from "@/lib/pmoc-ocorrencias-auto";
import type { APagarDaFatura } from "@/lib/financeiro/retencoes";
import type { TomLinha } from "@/lib/tecnico/linha-os";
import type { EstadoConformidade } from "@/lib/portal/conformidade";
import { chaveDiaBR, chaveDiaCivil, horaBR } from "@/lib/fuso";
import { tituloDoOrcamentoParaOCliente } from "@/lib/orcamentos/proposta";

/* ───────── natureza: chamado ou visita programada ───────── */

export type NaturezaOs = "chamado" | "visita";

export interface OsParaNatureza {
  origem: string;
  periodoRecorrencia: string | null;
  /** A OS executa o cronograma do PMOC (tem execução do plano) */
  temExecucaoPmoc: boolean;
  /** Os tipos de OS das atividades (não canceladas) */
  tipoOsIds: string[];
}

/**
 * Chamado ou visita programada:
 *  1. aberto pelo cliente (portal, QR Code, WhatsApp): chamado, seja qual for o tipo de OS;
 *  2. recorrente de contrato ou preventiva do PMOC: visita;
 *  3. todas as atividades com um tipo de OS que a empresa usa na recorrência do contrato ou no cronograma do PMOC
 *     (`tiposDeVisita`): visita (a preventiva avulsa lançada pelo escritório);
 *  4. o resto (a corretiva, a instalação, a OS sem tipo): chamado.
 */
export function naturezaDaOs(os: OsParaNatureza, tiposDeVisita: ReadonlySet<string>): NaturezaOs {
  if (os.origem === "PORTAL_CLIENTE" || os.origem === "WHATSAPP") return "chamado";
  if (os.origem === "RECORRENTE" || ehPreventivaDoCronograma(os)) return "visita";
  if (os.tipoOsIds.length > 0 && os.tipoOsIds.every((t) => tiposDeVisita.has(t))) return "visita";
  return "chamado";
}

/* ───────── título: serviço, local, equipamento ───────── */

const LIMITE_SERVICO = 60;

/**
 * O tipo de serviço, como o cliente entende:
 *  1. os tipos de OS das atividades ("Manutenção preventiva");
 *  2. sem tipo ainda (o chamado à espera do aceite): o tipo do problema que o próprio cliente escolheu;
 *  3. sem os dois: a 1ª linha da descrição, sem a etiqueta "[tipo do problema]" e até o primeiro travessão
 *     (a OS do plano é escrita "Serviço — Plano — Cliente").
 * Nunca inventa: sem nada disso, null (a tela mostra o número).
 */
export function servicoParaOCliente(o: { tipos: (string | null | undefined)[]; tipoProblema?: string | null; descricao?: string | null }): string | null {
  const nomes = [...new Set(o.tipos.map((t) => (t ?? "").trim()).filter(Boolean))];
  if (nomes.length) return nomes.join(", ");
  const problema = o.tipoProblema?.trim();
  if (problema) return problema;
  const linha = (o.descricao ?? "").split("\n")[0].replace(/^\s*\[[^\]]*\]\s*/, "");
  // A OS que nasce do orçamento aprovado é escrita "Serviço (orçamento ORC-30027)": o código é do escritório
  const texto = linha.split(/\s+[—–]\s+/)[0].replace(/\s*\(orçamento [^()]*\)\s*$/i, "").replace(/\s+/g, " ").trim();
  if (!texto) return null;
  return texto.length > LIMITE_SERVICO ? `${texto.slice(0, LIMITE_SERVICO - 1).trimEnd()}…` : texto;
}

/**
 * PC-08: a descrição como o cliente escreveu. O chamado do portal grava "[Tipo do problema] texto" (para o escritório);
 * para o cliente o tipo já está no título ou nos detalhes, então o prefixo sai.
 */
export function descricaoParaOCliente(descricao: string, tipoProblema?: string | null): string {
  const tipo = tipoProblema?.trim();
  if (!tipo) return descricao;
  const prefixo = `[${tipo}]`;
  return descricao.startsWith(prefixo) ? descricao.slice(prefixo.length).trimStart() : descricao;
}

/**
 * Onde: o local (a unidade) e o equipamento, cada um no seu espaço (sem "·"). O equipamento é o do chamado; na
 * visita com vários equipamentos, a contagem ("8 equip.").
 */
export function ondeDoServico(o: { unidade: string | null; equipamento: string | null; equipamentos: number }): string[] {
  const equip = o.equipamento ?? (o.equipamentos > 0 ? `${o.equipamentos} equip.` : null);
  return [o.unidade, equip].map((t) => t?.trim()).filter((t): t is string => !!t);
}

/* ───────── estado para o cliente ───────── */

const ROTULO_STATUS: Record<string, string> = {
  ABERTA: "Aberta",
  AGUARDANDO_ATENDIMENTO: "Aguardando atendimento",
  AGENDADA: "Agendada",
  EM_ANDAMENTO: "Em execução",
  PAUSADA: "Pausada",
  AGUARDANDO_PECA: "Aguardando peça",
  CONCLUIDA: "Concluída",
  CANCELADA: "Cancelada",
};

export const STATUS_ENCERRADOS: ReadonlySet<string> = new Set(["CONCLUIDA", "CANCELADA"]);
const EM_EXECUCAO: ReadonlySet<string> = new Set(["EM_ANDAMENTO", "PAUSADA", "AGUARDANDO_PECA"]);

/**
 * O estado em ponto de cor e rótulo. A visita marcada que ficou para trás (agendada ou aguardando atendimento, com o
 * dia previsto já passado) é "A reagendar", em âmbar: o atraso não some, mas não é o vermelho de "atrasada" (que é
 * prazo do escritório, não agenda).
 */
export function estadoParaOCliente(status: string, visitaPassou: boolean): { tom: TomLinha; rotulo: string } {
  if (visitaPassou && (status === "AGENDADA" || status === "AGUARDANDO_ATENDIMENTO")) return { tom: "andamento", rotulo: "A reagendar" };
  const rotulo = ROTULO_STATUS[status] ?? status;
  if (status === "CONCLUIDA") return { tom: "concluida", rotulo };
  if (status === "CANCELADA") return { tom: "cancelada", rotulo };
  if (EM_EXECUCAO.has(status)) return { tom: "andamento", rotulo };
  return { tom: "a-fazer", rotulo };
}

/** O deslocamento: a OS ainda está "Agendada" no sistema, mas o cliente vê o técnico a caminho */
export const ESTADO_A_CAMINHO: { tom: TomLinha; rotulo: string } = { tom: "deslocamento", rotulo: "Técnico a caminho" };

/* ───────── a OS como o portal mostra ───────── */

export interface OsDoPortal {
  id: string;
  /** O número que o cliente conhece: o do chamado (CHM-2) ou o da OS */
  numero: string;
  natureza: NaturezaOs;
  servico: string | null;
  onde: string[];
  /** O local da OS (filtro de local na lista de chamados) */
  localId: string | null;
  status: string;
  estado: { tom: TomLinha; rotulo: string };
  /** O dia da visita ("AAAA-MM-DD", dia civil de Brasília) */
  visita: string | null;
  /** A hora da visita ("14:00") só quando foi marcada de verdade; a visita "sem horário" (PMOC, obra) fica null */
  visitaHora: string | null;
  visitaPassou: boolean;
  /** O técnico tocou "A caminho" há pouco e o atendimento não começou (`caminhoValendo`) */
  aCaminho?: boolean;
  /** O dia da abertura ("AAAA-MM-DD") */
  aberto: string;
  /** A 1ª linha da descrição (pesquisa e apoio) */
  descricao: string;
}

/** Por quantas horas o toque "A caminho" vale: depois disso, sem início, a visita não aconteceu (e a remarcada não herda o toque) */
export const HORAS_A_CAMINHO = 12;

/** Varredura 23/12: o toque "A caminho" ainda responde "onde está o técnico"? O Início, os Chamados e a linha do tempo usam esta regra */
export function caminhoValendo(quando: Date | null | undefined, agora: Date = new Date()): boolean {
  if (!quando) return false;
  const horas = (agora.getTime() - quando.getTime()) / 3_600_000;
  // O relógio do aparelho pode estar um pouco adiantado; um toque de outro dia futuro não vale
  return horas > -1 && horas < HORAS_A_CAMINHO;
}

/** O que importa de uma atividade para achar a visita da OS */
export interface AtividadeAgendada { dataAgendada: Date | null; semHorario: boolean; iniciadaEm: Date | null }

/**
 * A visita da OS (rodada 3): a próxima atividade agendada que ainda não começou; sem próxima, a última agendada (a que
 * aconteceu). A Linha do tempo, o Início e os Chamados usam esta, uma só.
 */
export function visitaDaOs<T extends AtividadeAgendada>(atividades: readonly T[], agora: Date = new Date()): T | null {
  const agendadas = atividades.filter((a) => a.dataAgendada).sort((a, b) => a.dataAgendada!.getTime() - b.dataAgendada!.getTime());
  return agendadas.find((a) => a.dataAgendada!.getTime() >= agora.getTime() && !a.iniciadaEm) ?? agendadas[agendadas.length - 1] ?? null;
}

/**
 * A visita tem hora de verdade? Não na visita "sem horário" (o meio-dia que o cronograma do PMOC e a obra gravam só
 * para ter um instante, o mesmo conceito do calendário) nem na OS sem atividade (a previsão é só do dia).
 */
export function temHoraMarcada(visita: AtividadeAgendada | null): visita is AtividadeAgendada & { dataAgendada: Date } {
  return !!visita?.dataAgendada && !visita.semHorario;
}

/** A visita como o cliente vê: o dia, a hora (só quando marcada de verdade) e se ela ficou para trás */
export interface VisitaDoCliente<T> { dia: string | null; hora: string | null; passou: boolean; atividade: T | null }

/**
 * O dia da visita, um só em todo o portal (Início, Chamados, Agenda, Locais e o detalhe): o da AGENDA.
 *  1. a próxima atividade marcada, de hoje em diante, que não começou;
 *  2. sem ela, a previsão da OS, se ainda não passou (a OS sem atividade, ou remarcada só pela data);
 *  3. sem as duas, a última marcada (a que aconteceu, ou a que ficou para trás: `passou`).
 * Antes só a previsão valia, e ela não muda quando a visita é marcada ou remarcada dentro da OS: o chamado dizia o dia e
 * a hora, o Início dizia "Aguardando agendamento" e a visita não entrava na Agenda.
 */
export function visitaParaOCliente<T extends AtividadeAgendada & { status?: string }>(atividades: readonly T[], previsao: Date | null, agora: Date = new Date()): VisitaDoCliente<T> {
  const hoje = chaveDiaBR(agora);
  const marcadas = atividades.filter((a) => a.dataAgendada).sort((a, b) => a.dataAgendada!.getTime() - b.dataAgendada!.getTime());
  const espera = marcadas.filter((a) => !a.iniciadaEm && a.status !== "CONCLUIDA");
  const diaDe = (a: T) => chaveDiaBR(a.dataAgendada!);
  const prevista = previsao ? chaveDiaCivil(previsao) : null;
  const proxima = espera.find((a) => diaDe(a) >= hoje);
  const ultima = espera[espera.length - 1] ?? marcadas[marcadas.length - 1];
  const dia = proxima ? diaDe(proxima) : prevista && prevista >= hoje ? prevista : ultima ? diaDe(ultima) : prevista;
  const atividade = proxima ?? marcadas.find((a) => diaDe(a) === dia) ?? null;
  return {
    dia, atividade, hora: temHoraMarcada(atividade) ? horaBR(atividade.dataAgendada) : null,
    // A que já começou não ficou para trás; a que só tinha a previsão, sim
    passou: !!dia && dia < hoje && (espera.length > 0 || !!prevista),
  };
}

/**
 * A ordem das visitas no Início: a em execução, a que ficou para trás (a reagendar), as próximas pela data e, por
 * último, a sem data.
 */
export function ordenarVisitas<T extends Pick<OsDoPortal, "status" | "visita" | "visitaPassou">>(visitas: T[]): T[] {
  const peso = (v: T) => (EM_EXECUCAO.has(v.status) ? 0 : v.visitaPassou ? 1 : v.visita ? 2 : 3);
  return [...visitas].sort((a, b) => peso(a) - peso(b) || (a.visita ?? "").localeCompare(b.visita ?? ""));
}

/* ───────── "Em andamento": quando o técnico vem ───────── */

/** Painel (direção A, #607): as visitas programadas entram no Início só nos próximos dias; o resto fica na Agenda */
export const JANELA_VISITAS_DIAS = 7;

/** Dias entre dois dias civis ("AAAA-MM-DD"): positivo quando `dia` vem depois de `hoje` */
function diasEntre(hoje: string, dia: string): number {
  const ms = (c: string) => { const [a, m, d] = c.slice(0, 10).split("-").map(Number); return Date.UTC(a, m - 1, d); };
  return Math.round((ms(dia) - ms(hoje)) / 86_400_000);
}

/**
 * "Em andamento" do Início (direção A, #607): os chamados abertos e as visitas programadas dos próximos
 * JANELA_VISITAS_DIAS dias, numa lista só. A visita em execução e a que ficou para trás entram sempre. A ordem é a de
 * quando o técnico vem: no local, a reagendar, as marcadas pela data e hora, por último o que ainda não tem dia.
 * `verVisitas` = a permissão de ver OS (quem só abre chamados não vê a programação).
 */
export function emAndamento<T extends Pick<OsDoPortal, "natureza" | "status" | "visita" | "visitaHora" | "visitaPassou" | "aCaminho" | "aberto">>(
  oss: readonly T[], hoje: string, verVisitas: boolean,
): T[] {
  const entra = (o: T) => {
    if (STATUS_ENCERRADOS.has(o.status)) return false;
    if (o.natureza === "chamado") return true;
    if (!verVisitas) return false;
    return EM_EXECUCAO.has(o.status) || o.aCaminho || o.visitaPassou || (!!o.visita && diasEntre(hoje, o.visita) <= JANELA_VISITAS_DIAS);
  };
  const peso = (o: T) => (EM_EXECUCAO.has(o.status) || o.aCaminho ? 0 : o.visitaPassou ? 1 : o.visita ? 2 : 3);
  const quando = (o: T) => (o.visita ? `${o.visita} ${o.visitaHora ?? "99:99"}` : o.aberto);
  return oss.filter(entra).sort((a, b) => peso(a) - peso(b) || quando(a).localeCompare(quando(b)));
}

/**
 * A resposta de "quando o técnico vem", em palavras, no lugar do estado e da data:
 * "Técnico no local", "Técnico a caminho", "Técnico vem hoje, 14:00", "Técnico vem amanhã", "Técnico vem 12/12, 09:00", "A reagendar",
 * "Aguardando peça", "Aguardando agendamento".
 */
export function quandoOTecnicoVem(o: Pick<OsDoPortal, "status" | "visita" | "visitaHora" | "visitaPassou" | "aCaminho">, hoje: string): { tom: TomLinha; rotulo: string } {
  if (o.status === "EM_ANDAMENTO") return { tom: "andamento", rotulo: "Técnico no local" };
  if (EM_EXECUCAO.has(o.status)) return { tom: "andamento", rotulo: ROTULO_STATUS[o.status] ?? o.status };
  if (o.aCaminho) return ESTADO_A_CAMINHO;
  if (o.visitaPassou && o.visita) return { tom: "andamento", rotulo: "A reagendar" };
  if (o.visita) {
    const d = diasEntre(hoje, o.visita);
    const quando = d === 0 ? "hoje" : d === 1 ? "amanhã" : o.visita.slice(5, 10).split("-").reverse().join("/");
    return { tom: "a-fazer", rotulo: `Técnico vem ${quando}${o.visitaHora ? `, ${o.visitaHora}` : ""}` };
  }
  return { tom: "a-fazer", rotulo: "Aguardando agendamento" };
}

/* ───────── PMOC numa linha (painel, direção A, #607) ───────── */

/** "31/03/2027" a partir de "AAAA-MM-DD" */
const diaCompleto = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");

export interface PmocDoInicio {
  tom: TomLinha;
  principal: string;
  apoio: string[];
  /** Para onde a linha leva: os equipamentos (preventiva atrasada) ou os documentos (o plano) */
  destino: "equipamentos" | "documentos";
}

/**
 * O PMOC do Início numa linha só (no lugar dos planos em "Documentos e PMOC" e do resumo em Equipamentos):
 *  - preventiva fora do prazo: "1 de 4 equipamentos em dia" (as palavras da tela Equipamentos, sem "atrasada":
 *    a preventiva pode estar reagendada ou aguardando o cliente; rodada 3, PR 3), leva aos equipamentos;
 *  - sem plano vigente: o plano a iniciar ou com a vigência encerrada;
 *  - D4: todos os planos parados pelo contrato (suspenso pausa, cancelado/encerrado encerra): diz isso antes das
 *    preventivas, que pararam junto com o contrato;
 *  - laudo da qualidade do ar vencido: diz isso no lugar de "Em dia" (a fiscalização cobra o laudo com o plano);
 *  - em dia: a validade do plano e a próxima preventiva.
 * Sem plano e sem equipamento no PMOC: null (o bloco não aparece).
 * `equipamentos` null = a pessoa não vê equipamentos: a linha fala só do plano.
 */
export function pmocNumaLinha(p: {
  planos: readonly { situacao: "VIGENTE" | "A_INICIAR" | "ENCERRADO" | "PAUSADO" | "CONTRATO_ENCERRADO"; dataInicio: string; dataExpiracao: string }[];
  equipamentos: readonly { pmoc: { estado: EstadoConformidade; proxima: string | null } | null }[] | null;
  /** Os laudos da qualidade do ar vencidos nesses locais: com um deles, o PMOC não está "Em dia" */
  laudosVencidos?: number;
}): PmocDoInicio | null {
  const noPmoc = (p.equipamentos ?? []).flatMap((e) => (e.pmoc ? [e.pmoc] : []));
  if (!p.planos.length && !noPmoc.length) return null;

  const valendo = p.planos.filter((x) => x.situacao === "VIGENTE" || x.situacao === "A_INICIAR");
  if (p.planos.length && !valendo.length) {
    if (p.planos.some((x) => x.situacao === "PAUSADO")) return { tom: "a-fazer", principal: "Plano pausado", apoio: ["Contrato suspenso"], destino: "documentos" };
    if (p.planos.every((x) => x.situacao === "CONTRATO_ENCERRADO")) return { tom: "a-fazer", principal: "Plano encerrado", apoio: ["Contrato encerrado"], destino: "documentos" };
  }

  const proxima = noPmoc.map((c) => c.proxima).filter((d): d is string => !!d).sort()[0];
  const emDia = noPmoc.filter((c) => c.estado === "EM_DIA").length;
  if (emDia < noPmoc.length) {
    return {
      tom: "a-fazer", principal: `${emDia} de ${noPmoc.length} ${noPmoc.length === 1 ? "equipamento" : "equipamentos"} em dia`,
      apoio: proxima ? [`Próxima preventiva ${diaCompleto(proxima).slice(0, 5)}`] : [], destino: "equipamentos",
    };
  }

  const vigentes = p.planos.filter((x) => x.situacao === "VIGENTE");
  if (p.planos.length && !vigentes.length) {
    const aIniciar = p.planos.filter((x) => x.situacao === "A_INICIAR").map((x) => x.dataInicio).sort()[0];
    if (aIniciar) return { tom: "a-fazer", principal: "Plano a iniciar", apoio: [`Começa em ${diaCompleto(aIniciar)}`], destino: "documentos" };
    const venceu = p.planos.map((x) => x.dataExpiracao).sort().reverse()[0];
    return { tom: "a-fazer", principal: "Plano com a vigência encerrada", apoio: [`Venceu em ${diaCompleto(venceu)}`], destino: "documentos" };
  }

  const apoio: string[] = [];
  // Com mais de um plano (um por local), vale o que vence primeiro
  const validade = vigentes.map((x) => x.dataExpiracao).sort()[0];
  if (validade) apoio.push(`Plano válido até ${diaCompleto(validade)}`);
  if (proxima) apoio.push(`Próxima preventiva ${diaCompleto(proxima).slice(0, 5)}`);
  if (p.laudosVencidos) {
    // O mesmo vermelho de "Precisa de você" e de Locais
    return { tom: "atrasada", principal: p.laudosVencidos === 1 ? "Laudo do ar vencido" : `${p.laudosVencidos} laudos do ar vencidos`, apoio, destino: "documentos" };
  }
  // Sem os equipamentos não dá para dizer que as preventivas estão em dia: fala só do plano
  return { tom: "concluida", principal: p.equipamentos ? "Em dia" : "Plano vigente", apoio, destino: p.equipamentos ? "equipamentos" : "documentos" };
}

/* ───────── "Precisa de você" ───────── */

/** O laudo da qualidade do ar em vigor de um local, quando venceu ou está perto de vencer */
export interface LaudoAVencer { unidadeId: string; local: string; validade: string; vencido: boolean; dias: number }

/** De cada local com laudo, o atual: só os vencidos e os que vencem dentro do aviso da empresa (o vencido primeiro) */
export function laudosAVencer(locais: readonly { unidadeId: string; unidadeNome: string; laudos: readonly { atual: boolean; situacao: string; validade: string; dias: number }[] }[]): LaudoAVencer[] {
  const porLocal = new Map<string, LaudoAVencer>();
  for (const l of locais) {
    const atual = l.laudos.find((x) => x.atual);
    // O local com mais de um plano traz os mesmos laudos em cada um: conta uma vez
    if (!atual || (atual.situacao !== "VENCIDO" && atual.situacao !== "VENCENDO")) continue;
    porLocal.set(l.unidadeId, { unidadeId: l.unidadeId, local: l.unidadeNome, validade: atual.validade, vencido: atual.situacao === "VENCIDO", dias: atual.dias });
  }
  return [...porLocal.values()].sort((a, b) => a.validade.localeCompare(b.validade) || a.local.localeCompare(b.local, "pt-BR", { numeric: true }));
}

export type TipoAguardando = "laudo" | "orcamento" | "fatura-aprovar" | "faturas" | "confirmar" | "pedido" | "contrato";

export interface ItemAguardando {
  chave: string;
  tipo: TipoAguardando;
  principal: string;
  /** Os dados de apoio, cada um no seu espaço (sem vírgula nem "·" entre eles) */
  apoio: string[];
  /** Valor em reais, já formatado (só com "ver valores") */
  valor: string | null;
  /** Estado que pede cor (a fatura vencida) */
  estado: { tom: TomLinha; rotulo: string } | null;
  href: string | null;
  externo: boolean;
  /** O nome do link à direita ("Aprovar", "Confirmar", "Ver") */
  acao: string | null;
}

export interface DadosAguardando {
  verValores: boolean;
  /** Os laudos da qualidade do ar vencidos ou perto de vencer (`laudosAVencer`) */
  laudos?: readonly LaudoAVencer[];
  /** O valor do orçamento: o Usuário de local que aprova o orçamento do local vê o valor dele (vazio = `verValores`) */
  verValoresOrcamentos?: boolean;
  orcamentos: { id: string; codigo: string; nome: string; proposta: boolean; total: number; validade: string | null; href: string; local?: string | null }[];
  /** Medições aguardando aprovação; `podeAprovar` = a permissão "aprovar medições" */
  faturasAprovar: { id: string; mes: number | null; ano: number | null; valor: number; pagar?: APagarDaFatura | null }[];
  podeAprovarFaturas: boolean;
  /** Faturas em aberto (boletos a receber e atrasados), já com o saldo */
  faturasAbertas: { vencimento: string | null; vencida: boolean; saldo: number }[];
  confirmar: { osId: string; numero: string; servico: string; concluidaEm: string | null; href: string; local?: string | null }[];
  pedidosSemCompra: number;
  contratosVencendo: { numero: string; fim: string; dias: number }[];
}

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const dia = (chave: string | null) => (chave ? chave.slice(0, 10).split("-").reverse().join("/") : null);
const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/**
 * Até aqui, uma linha por orçamento (o toque abre o documento). Acima, uma linha só, que leva à aba Orçamentos: a rede com
 * 40 locais tinha 14 linhas de orçamento antes de chegar ao equipamento parado.
 */
export const ORCAMENTOS_NO_INICIO = 3;

/**
 * Os itens, na ordem pedida: laudo do ar vencido ou a vencer (tem prazo legal), orçamento para aprovar, fatura (para aprovar e em aberto), serviço concluído para
 * confirmar, pedido de compra e, por último, o contrato perto do fim. Rótulo e número, sem frase.
 */
export function itensAguardando(d: DadosAguardando): ItemAguardando[] {
  const valor = (v: number) => (d.verValores ? reais(v) : null);
  const itens: ItemAguardando[] = [];
  // Um item para os vencidos e um para os que estão perto: a rede com 12 locais não vira 12 linhas
  for (const vencido of [true, false]) {
    const ls = (d.laudos ?? []).filter((l) => l.vencido === vencido);
    if (!ls.length) continue;
    const um = ls.length === 1 ? ls[0] : null;
    const prazo = ls[0].dias <= 0 ? "Vence hoje" : ls[0].dias === 1 ? "Vence em 1 dia" : `Vence em ${ls[0].dias} dias`;
    itens.push({
      chave: vencido ? "laudo:vencido" : "laudo:a-vencer", tipo: "laudo",
      principal: um ? "Laudo da qualidade do ar" : `${ls.length} laudos da qualidade do ar`,
      apoio: um ? [um.local, `${vencido ? "Venceu em" : "Validade"} ${dia(um.validade)}`] : [`${ls.length} locais`],
      valor: null, estado: vencido ? { tom: "atrasada", rotulo: um ? "Vencido" : "Vencidos" } : { tom: "a-fazer", rotulo: prazo },
      href: um ? `/portal/documentos?local=${um.unidadeId}` : "/portal/documentos", externo: false, acao: "Ver",
    });
  }
  const valorDoOrcamento = (v: number) => ((d.verValoresOrcamentos ?? d.verValores) ? reais(v) : null);
  if (d.orcamentos.length > ORCAMENTOS_NO_INICIO) {
    const locais = new Set(d.orcamentos.map((o) => o.local).filter(Boolean)).size;
    const validade = d.orcamentos.map((o) => o.validade).filter((v): v is string => !!v).sort()[0] ?? null;
    itens.push({
      chave: "orcamentos", tipo: "orcamento", principal: `${d.orcamentos.length} orçamentos para aprovar`,
      apoio: [locais > 1 ? `${locais} locais` : "", validade ? `Primeira validade ${dia(validade)}` : ""].filter(Boolean),
      valor: valorDoOrcamento(d.orcamentos.reduce((s, o) => s + o.total, 0)), estado: null, href: "/portal/orcamentos", externo: false, acao: "Ver",
    });
  } else for (const o of d.orcamentos) {
    itens.push({
      chave: `orc:${o.id}`, tipo: "orcamento", principal: tituloDoOrcamentoParaOCliente(o),
      // O local do orçamento: quem cuida de vários precisa saber de qual é antes de abrir
      apoio: [o.nome.trim(), o.local?.trim() ?? "", o.validade ? `Validade ${dia(o.validade)}` : ""].filter(Boolean),
      valor: valorDoOrcamento(o.total), estado: null, href: o.href, externo: true, acao: "Aprovar",
    });
  }
  for (const f of d.faturasAprovar) {
    itens.push({
      chave: `med:${f.id}`, tipo: "fatura-aprovar", principal: f.mes && f.ano ? `Fatura de ${MESES[f.mes - 1]}/${f.ano}` : "Fatura",
      apoio: [d.podeAprovarFaturas ? "Aguardando a sua aprovação" : "Aguardando aprovação",
        // Com impostos retidos, o valor do cartão é o que se paga, igual ao boleto
        ...(f.pagar && d.verValores ? [`Valor da fatura ${reais(f.pagar.fatura)}`, `Impostos retidos ${reais(f.pagar.retido)}`, `Valor a pagar ${reais(f.pagar.aPagar)}`] : [])], valor: valor(f.pagar?.aPagar ?? f.valor), estado: null, href: "/portal/financeiro", externo: false, acao: d.podeAprovarFaturas ? "Aprovar" : "Ver",
    });
  }
  if (d.faturasAbertas.length) {
    const n = d.faturasAbertas.length;
    const vencidas = d.faturasAbertas.filter((f) => f.vencida).length;
    const proxima = d.faturasAbertas.filter((f) => !f.vencida && f.vencimento).map((f) => f.vencimento!).sort()[0] ?? null;
    itens.push({
      chave: "faturas", tipo: "faturas", principal: n === 1 ? "Fatura em aberto" : `${n} faturas em aberto`,
      // VP-02: com mais de uma, a data é a da próxima (a vencida já tem a etiqueta); "Vencimento" sozinho lia como a de todas
      apoio: proxima ? [`${n === 1 ? "Vencimento" : "Próximo vencimento"} ${dia(proxima)}`] : [],
      valor: valor(d.faturasAbertas.reduce((s, f) => s + f.saldo, 0)),
      estado: vencidas ? { tom: "atrasada", rotulo: vencidas === 1 ? "1 vencida" : `${vencidas} vencidas` } : null,
      href: "/portal/financeiro", externo: false, acao: "Ver",
    });
  }
  for (const c of d.confirmar) {
    itens.push({
      chave: `aceite:${c.osId}`, tipo: "confirmar", principal: c.servico || c.numero,
      apoio: [c.numero, c.local?.trim() ?? "", c.concluidaEm ? `Concluída ${dia(c.concluidaEm)}` : ""].filter(Boolean),
      valor: null, estado: null, href: c.href, externo: false, acao: "Confirmar",
    });
  }
  if (d.pedidosSemCompra > 0) {
    const n = d.pedidosSemCompra;
    itens.push({
      chave: "pedido", tipo: "pedido", principal: "Pedido de compra", apoio: [n === 1 ? "1 serviço sem pedido" : `${n} serviços sem pedido`],
      valor: null, estado: null, href: "/portal/pedidos-compra", externo: false, acao: "Enviar",
    });
  }
  for (const c of d.contratosVencendo) {
    itens.push({
      chave: `ct:${c.numero}`, tipo: "contrato", principal: `Contrato ${c.numero}`, apoio: [`Data de término: ${dia(c.fim)}`],
      valor: null, estado: { tom: "andamento", rotulo: c.dias <= 0 ? "Hoje" : c.dias === 1 ? "1 dia" : `${c.dias} dias` },
      href: null, externo: false, acao: null,
    });
  }
  return itens;
}

/**
 * FICHA DA OS (redesenho, parte 1) — A FRASE DA SITUAÇÃO: regra pura (tela e testes).
 *
 * O topo da OS diz em que pé ela está numa frase só, no lugar dos selos, da barra de etapas, dos 4 cartões e das
 * faixas que repetiam o status (docs/os-redesenho/proposta.md, seção 3.1). Exemplos:
 *   "Aberta há 2 h, sem visita marcada · prazo sex, 11/12"
 *   "Agendada para qua, 09/12 às 08:30 · Rafael Souza"
 *   "Agendada para qua, 09/12 às 08:30 · Rafael Souza · não iniciada há 40 min" (a hora marcada passou)
 *   "Em execução há 1h12 · Rafael Souza"
 *   "Falta concluir · término em qua, 09/12 às 15:30" (o que já foi feito e tem item obrigatório sem resposta)
 *   "Concluída em qua, 09/12 · cliente confirmou · falta faturar"
 *   "Concluída em qua, 09/12 · falta conferir" (parte 5a: a empresa confere antes de faturar)
 *   "Faturada em 10/12 · pago"
 *   "Cancelada em 10/12 por Juliana Rocha · cliente desistiu"
 * O atraso vem à parte (a tela pinta de vermelho): "atrasada 2 dias".
 *
 * Quem não vê o financeiro não recebe a situação do pagamento (pago, a receber, vencida).
 */
import type { EstagioOs } from "@/lib/os/status";
import { ESTAGIOS_LINHA, medicaoValida } from "@/lib/os/status";
import { partesBR } from "@/lib/fuso";
import { chaveDiaCivil, textoPrazo, type situacaoPrazo } from "@/lib/os/prazos";
import { textoDecorrido } from "@/lib/os/andamento-ao-vivo";
import type { SituacaoPagamento } from "@/lib/os/central";
import { temRessalva } from "@/lib/os/aceite";
import { textoNaoIniciada } from "@/lib/viagens/duracao";

type Data = Date | string;

export type TomSituacao = "previsto" | "acento" | "vivo" | "atencao" | "ok" | "atrasado";

export interface EntradaSituacao {
  estagio: EstagioOs;
  /** Ajuste manual: o rótulo do status escolhido ("Aguardando peça") e quem ajustou */
  manual?: { rotulo: string; por: string | null } | null;
  criadaEm: Data;
  prazo: ReturnType<typeof situacaoPrazo> & { dia: Data | null };
  /** A próxima visita marcada (a mais cedo ainda não concluída) */
  proximaVisita?: { quando: Data | null; quem: string | null; /** Marcada só para o dia: a hora guardada não é de verdade */ semHorario?: boolean; /** Ninguém começou nem saiu para ela */ parada?: boolean } | null;
  /** Técnico a caminho hoje ("A caminho" sem "Cheguei") */
  aCaminho?: { desde: Data; quem: string | null } | null;
  /** Atividade correndo sem pausa (A19) */
  aoVivo?: { desde: Data; quem: string | null } | null;
  /** O que já foi feito e falta concluir: o término informado, sem outra atividade correndo */
  terminouEm?: Data | null;
  /** Pausa aberta (D1) */
  pausa?: { desde: Data; motivo: string | null } | null;
  /** Quantas atividades (não canceladas) e quantas concluídas */
  atividades: { total: number; concluidas: number };
  concluidaEm?: Data | null;
  aceite: "NAO_SE_APLICA" | "AGUARDANDO" | "CONFIRMADO";
  /** O cliente confirmou com ressalva (o selo antigo dizia "Confirmada pelo cliente, com ressalva") */
  comRessalva?: boolean;
  /** Concluída e ainda sem fatura/medição (e a empresa fatura pelo Frivo) */
  faltaFaturar: boolean;
  /** Parte 5a: a etapa "A conferir" (lib/os/conferencia); ausente = a empresa não confere */
  conferencia?: "NAO_SE_APLICA" | "A_CONFERIR" | "CONFERIDA";
  faturadaEm?: Data | null;
  /** null = quem olha não vê o financeiro */
  pagamento?: SituacaoPagamento | null;
  cancelada?: { em: Data | null; por: string | null; motivo: string | null } | null;
}

export interface Situacao {
  tom: TomSituacao;
  /** O começo da frase, em negrito na tela */
  principal: string;
  /** Os complementos, separados por " · " */
  detalhes: string[];
  /** "atrasada 2 dias" ou "não iniciada há 40 min" (em vermelho na tela); null sem atraso */
  atraso: string | null;
}

const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const dois = (n: number) => String(n).padStart(2, "0");

/** "qua, 09/12" de um instante (relógio de Brasília) */
export function diaCurto(d: Data): string {
  const p = partesBR(d);
  return `${DIAS[p.diaSemana]}, ${dois(p.dia)}/${dois(p.mes + 1)}`;
}
/** "qua, 09/12" de um dia civil (prazo, vencimento): o próprio dia, nunca a véspera */
export function diaCivilCurto(d: Data): string {
  const [a, m, dia] = chaveDiaCivil(d).split("-").map(Number);
  const sem = new Date(Date.UTC(a, m - 1, dia)).getUTCDay();
  return `${DIAS[sem]}, ${dois(dia)}/${dois(m)}`;
}
/** "08:30" no relógio de Brasília */
export function horaCurta(d: Data): string {
  const p = partesBR(d);
  return `${dois(p.hora)}:${dois(p.minuto)}`;
}
/** "10/12" */
const diaMes = (d: Data) => { const p = partesBR(d); return `${dois(p.dia)}/${dois(p.mes + 1)}`; };
/** " há 2 h" (o "há 1h12" do app, com espaço antes do "h" quando são horas cheias); sem relógio (a página ainda no
 *  servidor), nada: o texto que depende da hora só entra no navegador, sem quebrar a hidratação */
const ha = (d: Data, agora: Data | null) => (agora == null ? "" : ` ${textoDecorrido(d, agora).replace(/^há (\d+)h$/, "há $1 h")}`);

/** A frase da situação da OS. Pura: o relógio entra em `agora` (null = sem o "há quanto tempo"). */
export function fraseDaSituacao(e: EntradaSituacao, agora: Data | null = new Date()): Situacao {
  const detalhes: string[] = [];
  const atrasada = e.prazo.situacao === "ATRASADO";
  let atraso = atrasada ? textoPrazo(e.prazo, true).toLowerCase() : null;
  const prazoAVer = !atrasada && e.prazo.dia && (e.prazo.situacao === "NO_PRAZO" || e.prazo.situacao === "VENCE_HOJE")
    ? (e.prazo.situacao === "VENCE_HOJE" ? "prazo hoje" : `prazo ${diaCivilCurto(e.prazo.dia)}`) : null;

  if (e.estagio === "CANCELADA") {
    const c = e.cancelada;
    const principal = ["Cancelada", c?.em ? `em ${diaMes(c.em)}` : null, c?.por ? `por ${c.por}` : null].filter(Boolean).join(" ");
    if (c?.motivo) detalhes.push(c.motivo);
    return { tom: "atrasado", principal, detalhes, atraso: null };
  }

  let tom: TomSituacao;
  let principal: string;
  switch (e.estagio) {
    case "ABERTA": {
      tom = "previsto";
      principal = `Aberta${ha(e.criadaEm, agora)}`;
      if (!e.proximaVisita) principal += ", sem visita marcada";
      if (prazoAVer) detalhes.push(prazoAVer);
      break;
    }
    case "AGENDADA": {
      tom = "acento";
      const v = e.proximaVisita;
      if (e.aCaminho) {
        principal = `${e.aCaminho.quem ?? "Técnico"} a caminho`;
        detalhes.push(`saiu às ${horaCurta(e.aCaminho.desde)}`);
      } else {
        principal = v?.quando ? `Agendada para ${diaCurto(v.quando)}${v.semHorario ? "" : ` às ${horaCurta(v.quando)}`}` : "Agendada";
        if (v?.quem) detalhes.push(v.quem);
        // A hora marcada passou e ninguém começou: a mesma frase do Início (o relógio só existe no navegador)
        if (!atraso && agora && v?.quando && v.parada && !v.semHorario) atraso = textoNaoIniciada(v.quando, agora)?.toLowerCase() ?? null;
      }
      if (prazoAVer) detalhes.push(prazoAVer);
      break;
    }
    case "EM_ANDAMENTO": {
      if (e.pausa) {
        tom = "atencao";
        principal = `Pausada${ha(e.pausa.desde, agora)}`;
        if (e.pausa.motivo) detalhes.push(e.pausa.motivo);
      } else if (e.aoVivo) {
        tom = "vivo";
        principal = `Em execução${ha(e.aoVivo.desde, agora)}`;
        if (e.aoVivo.quem) detalhes.push(e.aoVivo.quem);
      } else if (e.terminouEm) {
        tom = "atencao";
        principal = "Falta concluir";
        detalhes.push(`término em ${diaCurto(e.terminouEm)} às ${horaCurta(e.terminouEm)}`);
      } else {
        tom = "atencao";
        principal = "Em execução";
      }
      if (e.atividades.total > 1) detalhes.push(`${e.atividades.concluidas} de ${e.atividades.total} visitas concluídas`);
      break;
    }
    case "CONCLUIDA": {
      tom = "ok";
      principal = e.concluidaEm ? `Concluída em ${diaCurto(e.concluidaEm)}` : "Concluída";
      if (e.aceite === "AGUARDANDO") detalhes.push("aguardando o cliente confirmar");
      if (e.aceite === "CONFIRMADO") detalhes.push(e.comRessalva ? "cliente confirmou, com ressalva" : "cliente confirmou");
      // A conferência vem antes de faturar: "falta conferir"; conferida, "conferida · falta faturar"
      if (e.conferencia === "A_CONFERIR") detalhes.push("falta conferir");
      else {
        if (e.conferencia === "CONFERIDA") detalhes.push("conferida");
        if (e.faltaFaturar) detalhes.push("falta faturar");
      }
      break;
    }
    default: { // FATURADA
      tom = "ok";
      principal = e.faturadaEm ? `Faturada em ${diaMes(e.faturadaEm)}` : "Faturada";
      const p = e.pagamento;
      if (p === "PAGO") detalhes.push("pago");
      else if (p === "VENCIDO") { tom = "atrasado"; detalhes.push("cobrança vencida"); }
      else if (p === "A_RECEBER") detalhes.push("a receber");
      else if (p === "PERDA") detalhes.push("dado como perda");
      if (e.aceite === "AGUARDANDO") detalhes.push("aguardando o cliente confirmar");
    }
  }

  // Ajuste manual: o status escolhido abre a frase e só diz quem ajustou. Os detalhes que vêm dos fatos
  // ("em execução há 1h", "n de m visitas") contradiriam o ajuste; o aviso de divergência mostra os fatos.
  if (e.manual) {
    principal = e.manual.rotulo;
    // o ajuste à mão vale mais que o ao vivo: sem o ponto que pulsa
    if (tom === "vivo") tom = "atencao";
    detalhes.length = 0;
    if (!atrasada) atraso = null;
    detalhes.push(`ajustado à mão${e.manual.por ? ` por ${e.manual.por}` : ""}`);
  }
  if (atraso) tom = "atrasado";
  return { tom, principal, detalhes, atraso };
}

/** A frase inteira numa linha (aria, título, testes) */
export const fraseEmTexto = (s: Situacao) => [s.principal, ...s.detalhes, ...(s.atraso ? [s.atraso] : [])].join(" · ");

/* ───────── A trilha mínima: 5 traços sem texto (Aberta › Agendada › Em execução › Concluída › Faturada) ───────── */

export type EstadoTraco = "feito" | "atual" | "futuro";
export function trilhaMinima(estagio: EstagioOs): { etapa: (typeof ESTAGIOS_LINHA)[number]; estado: EstadoTraco }[] | null {
  if (estagio === "CANCELADA") return null;
  const atual = ESTAGIOS_LINHA.indexOf(estagio);
  // Faturada é o fim da linha: todos feitos
  return ESTAGIOS_LINHA.map((etapa, i) => ({
    etapa, estado: estagio === "FATURADA" || i < atual ? "feito" : i === atual ? "atual" : "futuro",
  }));
}

/* ───────── A entrada a partir da OS que a página já carrega ───────── */

interface AtividadeOs {
  status: string; dataAgendada?: Data | null; semHorario?: boolean; concluidaEm?: Data | null; iniciadaEm?: Data | null;
  tecnico?: { nome: string } | null; equipe?: { nome: string } | null;
  avisosCliente?: { evento: string; registradoEm: Data }[];
  pausas?: { motivo?: string | null; inicio: Data; fim?: Data | null }[];
}
interface OsParaSituacao {
  criadoEm: Data; status: string;
  atividades: AtividadeOs[];
  historico?: { acao: string; detalhes?: string | null; criadoEm: Data; usuario?: { nome: string } | null }[];
  medicoes?: { status: string; criadoEm?: Data | null }[];
  fatura?: { criadoEm?: Data | null } | null;
  nadaACobrar?: boolean;
  /** Contrato com cobrança à parte: materiais de campo conferidos que ainda esperam o "Faturar materiais" */
  materiaisAFaturar?: number;
  aoVivoDesde?: Data | null;
  aceite?: { situacao: string; ressalva?: string | null } | null;
  conferencia?: { situacao: "NAO_SE_APLICA" | "A_CONFERIR" | "CONFERIDA" } | null;
}

const quemDa = (a: AtividadeOs) => a.tecnico?.nome ?? a.equipe?.nome ?? null;
const t = (d: Data | null | undefined) => (d ? new Date(d).getTime() : NaN);

/** O motivo da pausa é o nome do cadastro ("Aguardando peça"): no meio da frase, com minúscula */
const minuscula = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);

export function entradaDaSituacao(os: OsParaSituacao, ctx: {
  estagio: EstagioOs; manual: boolean; rotuloManual: string;
  prazo: ReturnType<typeof situacaoPrazo>; diaPrazo: Data | null;
  aceite: EntradaSituacao["aceite"]; pagamento: SituacaoPagamento;
  verFinanceiro: boolean; temFinanceiro: boolean;
  atividades: { total: number; concluidas: number };
}): EntradaSituacao {
  const ativas = os.atividades.filter((a) => a.status !== "CANCELADA");
  const abertas = ativas.filter((a) => a.status !== "CONCLUIDA");
  const proxima = abertas.filter((a) => a.dataAgendada).sort((a, b) => t(a.dataAgendada) - t(b.dataAgendada))[0]
    ?? abertas.find((a) => quemDa(a)) ?? null;
  // "A caminho" de hoje sem "Cheguei" depois dele (a página traz os toques de hoje e o "Cheguei" de ontem)
  const caminhoDe = (a: AtividadeOs) => (a.avisosCliente ?? []).find((x) => x.evento === "A_CAMINHO");
  const chegouDepois = (a: AtividadeOs, em: Data) => (a.avisosCliente ?? []).some((x) => x.evento === "CHEGOU" && t(x.registradoEm) >= t(em));
  const indo = abertas.find((a) => a.status === "AGENDADA" && !!caminhoDe(a) && !chegouDepois(a, caminhoDe(a)!.registradoEm));
  const aCaminho = indo ? { desde: caminhoDe(indo)!.registradoEm, quem: quemDa(indo) } : null;
  const emAndamento = ativas.filter((a) => a.status === "EM_ANDAMENTO");
  const terminos = emAndamento.every((a) => a.concluidaEm) ? emAndamento.map((a) => t(a.concluidaEm)) : [];
  const correndo = emAndamento.find((a) => !a.concluidaEm && !(a.pausas ?? []).some((p) => !p.fim));
  const pausada = ativas.filter((a) => a.status === "EM_ANDAMENTO").map((a) => (a.pausas ?? []).find((p) => !p.fim)).find(Boolean);
  const conclusoes = ativas.map((a) => t(a.concluidaEm)).filter(Number.isFinite);
  const ajuste = (os.historico ?? []).find((h) => h.acao === "Status ajustado manualmente");
  const cancelamento = (os.historico ?? []).find((h) => h.acao === "OS cancelada");
  const medicao = (os.medicoes ?? []).filter(medicaoValida).map((m) => t(m.criadoEm)).filter(Number.isFinite).sort((a, b) => a - b)[0];
  const faturadaEm = Number.isFinite(medicao) ? new Date(medicao) : os.fatura?.criadoEm ?? null;
  return {
    estagio: ctx.estagio,
    manual: ctx.manual && ctx.estagio !== "CANCELADA" ? { rotulo: ctx.rotuloManual, por: ajuste?.usuario?.nome ?? null } : null,
    criadaEm: os.criadoEm,
    prazo: { ...ctx.prazo, dia: ctx.diaPrazo },
    proximaVisita: proxima ? { quando: proxima.dataAgendada ?? null, quem: quemDa(proxima), semHorario: !!proxima.semHorario, parada: proxima.status === "AGENDADA" && !proxima.iniciadaEm && !proxima.concluidaEm } : null,
    aCaminho,
    aoVivo: os.aoVivoDesde ? { desde: os.aoVivoDesde, quem: correndo ? quemDa(correndo) : null } : null,
    terminouEm: terminos.length ? new Date(Math.max(...terminos)) : null,
    pausa: pausada ? { desde: pausada.inicio, motivo: pausada.motivo ? minuscula(pausada.motivo) : null } : null,
    atividades: ctx.atividades,
    concluidaEm: conclusoes.length ? new Date(Math.max(...conclusoes)) : null,
    aceite: ctx.aceite,
    comRessalva: temRessalva(os.aceite),
    faltaFaturar: ctx.estagio === "CONCLUIDA" && ctx.temFinanceiro && !os.fatura && (!os.nadaACobrar || !!os.materiaisAFaturar),
    conferencia: os.conferencia?.situacao,
    faturadaEm,
    pagamento: ctx.verFinanceiro && ctx.temFinanceiro ? ctx.pagamento : null,
    cancelada: os.status === "CANCELADA" ? { em: cancelamento?.criadoEm ?? null, por: cancelamento?.usuario?.nome ?? null, motivo: cancelamento?.detalhes ?? null } : null,
  };
}

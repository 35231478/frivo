/**
 * PORTAL, RODADA 3 (PR 2): a linha do tempo do chamado no portal do cliente. Só leitura, só o que tem registro de
 * verdade no sistema (nada é inventado ou estimado):
 *
 *   aberto      a criação da OS
 *   aceito      o histórico "Solicitação aceita" (só no chamado que o cliente abriu: portal ou WhatsApp)
 *   agendado    a data agendada da atividade (ou a visita prevista da OS); "Reagendado" com o histórico de reagendamento
 *   a caminho   o toque "A caminho" do técnico no app (o mais recente)
 *   em execução o início da atividade (ou o início da OS)
 *   concluído   a conclusão da OS
 *   confirmação o aceite do cliente (só quando a OS tem aceite)
 *
 * A etapa que não aconteceu antes da última que aconteceu some (o técnico que não tocou "A caminho" não deixa um
 * buraco); as que ainda vêm aparecem apagadas, sem data. O nome do técnico vem da atividade.
 */
import type { TomLinha } from "@/lib/tecnico/linha-os";
import type { NaturezaOs } from "@/lib/portal/inicio";

export type EtapaChamado = "aberto" | "aceito" | "agendado" | "a-caminho" | "execucao" | "concluido" | "confirmacao" | "cancelado";

/** feito: aconteceu; atual: o passo em que o chamado está; proximo: ainda vem (sem data) */
export type SituacaoMarco = "feito" | "atual" | "proximo";

export type MarcoChamado = {
  etapa: EtapaChamado;
  rotulo: string;
  situacao: SituacaoMarco;
  /** O momento do registro (ou, no agendado, a data da visita) */
  quando: Date | string | null;
  /** O rótulo antes da data, quando a data não é o momento do registro (agendado: "Visita") */
  prefixo: string | null;
  /** Só o dia, sem hora (a visita "sem horário": o 12:00 do cronograma não é compromisso) */
  soData: boolean;
  /** Quem: o técnico (ou quem confirmou) */
  quem: string | null;
  /** O tom do ponto: só o passo atual tem cor de estado */
  tom: TomLinha | null;
};

export type DadosLinhaDoTempo = {
  natureza: NaturezaOs;
  origem: string;
  status: string;
  criadoEm: Date | string;
  /** O histórico "Solicitação aceita" */
  aceitoEm: Date | string | null;
  agendadoPara: Date | string | null;
  /** A visita não tem hora marcada (atividade "sem horário" ou só a previsão do dia): mostra só a data */
  agendadoSemHorario?: boolean;
  /** O dia da visita passou sem início (a mesma regra do "A reagendar" das listas, lib/portal/inicio.ts) */
  visitaPassou?: boolean;
  reagendado: boolean;
  tecnicoAgendado: string | null;
  /** O toque "A caminho" mais recente */
  aCaminho: { quando: Date | string; tecnico: string | null } | null;
  iniciadoEm: Date | string | null;
  concluidoEm: Date | string | null;
  /** Quem executou (as atividades, sem repetir) */
  tecnicos: string[];
  aceite: { situacao: string; nome: string | null; confirmadoEm: Date | string | null } | null;
  canceladoEm: Date | string | null;
};

/** Os registros do histórico da OS que viram marco público (os textos gravados pelas rotas do sistema) */
export const ACAO_ACEITO = "Solicitação aceita";
/** A solicitação voltou para pendente (lib/solicitacoes-aceite-server): o aceite de antes dela não vale mais */
export const ACAO_ACEITE_DESFEITO = "Aceite desfeito";
export const ACOES_REAGENDADA = ["OS reagendada", "OS reagendada pela obra"] as const;
export const ACOES_CANCELADA = ["OS cancelada", "Solicitação recusada"] as const;
/** A inativação grava um sufixo nas ações em massa: casa pelo começo */
export const ACAO_INATIVADA = "OS inativada (cancelada)";
export const ACOES_DA_LINHA_DO_TEMPO = [ACAO_ACEITO, ACAO_ACEITE_DESFEITO, ...ACOES_REAGENDADA, ...ACOES_CANCELADA] as const;

/** Do histórico (já filtrado pelas ações acima): quando foi aceito, se foi reagendado e quando foi cancelado */
export function marcosDoHistorico(historico: { acao: string; criadoEm: Date | string }[]) {
  const aceito = historico.slice(historico.map((h) => h.acao).lastIndexOf(ACAO_ACEITE_DESFEITO) + 1).find((h) => h.acao === ACAO_ACEITO);
  const canceladas = historico.filter((h) => (ACOES_CANCELADA as readonly string[]).includes(h.acao) || h.acao.startsWith(ACAO_INATIVADA));
  return {
    aceitoEm: aceito?.criadoEm ?? null,
    reagendado: historico.some((h) => (ACOES_REAGENDADA as readonly string[]).includes(h.acao)),
    canceladoEm: canceladas.length ? canceladas[canceladas.length - 1].criadoEm : null,
  };
}

/** O chamado que o CLIENTE abriu passa pelo aceite do escritório; a OS lançada pelo escritório, não */
export const ORIGENS_DO_CLIENTE = new Set(["PORTAL_CLIENTE", "WHATSAPP"]);
const ANTES_DO_ACEITE = new Set(["ABERTA", "AGUARDANDO_ATENDIMENTO"]);
const EM_EXECUCAO_OU_DEPOIS = new Set(["EM_ANDAMENTO", "PAUSADA", "AGUARDANDO_PECA", "CONCLUIDA"]);

/** O tom do passo atual (a cor é só do estado) */
const TOM_ATUAL: Record<EtapaChamado, TomLinha> = {
  aberto: "a-fazer", aceito: "a-fazer", agendado: "a-fazer", "a-caminho": "deslocamento", execucao: "andamento",
  concluido: "concluida", confirmacao: "concluida", cancelado: "cancelada",
};

type Etapa = Omit<MarcoChamado, "situacao" | "tom" | "soData"> & { aconteceu: boolean; soData?: boolean };

export function linhaDoTempoDoChamado(d: DadosLinhaDoTempo): MarcoChamado[] {
  const lista = d.tecnicos.length ? d.tecnicos.join(", ") : null;
  const etapas: Etapa[] = [
    // Na visita, a criação da OS é o dia em que o cronograma a gerou: não diz nada ao cliente (e ficaria fora de ordem)
    { etapa: "aberto", rotulo: d.natureza === "visita" ? "Visita programada" : "Chamado aberto", aconteceu: true, quando: d.natureza === "visita" ? null : d.criadoEm, prefixo: null, quem: null },
  ];
  if (ORIGENS_DO_CLIENTE.has(d.origem)) {
    // O aceito que veio antes do histórico existir: aconteceu (o status já passou dele), sem data
    const aceito = !!d.aceitoEm || (!ANTES_DO_ACEITE.has(d.status) && d.status !== "CANCELADA");
    etapas.push({ etapa: "aceito", rotulo: "Chamado aceito", aconteceu: aceito, quando: d.aceitoEm, prefixo: null, quem: null });
  }
  etapas.push(
    { etapa: "agendado", rotulo: d.reagendado ? "Reagendado" : "Agendado", aconteceu: !!d.agendadoPara, quando: d.agendadoPara, prefixo: d.agendadoPara ? "Visita" : null, soData: !!d.agendadoSemHorario, quem: d.tecnicoAgendado },
    { etapa: "a-caminho", rotulo: "Técnico a caminho", aconteceu: !!d.aCaminho, quando: d.aCaminho?.quando ?? null, prefixo: null, quem: d.aCaminho?.tecnico ?? null },
    { etapa: "execucao", rotulo: "Em execução", aconteceu: !!d.iniciadoEm || EM_EXECUCAO_OU_DEPOIS.has(d.status), quando: d.iniciadoEm, prefixo: null, quem: lista },
    { etapa: "concluido", rotulo: "Concluído", aconteceu: d.status === "CONCLUIDA", quando: d.concluidoEm, prefixo: null, quem: lista },
  );
  if (d.aceite) {
    const confirmado = d.aceite.situacao === "CONFIRMADO";
    etapas.push({
      etapa: "confirmacao", rotulo: confirmado ? "Confirmado pelo cliente" : "Confirmação do cliente",
      aconteceu: confirmado, quando: confirmado ? d.aceite.confirmadoEm : null, prefixo: null, quem: confirmado ? d.aceite.nome : null,
    });
  }

  // A última etapa que aconteceu; as que não aconteceram antes dela somem
  let ultima = 0;
  etapas.forEach((e, i) => { if (e.aconteceu) ultima = i; });
  const passadas = etapas.slice(0, ultima + 1).filter((e) => e.aconteceu);

  if (d.status === "CANCELADA") {
    return [
      ...passadas.map((e) => marco(e, "feito", null)),
      { etapa: "cancelado", rotulo: "Cancelado", situacao: "atual", quando: d.canceladoEm, prefixo: null, soData: false, quem: null, tom: TOM_ATUAL.cancelado },
    ];
  }

  const proximas = etapas.slice(ultima + 1);
  // Concluído e à espera do aceite: o passo atual é a confirmação (âmbar: pede ação do cliente)
  if (proximas[0]?.etapa === "confirmacao" && d.status === "CONCLUIDA") {
    return [
      ...passadas.map((e) => marco(e, "feito", null)),
      { ...marco(proximas[0], "atual", "andamento"), rotulo: "Aguardando confirmação" },
    ];
  }
  // A visita marcada que passou sem início: "A reagendar" em âmbar (nunca o vermelho de atrasada), com a data dela
  const ultimaPassada = passadas[passadas.length - 1];
  if (ultimaPassada.etapa === "agendado" && d.visitaPassou) {
    return [
      ...passadas.slice(0, -1).map((e) => marco(e, "feito", null)),
      { ...marco(ultimaPassada, "atual", "andamento"), rotulo: "A reagendar" },
      ...proximas.map((e) => marco({ ...e, quando: null, prefixo: null, quem: null }, "proximo", null)),
    ];
  }
  return [
    ...passadas.map((e, i) => marco(e, i === passadas.length - 1 ? "atual" : "feito", i === passadas.length - 1 ? TOM_ATUAL[e.etapa] : null)),
    ...proximas.map((e) => marco({ ...e, quando: null, prefixo: null, quem: null }, "proximo", null)),
  ];
}

function marco(e: Etapa, situacao: SituacaoMarco, tom: TomLinha | null): MarcoChamado {
  const { aconteceu: _a, soData, ...resto } = e;
  return { ...resto, soData: !!soData, situacao, tom };
}

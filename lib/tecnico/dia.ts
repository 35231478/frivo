/**
 * "Meu dia" e "Agenda" do técnico — carga do servidor. Só as atividades ATRIBUÍDAS ao técnico
 * (responsável ou na composição), da empresa da sessão, sem as canceladas — nem as de OS cancelada (`ATIVA_NO_APP`).
 * Cada cartão traz o que o técnico precisa na rua: cliente, endereço + rota no mapa, horário, situação e nº de
 * equipamentos.
 */
import { respostaDaVisita, type RespostaVisita } from "@/lib/visitas/confirmacao";
import { CONFIRMACOES_DA_VISITA } from "@/lib/visitas/confirmacao-server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { lerPorPartes } from "@/lib/ler-por-partes";
import { chaveDiaBR, inicioDoDiaBR, inicioHojeBR, meioDiaBR } from "@/lib/fuso";
import { atividadesDoTecnico } from "@/lib/tecnico/escopo";
import { statusNoApp } from "@/lib/tecnico/somente-leitura";
import { enderecoEmLinha, horaMarcada, linkRota, localDoAtendimento, ordenarDoDia } from "@/lib/tecnico/cartao";
import type { LocalOs } from "@/lib/tecnico/simultaneas";
import { temPosicao } from "@/lib/tecnico/chegada-gps";
import { avisosDeHojePorAtividade } from "@/lib/execucao/aviso-cliente";
import { chegadasAbertas } from "@/lib/os/em-curso-server";
import type { AvisosTela } from "@/lib/tecnico/aviso-cliente";
import { numerosDasVisitas } from "@/lib/os/visitas-server";
import type { MaterialPrevisto } from "@/lib/tecnico/o-que-levar";
import { whereOsAguardando } from "@/lib/pedido-cliente/where";
import { prazoDefinido } from "@/lib/os/prazo-execucao";
import { diaDeSemanaAntes } from "@/lib/tecnico/agenda";
import { MOTIVO_REABERTA, retomadaDaReabertura } from "@/lib/pausas/regras";

const SELECT_CARTAO = {
  id: true, titulo: true, status: true, dataAgendada: true, semHorario: true, duracaoMin: true, observacao: true, planoVisitasId: true, prazo: true, iniciadaEm: true, concluidaEm: true,
  tipoOs: { select: { nome: true, cor: true } },
  ordemServico: {
    select: {
      id: true, numero: true, status: true, prioridade: true, descricao: true, origem: true, observacoes: true, prazoExecucao: true, quantidadePrevista: true,
      clienteId: true, unidadeId: true,
      criadoPor: { select: { nome: true } },
      // Projetos (O-1, PR B): a obra e a etapa da OS (o cartão e "Detalhes" mostram)
      projetoVinculo: { select: { quantidadeExecutada: true, projeto: { select: { numero: true, titulo: true } }, etapa: { select: { nome: true, quantidadePrevista: true, unidadeQuantidade: true } } } },
      cliente: { select: { nome: true, nomeFantasia: true, telefone: true, endereco: true, numero: true, bairro: true, cidade: true, estado: true, cep: true, unidades: { where: { ativo: true }, select: { id: true }, take: 2 } } },
      unidade: { select: { nome: true, logradouro: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true, cep: true, latitude: true, longitude: true, telefone: true, contatoResponsavel: { select: { nome: true, ativo: true } } } },
    },
  },
  // Contados aqui, pelas linhas da visita: o `_count` fazia o banco somar as tabelas inteiras, de todas as empresas
  equipamentos: { select: { feito: true } },
  servicosAdicionais: { select: { id: true } },
  confirmacoes: CONFIRMACOES_DA_VISITA,
  // D1: a pausa aberta ("Pausada — motivo" no cartão), a espera da OS reaberta (a retomada dela é a base do aviso) e as
  // que já terminaram (o tempo de serviço, no Concluir)
  pausas: { orderBy: { inicio: "desc" }, select: { clientId: true, motivo: true, inicio: true, fim: true, impedimento: true, observacao: true } },
} satisfies Prisma.AtividadeOsSelect;

type AtividadeCartao = Prisma.AtividadeOsGetPayload<{ select: typeof SELECT_CARTAO }>;

export interface CartaoAtividade {
  atividadeId: string;
  osId: string;
  osNumero: string;
  titulo: string;
  tipoOs: { nome: string; cor: string } | null;
  status: string;
  prioridade: string;
  dataAgendada: Date | null;
  dia: string | null;
  hora: string | null;
  duracaoMin: number | null;
  cliente: string;
  telefone: string | null;
  unidade: string | null;
  /** A cidade do local de atendimento (o mesmo endereço do cartão e da rota): vai menor, ao lado do local, no Meu dia */
  cidade: string | null;
  /** O cliente tem mais de uma unidade ativa: o Meu dia mostra a unidade mesmo com nome genérico ("Matriz", "Unidade 2") */
  variasUnidades: boolean;
  endereco: string;
  rota: string | null;
  descricao: string;
  /** A OS veio de um chamado do cliente (portal ou QR Code): a descrição é o que ele pediu */
  chamado: boolean;
  /** O cliente exige o pedido dele ANTES da execução e ele ainda não veio: o início trava (lib/pedido-cliente) */
  aguardandoPedido?: boolean;
  /** O que o escritório escreveu para a visita: a observação da atividade e as observações da OS */
  orientacao: string;
  /**
   * O prazo DEFINIDO ("AAAA-MM-DD"): o da atividade ou o da OS, o mais próximo. null = ninguém
   * definiu prazo (vale o dia agendado, que o cartão já mostra). O selo é calculado na tela.
   */
  prazo: string | null;
  equipamentos: number;
  atendidos: number;
  adicionais: number;
  /** "A caminho" / "Cheguei" registrados HOJE (só nas listas; no retrato vão em `execucao.avisos`) */
  avisos?: AvisosTela;
  /** OS dividida em visitas diárias: qual é esta ("Visita 3 de 12"). Ausente = atividade comum */
  visita?: { numero: number; total: number };
  /**
   * "O que levar": materiais previstos da OS (quem põe é a rota, com a opção da empresa ligada —
   * lib/tecnico/o-que-levar-server). Ausente = opção desligada
   */
  materiais?: MaterialPrevisto[];
  /** Quando começou (ISO); a atividade em andamento antiga, sem a coluna, usa a hora agendada. null = não começou */
  iniciadaEm: string | null;
  /** Registrada depois de feita (Serviço já feito) e ainda sem concluir: o serviço terminou, faltam dados. Ausente nas demais */
  faltaCompletar?: true;
  /** OS reaberta: quando foi retomada. O aviso de esquecida conta daqui; o início continua a base das horas */
  retomadaEm?: string;
  /** OS reaberta: o que o escritório escreveu ao reabrir */
  motivoReabertura?: string;
  /** As pausas já terminadas: saem do tempo de serviço no Concluir. Ausente = nenhuma */
  pausasFeitas?: { inicio: string; fim: string }[];
  /** Quem abriu a OS e como ela chegou (dado de escritório: fica em "Detalhes") */
  criadoPor: string | null;
  origem: string;
  /** D1: a pausa aberta (null = em execução) */
  pausa: { clientId: string; motivo: string; inicio: string; impedimento: boolean } | null;
  /** Projetos (O-1, PR B): a obra e a etapa desta OS (null = OS fora de obra). O-2: a quantidade da etapa, para o técnico
   *  informar o executado ao concluir (só quando a etapa tem quantidade prevista) */
  obra: ObraDoCartao | null;
  /** OS simultâneas: o local de atendimento (chave opaca + nome para a pergunta do app) */
  local: LocalOs;
  /** O contato responsável pelo local (ficha do local): com quem falar ao chegar. Só o nome, com "Exibir dados do cliente" */
  responsavelLocal?: string | null;
  /**
   * Chegada pelo GPS: a OS tem unidade e ela está SEM posição no cadastro. Com o rastreamento ligado, o "Cheguei"
   * leva a posição do aparelho e o servidor grava na unidade (lib/tecnico/chegada-gps). Só o sim/não sai daqui.
   */
  localSemPosicao: boolean;
  /** Item 4 (Reabrir OS, 19/12): os "Equipamentos previstos" da OS; o Concluir pede a segunda confirmação abaixo disso */
  equipamentosPrevistos: number | null;
  /** A resposta do cliente para o dia e a hora marcados. Ausente = sem resposta */
  confirmacao?: RespostaVisita;
}

export type ObraDoCartao = {
  numero: string; titulo: string; etapa: string | null;
  quantidadePrevista?: number | null; unidade?: string | null; quantidadeExecutada?: number | null;
};

/** Junta os textos do escritório (sem repetir o mesmo texto), um parágrafo cada. */
const juntarTextos = (...textos: (string | null | undefined)[]) =>
  textos.map((t) => (t ?? "").trim()).filter((t, i, todos) => t && todos.indexOf(t) === i).join("\n\n");

export function montarCartao(a: AtividadeCartao): CartaoAtividade {
  const os = a.ordemServico;
  const u = os.unidade;
  const c = os.cliente;
  // Endereço da unidade (onde o serviço acontece); sem ele, o do cliente — e a chave do local (OS simultâneas)
  const { endereco: local, local: localOs } = localDoAtendimento(os);
  const aberta = a.pausas.find((p) => !p.fim);
  const resposta = a.status === "AGENDADA" ? respostaDaVisita(a, a.confirmacoes) : null;
  const retomada = retomadaDaReabertura(a.iniciadaEm, a.pausas);
  // As pausas vêm da mais nova para a mais antiga. A visita que começou de novo depois da retomada não é mais a reaberta
  const reabertura = a.pausas.find((p) => p.motivo === MOTIVO_REABERTA && (!p.fim || retomada))?.observacao?.trim();
  const feitas = a.pausas.flatMap((p) => (p.fim ? [{ inicio: p.inicio.toISOString(), fim: p.fim.toISOString() }] : []));
  return {
    local: localOs,
    responsavelLocal: (u?.contatoResponsavel?.ativo && u.contatoResponsavel.nome.trim()) || null,
    localSemPosicao: !!os.unidadeId && !!u && !temPosicao(u.latitude, u.longitude),
    atividadeId: a.id, osId: os.id, osNumero: os.numero, titulo: a.titulo, tipoOs: a.tipoOs, status: statusNoApp(a.status, os.status), prioridade: os.prioridade,
    dataAgendada: a.dataAgendada, dia: a.dataAgendada ? chaveDiaBR(a.dataAgendada) : null, hora: horaMarcada(a.dataAgendada, a.semHorario), duracaoMin: a.duracaoMin,
    cliente: (c.nomeFantasia ?? "").trim() || c.nome, telefone: (u?.telefone ?? "").trim() || (c.telefone ?? "").trim() || null, unidade: u?.nome ?? null,
    cidade: (local.cidade ?? "").trim() || null, variasUnidades: c.unidades.length > 1, endereco: enderecoEmLinha(local), rota: linkRota(local), descricao: os.descricao,
    chamado: os.origem === "PORTAL_CLIENTE", orientacao: juntarTextos(a.observacao, os.observacoes),
    prazo: prazoDefinido({ prazoAtividade: a.prazo, prazoOs: os.prazoExecucao }),
    equipamentos: a.equipamentos.length, atendidos: a.equipamentos.filter((e) => e.feito).length, adicionais: a.servicosAdicionais.length,
    // Atividade esquecida em andamento: o início (as antigas, sem a coluna, usam a hora agendada)
    // O que já foi feito e falta concluir: o relógio não corre, nem pede o término, que já foi informado
    iniciadaEm: (a.status === "EM_ANDAMENTO" && a.concluidaEm ? null : a.iniciadaEm ?? (a.status === "EM_ANDAMENTO" ? a.dataAgendada : null))?.toISOString() ?? null,
    ...(a.status === "EM_ANDAMENTO" && a.concluidaEm && { faltaCompletar: true as const }),
    // Dado de escritório (vai para "Detalhes" no topo da OS)
    criadoPor: os.criadoPor?.nome ?? null, origem: os.origem,
    equipamentosPrevistos: os.quantidadePrevista ?? null,
    pausa: aberta ? { clientId: aberta.clientId, motivo: aberta.motivo, inicio: aberta.inicio.toISOString(), impedimento: aberta.impedimento, ...(aberta.observacao?.trim() && { observacao: aberta.observacao }) } : null,
    ...(resposta && { confirmacao: resposta.situacao as RespostaVisita }),
    ...(retomada && { retomadaEm: retomada.toISOString() }),
    ...(reabertura && { motivoReabertura: reabertura }),
    ...(feitas.length && { pausasFeitas: feitas }),
    obra: os.projetoVinculo ? {
      numero: os.projetoVinculo.projeto.numero, titulo: os.projetoVinculo.projeto.titulo, etapa: os.projetoVinculo.etapa?.nome ?? null,
      quantidadePrevista: os.projetoVinculo.etapa?.quantidadePrevista != null ? Number(os.projetoVinculo.etapa.quantidadePrevista) : null,
      unidade: os.projetoVinculo.etapa?.unidadeQuantidade ?? null,
      quantidadeExecutada: os.projetoVinculo.quantidadeExecutada != null ? Number(os.projetoVinculo.quantidadeExecutada) : null,
    } : null,
  };
}

/**
 * Põe em cada cartão o "A caminho" / "Cheguei" de HOJE (uma consulta para a lista inteira): é o que
 * diz ao card se o técnico já chegou — e, portanto, se a OS abre.
 */
async function comAvisosDeHoje(cartoes: CartaoAtividade[], agora: Date): Promise<CartaoAtividade[]> {
  const avisos = await avisosDeHojePorAtividade(cartoes.map((c) => c.atividadeId), agora);
  return cartoes.map((c) => ({ ...c, avisos: avisos.get(c.atividadeId) ?? {} }));
}

/** Os cartões das atividades, com "Visita N de M" nas que são visita de uma OS em campanha */
async function cartoesDe(atividades: AtividadeCartao[]): Promise<CartaoAtividade[]> {
  const osIds = [...new Set(atividades.map((a) => a.ordemServico.id))];
  // As OS de cliente que exige o pedido ANTES da execução e ainda não o mandou (o cartão avisa antes do "Cheguei")
  const [visitas, travadas] = await Promise.all([
    numerosDasVisitas(atividades),
    osIds.length ? prisma.ordemServico.findMany({ where: { id: { in: osIds }, ...whereOsAguardando(["EXECUTAR"]) }, select: { id: true } }) : [],
  ]);
  const semPedido = new Set(travadas.map((o) => o.id));
  return atividades.map((a) => {
    const v = visitas.get(a.id);
    const c = v ? { ...montarCartao(a), visita: v } : montarCartao(a);
    return semPedido.has(a.ordemServico.id) ? { ...c, aguardandoPedido: true } : c;
  });
}

/**
 * Hoje: as atividades marcadas para hoje (Brasília) + as que ele começou (em outro dia, ou sem data) e ainda não
 * concluiu (precisa terminar), e as que ele chegou e ainda não iniciou quando o dia virou. Em ordem de horário.
 */
/** A atividade que o app mostra: nem ela nem a OS dela canceladas (a OS cancelada no escritório some do aparelho). */
export const ATIVA_NO_APP = { status: { not: "CANCELADA" }, ordemServico: { status: { not: "CANCELADA" } } } satisfies Prisma.AtividadeOsWhereInput;

export const ondeMeuDia = async (empresaId: string, tecnicoId: string, agora = new Date()): Promise<Prisma.AtividadeOsWhereInput> => {
  const chegou = [...(await chegadasAbertas({ empresaId, ...atividadesDoTecnico(tecnicoId) }, agora)).keys()];
  const inicio = inicioHojeBR(agora);
  const fim = inicioHojeBR(agora, 1);
  // AND explícito: o filtro do técnico já é um OR (responsável ou na equipe), e outro OR na mesma chave o apagaria
  return {
    AND: [
      { empresaId, ...ATIVA_NO_APP },
      atividadesDoTecnico(tecnicoId),
      // Em andamento entra com QUALQUER data — também sem data ou marcada para depois (começou e falta concluir); antes,
      // `dataAgendada < hoje` deixava a sem data fora do Meu dia (e o chat a oferecia)
      { OR: [{ dataAgendada: { gte: inicio, lt: fim } }, { status: "EM_ANDAMENTO" }, ...(chegou.length ? [{ id: { in: chegou } }] : []),
        // 24/12: a das 22h concluída à 1h40 é serviço feito hoje; sumia da tela assim que o técnico concluía
        { status: "CONCLUIDA", concluidaEm: { gte: inicio, lt: fim } }] },
    ],
  };
};

/**
 * 24/12: a OS que ninguém iniciou sumia do Hoje na virada do dia e só era achada em Agenda, "Dias anteriores". Volta em
 * uma linha discreta: as agendadas desde o último dia de semana (na segunda, desde a sexta) até ontem. Fica fora de
 * `ondeMeuDia` (o chat usa a mesma regra) e fora do contador e do "O que levar".
 */
const ondeNaoIniciadas = (empresaId: string, tecnicoId: string, agora: Date): Prisma.AtividadeOsWhereInput => ({
  empresaId, status: "AGENDADA", ordemServico: { status: { notIn: ["CANCELADA", "CONCLUIDA"] } }, ...atividadesDoTecnico(tecnicoId),
  dataAgendada: { gte: inicioDoDiaBR(meioDiaBR(diaDeSemanaAntes(chaveDiaBR(agora)))), lt: inicioHojeBR(agora) },
});

export async function meuDia(empresaId: string, tecnicoId: string, agora = new Date()) {
  const [atividades, deAntes] = await Promise.all([
    prisma.atividadeOs.findMany({ where: await ondeMeuDia(empresaId, tecnicoId, agora), select: SELECT_CARTAO }),
    prisma.atividadeOs.findMany({ where: ondeNaoIniciadas(empresaId, tecnicoId, agora), select: SELECT_CARTAO, orderBy: { dataAgendada: "asc" }, take: 20 }),
  ]);
  const cartoes = await comAvisosDeHoje(await cartoesDe(atividades), agora);
  const hoje = chaveDiaBR(agora);
  const noDia = new Set(atividades.map((a) => a.id));
  const paradas = deAntes.filter((a) => !noDia.has(a.id));
  return {
    dia: hoje,
    atividades: ordenarDoDia(cartoes.filter((c) => c.dia === hoje)),
    anteriores: ordenarDoDia(cartoes.filter((c) => c.dia !== hoje)),
    naoIniciadas: paradas.length ? await cartoesDe(paradas) : [],
  };
}

/**
 * Agenda: hoje e os próximos dias, agrupados por dia (em ordem de horário dentro do dia). P-13: `desde` desloca o
 * começo (14 = o "Ver mais 14 dias"; -7 = os "Dias anteriores"); quem limita o período é a rota (lib/tecnico/agenda).
 */
export async function agenda(empresaId: string, tecnicoId: string, dias = 14, agora = new Date(), desde = 0) {
  const inicio = inicioHojeBR(agora, desde);
  const fim = inicioHojeBR(agora, desde + dias);
  const atividades = await prisma.atividadeOs.findMany({
    where: { empresaId, ...ATIVA_NO_APP, dataAgendada: { gte: inicio, lt: fim }, ...atividadesDoTecnico(tecnicoId) },
    select: SELECT_CARTAO,
  });
  const porDia = new Map<string, CartaoAtividade[]>();
  for (const c of await comAvisosDeHoje(await cartoesDe(atividades), agora)) porDia.set(c.dia!, [...(porDia.get(c.dia!) ?? []), c]);
  return [...porDia.keys()].sort().map((dia) => ({ dia, atividades: ordenarDoDia(porDia.get(dia)!) }));
}

/**
 * Varredura g1-13 (07/12): as "Começadas antes" da Agenda — em andamento, marcadas para antes de hoje ou sem data (as
 * mesmas do grupo do Meu dia que a Agenda não mostra em nenhum dia; a marcada para um dia da Agenda já está nele).
 */
export async function comecadasAntes(empresaId: string, tecnicoId: string, agora = new Date()) {
  const chegou = [...(await chegadasAbertas({ empresaId, ...atividadesDoTecnico(tecnicoId) }, agora)).keys()];
  const atividades = await prisma.atividadeOs.findMany({
    where: {
      AND: [
        { empresaId, ...ATIVA_NO_APP },
        atividadesDoTecnico(tecnicoId),
        { OR: [{ status: "EM_ANDAMENTO", dataAgendada: { lt: inicioHojeBR(agora) } }, { status: "EM_ANDAMENTO", dataAgendada: null }, ...(chegou.length ? [{ id: { in: chegou } }] : [])] },
      ],
    },
    select: SELECT_CARTAO,
  });
  return ordenarDoDia(await comAvisosDeHoje(await cartoesDe(atividades), agora));
}

/** O cartão de UMA atividade (cabeçalho da execução no app). */
export async function cartaoDaAtividade(empresaId: string, atividadeId: string, filtro: Prisma.AtividadeOsWhereInput = {}) {
  const a = await lerPorPartes({ where: { id: atividadeId, empresaId, ...filtro }, select: SELECT_CARTAO } satisfies Prisma.AtividadeOsFindFirstArgs, (x) => prisma.atividadeOs.findFirst(x), 3);
  return a ? (await cartoesDe([a]))[0] : null;
}

/**
 * OPERACIONAL › ATIVIDADES, igual ao Field (op01, op02) — a regra pura da lista (sem banco nem React).
 *
 * Uma linha por atividade de OS, como no Field: Identificador (o número da OS), Data do agendamento, Cliente,
 * Localização e Editar. Clicar na linha só marca; o Editar abre a OS por cima da lista. No alto: Ver hoje, Exportar,
 * Otimizador, Colunas, Filtrar, Atualizar e Nova OS.
 *
 * Os parâmetros do endereço (os mesmos da planilha exportada):
 *   hoje=1       só as agendadas para hoje (Brasília) — o "Ver hoje"
 *   busca        a busca do alto: título, tipo de OS, colaborador e tudo o que acha a OS (lib/listas/busca-os)
 *   numero       o número da OS (ou parte dele), dos links antigos
 *   clienteId    o cliente
 *   tecnicoId    o colaborador responsável pela atividade
 *   projetoId    a obra (D-58)
 *   situacao     AGENDADA, EM_DESLOCAMENTO, EM_ANDAMENTO, CONCLUIDA, CANCELADA
 *   de, ate      o dia do agendamento (aaaa-mm-dd)
 *   atrasadas=1  só as atrasadas (condAtividadeAtrasada) — o "Precisa da sua atenção" do Painel abre aqui
 *   passouHorario=1  só as de hoje com a hora marcada já passada e sem início (lib/despacho/regras)
 *   confirmacao  A_PEDIR, ENVIADO, CONFIRMADA, OUTRO_DIA: a confirmação das visitas de hoje em diante (lib/visitas/confirmacao)
 *   pendencia    esquecidas | impedimento | nao_concluida | equipe_inativa: as visitas de um item das Pendências (lib/atividades/pendencias)
 *   arquivadas=1 mostra também as arquivadas (como o "Arquivadas" do filtro da OS)
 *   sort, dir    identificador | agendamento | cliente; asc | desc (padrão: o agendamento mais novo em cima, como
 *                no Field)
 */
import type { Prisma } from "@prisma/client";
import { hojeDiaCivil, inicioDiaBR, inicioHojeBR } from "@/lib/fuso";
import { whereChegouSemIniciar } from "@/lib/os/comecou";
import { SOLICITACAO_PENDENTE } from "@/lib/solicitacoes";
import { condPassouDoHorario } from "@/lib/despacho/regras";
import { obraDaVisita, type ObraDaVisita } from "@/lib/projetos/obra-da-visita";
import { buscaDaOs } from "@/lib/listas/busca-os";
import { confirmacaoDaLinha, type ConfirmacaoNaTela } from "@/lib/visitas/confirmacao";
import type { DonosDoTelefone } from "@/lib/clientes/busca-telefone-server";

/**
 * A ATIVIDADE ATRASADA (o "Precisa da sua atenção" do Painel e o filtro `atrasadas=1` da lista): a que não começou
 * (lib/os/comecou) e com o dia de referência já passado em Brasília — o prazo próprio ou, sem ele, o dia agendado. É a
 * mesma referência do Desempenho (lib/desempenho/regras › diaDeReferencia). A OS inativada e a solicitação ainda
 * pendente ficam fora (como na Agenda).
 */
export function condAtividadeAtrasada(agora: Date): Prisma.AtividadeOsWhereInput {
  return {
    status: "AGENDADA",
    // sem data (a "não concluída") não há chegada que valha: o prazo próprio continua contando
    AND: [{ OR: [{ dataAgendada: null }, { NOT: whereChegouSemIniciar(agora) }] }],
    OR: [
      { prazo: { lt: hojeDiaCivil(agora) } },
      { prazo: null, dataAgendada: { lt: inicioHojeBR(agora) } },
    ],
  };
}

export const SITUACOES_ATIVIDADE = ["AGENDADA", "EM_ANDAMENTO", "CONCLUIDA", "CANCELADA"] as const;
export type SituacaoAtividadeLista = (typeof SITUACOES_ATIVIDADE)[number];
export const ORDENS_ATIVIDADES = ["identificador", "agendamento", "cliente"] as const;
export type OrdemAtividades = (typeof ORDENS_ATIVIDADES)[number];

/** Os parâmetros que a gaveta Filtros liga (o "Limpar filtros" tira todos) */
export const PARAMS_FILTROS_ATIVIDADES = ["busca", "numero", "clienteId", "tecnicoId", "situacao", "de", "ate", "arquivadas", "descricao", "tipoOsId", "projetoId", "confirmacao"] as const;

export type ParamsAtividades = Partial<Record<string, string | string[] | undefined>>;
const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() ?? "";

/** "2026-12-11" → o começo do dia em Brasília; inválido → null */
function diaBR(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const [a, me, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (me < 1 || me > 12 || d < 1 || d > 31) return null;
  return inicioDiaBR(a, me - 1, d); // o mês do inicioDiaBR começa em 0
}
const MAIS_UM_DIA = 24 * 60 * 60 * 1000;

/**
 * O filtro das atividades. `escopoOs` é o "Ver só os próprios" de OS (lib/escopo/proprios › filtroOrdens): a lista
 * mostra só as atividades das OS que a pessoa vê.
 */
export function whereAtividades(empresaId: string, sp: ParamsAtividades, agora: Date, escopoOs: Prisma.OrdemServicoWhereInput = {}, telefone?: DonosDoTelefone | null): Prisma.AtividadeOsWhereInput {
  const os: Prisma.OrdemServicoWhereInput = { empresaId, ...escopoOs };
  const numero = um(sp.numero);
  // VO-37: a coluna mostra o número do chamado quando a OS veio de um (portal, QR, WhatsApp); a busca acha pelos dois,
  // como a lista de OS. Num AND: o escopo "Ver só os próprios" (filtroOrdens) já usa o OR da OS e não pode ser trocado.
  if (numero) os.AND = [{ OR: [{ numero: { contains: numero, mode: "insensitive" } }, { chamadoNumero: { contains: numero, mode: "insensitive" } }] }];
  const clienteId = um(sp.clienteId);
  if (clienteId) os.clienteId = clienteId;
  // D-58: as visitas de uma obra (a OS gerada pela etapa ou ligada à mão), como na lista de OS
  const projetoId = um(sp.projetoId);
  if (projetoId) os.projetoVinculo = { projetoId };
  // Como no Field: a descrição da OS e o tipo de OS (o da visita; sem ele, o da OS)
  const descricao = um(sp.descricao);
  if (descricao) os.descricao = { contains: descricao, mode: "insensitive" };

  const w: Prisma.AtividadeOsWhereInput = { ordemServico: os };
  if (um(sp.arquivadas) !== "1") w.arquivadaEm = null;
  const ands: Prisma.AtividadeOsWhereInput[] = [];
  // O responsável ou um dos outros técnicos da visita (o técnico que faltou aparece em todas as dele)
  const tecnicoId = um(sp.tecnicoId);
  if (tecnicoId) ands.push({ OR: [{ tecnicoId }, { tecnicosEquipe: { some: { tecnicoId } } }] });
  // Um tipo de OS ou vários separados por vírgula: vale qualquer um deles, como no Field
  const tipos = um(sp.tipoOsId).split(",").filter(Boolean);
  if (tipos.length) {
    const tipoOsId = tipos.length === 1 ? tipos[0] : { in: tipos };
    ands.push({ OR: [{ tipoOsId }, { tipoOsId: null, ordemServico: { tipoOsId } }] });
  }
  const situacao = um(sp.situacao);
  // Cancelar a OS não mexe na situação gravada da visita (o Reabrir devolve): aqui ela conta como cancelada
  if (situacao === "CANCELADA") ands.push({ OR: [{ status: "CANCELADA" }, { ordemServico: { status: "CANCELADA" } }] });
  else if ((SITUACOES_ATIVIDADE as readonly string[]).includes(situacao)) {
    w.status = situacao as SituacaoAtividadeLista;
    ands.push({ ordemServico: { status: { not: "CANCELADA" } } });
  }

  if (um(sp.atrasadas) === "1") {
    ands.push(condAtividadeAtrasada(agora));
    os.status = { not: "CANCELADA" };
    os.NOT = { ...SOLICITACAO_PENDENTE };
  }

  // Lote 9: "Passou do horário" (hora marcada de hoje já passou e a visita não começou)
  if (um(sp.passouHorario) === "1") {
    ands.push(condPassouDoHorario(agora));
    os.status = { notIn: ["CANCELADA", "CONCLUIDA"] };
    os.NOT = { ...SOLICITACAO_PENDENTE };
  }

  // "Ver hoje" manda sobre o período escolhido: é o dia de hoje em Brasília
  if (um(sp.hoje) === "1") {
    const ini = inicioHojeBR(agora);
    w.dataAgendada = { gte: ini, lt: new Date(ini.getTime() + MAIS_UM_DIA) };
  } else {
    const de = diaBR(um(sp.de));
    const ate = diaBR(um(sp.ate));
    if (de || ate) w.dataAgendada = { ...(de && { gte: de }), ...(ate && { lt: new Date(ate.getTime() + MAIS_UM_DIA) }) };
  }
  // A busca geral, como no Field: acha pelo número, pelo cliente, pelo local, pelo serviço ou por quem executa
  const busca = um(sp.busca);
  if (busca) {
    const contem = { contains: busca, mode: "insensitive" as const };
    ands.push({
      OR: [
        { titulo: contem },
        { ordemServico: { projetoVinculo: { etapa: { nome: contem } } } },
        { tipoOs: { nome: contem } },
        { tecnico: { nome: contem } },
        { tecnicosEquipe: { some: { tecnico: { nome: contem } } } },
        // o resto é da OS, com a pesquisa única dela: número, descrição, cliente, telefone, local, endereço e série
        ...buscaDaOs(busca, telefone).map((ordemServico) => ({ ordemServico })),
      ],
    });
  }
  if (ands.length) w.AND = ands;
  return w;
}

/** A lista está em um dia só ("Ver hoje" ou De igual a Até)? O dia; "hoje" sem data vira o de `hojeChave` */
export function diaDaLista(sp: ParamsAtividades, hojeChave: string): string | null {
  if (um(sp.hoje) === "1") return hojeChave;
  const de = um(sp.de);
  return de && de === um(sp.ate) && diaBR(de) ? de : null;
}

/** Num dia só, da primeira visita para a última (o roteiro do dia, como no Field); no resto, a mais nova em cima */
export function ordemAtividades(sp: ParamsAtividades): { sort: OrdemAtividades; dir: "asc" | "desc" } {
  const s = um(sp.sort);
  const sort = (ORDENS_ATIVIDADES as readonly string[]).includes(s) ? (s as OrdemAtividades) : "agendamento";
  const d = um(sp.dir);
  return { sort, dir: d === "asc" || d === "desc" ? d : sort === "agendamento" && !diaDaLista(sp, "hoje") ? "desc" : "asc" };
}

/** O orderBy do Prisma (o id no fim: a paginação não repete nem pula linha). Sem agendamento vai para o fim. */
export function orderByAtividades(sp: ParamsAtividades): Prisma.AtividadeOsOrderByWithRelationInput[] {
  const { sort, dir } = ordemAtividades(sp);
  const principal: Prisma.AtividadeOsOrderByWithRelationInput =
    sort === "identificador" ? { ordemServico: { numero: dir } }
      : sort === "cliente" ? { ordemServico: { cliente: { nome: dir } } }
        : { dataAgendada: { sort: dir, nulls: "last" } };
  return [principal, { criadoEm: "desc" }, { id: "asc" }];
}

export const ROTULO_SITUACAO_ATIVIDADE: Record<SituacaoAtividadeLista, string> = {
  AGENDADA: "Agendada", EM_ANDAMENTO: "Em andamento", CONCLUIDA: "Concluída", CANCELADA: "Cancelada",
};

/** O que o banco traz de cada atividade para a lista e para a planilha */
export interface AtividadeDoBanco {
  id: string; titulo: string; status: string; dataAgendada: Date | null; semHorario: boolean; arquivadaEm: Date | null;
  duracaoMin?: number | null;
  /** O responsável (o "De" do "Trocar técnico" da lista) */
  tecnicoId?: string | null;
  tecnico: { nome: string; avatar?: string | null } | null;
  tipoOs: { nome: string } | null;
  /** Os pedidos de confirmação da visita que ainda podem valer */
  confirmacoes?: Parameters<typeof confirmacaoDaLinha>[1];
  ordemServico: {
    id: string; numero: string; status: string; chamadoNumero: string | null; descricao?: string | null;
    cliente: { nome: string; nomeFantasia: string | null };
    unidade: { nome: string; logradouro?: string | null; numero?: string | null; cidade?: string | null; estado?: string | null } | null;
    projetoVinculo?: { projeto: { id: string; numero: string; titulo: string }; etapa: { nome: string } | null } | null;
  };
}

/** Uma linha da lista (o que vai para o navegador e para a planilha) */
export interface LinhaAtividade {
  id: string; osId: string;
  /** O Identificador do Field: o número da OS (o do chamado, quando houver) */
  identificador: string;
  /** ISO do agendamento (null = sem agendamento) */
  agendada: string | null; semHorario: boolean;
  /** A duração estimada (o "até" ao lado da hora) e a descrição da OS */
  duracaoMin?: number | null; descricao?: string | null;
  cliente: string;
  /** A Localização do Field: o local de atendimento (a unidade) */
  localizacao: string | null;
  endereco: string | null;
  titulo: string; tipo: string | null;
  /** D-58: a obra e a etapa, na OS de obra */
  obra?: ObraDaVisita | null;
  situacao: string; colaborador: string | null; colaboradorAvatar: string | null;
  /** Lote 9: o id do responsável (o "Trocar técnico" sugere quem sai) */
  colaboradorId?: string | null;
  arquivada: boolean;
  /** A confirmação do cliente; null na visita que não recebe o pedido (passada, iniciada, cancelada) */
  confirmacao?: ConfirmacaoNaTela | null;
}

export function linhaAtividade(a: AtividadeDoBanco, agora: Date = new Date()): LinhaAtividade {
  const u = a.ordemServico.unidade;
  const rua = u ? [u.logradouro, u.numero].filter(Boolean).join(", ") : "";
  const endereco = u ? [rua, [u.cidade, u.estado].filter(Boolean).join("/")].filter(Boolean).join(" — ") : "";
  return {
    id: a.id, osId: a.ordemServico.id,
    identificador: a.ordemServico.chamadoNumero ?? a.ordemServico.numero,
    agendada: a.dataAgendada ? a.dataAgendada.toISOString() : null, semHorario: a.semHorario,
    ...(a.duracaoMin && { duracaoMin: a.duracaoMin }), ...(a.ordemServico.descricao && { descricao: a.ordemServico.descricao }),
    cliente: a.ordemServico.cliente.nomeFantasia || a.ordemServico.cliente.nome,
    localizacao: u?.nome ?? null, endereco: endereco || null,
    titulo: a.titulo, tipo: a.tipoOs?.nome ?? null,
    // Como nas Atividades do dia: a visita da OS cancelada aparece como Cancelada
    situacao: a.ordemServico.status === "CANCELADA" ? "CANCELADA" : a.status, colaborador: a.tecnico?.nome ?? null, colaboradorAvatar: a.tecnico?.avatar ?? null,
    arquivada: !!a.arquivadaEm,
    ...(a.ordemServico.projetoVinculo && { obra: obraDaVisita(a.ordemServico.projetoVinculo) }),
    ...(a.tecnicoId !== undefined && { colaboradorId: a.tecnicoId }),
    ...(a.confirmacoes && { confirmacao: confirmacaoDaLinha({ status: a.status, dataAgendada: a.dataAgendada, semHorario: a.semHorario, osStatus: a.ordemServico.status }, a.confirmacoes, agora) }),
  };
}

/**
 * A "Data do agendamento" como o Field mostra (dd/mm/aaaa hh:mm, no relógio de Brasília). A visita gravada sem
 * horário mostra só o dia (o meio-dia guardado não é hora de verdade); sem agendamento, "Sem agendamento".
 */
export function textoAgendamento(iso: string | null, semHorario: boolean, formatar: (d: string, mascara: string) => string, duracaoMin?: number | null): string {
  if (!iso) return "Sem agendamento";
  if (semHorario) return `${formatar(iso, "dd/MM/yyyy")} (sem horário)`;
  const fim = duracaoMin ? ` até ${formatar(new Date(Date.parse(iso) + duracaoMin * 60_000).toISOString(), "HH:mm")}` : "";
  return `${formatar(iso, "dd/MM/yyyy HH:mm")}${fim}`;
}

/** Quantos filtros da gaveta estão ligados (o número no botão Filtrar) */
export function filtrosLigados(sp: ParamsAtividades): number {
  const de = um(sp.de) || um(sp.ate) ? 1 : 0;
  return PARAMS_FILTROS_ATIVIDADES.filter((k) => k !== "de" && k !== "ate" && um(sp[k]) !== "").length + de;
}

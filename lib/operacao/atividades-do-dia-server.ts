/**
 * AS ATIVIDADES DE UM DIA, para a Linha do tempo e o Mapa (lado do servidor). Uma consulta só, as mesmas regras da
 * Agenda (app/(dashboard)/calendario): por empresa, "Ver só os próprios" em OS (COM-1), a solicitação de cliente
 * ainda pendente não é agendamento, e o dia é o de Brasília. A OS inativada aparece como Cancelada (a legenda do
 * Field mostra) e nunca se move.
 *
 * Quem aparece: os técnicos de CAMPO ativos (os mesmos do Mapa) e, para nada sumir, quem tem atividade no dia
 * mesmo que não seja de campo ou tenha sido inativado depois.
 */
import { prisma } from "@/lib/prisma";
import { pessoasDaEmpresa } from "@/lib/chat/pessoas-servidor";
import { comEscopo, filtroOrdens, type QuemVe } from "@/lib/escopo/proprios";
import { SOLICITACAO_PENDENTE } from "@/lib/solicitacoes";
import { chaveDiaBR, diaCivilDeChave, inicioDiaBR } from "@/lib/fuso";
import { desdeQuandoEmCurso, idsEmCursoDeOutroDia } from "@/lib/os/em-curso-server";
import { fotosDosColaboradores } from "@/lib/colaborador/foto-server";
import { situacaoDaAtividade, type Situacao } from "@/lib/operacao/situacao";
import { SELECT_AUSENCIA, motivoDaAusencia } from "@/lib/operacao/ausencia";
import { SELECT_OBRA_DA_OS, obraDaVisita, type ObraDaVisita } from "@/lib/projetos/obra-da-visita";

export interface AtividadeDoDia {
  id: string;
  osId: string;
  numero: string;
  /** O nome que aparece na barra e no pino (o fantasia, quando há) */
  cliente: string;
  titulo: string;
  unidade: { nome: string; lat: number | null; lng: number | null } | null;
  tipoOs: { id: string; nome: string } | null;
  /** D-58: a obra e a etapa, na OS de obra */
  obra?: ObraDaVisita | null;
  /** O responsável (tecnico_id) */
  responsavelId: string | null;
  /** O responsável e os demais da atividade */
  tecnicoIds: string[];
  /** Início agendado (ISO); a visita "sem horário" vem com `semHorario` */
  inicio: string | null;
  semHorario: boolean;
  duracaoMin: number | null;
  iniciadaEm: string | null;
  concluidaEm: string | null;
  /** O deslocamento do dia ("A caminho" → "Cheguei" ou o início); `ate` nulo = ainda a caminho */
  deslocamento: { de: string; ate: string | null } | null;
  situacao: Situacao;
  /** A visita em curso que veio de outro dia ("31/12"); vazio = é deste dia (lib/os/em-curso-server) */
  desde?: string | null;
  /** Dá para reagendar arrastando: atividade ainda não começada, de OS aberta */
  movel: boolean;
}

export interface TecnicoDaOperacao {
  id: string; nome: string; foto: string | null; equipeIds: string[];
  /** O último contato do app dele (ISO), para o ponto verde. Só vem para quem vê Conversas, como na lista Pessoas */
  contatoEm?: string | null;
  /** Fora no dia pedido: "férias", "afastado" ou "não trabalha no dia" (lib/operacao/ausencia) */
  ausencia?: string | null;
}
export interface EquipeDaOperacao { id: string; nome: string }

/** "AAAA-MM-DD" válido, senão null */
export function lerDia(texto: string | null | undefined): string | null {
  if (!texto || !/^\d{4}-\d{2}-\d{2}$/.test(texto)) return null;
  // 2026-02-31 não existe: o Date rolaria para março
  return diaCivilDeChave(texto)?.toISOString().slice(0, 10) === texto ? texto : null;
}

/** O começo e o fim (exclusivo) do dia de Brasília */
export function limitesDoDia(dia: string): { gte: Date; lt: Date } {
  const [a, m, d] = dia.split("-").map(Number);
  return { gte: inicioDiaBR(a, m - 1, d), lt: inicioDiaBR(a, m - 1, d + 1) };
}

const FINALIZADAS = ["CONCLUIDA", "CANCELADA"];

/**
 * As atividades agendadas no dia, já com a situação (a ordem é a do horário). `emCurso`: no dia de hoje, entra também a
 * visita em curso que atravessou a meia-noite (o Painel, a Linha do tempo e o Mapa). Quem soma vários dias não pede,
 * para não contar a mesma visita duas vezes.
 */
export async function atividadesDoDia(empresaId: string, quem: QuemVe, dia: string, agora: Date = new Date(), op: { emCurso?: boolean } = {}): Promise<AtividadeDoDia[]> {
  const outras = op.emCurso && dia === chaveDiaBR(agora) ? await idsEmCursoDeOutroDia(empresaId, agora) : [];
  const deOutroDia = new Set(outras);
  const diaCivil = diaCivilDeChave(dia)!;
  const linhas = await prisma.atividadeOs.findMany({
    where: {
      empresaId,
      OR: [{ dataAgendada: limitesDoDia(dia) }, ...(outras.length ? [{ id: { in: outras } }] : [])],
      ordemServico: comEscopo({ empresaId, NOT: { ...SOLICITACAO_PENDENTE } }, filtroOrdens(quem)),
    },
    select: {
      id: true, titulo: true, status: true, dataAgendada: true, semHorario: true, duracaoMin: true, iniciadaEm: true, concluidaEm: true,
      tecnicoId: true, tecnicosEquipe: { select: { tecnicoId: true }, orderBy: { criadoEm: "asc" } },
      tipoOs: { select: { id: true, nome: true } },
      pausas: { where: { fim: null }, select: { impedimento: true } },
      avisosCliente: { where: outras.length ? { OR: [{ dia: diaCivil }, { evento: "CHEGOU" }] } : { dia: diaCivil }, orderBy: { registradoEm: "desc" }, select: { evento: true, registradoEm: true } },
      ordemServico: {
        select: {
          id: true, numero: true, status: true,
          cliente: { select: { nome: true, nomeFantasia: true } },
          unidade: { select: { nome: true, latitude: true, longitude: true } },
          projetoVinculo: SELECT_OBRA_DA_OS,
        },
      },
    },
    orderBy: [{ dataAgendada: "asc" }, { criadoEm: "asc" }],
  });

  return linhas.map((a) => {
    const os = a.ordemServico;
    const tecnicoIds = [...new Set([a.tecnicoId, ...a.tecnicosEquipe.map((t) => t.tecnicoId)].filter((x): x is string => !!x))];
    const caminho = a.avisosCliente.find((v) => v.evento === "A_CAMINHO")?.registradoEm ?? null;
    // A chegada de outro dia só fala da visita que veio dele; nas de hoje, vale a de hoje
    const chegou = a.avisosCliente.find((v) => v.evento === "CHEGOU" && (deOutroDia.has(a.id) || chaveDiaBR(v.registradoEm) === dia))?.registradoEm ?? null;
    const fimDesloc = chegou ?? (a.iniciadaEm && caminho && a.iniciadaEm > caminho ? a.iniciadaEm : null);
    const osInativada = os.status === "CANCELADA";
    const situacao = osInativada ? "CANCELADA" : situacaoDaAtividade({
      status: a.status, temExecutor: tecnicoIds.length > 0, avisosCliente: a.avisosCliente, pausasAbertas: a.pausas,
    }, agora);
    return {
      id: a.id,
      osId: os.id,
      numero: os.numero,
      cliente: (os.cliente.nomeFantasia ?? "").trim() || os.cliente.nome,
      titulo: a.titulo,
      unidade: os.unidade ? { nome: os.unidade.nome, lat: os.unidade.latitude, lng: os.unidade.longitude } : null,
      tipoOs: a.tipoOs,
      obra: obraDaVisita(os.projetoVinculo),
      responsavelId: a.tecnicoId,
      tecnicoIds,
      inicio: a.dataAgendada?.toISOString() ?? null,
      semHorario: a.semHorario,
      duracaoMin: a.duracaoMin,
      iniciadaEm: a.iniciadaEm?.toISOString() ?? null,
      concluidaEm: a.concluidaEm?.toISOString() ?? null,
      deslocamento: caminho ? { de: caminho.toISOString(), ate: fimDesloc?.toISOString() ?? null } : null,
      situacao,
      desde: deOutroDia.has(a.id) ? desdeQuandoEmCurso(a, chegou) : null,
      movel: !deOutroDia.has(a.id) && a.status === "AGENDADA" && !FINALIZADAS.includes(os.status),
    };
  });
}

/**
 * Os técnicos das linhas: os de CAMPO ativos e quem mais tiver atividade no dia (`extras`), com a foto (endereço,
 * não o base64) e as equipes de que faz parte (membro ou líder) para o filtro por equipe. `presenca`: também o último
 * contato do app (o ponto verde); quem chama só pede com a permissão Conversas. `dia`: também quem está fora nesse dia.
 */
export async function tecnicosDaOperacao(empresaId: string, extras: string[] = [], presenca = false, dia?: string): Promise<{ tecnicos: TecnicoDaOperacao[]; equipes: EquipeDaOperacao[] }> {
  const [tecnicos, equipes] = await Promise.all([
    prisma.tecnico.findMany({
      where: { empresaId, OR: [{ ativo: true, tipoEquipe: "CAMPO" }, ...(extras.length ? [{ id: { in: extras } }] : [])] },
      select: { id: true, nome: true, equipesMembro: { select: { id: true } }, ...SELECT_AUSENCIA },
      orderBy: { nome: "asc" },
    }),
    prisma.equipe.findMany({ where: { empresaId, status: "ATIVA" }, select: { id: true, nome: true, liderId: true }, orderBy: { nome: "asc" } }),
  ]);
  const [fotos, pessoas] = await Promise.all([
    fotosDosColaboradores(tecnicos.map((t) => t.id)),
    presenca ? pessoasDaEmpresa(empresaId) : [],
  ]);
  const contatos = new Map(pessoas.map((p) => [p.tecnicoId, p.contatoEm]));
  return {
    tecnicos: tecnicos.map((t) => ({
      id: t.id, nome: t.nome, foto: fotos.get(t.id) ?? null,
      equipeIds: [...new Set([...t.equipesMembro.map((e) => e.id), ...equipes.filter((e) => e.liderId === t.id).map((e) => e.id)])],
      ...(presenca ? { contatoEm: contatos.get(t.id)?.toISOString() ?? null } : {}),
      ...(dia ? { ausencia: motivoDaAusencia(t, dia) } : {}),
    })),
    equipes: equipes.map((e) => ({ id: e.id, nome: e.nome })),
  };
}

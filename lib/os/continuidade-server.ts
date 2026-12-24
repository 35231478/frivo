/**
 * A26: a continuidade entre equipes na mesma OS, no banco. As regras moram em lib/os/continuidade.ts; aqui, ler a OS,
 * conferir os vínculos (cada equipamento conta para uma atividade só) e gravar o "Recado para a próxima equipe".
 */
import { prisma } from "@/lib/prisma";
import { nomeEquipamento } from "@/lib/execucao/vinculos";
import { nomesTecnicosAtividade, rotuloEquipe, textoTecnicosAtividade } from "@/lib/atividade-equipe";
import { estadoConversaOs } from "@/lib/chat/conversa-os-servidor";
import {
  atividadeAnterior, conflitosAoVincular, mensagemConflito, normalizarRecado, ondeJaConta, pendentesDaOs,
  type ConflitoEquipamento,
} from "@/lib/os/continuidade";

const SELECT_ATIVIDADE = {
  id: true, titulo: true, status: true, concluidaEm: true, criadoEm: true, resumo: true,
  recadoProxima: true, recadoProximaPorId: true, recadoProximaEm: true, atividadeAnteriorId: true,
  tecnico: { select: { nome: true } }, tecnicosEquipe: { select: { tecnico: { select: { nome: true } } } }, equipe: { select: { nome: true } },
  equipamentos: { select: { equipamentoId: true, feito: true, refazer: true, observacao: true, necessidade: true, situacao: true } },
} as const;

/** A atividade anterior como o escritório e o app mostram: quem fez, quando, o resumo e o recado */
export interface AnteriorRetrato {
  id: string;
  titulo: string;
  concluidaEm: string | null;
  executores: string | null;
  resumo: string | null;
  recado: string | null;
  recadoPor: string | null;
  recadoEm: string | null;
  /**
   * Só no retrato do app (g2-59): quem fez foi só quem está com o aparelho (o técnico da sessão, sem mais ninguém).
   * Ausente (escritório ou retrato antigo guardado no aparelho) = não se sabe.
   */
  souEu?: boolean;
  /** Só no retrato do app (P-08): o número da OUTRA OS de onde veio a anterior. Ausente = a mesma OS */
  outraOs?: string;
}

/** P-08: até quantos dias para trás o "Atendimento anterior" do app procura em outras OS da mesma unidade */
export const DIAS_ANTERIOR_OUTRAS_OS = 90;

/**
 * P-08 (só o app): a última atividade CONCLUÍDA de OUTRA OS da mesma unidade (OS sem unidade: o mesmo cliente, também
 * sem unidade), com algum dos equipamentos desta OS (os vinculados às atividades dela e o principal), concluída nos
 * `DIAS_ANTERIOR_OUTRAS_OS` dias antes desta atividade (antes de agora, se ela não foi concluída). Nenhuma: null.
 */
export async function anteriorDeOutraOs(empresaId: string, osId: string, atividadeId: string, agora = new Date()): Promise<AnteriorRetrato | null> {
  const [os, propria, vinculos] = await Promise.all([
    prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { clienteId: true, unidadeId: true, equipamentoId: true } }),
    prisma.atividadeOs.findFirst({ where: { id: atividadeId, empresaId }, select: { concluidaEm: true } }),
    prisma.atividadeEquipamento.findMany({ where: { atividade: { ordemServicoId: osId, empresaId } }, select: { equipamentoId: true } }),
  ]);
  if (!os) return null;
  const ids = [...new Set([os.equipamentoId, ...vinculos.map((v) => v.equipamentoId)].filter((x): x is string => !!x))];
  if (!ids.length) return null;
  const ate = propria?.concluidaEm && propria.concluidaEm < agora ? propria.concluidaEm : agora;
  const a = await prisma.atividadeOs.findFirst({
    where: {
      empresaId, status: "CONCLUIDA", ordemServicoId: { not: osId },
      concluidaEm: { gte: new Date(ate.getTime() - DIAS_ANTERIOR_OUTRAS_OS * 86_400_000), lt: ate },
      ordemServico: os.unidadeId ? { empresaId, unidadeId: os.unidadeId } : { empresaId, clienteId: os.clienteId, unidadeId: null },
      equipamentos: { some: { equipamentoId: { in: ids } } },
    },
    orderBy: [{ concluidaEm: "desc" }, { id: "asc" }],
    select: { ...SELECT_ATIVIDADE, ordemServico: { select: { numero: true } } },
  });
  if (!a) return null;
  const nomes = await nomesDeUsuarios(empresaId, [a.recadoProximaPorId]);
  return {
    id: a.id, titulo: a.titulo, concluidaEm: a.concluidaEm?.toISOString() ?? null,
    executores: textoTecnicosAtividade(a), resumo: a.resumo?.trim() || null,
    recado: a.recadoProxima, recadoPor: a.recadoProximaPorId ? nomes.get(a.recadoProximaPorId) ?? null : null,
    recadoEm: a.recadoProximaEm?.toISOString() ?? null,
    outraOs: a.ordemServico.numero,
  };
}

export interface PendenteRetrato {
  equipamentoId: string;
  nome: string;
  motivo: string | null;
  /** O título da última atividade em que esteve */
  atividade: string | null;
}

export interface Continuidade {
  anterior: AnteriorRetrato | null;
  pendentes: PendenteRetrato[];
}

async function nomesDeUsuarios(empresaId: string, ids: (string | null)[]): Promise<Map<string, string>> {
  const lista = [...new Set(ids.filter((x): x is string => !!x))];
  if (!lista.length) return new Map();
  const us = await prisma.usuario.findMany({ where: { empresaId, id: { in: lista } }, select: { id: true, nome: true } });
  return new Map(us.map((u) => [u.id, (u.nome ?? "").trim() || "Usuário"]));
}

/**
 * O que a nova atividade da OS traz: a anterior (a última concluída; com `foraDe`, sem contar a própria, e a que está
 * ligada a ela quando houver) e os equipamentos pendentes. OS de outra empresa: null.
 */
export async function continuidadeDaOs(empresaId: string, osId: string, foraDe?: string | null): Promise<Continuidade | null> {
  const os = await prisma.ordemServico.findFirst({
    where: { id: osId, empresaId },
    select: { equipamentoId: true, atividades: { select: SELECT_ATIVIDADE, orderBy: { criadoEm: "asc" } } },
  });
  if (!os) return null;
  const propria = foraDe ? os.atividades.find((a) => a.id === foraDe) : null;
  const ligada = propria?.atividadeAnteriorId ? os.atividades.find((a) => a.id === propria.atividadeAnteriorId) : null;
  const anterior = ligada ?? atividadeAnterior(os.atividades, foraDe);
  const vinculos = os.atividades.flatMap((a) => a.equipamentos.map((e) => ({ ...e, atividadeId: a.id })));
  const pendentes = pendentesDaOs(os.atividades, vinculos, os.equipamentoId);
  const [equipamentos, nomes] = await Promise.all([
    pendentes.length
      ? prisma.equipamento.findMany({ where: { id: { in: pendentes.map((p) => p.equipamentoId) }, empresaId }, select: { id: true, nome: true, marca: true, modelo: true } })
      : Promise.resolve([]),
    nomesDeUsuarios(empresaId, [anterior?.recadoProximaPorId ?? null]),
  ]);
  const nomeEq = new Map(equipamentos.map((e) => [e.id, nomeEquipamento(e)]));
  const titulo = new Map(os.atividades.map((a) => [a.id, a.titulo]));
  return {
    anterior: anterior ? {
      id: anterior.id, titulo: anterior.titulo, concluidaEm: anterior.concluidaEm?.toISOString() ?? null,
      executores: textoTecnicosAtividade(anterior), resumo: anterior.resumo?.trim() || null,
      recado: anterior.recadoProxima, recadoPor: anterior.recadoProximaPorId ? nomes.get(anterior.recadoProximaPorId) ?? null : null,
      recadoEm: anterior.recadoProximaEm?.toISOString() ?? null,
    } : null,
    // o equipamento apagado (ou de outra empresa) não aparece
    pendentes: pendentes.filter((p) => nomeEq.has(p.equipamentoId)).map((p) => ({
      equipamentoId: p.equipamentoId, nome: nomeEq.get(p.equipamentoId)!, motivo: p.motivo, atividade: p.atividadeId ? titulo.get(p.atividadeId) ?? null : null,
    })),
  };
}

/** O recado de uma atividade como as telas mostram. `souEu` (só no retrato do app, g2-59): quem deixou é o usuário da sessão */
export interface RecadoRetrato { recado: string | null; recadoPor: string | null; recadoEm: string | null; souEu?: boolean }

/** Quem está com o aparelho (a sessão do app): o usuário e o técnico ligado a ele */
export interface QuemPede { usuarioId: string; tecnicoId: string | null }

/**
 * g2-59: a atividade foi feita só por `tecnicoId` (o responsável e a equipe da atividade, sem mais ninguém)? Sem técnico
 * na sessão ou atividade sem técnico (só a equipe): não.
 */
export function feitaSoPor(a: { tecnicoId: string | null; tecnicosEquipe: { tecnicoId: string }[] }, tecnicoId: string | null): boolean {
  if (!tecnicoId) return false;
  const ids = new Set([a.tecnicoId, ...a.tecnicosEquipe.map((t) => t.tecnicoId)].filter((x): x is string => !!x));
  return ids.size === 1 && ids.has(tecnicoId);
}

/**
 * Item 15 (A26 no app): um equipamento da OS que já conta em OUTRA atividade dela — o selo da lista do app ("Feito em
 * 05/12 por Equipe B"). `em`: quando foi feito (só o atendido); `por`: a equipe, senão quem marcou como feito, senão o
 * responsável da atividade.
 */
export interface FeitoRetrato {
  equipamentoId: string;
  atividadeId: string;
  /** O título da outra atividade */
  atividade: string;
  tipo: ConflitoEquipamento["tipo"];
  em: string | null;
  por: string | null;
}

/** Onde cada equipamento da OS já conta fora da atividade `atividadeId` (a regra: lib/os/continuidade › ondeJaConta) */
export async function feitosParaRetrato(empresaId: string, osId: string, atividadeId: string): Promise<FeitoRetrato[]> {
  const atividades = await prisma.atividadeOs.findMany({
    where: { ordemServicoId: osId, empresaId, status: { not: "CANCELADA" }, id: { not: atividadeId } },
    select: {
      id: true, titulo: true, status: true, concluidaEm: true, criadoEm: true,
      tecnico: { select: { nome: true } }, tecnicosEquipe: { select: { tecnico: { select: { nome: true } } } }, equipe: { select: { nome: true } },
      equipamentos: { select: { equipamentoId: true, feito: true, feitoEm: true, feitoPor: { select: { nome: true } } } },
    },
  });
  if (!atividades.length) return [];
  const vinculos = atividades.flatMap((a) => a.equipamentos.map((e) => ({ ...e, atividadeId: a.id })));
  const porId = new Map(atividades.map((a) => [a.id, a]));
  return ondeJaConta(atividadeId, atividades, vinculos).map((c) => {
    const a = porId.get(c.atividadeId)!;
    const v = vinculos.find((x) => x.atividadeId === c.atividadeId && x.equipamentoId === c.equipamentoId);
    const atendido = c.tipo === "ATENDIDO";
    const por = a.equipe ? rotuloEquipe(a.equipe.nome) : (atendido ? v?.feitoPor?.nome : null) ?? nomesTecnicosAtividade(a)[0] ?? null;
    return { ...c, atividade: a.titulo, em: atendido ? (v?.feitoEm ?? a.concluidaEm)?.toISOString() ?? null : null, por };
  });
}

/**
 * O que o app leva da continuidade, no retrato da atividade (vale sem sinal): a anterior (a ligada a esta, senão a
 * última concluída da OS), o recado que esta atividade deixa, a conversa da OS (null = desligada na empresa) e, item 15,
 * onde os equipamentos da OS já contam fora dela (`feitos`). Com `eu` (a sessão do app), g2-59: `souEu` na anterior e
 * no recado diz se foi quem está com o aparelho (o app não oferece "Falar com quem atendeu" para falar consigo mesmo).
 * P-08: com `outrasOs` (a opção da empresa, ligada de fábrica) e a OS sem anterior própria, a anterior vem de outra OS
 * da mesma unidade (anteriorDeOutraOs), com `outraOs`. O escritório (continuidadeDaOs) continua só com a mesma OS.
 */
export async function continuidadeParaRetrato(empresaId: string, osId: string, atividadeId: string, eu?: QuemPede, opcoes: { outrasOs?: boolean } = {}):
  Promise<{ anterior: AnteriorRetrato | null; recado: RecadoRetrato; conversaOs: { chave: string; somenteLeitura: boolean } | null; feitos: FeitoRetrato[] }> {
  const [c, e, propria, feitos] = await Promise.all([
    continuidadeDaOs(empresaId, osId, atividadeId),
    estadoConversaOs(empresaId, osId),
    prisma.atividadeOs.findFirst({ where: { id: atividadeId, empresaId }, select: { recadoProxima: true, recadoProximaPorId: true, recadoProximaEm: true } }),
    feitosParaRetrato(empresaId, osId, atividadeId),
  ]);
  const anterior = c?.anterior ?? (c && opcoes.outrasOs ? await anteriorDeOutraOs(empresaId, osId, atividadeId) : null);
  const [nomes, quemFez] = await Promise.all([
    nomesDeUsuarios(empresaId, [propria?.recadoProximaPorId ?? null]),
    eu && anterior
      ? prisma.atividadeOs.findFirst({ where: { id: anterior.id, empresaId }, select: { tecnicoId: true, tecnicosEquipe: { select: { tecnicoId: true } } } })
      : Promise.resolve(null),
  ]);
  return {
    anterior: anterior ? { ...anterior, ...(eu && { souEu: !!quemFez && feitaSoPor(quemFez, eu.tecnicoId) }) } : null,
    recado: {
      recado: propria?.recadoProxima ?? null, recadoPor: propria?.recadoProximaPorId ? nomes.get(propria.recadoProximaPorId) ?? null : null,
      recadoEm: propria?.recadoProximaEm?.toISOString() ?? null,
      // sem recado, nada a dizer (o retrato fica como era)
      ...(eu && propria?.recadoProximaPorId && { souEu: propria.recadoProximaPorId === eu.usuarioId }),
    },
    conversaOs: e?.ativa ? { chave: `os:${osId}`, somenteLeitura: e.somenteLeitura } : null,
    feitos,
  };
}

export type ResultadoConferencia = { ok: true } | { ok: false; status: 409; erro: string; conflitos: (ConflitoEquipamento & { mensagem: string })[] };

/**
 * Cada equipamento conta para uma atividade só: confere os equipamentos que vão entrar na atividade `destinoId` da OS.
 * Os marcados em `refazer` entram de novo de propósito. A recusa traz uma mensagem por equipamento.
 */
export async function conferirVinculos(empresaId: string, osId: string, destinoId: string, equipamentoIds: readonly string[], refazer: readonly string[] = []): Promise<ResultadoConferencia> {
  if (!equipamentoIds.length) return { ok: true };
  const atividades = await prisma.atividadeOs.findMany({
    where: { ordemServicoId: osId, empresaId },
    select: { id: true, titulo: true, status: true, concluidaEm: true, criadoEm: true, equipamentos: { where: { equipamentoId: { in: [...equipamentoIds] } }, select: { equipamentoId: true, feito: true } } },
  });
  const vinculos = atividades.flatMap((a) => a.equipamentos.map((e) => ({ ...e, atividadeId: a.id })));
  const conflitos = conflitosAoVincular(destinoId, equipamentoIds, atividades, vinculos, new Set(refazer));
  if (!conflitos.length) return { ok: true };
  const eqs = await prisma.equipamento.findMany({ where: { id: { in: conflitos.map((c) => c.equipamentoId) }, empresaId }, select: { id: true, nome: true, marca: true, modelo: true } });
  const nome = new Map(eqs.map((e) => [e.id, nomeEquipamento(e)]));
  const titulo = new Map(atividades.map((a) => [a.id, a.titulo]));
  const lista = conflitos.map((c) => ({ ...c, mensagem: mensagemConflito(c, nome.get(c.equipamentoId) ?? "Equipamento", titulo.get(c.atividadeId) ?? "") }));
  return { ok: false, status: 409, erro: lista.map((c) => c.mensagem).join(" "), conflitos: lista };
}

export type ResultadoRecado = { ok: true; dados: { recado: string | null; recadoPor: string | null; recadoEm: string | null } } | { ok: false; status: number; erro: string };

/**
 * Grava o "Recado para a próxima equipe" da atividade (vazio apaga). A atividade cancelada não leva recado. Pelo app,
 * só quem é da atividade (a rota confere o escopo); pelo escritório, quem edita a OS. A mesma gravação de novo não muda nada.
 */
export async function gravarRecado(a: { empresaId: string; usuarioId: string; atividadeId: string; osId?: string | null; texto: string | null | undefined }): Promise<ResultadoRecado> {
  const atv = await prisma.atividadeOs.findFirst({
    where: { id: a.atividadeId, empresaId: a.empresaId, ...(a.osId && { ordemServicoId: a.osId }) },
    select: { id: true, status: true, recadoProxima: true, recadoProximaPorId: true, recadoProximaEm: true },
  });
  if (!atv) return { ok: false, status: 404, erro: "Atividade não encontrada. Atualize a página." };
  if (atv.status === "CANCELADA") return { ok: false, status: 409, erro: "Atividade cancelada não leva recado." };
  const recado = normalizarRecado(a.texto);
  const r = recado === atv.recadoProxima
    ? atv
    : await prisma.atividadeOs.update({
      where: { id: atv.id },
      data: { recadoProxima: recado, recadoProximaPorId: recado ? a.usuarioId : null, recadoProximaEm: recado ? new Date() : null },
      select: { recadoProxima: true, recadoProximaPorId: true, recadoProximaEm: true },
    });
  const nomes = await nomesDeUsuarios(a.empresaId, [r.recadoProximaPorId]);
  return { ok: true, dados: { recado: r.recadoProxima, recadoPor: r.recadoProximaPorId ? nomes.get(r.recadoProximaPorId) ?? null : null, recadoEm: r.recadoProximaEm?.toISOString() ?? null } };
}

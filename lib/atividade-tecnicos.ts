import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { veiculoSugerido } from "@/lib/veiculos/sugerido-server";
import { mostrarEspecialidades } from "@/lib/relatorio-os/dados";

/**
 * Vários técnicos na mesma atividade da OS (escolhidos um a um ou a partir de uma EQUIPE).
 * - `atividades_os.tecnico_id` continua sendo o RESPONSÁVEL (o líder da equipe, se estiver
 *   na lista; senão o 1º escolhido) — a OS segue ligada a técnico como sempre;
 * - os demais ficam em `atividade_tecnicos`;
 * - `atividades_os.equipe_id` registra a equipe usada (só registro; a composição real é a lista).
 * Execução/conclusão continua regida pelas permissões (ordens.editar / ordens.concluir):
 * qualquer membro com essa permissão pode executar.
 *
 * Quem executa é OBRIGATÓRIO ao criar/salvar a atividade (equipe OU colaboradores).
 * Atividades antigas sem executor continuam abrindo e mudando de status normalmente;
 * só ao salvar a edição é que o executor passa a ser exigido.
 */

import { agendarPush, notificarAtribuicao } from "@/lib/push/eventos";
import { notificarSaidaDaVisita } from "@/lib/push/saida-visita";
import { registrarSaidaDaAtividade } from "@/lib/execucao/saida-atividade";

export class ErroTecnicos extends Error {}

export const MSG_SEM_EXECUTOR = "Escolha quem executa: uma equipe ou um ou mais colaboradores.";

/**
 * Include padrão para exibir os técnicos de uma atividade (responsável + equipe). Com as especialidades, como a página
 * da OS: a atividade devolvida por uma rota substitui a da tela, e sem elas a linha "especialista em…" sumia.
 */
export const INCLUDE_TECNICOS_ATIVIDADE = {
  tecnico: { select: { id: true, nome: true, especialidades: true } },
  equipe: { select: { id: true, nome: true, cor: true } },
  // A9: todas as equipes escolhidas e quem estava (informado pelo app; `presentesEm` vem com os campos da atividade)
  equipes: { select: { equipe: { select: { id: true, nome: true, cor: true } } }, orderBy: { criadoEm: "asc" } },
  presentes: { select: { tecnicoId: true } },
  tecnicosEquipe: { select: { tecnico: { select: { id: true, nome: true, especialidades: true } } }, orderBy: { criadoEm: "asc" } },
  veiculo: { select: { id: true, placa: true, modelo: true, marca: true } },
} satisfies Prisma.AtividadeOsInclude;

type ComEspecialidades = { tecnico: { especialidades: string[] } | null; tecnicosEquipe: { tecnico: { especialidades: string[] } }[] };
/** "Mostrar especialidades do técnico" desligado (Configurações › Impressão da OS): saem vazias — a regra da página da OS */
export async function especialidadesConformeEmpresa<T extends ComEspecialidades>(empresaId: string, a: T): Promise<T> {
  if (await mostrarEspecialidades(empresaId)) return a;
  return {
    ...a, tecnico: a.tecnico && { ...a.tecnico, especialidades: [] },
    tecnicosEquipe: a.tecnicosEquipe.map((t) => ({ ...t, tecnico: { ...t.tecnico, especialidades: [] } })),
  } as T;
}

export interface DefinicaoTecnicos {
  /** Todos os técnicos da atividade (com ou sem o responsável). */
  tecnicoIds: string[];
  /** Responsável; se omitido, o líder da 1ª equipe (se estiver na lista) ou o 1º. */
  responsavelId?: string | null;
  equipeId?: string | null;
  /** A9: todas as equipes escolhidas (a 1ª é a `equipeId`). Ausente = só a `equipeId` */
  equipeIds?: string[];
}

/** Quem já está na atividade (edição): continua aceito mesmo se foi inativado depois. */
export interface VinculosAtuais {
  tecnicoIds: string[];
  equipeId: string | null;
  /** A9: as equipes já escolhidas (continuam aceitas mesmo inativadas depois) */
  equipeIds?: string[];
}

/** A9: as equipes do pedido, sem repetir, a `equipeId` primeiro (no máximo 10) */
export function equipesDoPedido(def: Pick<DefinicaoTecnicos, "equipeId" | "equipeIds">): string[] {
  return [...new Set([def.equipeId, ...(def.equipeIds ?? [])].filter((x): x is string => !!x))].slice(0, 10);
}

/**
 * Valida e normaliza: técnicos ativos da empresa, com competência no tipo de OS (quando
 * houver — mesma regra do seletor de técnico) e equipe ativa da empresa.
 * Na edição, `vinculosAtuais` lista quem JÁ está na atividade: esses continuam aceitos mesmo
 * inativos (reeditar uma atividade antiga não pode travar). Inativo só é recusado como vínculo NOVO.
 */
export async function resolverTecnicos(
  empresaId: string, def: DefinicaoTecnicos, tipoOsId: string | null,
  opts: { exigir?: boolean; vinculosAtuais?: VinculosAtuais } = {},
) {
  const ids = [...new Set(def.tecnicoIds.filter(Boolean))].slice(0, 30);
  const pedidas = equipesDoPedido(def);
  if (opts.exigir && !ids.length) {
    throw new ErroTecnicos(pedidas.length
      ? `${pedidas.length > 1 ? "As equipes escolhidas não têm" : "A equipe escolhida não tem"} colaboradores aptos (ativos e com competência neste tipo de OS). Adicione colaboradores.`
      : MSG_SEM_EXECUTOR);
  }
  const atuais = opts.vinculosAtuais;
  // A9: todas as equipes escolhidas, cada uma da empresa e ativa (a que já estava na atividade continua aceita)
  const jaVinculadas = new Set([atuais?.equipeId, ...(atuais?.equipeIds ?? [])].filter(Boolean));
  // As equipes, os colaboradores e quem tem a competência saem juntos; as conferências seguem na ordem de sempre
  const [achadas, encontrados, aptos] = await Promise.all([
    pedidas.length ? prisma.equipe.findMany({ where: { id: { in: pedidas }, empresaId }, select: { id: true, liderId: true, status: true } }) : [],
    ids.length ? prisma.tecnico.findMany({ where: { id: { in: ids }, empresaId }, select: { id: true, nome: true, ativo: true } }) : [],
    ids.length && tipoOsId ? prisma.tecnico.findMany({ where: { id: { in: ids }, empresaId, competencias: { some: { id: tipoOsId } } }, select: { id: true } }) : [],
  ]);
  const equipes = pedidas.map((id) => achadas.find((e) => e.id === id && (e.status === "ATIVA" || jaVinculadas.has(e.id))));
  if (equipes.some((e) => !e)) throw new ErroTecnicos(pedidas.length > 1 ? "Uma das equipes é inválida ou está inativa." : "Equipe inválida ou inativa. Escolha outra.");
  const equipe = equipes[0] ?? null;
  if (ids.length) {
    const jaVinculados = new Set(atuais?.tecnicoIds ?? []);
    const validos = encontrados.filter((t) => t.ativo || jaVinculados.has(t.id));
    if (validos.length !== ids.length) throw new ErroTecnicos("Um ou mais técnicos são inválidos ou estão inativos.");
    if (tipoOsId) {
      const comCompetencia = new Set(aptos.map((t) => t.id));
      const sem = encontrados.filter((t) => !comCompetencia.has(t.id)).map((t) => t.nome);
      if (sem.length) throw new ErroTecnicos(`Sem competência neste tipo de OS: ${sem.join(", ")}.`);
    }
  }
  const pedido = def.responsavelId && ids.includes(def.responsavelId) ? def.responsavelId : null;
  // O líder da 1ª equipe escolhida que estiver na lista (A9: com várias equipes, na ordem em que foram escolhidas)
  const lider = equipes.map((e) => e!.liderId).find((l): l is string => !!l && ids.includes(l)) ?? null;
  const responsavel = pedido ?? lider ?? ids[0] ?? null;
  return { responsavel, outros: ids.filter((i) => i !== responsavel), equipeId: equipe?.id ?? null, equipeIds: equipes.map((e) => e!.id) };
}

/**
 * Grava a composição (substitui a lista anterior de técnicos adicionais). Quem ENTROU na atividade recebe o
 * push "Nova OS para você" depois da resposta (lib/push/eventos › notificarAtribuicao, que relê a atividade:
 * transação desfeita ou técnico que saiu de novo não recebe nada). Devolve os técnicos novos.
 */
export async function gravarTecnicos(
  tx: Prisma.TransactionClient, atividadeId: string, r: { responsavel: string | null; outros: string[]; equipeId: string | null; equipeIds?: string[] },
  /** `avisarSaida: false`: quem chama junta as saídas da ação num aviso só (a troca em lote) */
  /** `avisarEntrada: false`: quem entrou foi quem tocou (Assumir visita): não recebe "Nova OS para você" */
  opcoes: { avisarSaida?: boolean; avisarEntrada?: boolean } = {},
): Promise<string[]> {
  const antes = await tx.atividadeOs.findUnique({ where: { id: atividadeId }, select: { empresaId: true, tecnicoId: true, equipeId: true, equipes: { select: { equipeId: true } }, tecnicosEquipe: { select: { tecnicoId: true } } } });
  const jaEstavam = new Set([antes?.tecnicoId, ...(antes?.tecnicosEquipe ?? []).map((t) => t.tecnicoId)].filter(Boolean));
  await tx.atividadeOs.update({ where: { id: atividadeId }, data: { tecnicoId: r.responsavel, equipeId: r.equipeId } });
  await tx.atividadeTecnico.deleteMany({ where: { atividadeId } });
  if (r.outros.length) await tx.atividadeTecnico.createMany({ data: r.outros.map((tecnicoId) => ({ atividadeId, tecnicoId })) });
  // A9: as equipes escolhidas (a lista inteira; com uma equipe só, a mesma da `equipe_id`)
  const equipeIds = equipesDoPedido(r);
  await tx.atividadeEquipe.deleteMany({ where: { atividadeId, equipeId: { notIn: equipeIds } } });
  if (equipeIds.length) await tx.atividadeEquipe.createMany({ data: equipeIds.map((equipeId) => ({ atividadeId, equipeId })), skipDuplicates: true });
  // Quem saiu da atividade deixa de constar como presente
  const ficam = [r.responsavel, ...r.outros].filter((t): t is string => !!t);
  await tx.atividadePresente.deleteMany({ where: { atividadeId, tecnicoId: { notIn: ficam } } });
  const novos = [r.responsavel, ...r.outros].filter((t): t is string => !!t && !jaEstavam.has(t));
  if (novos.length && opcoes.avisarEntrada !== false) agendarPush(() => notificarAtribuicao(atividadeId, novos));
  // Quem saiu pode estar sem sinal, com a visita feita no celular: as fotos e as respostas dele ainda entram
  const sairam = [...jaEstavam].filter((t): t is string => !!t && !ficam.includes(t));
  if (antes) {
    await registrarSaidaDaAtividade(tx, antes.empresaId, atividadeId, sairam, {
      responsavel: antes.tecnicoId, outros: (antes.tecnicosEquipe ?? []).map((t) => t.tecnicoId), equipeId: antes.equipeId, equipeIds: (antes.equipes ?? []).map((e) => e.equipeId),
    });
  }
  // Quem saiu também é avisado, para não ir ao cliente à toa (relê a atividade, como o de cima)
  if (antes && opcoes.avisarSaida !== false) {
    for (const tecnicoId of jaEstavam) {
      if (tecnicoId && !ficam.includes(tecnicoId)) agendarPush(() => notificarSaidaDaVisita({ empresaId: antes.empresaId, tecnicoId, atividadeIds: [atividadeId], trocou: novos.length > 0 }));
    }
  }
  return novos;
}

/**
 * O mesmo que `gravarTecnicos`, para a atividade que está NASCENDO: quem executa vai no próprio `create`. Não há lista
 * anterior a ler nem a apagar (eram 8 idas ao banco depois do INSERT, dentro da transação).
 */
export function tecnicosAoCriar(r: { responsavel: string | null; outros: string[]; equipeId: string | null; equipeIds?: string[] }) {
  const equipeIds = equipesDoPedido(r);
  return {
    tecnicoId: r.responsavel, equipeId: r.equipeId,
    ...(r.outros.length && { tecnicosEquipe: { createMany: { data: r.outros.map((tecnicoId) => ({ tecnicoId })) } } }),
    ...(equipeIds.length && { equipes: { createMany: { data: equipeIds.map((equipeId) => ({ equipeId })) } } }),
  };
}

/**
 * "Nova OS para você" da atividade criada com `tecnicosAoCriar`: todos são novos nela, o RESPONSÁVEL primeiro.
 * `autor`: o colaborador que abriu a OS no app não recebe aviso do que ele mesmo criou.
 */
export function avisarTecnicosDaNova(atividadeId: string, r: { responsavel: string | null; outros: string[]; autor?: string }) {
  const novos = [r.responsavel, ...r.outros].filter((t): t is string => !!t && t !== r.autor);
  if (novos.length) agendarPush(() => notificarAtribuicao(atividadeId, novos));
}

/**
 * Lê `tecnicoIds`/`responsavelId`/`equipeId` do corpo da requisição (undefined = não mexer).
 * O formato antigo (só `tecnicoId`) vira uma definição de 1 técnico — passa pelas mesmas validações.
 */
export function lerDefinicao(body: any): DefinicaoTecnicos | undefined {
  if (body && !Array.isArray(body.tecnicoIds) && typeof body.tecnicoId === "string") {
    return { tecnicoIds: body.tecnicoId ? [body.tecnicoId] : [], responsavelId: body.tecnicoId || null, equipeId: null };
  }
  if (!body || !Array.isArray(body.tecnicoIds)) return undefined;
  const equipeId = typeof body.equipeId === "string" && body.equipeId ? body.equipeId : null;
  // A9: `equipeIds` (várias equipes); sem ele, só a `equipeId` (o formato de antes)
  const equipeIds = Array.isArray(body.equipeIds) ? body.equipeIds.filter((x: unknown): x is string => typeof x === "string" && !!x) : undefined;
  return {
    tecnicoIds: body.tecnicoIds.filter((x: unknown): x is string => typeof x === "string"),
    responsavelId: typeof body.responsavelId === "string" ? body.responsavelId : null,
    equipeId: equipeId ?? equipeIds?.[0] ?? null,
    ...(equipeIds && { equipeIds }),
  };
}

/** `veiculoId` do corpo: undefined = não informado; null = sem veículo; string = escolhido. */
export function lerVeiculo(body: any): string | null | undefined {
  if (!body || !("veiculoId" in body) || body.veiculoId === undefined) return undefined;
  return typeof body.veiculoId === "string" && body.veiculoId ? body.veiculoId : null;
}

/**
 * Veículo da atividade. Escolhido → valida que é da empresa. Não informado → puxa o padrão
 * (equipe → veículo da equipe; colaborador → veículo padrão do responsável), como a tela faz.
 */
export async function resolverVeiculo(
  empresaId: string, pedido: string | null | undefined, r: { responsavel: string | null; equipeId: string | null },
): Promise<string | null> {
  if (pedido) {
    const v = await prisma.veiculo.findFirst({ where: { id: pedido, empresaId }, select: { id: true } });
    if (!v) throw new ErroTecnicos("Veículo inválido. Escolha outro.");
    return v.id;
  }
  if (pedido === null) return null;
  return veiculoSugerido(prisma, empresaId, r);
}

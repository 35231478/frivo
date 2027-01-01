/**
 * Formulários, modelo único: o checklist de equipamento lido do modelo novo, com o mesmo formato de hoje.
 *  - Com a cópia feita para a empresa (lib/formularios/modelo-novo.ts › modeloNovoAtivo), itens e respostas vêm de
 *    formulario_campos / formulario_respostas (os checklists copiados); sem ela, de checklist_tipo_itens /
 *    checklist_respostas, como sempre. Quem não copiou continua vendo o antigo.
 *  - A escolha do modelo de cada tipo (o do tipo de OS, senão o geral; congelado quando a atividade começa) não
 *    muda: lib/checklist/modelos-server decide o modelo, e aqui só se lê o formulário que corresponde a ele.
 *  - As gravações continuam nas tabelas de hoje (relatório, PMOC, desempenho e ocorrências leem delas) e são
 *    espelhadas no modelo novo (espelharChecklist*). Os ids devolvidos são os de hoje (item e resposta), tirados de
 *    "origem_legado": o app e a fila offline não mudam.
 */
import { Prisma, type RespostaChecklist, type TipoRespostaChecklist } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { SEM_CHECKLIST, type ModelosDaAtividade } from "@/lib/checklist/modelos-server";
import { espelho, type Escopo } from "@/lib/formularios/copia-sql";
import { idLegado, modeloNovoAtivo } from "@/lib/formularios/modelo-novo";

type Db = Prisma.TransactionClient | typeof prisma;

export interface ItemChecklist {
  id: string; tipoEquipamentoId: string; modeloId: string | null; texto: string;
  tipoResposta: TipoRespostaChecklist; formatoResposta: string | null;
  pedirFoto: boolean; pedirObservacao: boolean; unidade: string | null; grandeza: string | null;
  valorMin: Prisma.Decimal | null; valorMax: Prisma.Decimal | null; ordem: number; ativo: boolean; criadoEm: Date;
}

export interface RespostaChecklistLida {
  id: string; empresaId: string; atividadeId: string; equipamentoId: string; itemId: string;
  status: RespostaChecklist | null; observacao: string | null; textoItem: string;
  valor: Prisma.Decimal | null; unidade: string | null; faixaMin: Prisma.Decimal | null; faixaMax: Prisma.Decimal | null;
  foraDaFaixa: boolean; audioUrl: string | null; respondidoPorId: string | null; respondidoEm: Date;
  item: ItemChecklist;
}

const SELECT_ITEM = {
  id: true, tipoEquipamentoId: true, modeloId: true, texto: true, tipoResposta: true, formatoResposta: true,
  pedirFoto: true, pedirObservacao: true, unidade: true, grandeza: true, valorMin: true, valorMax: true,
  ordem: true, ativo: true, criadoEm: true,
} as const satisfies Prisma.ChecklistTipoItemSelect;

const ORDEM_ITENS = [{ ordem: "asc" }, { criadoEm: "asc" }] as const;
const PREFIXO_ITEM = "checklist_item:";
const PREFIXO_RESPOSTA = "checklist_resposta:";
const STATUS = new Set(["OK", "ATENCAO", "NAO_SE_APLICA"]);

const dec = (v: unknown) => (v === null || v === undefined || v === "" ? null : new Prisma.Decimal(v as number | string));
const fidDoModelo = (tipoEquipamentoId: string, modeloId: string | null) =>
  idLegado("fl", modeloId ? `checklist_modelo:${modeloId}` : `checklist_geral:${tipoEquipamentoId}`);
export const campoDoItem = (itemId: string) => idLegado("fc", `${PREFIXO_ITEM}${itemId}`);

type CampoCopiado = { label: string; ordem: number; ativo: boolean; config: Prisma.JsonValue; origemLegado: string | null };
const SELECT_CAMPO = { label: true, ordem: true, ativo: true, config: true, origemLegado: true } as const;

/** A pergunta copiada de volta no formato do item de hoje */
export function itemDoCampo(c: CampoCopiado): ItemChecklist {
  const k = (c.config ?? {}) as Record<string, unknown>;
  return {
    id: (c.origemLegado ?? "").slice(PREFIXO_ITEM.length), tipoEquipamentoId: String(k.tipoEquipamentoId ?? ""),
    modeloId: (k.modeloId as string | undefined) ?? null, texto: c.label,
    tipoResposta: (k.tipoResposta as TipoRespostaChecklist | undefined) ?? "OK_ATENCAO_NA",
    formatoResposta: (k.formatoResposta as string | undefined) ?? null,
    pedirFoto: k.pedirFoto === true, pedirObservacao: k.pedirObservacao === true,
    unidade: (k.unidade as string | undefined) ?? null, grandeza: (k.grandeza as string | undefined) ?? null,
    valorMin: dec(k.valorMin), valorMax: dec(k.valorMax), ordem: c.ordem, ativo: c.ativo,
    criadoEm: dataDoJson(k.criadoEm),
  };
}

/** A data guardada em "config" (timestamp do Postgres, sem fuso = UTC, como o Prisma grava) */
function dataDoJson(v: unknown): Date {
  if (typeof v !== "string") return new Date(0);
  return new Date(/(Z|[+-]\d\d(:?\d\d)?)$/.test(v) ? v : `${v}Z`);
}

/** A mesma ordem nos dois caminhos: quando respondeu, depois o id (o de hoje) */
const porResposta = (a: { respondidoEm: Date; id: string }, b: { respondidoEm: Date; id: string }) =>
  a.respondidoEm.getTime() - b.respondidoEm.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

const porOrdem = (a: ItemChecklist, b: ItemChecklist) => a.ordem - b.ordem || a.criadoEm.getTime() - b.criadoEm.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

const parDoModelo = (tipoEquipamentoId: string, modeloId: string | null) => `${tipoEquipamentoId}|${modeloId ?? ""}`;

/**
 * Os itens ATIVOS de várias atividades (cada uma com os modelos dela), numa leitura só: cada modelo é lido uma vez,
 * mesmo usado em muitas visitas. Na ordem de `mapas`, o mesmo que itensDoChecklist de cada um.
 */
export async function itensDosChecklists(empresaId: string, mapas: readonly ModelosDaAtividade[], db: Db = prisma, novo?: boolean): Promise<ItemChecklist[][]> {
  const pares = new Map(mapas.flatMap((m) => [...m].filter(([, x]) => x !== SEM_CHECKLIST).map(([t, x]) => [parDoModelo(t, x), [t, x] as const] as const)));
  if (!pares.size) return mapas.map(() => []);
  const doPar = new Map<string, ItemChecklist[]>([...pares.keys()].map((k) => [k, []]));
  if (!(novo ?? await modeloNovoAtivo(empresaId, db))) {
    const itens = await db.checklistTipoItem.findMany({
      where: { empresaId, ativo: true, OR: [...pares.values()].map(([tipoEquipamentoId, modeloId]) => ({ tipoEquipamentoId, modeloId })) }, orderBy: [...ORDEM_ITENS], select: SELECT_ITEM,
    });
    for (const i of itens) doPar.get(parDoModelo(i.tipoEquipamentoId, i.modeloId))!.push(i);
  } else {
    const formularios = new Map([...pares].map(([k, [t, x]]) => [fidDoModelo(t, x), k]));
    const campos = await db.formularioCampo.findMany({
      where: { formularioId: { in: [...formularios.keys()] }, ativo: true, origemLegado: { startsWith: PREFIXO_ITEM }, formulario: { empresaId } },
      select: { ...SELECT_CAMPO, formularioId: true },
    });
    for (const c of campos) doPar.get(formularios.get(c.formularioId)!)!.push(itemDoCampo(c));
  }
  return mapas.map((m) => [...m].flatMap(([t, x]) => (x === SEM_CHECKLIST ? [] : doPar.get(parDoModelo(t, x))!)).sort(porOrdem));
}

/** Os itens ATIVOS dos modelos escolhidos (o mesmo que filtroItensDosModelos), na ordem */
export async function itensDoChecklist(empresaId: string, mapa: ModelosDaAtividade, filtro: { tipoResposta?: TipoRespostaChecklist } = {}, db: Db = prisma): Promise<ItemChecklist[]> {
  const [itens] = await itensDosChecklists(empresaId, [mapa], db);
  return itens.filter((i) => !filtro.tipoResposta || i.tipoResposta === filtro.tipoResposta);
}

/**
 * Atividade concluída: os itens como estavam ao concluir. Editar o checklist depois não muda a OS concluída: o item
 * criado depois da conclusão não entra, e o item respondido mantém o texto da resposta. O item respondido que saiu do
 * checklist continua à mostra, no fim e sem ser exigido, como já era (lib/execucao/dados.ts, "antigos").
 */
export function itensNaConclusao(
  itens: readonly ItemChecklist[], respostas: readonly Pick<RespostaChecklistLida, "itemId" | "textoItem">[], concluidaEm: Date | null,
): ItemChecklist[] {
  if (!concluidaEm) return [...itens];
  const texto = new Map<string, string>();
  for (const r of respostas) if (!texto.has(r.itemId)) texto.set(r.itemId, r.textoItem);
  return itens
    .filter((i) => texto.has(i.id) || i.criadoEm.getTime() <= concluidaEm.getTime())
    .map((i) => (texto.has(i.id) ? { ...i, texto: texto.get(i.id)! } : i));
}

/** Um item pelo id (ativo ou não), da empresa */
export async function itemDoChecklist(empresaId: string, itemId: string, db: Db = prisma): Promise<ItemChecklist | null> {
  if (!(await modeloNovoAtivo(empresaId, db))) return db.checklistTipoItem.findFirst({ where: { id: itemId, empresaId }, select: SELECT_ITEM });
  const c = await db.formularioCampo.findFirst({ where: { id: campoDoItem(itemId), formulario: { empresaId } }, select: SELECT_CAMPO });
  return c ? itemDoCampo(c) : null;
}

/** As respostas de checklist (de uma ou mais atividades; opcional: um equipamento, alguns itens), com o item */
export async function respostasDoChecklist(
  empresaId: string,
  onde: { atividadeId: string | string[]; equipamentoId?: string; itemIds?: string[]; comAudio?: boolean },
  db: Db = prisma,
  novo?: boolean,
): Promise<RespostaChecklistLida[]> {
  const atividades = Array.isArray(onde.atividadeId) ? onde.atividadeId : [onde.atividadeId];
  if (!atividades.length || (onde.itemIds && !onde.itemIds.length)) return [];
  if (!(novo ?? await modeloNovoAtivo(empresaId, db))) {
    return db.checklistResposta.findMany({
      where: {
        empresaId, atividadeId: { in: atividades }, ...(onde.equipamentoId && { equipamentoId: onde.equipamentoId }),
        ...(onde.itemIds && { itemId: { in: onde.itemIds } }),
      },
      orderBy: [{ respondidoEm: "asc" }, { id: "asc" }],
      select: {
        id: true, empresaId: true, atividadeId: true, equipamentoId: true, itemId: true, status: true, observacao: true, textoItem: true,
        valor: true, unidade: true, faixaMin: true, faixaMax: true, foraDaFaixa: true, audioUrl: !!onde.comAudio, respondidoPorId: true, respondidoEm: true,
        item: { select: SELECT_ITEM },
      },
    }).then((rs) => rs.map((r) => ({ ...r, audioUrl: r.audioUrl ?? null })).sort(porResposta));
  }
  const linhas = await db.formularioResposta.findMany({
    where: {
      origemLegado: { startsWith: PREFIXO_RESPOSTA },
      preenchimento: { empresaId, atividadeId: { in: atividades }, ...(onde.equipamentoId && { equipamentoId: onde.equipamentoId }) },
      ...(onde.itemIds && { campoId: { in: onde.itemIds.map(campoDoItem) } }),
    },
    orderBy: [{ respondidoEm: "asc" }, { id: "asc" }],
    select: {
      valor: true, valorNumero: true, arquivos: true, observacao: true, foraDaFaixa: true, unidade: true, faixaMin: true, faixaMax: true,
      textoPergunta: true, respondidoPorId: true, respondidoEm: true, origemLegado: true,
      preenchimento: { select: { atividadeId: true, equipamentoId: true } }, campo: { select: SELECT_CAMPO },
    },
  });
  return linhas.map((r) => {
    const item = itemDoCampo(r.campo);
    return {
      id: (r.origemLegado ?? "").slice(PREFIXO_RESPOSTA.length), empresaId,
      atividadeId: r.preenchimento.atividadeId!, equipamentoId: r.preenchimento.equipamentoId!, itemId: item.id,
      status: r.valor && STATUS.has(r.valor) ? (r.valor as RespostaChecklist) : null,
      observacao: r.observacao, textoItem: r.textoPergunta ?? item.texto, valor: r.valorNumero,
      unidade: r.unidade, faixaMin: r.faixaMin, faixaMax: r.faixaMax, foraDaFaixa: r.foraDaFaixa,
      audioUrl: onde.comAudio ? audioDe(r.arquivos) : null, respondidoPorId: r.respondidoPorId, respondidoEm: r.respondidoEm ?? new Date(0), item,
    };
  }).sort(porResposta);
}

/** Os ids (de hoje) das respostas com áudio nestas atividades (o áudio em si é servido à parte) */
export async function respostasComAudio(empresaId: string, atividadeIds: string[], db: Db = prisma, novo?: boolean): Promise<string[]> {
  if (!atividadeIds.length) return [];
  if (!(novo ?? await modeloNovoAtivo(empresaId, db))) {
    return (await db.checklistResposta.findMany({ where: { empresaId, atividadeId: { in: atividadeIds }, audioUrl: { not: null } }, select: { id: true } })).map((r) => r.id);
  }
  const linhas = await db.$queryRaw<{ origem: string }[]>`
    SELECT r."origem_legado" AS "origem" FROM "formulario_respostas" r
    JOIN "formulario_preenchimentos" p ON p."id" = r."preenchimento_id"
    WHERE p."empresa_id" = ${empresaId} AND p."atividade_id" = ANY (${atividadeIds}) AND r."origem_legado" LIKE 'checklist_resposta:%'
      AND r."arquivos" @? '$[*].audioUrl'`;
  return linhas.map((l) => l.origem.slice(PREFIXO_RESPOSTA.length));
}

function audioDe(arquivos: unknown): string | null {
  if (!Array.isArray(arquivos)) return null;
  for (const a of arquivos) if (a && typeof a === "object" && typeof (a as { audioUrl?: unknown }).audioUrl === "string") return (a as { audioUrl: string }).audioUrl;
  return null;
}

/* ───────── Espelho: depois de gravar nas tabelas de hoje, refaz a cópia daquele pedaço (com a cópia feita) ───────── */

async function rodar(db: Db, e: Escopo) {
  if (!(await modeloNovoAtivo(e.empresaId, db))) return;
  const comandos = espelho(e);
  const executar = async (tx: Prisma.TransactionClient) => { for (const c of comandos) await tx.$executeRawUnsafe(c.sql, ...c.params); };
  if ("$transaction" in db) await (db as typeof prisma).$transaction(executar);
  else await executar(db);
}

/** Itens, modelos ou o "checklist geral" do tipo de OS mudaram: refaz as perguntas e os vínculos do tipo de equipamento */
export const espelharChecklistDoTipo = (db: Db, empresaId: string, tipoEquipamentoId: string) =>
  rodar(db, { tipo: "checklistDoTipo", empresaId, tipoEquipamentoId });

/** Mudou algo que vale para todos os tipos (o "checklist geral" de um tipo de OS, um tipo de OS apagado) */
export async function espelharChecklistDaEmpresa(db: Db, empresaId: string) {
  if (!(await modeloNovoAtivo(empresaId, db))) return;
  const tipos = await db.tipoEquipamentoCustom.findMany({ where: { empresaId }, select: { id: true } });
  for (const t of tipos) await espelharChecklistDoTipo(db, empresaId, t.id);
}

/** Respostas, áudio ou fotos de item mudaram numa atividade: refaz os preenchimentos de checklist dela */
export const espelharChecklistDaAtividade = (db: Db, empresaId: string, atividadeId: string) =>
  rodar(db, { tipo: "checklistDaAtividade", empresaId, atividadeId });

/** Checklist de veículo: o modelo (itens) mudou */
export const espelharVeiculoModelo = (db: Db, empresaId: string, templateId: string) =>
  rodar(db, { tipo: "veiculoModelo", empresaId, templateId });

/** Checklist de veículo: um checklist preenchido mudou (criado, editado, inativado, reativado) */
export const espelharVeiculoPreenchido = (db: Db, empresaId: string, preenchidoId: string) =>
  rodar(db, { tipo: "veiculoPreenchido", empresaId, preenchidoId });

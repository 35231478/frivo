/**
 * Formulários, modelo único: o checklist de veículo lido do modelo novo, com o mesmo formato de hoje.
 *  - Com a cópia feita para a empresa, os itens do modelo e as respostas de cada checklist vêm de formulario_campos /
 *    formulario_respostas; sem ela (ou num checklist que não foi copiado, como o inativado), das tabelas de hoje.
 *  - O cabeçalho do checklist (situação, colaborador, observação, quem editou, inativado, correções) continua na
 *    linha de hoje: só os itens e as respostas mudam de lugar.
 *  - As gravações continuam nas tabelas de hoje e são espelhadas (lib/formularios/checklist-novo › espelharVeiculo*).
 */
import { Prisma, type TipoItemChecklist } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { idLegado, modeloNovoAtivo } from "@/lib/formularios/modelo-novo";

type Db = Prisma.TransactionClient | typeof prisma;

export interface ItemModeloVeiculo {
  id: string; categoria: string; descricao: string; tipo: TipoItemChecklist; opcoes: string[]; obrigatorio: boolean; ordem: number; ativo: boolean;
}
export interface ItemPreenchidoVeiculo {
  id: string; checklistId: string; itemTemplateId: string; valor: string | null; foto: string | null; alerta: boolean; itemTemplate: ItemModeloVeiculo;
}

const SELECT_ITEM = { id: true, categoria: true, descricao: true, tipo: true, opcoes: true, obrigatorio: true, ordem: true, ativo: true } as const;
const PREFIXO_ITEM = "checklist_veiculo_item:";
const PREFIXO_RESPOSTA = "checklist_item_preenchido:";
const SELECT_CAMPO = { label: true, obrigatorio: true, ordem: true, ativo: true, config: true, origemLegado: true } as const;

type Campo = { label: string; obrigatorio: boolean; ordem: number; ativo: boolean; config: Prisma.JsonValue; origemLegado: string | null };
function itemDoCampo(c: Campo): ItemModeloVeiculo {
  const k = (c.config ?? {}) as Record<string, unknown>;
  return {
    id: (c.origemLegado ?? "").slice(PREFIXO_ITEM.length), categoria: String(k.categoria ?? ""), descricao: c.label,
    tipo: String(k.tipoItem ?? "OK_NOK") as TipoItemChecklist, opcoes: Array.isArray(k.opcoesOriginais) ? (k.opcoesOriginais as string[]) : [],
    obrigatorio: c.obrigatorio, ordem: c.ordem, ativo: c.ativo,
  };
}

/** A mesma ordem nos dois caminhos: a do item no modelo, depois o id */
const porItem = (a: { ordem: number; id: string }, b: { ordem: number; id: string }) => a.ordem - b.ordem || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Os itens do modelo (só os ativos, por padrão), na ordem */
export async function itensDoModeloVeiculo(empresaId: string, templateId: string, o: { inativos?: boolean } = {}, db: Db = prisma): Promise<ItemModeloVeiculo[]> {
  const copiado = (await modeloNovoAtivo(empresaId, db))
    ? await db.formularioCampo.findMany({
        where: { formularioId: idLegado("fl", `checklist_veiculo:${templateId}`), formulario: { empresaId }, origemLegado: { startsWith: PREFIXO_ITEM }, ...(!o.inativos && { ativo: true }) },
        select: SELECT_CAMPO,
      })
    : null;
  if (copiado?.length) return copiado.map(itemDoCampo).sort(porItem);
  // modelo de outra empresa: nada
  if (!(await db.checklistTemplate.findFirst({ where: { id: templateId, empresaId }, select: { id: true } }))) return [];
  return (await db.checklistItemTemplate.findMany({
    where: { templateId, ...(!o.inativos && { ativo: true }) }, select: SELECT_ITEM,
  })).sort(porItem);
}

/**
 * As respostas de cada checklist preenchido (por id do checklist). `semFoto`: a lista, que só conta itens e alertas,
 * não traz as fotos (base64) do banco.
 */
export async function itensDosChecklistsVeiculo(empresaId: string, checklistIds: string[], o: { semFoto?: boolean } = {}, db: Db = prisma): Promise<Map<string, ItemPreenchidoVeiculo[]>> {
  const mapa = new Map<string, ItemPreenchidoVeiculo[]>(checklistIds.map((id) => [id, []]));
  if (!checklistIds.length) return mapa;
  let faltam = checklistIds;
  if (await modeloNovoAtivo(empresaId, db)) {
    const porFp = new Map(checklistIds.map((id) => [idLegado("fp", `checklist_preenchido:${id}`), id]));
    const preenchimentos = await db.formularioPreenchimento.findMany({
      where: { id: { in: [...porFp.keys()] }, empresaId },
      select: {
        id: true,
        respostas: {
          where: { origemLegado: { startsWith: PREFIXO_RESPOSTA } },
          select: { valor: true, arquivos: !o.semFoto, foraDaFaixa: true, origemLegado: true, campo: { select: SELECT_CAMPO } },
        },
      },
    });
    for (const p of preenchimentos) {
      const checklistId = porFp.get(p.id)!;
      mapa.set(checklistId, p.respostas.map((r) => {
        const itemTemplate = itemDoCampo(r.campo);
        return {
          id: (r.origemLegado ?? "").slice(PREFIXO_RESPOSTA.length), checklistId, itemTemplateId: itemTemplate.id,
          valor: r.valor, foto: o.semFoto ? null : fotoDe(r.arquivos), alerta: r.foraDaFaixa, itemTemplate,
        };
      }));
    }
    const copiados = new Set(preenchimentos.map((p) => porFp.get(p.id)!));
    faltam = checklistIds.filter((id) => !copiados.has(id));
  }
  // só checklists da empresa
  if (faltam.length) faltam = (await db.checklistPreenchido.findMany({ where: { id: { in: faltam }, empresaId }, select: { id: true } })).map((c) => c.id);
  if (faltam.length) {
    const linhas = await db.checklistItemPreenchido.findMany({
      where: { checklistId: { in: faltam } },
      select: { id: true, checklistId: true, itemTemplateId: true, valor: true, foto: !o.semFoto, alerta: true, itemTemplate: { select: SELECT_ITEM } },
    });
    for (const l of linhas) mapa.get(l.checklistId)!.push({ ...l, foto: l.foto ?? null });
  }
  // a mesma ordem de hoje para quem lê em sequência: a do item no modelo
  for (const itens of mapa.values()) itens.sort((a, b) => porItem(a.itemTemplate, b.itemTemplate));
  return mapa;
}

function fotoDe(arquivos: unknown): string | null {
  if (!Array.isArray(arquivos)) return null;
  const a = arquivos.find((x) => x && typeof x === "object" && typeof (x as { url?: unknown }).url === "string") as { url: string } | undefined;
  return a?.url ?? null;
}

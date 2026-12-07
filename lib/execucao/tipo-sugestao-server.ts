/**
 * A16 (segunda rodada, item 8) — o lado do SERVIDOR do tipo do equipamento com confirmação só na dúvida. As regras
 * puras estão em lib/tecnico/tipo-sugestao.ts (as mesmas no aparelho). Aqui:
 *  - as regras da empresa (Configuracao.appTipoEquipamentoRegras; nula = padrão de fábrica);
 *  - o que vai no retrato: o uso de cada tipo e os modelos conhecidos, LIDOS NA HORA dos equipamentos da empresa
 *    (nada é copiado), mais as correções guardadas em tipos_equipamento_modelo;
 *  - a correção que ensina o modelo.
 * Tudo sempre com o empresaId: uma empresa nunca vê nem aprende com a outra.
 */
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { PREFIXO_TIPO_CUSTOM } from "@/lib/cadastros/tipos-equipamento";
import {
  LIMITE_MODELOS, chaveModelo, lerRegrasTipo, mesclarRegrasTipo,
  type ConhecimentoTipos, type ModeloConhecido, type RegrasTipoEntrada, type RegrasTipoEquipamento,
} from "@/lib/tecnico/tipo-sugestao";

export async function carregarRegrasTipo(empresaId: string): Promise<RegrasTipoEquipamento> {
  const row = await prisma.configuracao.findUnique({ where: { empresaId }, select: { appTipoEquipamentoRegras: true } });
  return lerRegrasTipo(row?.appTipoEquipamentoRegras ?? null);
}

/** Grava a mudança pedida por cima das regras atuais. `null` = volta ao padrão de fábrica (coluna vazia). */
export async function salvarRegrasTipo(empresaId: string, mudanca: RegrasTipoEntrada | null): Promise<RegrasTipoEquipamento> {
  const valor = mudanca === null ? null : mesclarRegrasTipo(await carregarRegrasTipo(empresaId), mudanca);
  const coluna = valor === null ? Prisma.DbNull : (valor as unknown as Prisma.InputJsonValue);
  await prisma.configuracao.upsert({ where: { empresaId }, create: { empresaId, appTipoEquipamentoRegras: coluna }, update: { appTipoEquipamentoRegras: coluna } });
  return lerRegrasTipo(valor);
}

/** O valor do seletor de um equipamento: o tipo cadastrado (padrão → a chave; personalizado → "custom:<id>"), senão o enum */
export function valorDoEquipamento(e: { tipo: string; tipoEquipamentoId: string | null }, chaves: ReadonlyMap<string, string | null>): string {
  if (e.tipoEquipamentoId && chaves.has(e.tipoEquipamentoId)) return chaves.get(e.tipoEquipamentoId) ?? `${PREFIXO_TIPO_CUSTOM}${e.tipoEquipamentoId}`;
  return e.tipo;
}

/**
 * O que a empresa sabe dos tipos, para o retrato da atividade. null = desligado na empresa (o app escolhe como sempre).
 * Uso: só os equipamentos ATIVOS. Modelos: todos (o inativo também diz o tipo do modelo), os mais cadastrados até o
 * teto; os corrigidos vão sempre.
 */
export async function conhecimentoParaRetrato(empresaId: string): Promise<ConhecimentoTipos | null> {
  const regras = await carregarRegrasTipo(empresaId);
  if (!regras.ligado) return null;
  const [cadastro, grupos, corrigidos] = await Promise.all([
    prisma.tipoEquipamentoCustom.findMany({ where: { empresaId }, select: { id: true, chaveEnum: true } }),
    prisma.equipamento.groupBy({ by: ["marca", "modelo", "tipo", "tipoEquipamentoId", "ativo"], where: { empresaId }, _count: { _all: true } }),
    prisma.tipoEquipamentoModelo.findMany({ where: { empresaId }, select: { marcaChave: true, modeloChave: true, tipo: true } }),
  ]);
  const chaves = new Map(cadastro.map((t) => [t.id, t.chaveEnum]));
  const uso: Record<string, number> = {};
  const modelos = new Map<string, ModeloConhecido & { total: number }>();
  for (const g of grupos) {
    const valor = valorDoEquipamento(g, chaves);
    const n = g._count._all;
    if (g.ativo) uso[valor] = (uso[valor] ?? 0) + n;
    const k = chaveModelo(g.marca, g.modelo);
    if (!k) continue;
    const id = `${k.marca}|${k.modelo}`;
    const m = modelos.get(id) ?? { ...k, tipos: {}, total: 0 };
    m.tipos[valor] = (m.tipos[valor] ?? 0) + n;
    m.total += n;
    modelos.set(id, m);
  }
  for (const c of corrigidos) {
    const id = `${c.marcaChave}|${c.modeloChave}`;
    const m = modelos.get(id) ?? { marca: c.marcaChave, modelo: c.modeloChave, tipos: {}, total: 0 };
    modelos.set(id, { ...m, corrigido: c.tipo });
  }
  const lista = [...modelos.values()].sort((a, b) => Number(!!b.corrigido) - Number(!!a.corrigido) || b.total - a.total || a.modelo.localeCompare(b.modelo));
  return {
    regras,
    uso,
    modelos: lista.slice(0, LIMITE_MODELOS).map(({ total: _t, ...m }) => (m.corrigido ? m : { marca: m.marca, modelo: m.modelo, tipos: m.tipos })),
  };
}

/**
 * A correção ensina o modelo: grava (ou troca) o tipo escolhido para marca + modelo NESTA empresa. Sem modelo que
 * identifique, com o recurso desligado ou sem troca de fato: não grava nada. Devolve se gravou.
 */
export async function aprenderTipoDoModelo(empresaId: string, d: {
  marca?: string | null; modelo?: string | null; tipo: string; tipoAnterior?: string | null; usuarioId?: string | null; equipamentoId?: string | null;
  /** De onde veio: o cadastro em campo (padrão) ou a correção pela ficha (A24, "APP_CORRECAO") */
  origem?: "APP_CADASTRO" | "APP_CORRECAO";
}): Promise<boolean> {
  const k = chaveModelo(d.marca, d.modelo);
  if (!k || !d.tipoAnterior || d.tipoAnterior === d.tipo) return false;
  if (!(await carregarRegrasTipo(empresaId)).ligado) return false;
  const dados = { tipo: d.tipo, tipoAnterior: d.tipoAnterior, origem: d.origem ?? "APP_CADASTRO", usuarioId: d.usuarioId ?? null, equipamentoId: d.equipamentoId ?? null };
  await prisma.tipoEquipamentoModelo.upsert({
    where: { empresaId_marcaChave_modeloChave: { empresaId, marcaChave: k.marca, modeloChave: k.modelo } },
    create: { empresaId, marcaChave: k.marca, modeloChave: k.modelo, ...dados },
    update: dados,
  });
  return true;
}

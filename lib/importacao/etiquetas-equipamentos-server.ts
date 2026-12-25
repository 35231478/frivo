/**
 * IMPORTAÇÃO "ETIQUETAS QR DOS EQUIPAMENTOS" — o servidor: o contexto da empresa, a gravação EM LOTES e o desfazer.
 *
 * Gravar um lote (até TAMANHO_LOTE_ETIQUETAS linhas), numa transação só: a planilha é analisada DE NOVO e só a linha
 * "achado" grava. A etiqueta nasce com o número do contador normal (QR-n), o UUID como token e já no equipamento. O
 * banco é quem decide a disputa (token único no sistema, uma etiqueta por equipamento): quem perdeu fica de fora, com o
 * motivo, sem derrubar as outras. Reenviar o mesmo lote não duplica: a etiqueta que já está no equipamento conta como feita.
 *
 * Desfazer apaga só a etiqueta que este lote criou e que ninguém mudou: ela nasce com `atualizado_em` igual a
 * `criado_em`, e qualquer alteração (soltar, trocar de equipamento, inativar, cancelar) muda o primeiro.
 */
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { Acao } from "@/lib/permissoes";
import { reservarNumeros } from "@/lib/numeracao-server";
import {
  analisarEtiquetas, ENTIDADE_ETIQUETAS, lerEtiquetas, MOTIVO_EM_USO, TAMANHO_LOTE_ETIQUETAS, uuidsDaPlanilha, type LinhaEtiqueta,
} from "@/lib/importacao/etiquetas-equipamentos";
import { rotuloDoEquipamento, type AbaPlanilha } from "@/lib/importacao/planilha-equipamentos";
import type { ItemDesfazer, PreviaDesfazer, ResultadoDesfazer } from "@/lib/importacao/lotes";

type Db = Prisma.TransactionClient | typeof prisma;
const DO_ROTULO = { marca: true, modelo: true, localizacao: true, numeroSerie: true, patrimonio: true } as const;
const rotulo = (e: { marca: string | null; modelo: string | null; localizacao: string | null; numeroSerie: string | null; patrimonio: string | null }) =>
  rotuloDoEquipamento({ ...e, numero_serie: e.numeroSerie });

export async function analisarPlanilhaEtiquetas(abas: AbaPlanilha[], empresaId: string) {
  const lida = lerEtiquetas(abas);
  const [equipamentos, usadas] = await Promise.all([
    prisma.equipamento.findMany({ where: { empresaId }, select: { id: true, ativo: true, ...DO_ROTULO, qrcode: { select: { codigo: true, tokenPublico: true } } } }),
    // sem-empresa: o token é único no sistema todo; lê só se ele já existe, nunca de quem é nem de qual empresa
    prisma.qrcode.findMany({ where: { tokenPublico: { in: uuidsDaPlanilha(lida) } }, select: { tokenPublico: true } }),
  ]);
  return analisarEtiquetas(lida, {
    equipamentos: equipamentos.map((e) => ({ id: e.id, numeroSerie: e.numeroSerie, patrimonio: e.patrimonio, ativo: e.ativo, rotulo: rotulo(e), etiqueta: e.qrcode && { codigo: e.qrcode.codigo, token: e.qrcode.tokenPublico } })),
    emUso: new Set(usadas.map((q) => q.tokenPublico)),
  });
}

export interface ResultadoLinhaEtiqueta { linha: number; ok: boolean; erro?: string }
export class ErroLoteEtiquetas extends Error {}

/** Grava UM lote de linhas, pedidas pela tela pelo número da linha. `loteId` ausente = a primeira requisição. */
export async function gravarLoteEtiquetas(
  abas: AbaPlanilha[], linhasPedidas: number[], o: { empresaId: string; usuarioId: string | null; arquivo: string; loteId?: string | null },
): Promise<{ loteId: string; resultados: ResultadoLinhaEtiqueta[] }> {
  const pedidas = [...new Set(linhasPedidas)].slice(0, TAMANHO_LOTE_ETIQUETAS);
  if (o.loteId) {
    const lote = await prisma.importacaoLote.findFirst({ where: { id: o.loteId, empresaId: o.empresaId, entidade: ENTIDADE_ETIQUETAS }, select: { desfeitoEm: true } });
    if (!lote) throw new ErroLoteEtiquetas("Importação não encontrada. Comece de novo.");
    if (lote.desfeitoEm) throw new ErroLoteEtiquetas("Esta importação foi desfeita. Comece uma nova.");
  }
  const porLinha = new Map((await analisarPlanilhaEtiquetas(abas, o.empresaId)).linhas.map((l) => [l.linha, l]));
  const resultados: ResultadoLinhaEtiqueta[] = [];
  const alvo: LinhaEtiqueta[] = [];
  let comErro = 0;
  const recusar = (linha: number, erro: string) => { resultados.push({ linha, ok: false, erro }); comErro++; };
  for (const n of pedidas) {
    const l = porLinha.get(n);
    if (!l) recusar(n, "linha não encontrada na planilha");
    else if (l.situacao === "achado") alvo.push(l);
    else if (l.jaImportada) resultados.push({ linha: n, ok: true });
    else recusar(n, l.motivo ?? "não gravada");
  }

  const loteId = await prisma.$transaction(async (tx) => {
    // Trava os equipamentos (apagado no meio do caminho não derruba o lote) e reserva os números na ordem da planilha
    const vivos = alvo.length ? new Set((await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM equipamentos WHERE id = ANY(${alvo.map((l) => l.equipamentoId!)}::text[]) AND empresa_id = ${o.empresaId} FOR KEY SHARE`).map((e) => e.id)) : new Set<string>();
    const novas = alvo.filter((l) => vivos.has(l.equipamentoId!)).map((l) => ({ l, id: randomUUID() }));
    const codigos = await reservarNumeros(tx, o.empresaId, "qrcode", novas.length);
    const agora = new Date();
    await tx.qrcode.createMany({
      data: novas.map(({ l, id }, i) => ({ id, empresaId: o.empresaId, codigo: codigos[i], equipamentoId: l.equipamentoId!, tokenPublico: l.uuid!, criadoEm: agora, atualizadoEm: agora })),
      skipDuplicates: true,
    });
    const criadas = new Set((await tx.qrcode.findMany({ where: { id: { in: novas.map((n) => n.id) } }, select: { id: true } })).map((q) => q.id));
    const feitas = novas.filter((n) => criadas.has(n.id));
    const gravadas = new Set(feitas.map((n) => n.l));
    for (const l of alvo) {
      if (gravadas.has(l)) resultados.push({ linha: l.linha, ok: true });
      else recusar(l.linha, vivos.has(l.equipamentoId!) ? `o equipamento recebeu outra etiqueta, ou ${MOTIVO_EM_USO}` : "o equipamento foi apagado");
    }
    if (!o.loteId && !feitas.length) return "";
    const usuarioId = o.usuarioId && (await tx.usuario.count({ where: { id: o.usuarioId } })) ? o.usuarioId : null;
    const lote = o.loteId
      ? await tx.importacaoLote.update({ where: { id: o.loteId }, data: { criados: { increment: feitas.length }, comErro: { increment: comErro } }, select: { id: true } })
      : await tx.importacaoLote.create({ data: { empresaId: o.empresaId, usuarioId, entidade: ENTIDADE_ETIQUETAS, arquivo: o.arquivo.slice(0, 200) || "planilha", criados: feitas.length, comErro }, select: { id: true } });
    await tx.importacaoLoteItem.createMany({ data: feitas.map(({ l, id }) => ({ loteId: lote.id, empresaId: o.empresaId, entidade: ENTIDADE_ETIQUETAS, registroId: id, acao: "CRIADO" as const, linha: l.linhaAba ?? l.linha })) });
    return lote.id;
  }, { timeout: 30_000, maxWait: 10_000 });
  return { loteId, resultados: resultados.sort((a, b) => a.linha - b.linha) };
}

/* ───────────────────────── Desfazer ───────────────────────── */

type CtxLote = { empresaId: string; pode: (m: string, a: Acao) => boolean; temModulo: (m: string) => boolean };

/** Quem pode tirar: quem pode importar */
function motivoNaoPode(ctx: CtxLote): string | null {
  if (!ctx.temModulo("equipamentos")) return "o módulo de equipamentos está desligado";
  if (!ctx.temModulo("qrcodes")) return "o módulo de QR Codes está desligado";
  if (!ctx.pode("equipamentos", "editar")) return "sem permissão para editar equipamentos";
  return null;
}

/** Prévia do desfazer: a etiqueta que ninguém mudou sai; a que mudou fica, com o motivo */
export async function previaDesfazerEtiquetas(loteId: string, ctx: CtxLote, db: Db = prisma): Promise<PreviaDesfazer | null> {
  const lote = await db.importacaoLote.findFirst({ where: { id: loteId, empresaId: ctx.empresaId, entidade: ENTIDADE_ETIQUETAS }, include: { itens: { where: { desfeitoEm: null }, orderBy: [{ linha: "asc" }, { id: "asc" }] } } });
  if (!lote) return null;
  const qrs = new Map((await db.qrcode.findMany({
    where: { id: { in: lote.itens.map((i) => i.registroId) }, empresaId: ctx.empresaId },
    select: { id: true, codigo: true, ativo: true, canceladoEm: true, equipamentoId: true, criadoEm: true, atualizadoEm: true, equipamento: { select: DO_ROTULO } },
  })).map((q) => [q.id, q]));
  const naoPode = motivoNaoPode(ctx);
  const apagar: ItemDesfazer[] = [], ficam: (ItemDesfazer & { motivos: string[] })[] = [], naoExistem: ItemDesfazer[] = [];
  for (const i of lote.itens) {
    const q = qrs.get(i.registroId);
    const item: ItemDesfazer = { entidade: ENTIDADE_ETIQUETAS, id: i.registroId, linha: i.linha, rotulo: q ? `${q.codigo}${q.equipamento ? ` de ${rotulo(q.equipamento)}` : ""}` : "Etiqueta apagada" };
    if (!q) { naoExistem.push(item); continue; }
    const mudou = q.canceladoEm ? "cancelada depois desta importação" : !q.ativo ? "inativada depois desta importação"
      : !q.equipamentoId ? "não está mais em um equipamento" : q.atualizadoEm.getTime() !== q.criadoEm.getTime() ? "alterada depois desta importação" : null;
    const motivo = naoPode ?? mudou;
    if (motivo) ficam.push({ ...item, motivos: [motivo] }); else apagar.push(item);
  }
  return {
    lote: { id: lote.id, entidade: lote.entidade, arquivo: lote.arquivo, criadoEm: lote.criadoEm.toISOString(), criados: lote.criados, atualizados: lote.atualizados, desfeitoEm: lote.desfeitoEm?.toISOString() ?? null },
    apagar, ficam, atualizados: [], naoExistem,
    nota: "Desfazer tira só as etiquetas que esta importação pôs. O QR Code colado no equipamento deixa de abrir.",
  };
}

/** Desfaz numa transação só: trava as etiquetas e recalcula a prévia lá dentro */
export async function desfazerLoteEtiquetas(loteId: string, ctx: CtxLote & { usuarioId: string | null }): Promise<ResultadoDesfazer | null> {
  const existe = await prisma.importacaoLote.findFirst({ where: { id: loteId, empresaId: ctx.empresaId, entidade: ENTIDADE_ETIQUETAS }, select: { id: true } });
  if (!existe) return null;
  const usuarioId = ctx.usuarioId && (await prisma.usuario.count({ where: { id: ctx.usuarioId } })) ? ctx.usuarioId : null;
  return prisma.$transaction(async (tx) => {
    const ids = (await tx.importacaoLoteItem.findMany({ where: { loteId, empresaId: ctx.empresaId, desfeitoEm: null }, select: { registroId: true } })).map((i) => i.registroId);
    await tx.$queryRaw`SELECT id FROM qrcodes WHERE id = ANY(${ids}::text[]) AND empresa_id = ${ctx.empresaId} FOR UPDATE`;
    const p = (await previaDesfazerEtiquetas(loteId, ctx, tx))!;
    await tx.qrcode.deleteMany({ where: { id: { in: p.apagar.map((i) => i.id) }, empresaId: ctx.empresaId } });
    const agora = new Date();
    await tx.importacaoLoteItem.updateMany({ where: { loteId, empresaId: ctx.empresaId, registroId: { in: [...p.apagar, ...p.naoExistem].map((i) => i.id) } }, data: { desfeitoEm: agora } });
    await tx.importacaoLote.update({ where: { id: loteId }, data: { desfeitoEm: agora, desfeitoPorId: usuarioId, apagados: { increment: p.apagar.length } } });
    return { apagados: p.apagar.length, ficam: p.ficam, atualizados: 0, restantes: 0 };
  }, { timeout: 60_000, maxWait: 10_000 });
}

/**
 * IMPORTAÇÃO "FOTOS DOS EQUIPAMENTOS" — o servidor: o contexto da empresa, a gravação EM LOTES (cada requisição grava
 * poucas linhas, para caber no tempo de uma requisição; a tela mostra o progresso) e o desfazer.
 *
 * Gravar uma linha:
 *  1. a planilha é analisada DE NOVO a cada lote (a prévia do navegador nunca é a fonte da verdade): só linha
 *     "achado" grava, e uma linha que outro lote desta importação já gravou aparece como "já importada" (reenviar o
 *     mesmo lote não duplica a foto);
 *  2. baixa o link (lib/arquivos/baixar-imagem: só https, até 5 MB, prazo, tipo pelos bytes, nada de IP interno);
 *  3. reduz e guarda como toda foto de equipamento (lib/arquivos/foto-equipamento-gravar);
 *  4. prende no equipamento DA EMPRESA numa só instrução SQL: a 1ª foto desta importação vira a capa, a 2ª do mesmo
 *     equipamento vem logo depois dela, e as que ele já tinha continuam, depois — e só se ainda couber (5 fotos);
 *  5. registra o item do lote (`<equipamento>|<id da foto>|<hash do link>`), na mesma transação.
 *  Falhou no banco depois de guardar o arquivo: o arquivo (nunca referenciado) sai do armazenamento.
 *
 * Prender a foto NÃO mexe em `atualizado_em`: o lote da planilha de equipamentos continua podendo ser desfeito (a foto
 * importada não conta como "alterado depois"). Desfazer este lote tira só as fotos que ele pôs (as outras, e a ordem
 * delas, ficam); o arquivo no armazenamento não é apagado (como em todo o lib/arquivos nesta fase).
 */
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { Tabela } from "@/lib/folha/planilha";
import type { Acao } from "@/lib/permissoes";
import { baixarImagem, type OpcoesBaixar } from "@/lib/arquivos/baixar-imagem";
import { guardarFotoEquipamento } from "@/lib/arquivos/foto-equipamento-gravar";
import { idDaFotoArquivo } from "@/lib/arquivos/foto-equipamento-ref";
import { apagarNuncaReferenciado } from "@/lib/arquivos/servidor";
import {
  analisarFotos, ENTIDADE_FOTOS, lerRegistroDaFoto, MAX_FOTOS_EQUIPAMENTO, registroDaFoto, TAMANHO_LOTE_FOTOS,
  type AnaliseFotos, type ContextoFotos, type EquipamentoFoto,
} from "@/lib/importacao/fotos-equipamentos";
import type { ItemDesfazer, PreviaDesfazer, ResultadoDesfazer } from "@/lib/importacao/lotes";

type Db = Prisma.TransactionClient | typeof prisma;

/** O id de uma foto da lista: o nome do arquivo ("arquivo:") ou o md5 da data URL (o mesmo md5() do PostgreSQL) */
export const idDaFoto = (valor: string) => idDaFotoArquivo(valor) ?? createHash("md5").update(valor, "utf8").digest("hex");

/** SQL: a foto `x` (um item de `fotos`) é a de id `id`? (os dois formatos) */
const FOTO_COM_ID = (x: string, id: string) =>
  `((${x} LIKE 'arquivo:%' AND ${x} LIKE '%/' || ${id} || '.%') OR (${x} NOT LIKE 'arquivo:%' AND md5(${x}) = ${id}))`;

const rotuloEquip = (e: { marca: string | null; modelo: string | null; localizacao: string | null; numero_serie: string | null; patrimonio: string | null }) =>
  [[e.marca, e.modelo].filter(Boolean).join(" ") || "Equipamento", e.localizacao].filter(Boolean).join(" — ")
  + (e.numero_serie ? ` (série ${e.numero_serie})` : e.patrimonio ? ` (patrimônio ${e.patrimonio})` : "");

/** As fotos que lotes ainda não desfeitos puseram e que CONTINUAM no equipamento: `<equip>|<hash do link>` → lote */
async function fotosJaImportadas(empresaId: string, db: Db = prisma): Promise<ContextoFotos["jaImportadas"]> {
  const linhas = await db.$queryRawUnsafe<{ registro_id: string; lote_id: string; linha: number | null }[]>(`
    SELECT i.registro_id, i.lote_id, i.linha FROM importacao_lote_itens i
    JOIN equipamentos e ON e.id = split_part(i.registro_id, '|', 1) AND e.empresa_id = i.empresa_id
    WHERE i.empresa_id = $1 AND i.entidade = $2 AND i.acao = 'CRIADO' AND i.desfeito_em IS NULL
      AND EXISTS (SELECT 1 FROM unnest(e.fotos) x WHERE ${FOTO_COM_ID("x", "split_part(i.registro_id, '|', 2)")})`, empresaId, ENTIDADE_FOTOS);
  const m = new Map<string, { loteId: string; linha: number | null }>();
  for (const l of linhas) { const r = lerRegistroDaFoto(l.registro_id); if (r) m.set(`${r.equipamentoId}|${r.hashLink}`, { loteId: l.lote_id, linha: l.linha == null ? null : Number(l.linha) }); }
  return m;
}

/** O contexto da análise: os equipamentos DA EMPRESA (sem carregar as fotos: só quantas) e o que já foi importado */
export async function contextoFotos(empresaId: string): Promise<ContextoFotos> {
  const eqs = await prisma.$queryRaw<{ id: string; numero_serie: string | null; patrimonio: string | null; ativo: boolean; n: number; marca: string | null; modelo: string | null; localizacao: string | null }[]>`
    SELECT id, numero_serie, patrimonio, ativo, COALESCE(cardinality(fotos), 0)::int AS n, marca, modelo, localizacao
    FROM equipamentos WHERE empresa_id = ${empresaId}`;
  const equipamentos: EquipamentoFoto[] = eqs.map((e) => ({ id: e.id, numeroSerie: e.numero_serie, patrimonio: e.patrimonio, ativo: e.ativo, nFotos: Number(e.n), rotulo: rotuloEquip(e) }));
  return { equipamentos, jaImportadas: await fotosJaImportadas(empresaId) };
}

export async function analisarPlanilhaFotos(tabela: Tabela, empresaId: string) {
  const ctx = await contextoFotos(empresaId);
  return { analise: analisarFotos(tabela, ctx), ctx };
}

export interface ResultadoLinhaFoto { linha: number; ok: boolean; erro?: string }
export interface ResultadoLoteFotos { loteId: string; resultados: ResultadoLinhaFoto[] }

export class ErroLoteFotos extends Error {}

/**
 * Grava UM lote de linhas (até TAMANHO_LOTE_FOTOS), pedidas pela tela pelo número da linha. `loteId` ausente = a
 * primeira requisição: o lote da importação nasce aqui (o mesmo lote recebe as próximas).
 */
export async function gravarLoteFotos(
  tabela: Tabela, linhasPedidas: number[],
  o: { empresaId: string; usuarioId: string | null; arquivo: string; loteId?: string | null; baixar?: OpcoesBaixar },
): Promise<ResultadoLoteFotos> {
  const pedidas = [...new Set(linhasPedidas)].slice(0, TAMANHO_LOTE_FOTOS);
  let loteId = o.loteId ?? null;
  if (loteId) {
    const lote = await prisma.importacaoLote.findFirst({ where: { id: loteId, empresaId: o.empresaId, entidade: ENTIDADE_FOTOS }, select: { desfeitoEm: true } });
    if (!lote) throw new ErroLoteFotos("Importação não encontrada. Comece de novo.");
    if (lote.desfeitoEm) throw new ErroLoteFotos("Esta importação foi desfeita. Comece uma nova.");
  }
  const { analise, ctx } = await analisarPlanilhaFotos(tabela, o.empresaId);
  const porLinha = new Map(analise.linhas.map((l) => [l.linha, l]));
  const resultados: ResultadoLinhaFoto[] = [];
  const alvo = pedidas.map((n) => porLinha.get(n)).filter((l): l is NonNullable<typeof l> => !!l);
  for (const n of pedidas) if (!porLinha.has(n)) resultados.push({ linha: n, ok: false, erro: "linha não encontrada na planilha" });

  // Baixar, reduzir e guardar em paralelo; prender no equipamento em ordem (a ordem da planilha é a das fotos)
  const preparadas = await Promise.all(alvo.map(async (l) => {
    if (l.situacao !== "achado") {
      // Reenvio de um lote que já gravou: ESTA linha já pôs a foto nesta mesma importação → conta como feita
      // (outra linha com a mesma foto continua "repetida")
      const ja = l.situacao === "repetido" ? ctx.jaImportadas.get(`${l.equipamentoId}|${l.hashLink}`) : undefined;
      const doMesmo = !!loteId && ja?.loteId === loteId && ja.linha === l.linha;
      return { l, pronto: null, erro: doMesmo ? null : l.motivo ?? "não gravada", jaFeita: !!doMesmo };
    }
    const b = await baixarImagem(l.url, o.baixar);
    if (!b.ok) return { l, pronto: null, erro: `link com erro: ${b.erro}`, jaFeita: false };
    const g = await guardarFotoEquipamento(o.empresaId, b.bytes);
    if (!g) return { l, pronto: null, erro: "o link não é de uma imagem", jaFeita: false };
    return { l, pronto: g, erro: null, jaFeita: false };
  }));

  if (!loteId && preparadas.some((p) => p.pronto)) {
    const usuarioId = o.usuarioId && (await prisma.usuario.count({ where: { id: o.usuarioId } })) ? o.usuarioId : null;
    loteId = (await prisma.importacaoLote.create({
      data: { empresaId: o.empresaId, usuarioId, entidade: ENTIDADE_FOTOS, arquivo: o.arquivo.slice(0, 200) || "planilha" }, select: { id: true },
    })).id;
  }

  let ok = 0, erros = 0;
  for (const p of preparadas.sort((a, b) => a.l.linha - b.l.linha)) {
    if (p.jaFeita) { resultados.push({ linha: p.l.linha, ok: true }); continue; }
    if (!p.pronto) { resultados.push({ linha: p.l.linha, ok: false, erro: p.erro! }); erros++; continue; }
    const valor = p.pronto.valor;
    const registroId = registroDaFoto(p.l.equipamentoId!, idDaFoto(valor), p.l.hashLink!);
    try {
      await prisma.$transaction(async (tx) => {
        // Quantas fotos ESTA importação já pôs neste equipamento (e continuam lá): a nova entra logo depois delas
        const antes = await tx.importacaoLoteItem.findMany({
          where: { loteId: loteId!, empresaId: o.empresaId, entidade: ENTIDADE_FOTOS, desfeitoEm: null, registroId: { startsWith: `${p.l.equipamentoId}|` } }, select: { registroId: true },
        });
        const k = antes.length;
        const n = await tx.$executeRaw`
          UPDATE equipamentos SET fotos = COALESCE(fotos[1:${k}::int], '{}') || ARRAY[${valor}]::text[] || COALESCE(fotos[${k + 1}::int:], '{}')
          WHERE id = ${p.l.equipamentoId} AND empresa_id = ${o.empresaId} AND COALESCE(cardinality(fotos), 0) < ${MAX_FOTOS_EQUIPAMENTO}::int`;
        if (n !== 1) throw new ErroLoteFotos(`o equipamento já tem ${MAX_FOTOS_EQUIPAMENTO} fotos (ou foi apagado)`);
        await tx.importacaoLoteItem.create({ data: { loteId: loteId!, empresaId: o.empresaId, entidade: ENTIDADE_FOTOS, registroId, acao: "CRIADO", linha: p.l.linha } });
      });
      resultados.push({ linha: p.l.linha, ok: true });
      ok++;
    } catch (e) {
      if (p.pronto.guardado) await apagarNuncaReferenciado(p.pronto.guardado.chave);
      resultados.push({ linha: p.l.linha, ok: false, erro: e instanceof ErroLoteFotos ? e.message : "não foi possível gravar esta foto" });
      erros++;
    }
  }
  if (loteId && (ok || erros)) await prisma.importacaoLote.update({ where: { id: loteId }, data: { criados: { increment: ok }, comErro: { increment: erros } } });
  return { loteId: loteId ?? "", resultados: resultados.sort((a, b) => a.linha - b.linha) };
}

/* ───────────────────────── Desfazer ───────────────────────── */

type CtxLote = { empresaId: string; pode: (m: string, a: Acao) => boolean; temModulo: (m: string) => boolean };

/** Quem pode tirar a foto: quem edita equipamentos, com o módulo ligado */
function motivoNaoPode(ctx: CtxLote): string | null {
  if (!ctx.temModulo("equipamentos")) return "o módulo de equipamentos está desligado";
  if (!ctx.pode("equipamentos", "editar")) return "você não tem permissão para editar equipamentos";
  return null;
}

/** Prévia do desfazer: as fotos que ainda estão no equipamento saem; as que já saíram (ou cujo equipamento sumiu) não */
export async function previaDesfazerFotos(loteId: string, ctx: CtxLote, db: Db = prisma): Promise<PreviaDesfazer | null> {
  const lote = await db.importacaoLote.findFirst({ where: { id: loteId, empresaId: ctx.empresaId, entidade: ENTIDADE_FOTOS }, include: { itens: { where: { desfeitoEm: null } } } });
  if (!lote) return null;
  const itens = lote.itens.map((i) => ({ i, r: lerRegistroDaFoto(i.registroId) })).filter((x) => x.r);
  const ids = [...new Set(itens.map((x) => x.r!.equipamentoId))];
  const presentes = new Set<string>();
  const rotulos = new Map<string, string>();
  if (ids.length) {
    const eqs = await db.$queryRawUnsafe<{ id: string; marca: string | null; modelo: string | null; localizacao: string | null; numero_serie: string | null; patrimonio: string | null }[]>(
      `SELECT id, marca, modelo, localizacao, numero_serie, patrimonio FROM equipamentos WHERE id = ANY($1::text[]) AND empresa_id = $2`, ids, ctx.empresaId);
    for (const e of eqs) rotulos.set(e.id, rotuloEquip(e));
    const achadas = await db.$queryRawUnsafe<{ registro_id: string }[]>(`
      SELECT i.registro_id FROM importacao_lote_itens i JOIN equipamentos e ON e.id = split_part(i.registro_id, '|', 1) AND e.empresa_id = i.empresa_id
      WHERE i.lote_id = $1 AND i.empresa_id = $2 AND i.desfeito_em IS NULL
        AND EXISTS (SELECT 1 FROM unnest(e.fotos) x WHERE ${FOTO_COM_ID("x", "split_part(i.registro_id, '|', 2)")})`, loteId, ctx.empresaId);
    for (const a of achadas) presentes.add(a.registro_id);
  }
  const item = (x: (typeof itens)[number]): ItemDesfazer =>
    ({ entidade: ENTIDADE_FOTOS, id: x.i.registroId, rotulo: `Foto de ${rotulos.get(x.r!.equipamentoId) ?? "equipamento apagado"}`, linha: x.i.linha });
  const naoPode = motivoNaoPode(ctx);
  const apagar: ItemDesfazer[] = [], ficam: (ItemDesfazer & { motivos: string[] })[] = [], naoExistem: ItemDesfazer[] = [];
  for (const x of itens) {
    if (!presentes.has(x.i.registroId)) naoExistem.push(item(x));
    else if (naoPode) ficam.push({ ...item(x), motivos: [naoPode] });
    else apagar.push(item(x));
  }
  const porLinha = (a: ItemDesfazer, b: ItemDesfazer) => (a.linha ?? 0) - (b.linha ?? 0);
  return {
    lote: { id: lote.id, entidade: lote.entidade, arquivo: lote.arquivo, criadoEm: lote.criadoEm.toISOString(), criados: lote.criados, atualizados: lote.atualizados, desfeitoEm: lote.desfeitoEm?.toISOString() ?? null },
    apagar: apagar.sort(porLinha), ficam: ficam.sort(porLinha), atualizados: [], naoExistem: naoExistem.sort(porLinha),
    nota: "Desfazer tira dos equipamentos só as fotos que esta importação pôs. As outras fotos (e a ordem delas) ficam como estão.",
  };
}

/** Desfaz numa transação só: trava os equipamentos, recalcula a prévia lá dentro e tira cada foto (a ordem das outras fica) */
export async function desfazerLoteFotos(loteId: string, ctx: CtxLote & { usuarioId: string | null }): Promise<ResultadoDesfazer | null> {
  const existe = await prisma.importacaoLote.findFirst({ where: { id: loteId, empresaId: ctx.empresaId, entidade: ENTIDADE_FOTOS }, select: { id: true } });
  if (!existe) return null;
  const usuarioId = ctx.usuarioId && (await prisma.usuario.count({ where: { id: ctx.usuarioId } })) ? ctx.usuarioId : null;
  return prisma.$transaction(async (tx) => {
    const itens = await tx.importacaoLoteItem.findMany({ where: { loteId, empresaId: ctx.empresaId, desfeitoEm: null }, select: { registroId: true } });
    const ids = [...new Set(itens.map((i) => lerRegistroDaFoto(i.registroId)?.equipamentoId).filter(Boolean))] as string[];
    if (ids.length) await tx.$queryRawUnsafe(`SELECT id FROM equipamentos WHERE id = ANY($1::text[]) AND empresa_id = $2 FOR UPDATE`, ids, ctx.empresaId);
    const p = (await previaDesfazerFotos(loteId, ctx, tx))!;
    for (const it of p.apagar) {
      const r = lerRegistroDaFoto(it.id)!;
      await tx.$executeRawUnsafe(`
        UPDATE equipamentos SET fotos = ARRAY(SELECT x FROM unnest(fotos) WITH ORDINALITY AS t(x, n) WHERE NOT ${FOTO_COM_ID("x", "$3")} ORDER BY n)
        WHERE id = $1 AND empresa_id = $2`, r.equipamentoId, ctx.empresaId, r.idFoto);
    }
    // Tiradas agora e as que já tinham saído: nenhuma conta mais como desta importação
    const fechar = [...p.apagar, ...p.naoExistem].map((i) => i.id);
    const agora = new Date();
    if (fechar.length) await tx.importacaoLoteItem.updateMany({ where: { loteId, empresaId: ctx.empresaId, registroId: { in: fechar } }, data: { desfeitoEm: agora } });
    await tx.importacaoLote.update({ where: { id: loteId }, data: { desfeitoEm: agora, desfeitoPorId: usuarioId, apagados: { increment: p.apagar.length } } });
    return { apagados: p.apagar.length, ficam: p.ficam, atualizados: 0, restantes: 0 };
  }, { timeout: 60_000, maxWait: 10_000 });
}

export type { AnaliseFotos };

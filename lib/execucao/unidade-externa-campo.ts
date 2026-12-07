/**
 * Item 12 da 2ª rodada (A30+A31) — a UNIDADE EXTERNA depois do cadastro, o lado do SERVIDOR (as regras puras em
 * lib/tecnico/unidade-externa). O aparelho decidiu com o que sabia, às vezes sem sinal; aqui tudo é conferido de novo:
 *  - quem pode: "Equipamentos › Editar" (a permissão de sempre para mexer no cadastro do equipamento; o perfil Técnico
 *    de fábrica tem), o módulo Equipamentos e "Permitir cadastrar equipamento em campo" (a mesma chave da empresa que
 *    vale para o cadastro, a série e a foto do cadastro pelo app);
 *  - só equipamento DESTA empresa e do MESMO cliente da OS (a condensadora e as evaporadoras são da unidade, nem sempre
 *    desta OS); a condensadora nunca é a própria evaporadora nem uma ligada a ela;
 *  - os dados do split 1 para 1 só no equipamento desta OS (o contexto confere o vínculo) e que não é a própria externa;
 *  - até 5 fotos da unidade externa, gravadas pelo MESMO caminho de toda foto de equipamento (tipo pelos bytes,
 *    reduzida, fora do banco quando há armazenamento) e de forma condicional (duas filas não passam de 5);
 *  - fica no histórico da OS, com quem fez (o registro de campo).
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { temModulo } from "@/lib/modulos/servidor";
import { MSG_MODULO_DESLIGADO } from "@/lib/modulos/catalogo";
import { MSG_CADASTRO_DESLIGADO } from "@/lib/tecnico/cadastro-equipamento";
import { MSG_LIGACAO_INVALIDA } from "@/lib/equipamento-externa-server";
import { ehUnidadeExterna, type UnidadeExternaEntrada } from "@/lib/equipamento-externa";
import { prepararFotosEquipamento } from "@/lib/arquivos/foto-equipamento-gravar";
import { apagarNuncaReferenciado } from "@/lib/arquivos/servidor";
import { idDaFotoArquivo } from "@/lib/arquivos/foto-equipamento-ref";
import { rotaFotoApp } from "@/lib/execucao/ficha-equipamento";
import { MAX_FOTOS_EXTERNA, MSG_EXTERNA_SEM_PERMISSAO, MSG_JA_E_EXTERNA, MSG_LIMITE_FOTOS_EXTERNA, type FotoExternaEntrada, type LigarExterna } from "@/lib/tecnico/unidade-externa";
import type { ContextoExecucao } from "@/lib/execucao/contexto";
import type { ResultadoAcao } from "@/lib/execucao/acoes";
import type { FotoExterna } from "@/lib/tecnico/offline/tipos";

export const ACAO_EXTERNA_LIGADA = "Unidade externa ligada em campo";
export const ACAO_EXTERNA_DESLIGADA = "Unidade externa desligada em campo";
export const ACAO_EXTERNA_DADOS = "Unidade externa atualizada em campo";
export const ACAO_EXTERNA_FOTO = "Foto da unidade externa em campo";
export const MSG_EVAPORADORA_FORA = "Equipamento não encontrado neste cliente: a ligação não foi gravada.";
export const MSG_CICLO = "Esta condensadora está ligada a uma das evaporadoras escolhidas: a ligação não foi gravada.";

interface Permissao { podeEditarEquipamento: boolean }

/** A porta: a permissão da pessoa, o módulo e a chave da empresa. null = pode */
async function porta(ctx: ContextoExecucao, p: Permissao): Promise<ResultadoAcao<never> | null> {
  if (!p.podeEditarEquipamento) return { ok: false, status: 403, erro: MSG_EXTERNA_SEM_PERMISSAO };
  if (!(await temModulo(ctx.empresaId, "equipamentos"))) return { ok: false, status: 403, erro: MSG_MODULO_DESLIGADO("equipamentos") };
  if (!(await carregarConfigApp(ctx.empresaId)).cadastrarEquipamento) return { ok: false, status: 403, erro: MSG_CADASTRO_DESLIGADO };
  return null;
}

const tituloDe = (e: { nome?: string | null; marca?: string | null; modelo?: string | null; localizacao?: string | null }) =>
  (e.nome ?? "").trim() || (e.localizacao ?? "").trim() || [e.marca, e.modelo].filter((v) => (v ?? "").trim()).join(" ") || "Equipamento";
const historico = (ctx: ContextoExecucao, acao: string, detalhes: string) =>
  prisma.osHistorico.create({ data: { ordemServicoId: ctx.atividade.ordemServico.id, usuarioId: ctx.usuarioId, acao, detalhes } });

export interface ResultadoLigacao { condensadoraId: string | null; equipamentoIds: string[]; gravada: boolean; antes: Record<string, string | null> }

/** Liga as evaporadoras à condensadora (ou desliga, com `condensadoraId: null`) */
export async function ligarExternaEmCampo(ctx: ContextoExecucao, d: LigarExterna, p: Permissao): Promise<ResultadoAcao<ResultadoLigacao>> {
  const barrada = await porta(ctx, p);
  if (barrada) return barrada;
  const { empresaId } = ctx;
  const clienteId = ctx.atividade.ordemServico.clienteId;
  const ids = [...new Set(d.equipamentoIds)];
  const sel = { id: true, nome: true, marca: true, modelo: true, localizacao: true, ligadaAId: true } as const;
  const evaporadoras = await prisma.equipamento.findMany({ where: { id: { in: ids }, empresaId, unidade: { clienteId } }, select: sel });
  if (evaporadoras.length !== ids.length) return { ok: false, status: 404, erro: MSG_EVAPORADORA_FORA };
  const cond = d.condensadoraId ? await prisma.equipamento.findFirst({ where: { id: d.condensadoraId, empresaId, unidade: { clienteId } }, select: sel }) : null;
  if (d.condensadoraId && (!cond || ids.includes(cond.id))) return { ok: false, status: 409, erro: MSG_LIGACAO_INVALIDA };
  if (cond?.ligadaAId && ids.includes(cond.ligadaAId)) return { ok: false, status: 409, erro: MSG_CICLO };

  const alvo = d.condensadoraId ?? null;
  const antes = Object.fromEntries(evaporadoras.map((e) => [e.id, e.ligadaAId ?? null]));
  const mudam = evaporadoras.filter((e) => (e.ligadaAId ?? null) !== alvo);
  // Reenvio (ou o escritório já ligou igual): nada a fazer
  if (!mudam.length) return { ok: true, status: 200, dados: { condensadoraId: alvo, equipamentoIds: ids, gravada: false, antes } };
  await prisma.equipamento.updateMany({ where: { id: { in: mudam.map((e) => e.id) }, empresaId }, data: { ligadaAId: alvo } });

  const nomes = mudam.map(tituloDe).join(", ");
  if (cond) await historico(ctx, ACAO_EXTERNA_LIGADA, `${nomes}: ligada a ${tituloDe(cond)} (app do técnico).`);
  else {
    const de = [...new Set(mudam.map((e) => e.ligadaAId).filter((x): x is string => !!x))];
    const condAntes = de.length ? await prisma.equipamento.findMany({ where: { id: { in: de }, empresaId }, select: sel }) : [];
    await historico(ctx, ACAO_EXTERNA_DESLIGADA, `${nomes}: desligada de ${condAntes.map(tituloDe).join(", ") || "a unidade externa"} (app do técnico).`);
  }
  return { ok: true, status: 200, dados: { condensadoraId: alvo, equipamentoIds: ids, gravada: true, antes } };
}

const COLUNA: Record<keyof UnidadeExternaEntrada, string> = {
  marca: "externaMarca", modelo: "externaModelo", numeroSerie: "externaNumeroSerie", local: "externaLocal",
  capacidade: "externaCapacidade", fluido: "externaFluido", tensao: "externaTensao",
};
const ROTULO: Record<keyof UnidadeExternaEntrada, string> = {
  marca: "marca", modelo: "modelo", numeroSerie: "série", local: "local", capacidade: "capacidade", fluido: "fluido", tensao: "tensão",
};
const limpo = (v: string | null | undefined) => (v ?? "").replace(/\s+/g, " ").trim() || null;

/** Os dados da externa no mesmo cadastro (split 1 para 1): só os campos enviados mudam; vazio apaga o campo */
export async function gravarExternaEmCampo(ctx: ContextoExecucao, equipamentoId: string, d: UnidadeExternaEntrada, p: Permissao): Promise<ResultadoAcao<{ equipamentoId: string; campos: string[] }>> {
  const barrada = await porta(ctx, p);
  if (barrada) return barrada;
  const eq = await prisma.equipamento.findFirst({
    where: { id: equipamentoId, empresaId: ctx.empresaId },
    select: { id: true, nome: true, marca: true, modelo: true, localizacao: true, tipo: true, tipoEquipamento: { select: { nome: true } } },
  });
  if (!eq) return { ok: false, status: 404, erro: "Equipamento não encontrado." };
  if (ehUnidadeExterna({ chave: eq.tipo, nome: eq.tipoEquipamento?.nome })) return { ok: false, status: 409, erro: MSG_JA_E_EXTERNA };
  const chaves = (Object.keys(d) as (keyof UnidadeExternaEntrada)[]).filter((k) => d[k] !== undefined);
  const data = Object.fromEntries(chaves.map((k) => [COLUNA[k], limpo(d[k])]));
  await prisma.equipamento.update({ where: { id: eq.id }, data });
  const resumo = chaves.map((k) => `${ROTULO[k]} ${limpo(d[k]) ?? "(apagado)"}`).join(", ");
  await historico(ctx, ACAO_EXTERNA_DADOS, `${tituloDe(eq)}: ${resumo} (app do técnico).`);
  return { ok: true, status: 200, dados: { equipamentoId: eq.id, campos: chaves } };
}

/** Uma foto da unidade externa no equipamento que as guarda (a interna do split 1 para 1, ou a condensadora) */
export async function gravarFotoExternaEmCampo(ctx: ContextoExecucao, d: FotoExternaEntrada, p: Permissao): Promise<ResultadoAcao<{ equipamentoId: string; gravada: boolean }>> {
  const barrada = await porta(ctx, p);
  if (barrada) return barrada;
  const { empresaId } = ctx;
  const eq = await prisma.equipamento.findFirst({
    where: { id: d.equipamentoId, empresaId, unidade: { clienteId: ctx.atividade.ordemServico.clienteId } },
    select: { id: true, nome: true, marca: true, modelo: true, localizacao: true },
  });
  if (!eq) return { ok: false, status: 404, erro: "Equipamento não encontrado neste cliente." };
  const [{ n }] = await prisma.$queryRaw<{ n: number }[]>`SELECT COALESCE(cardinality(externa_fotos), 0)::int AS n FROM equipamentos WHERE id = ${eq.id} AND empresa_id = ${empresaId}`;
  if (n >= MAX_FOTOS_EXTERNA) return { ok: false, status: 409, erro: MSG_LIMITE_FOTOS_EXTERNA };

  const prep = await prepararFotosEquipamento(empresaId, [d.dataUrl], []);
  if (!prep.ok) return { ok: false, status: 400, erro: prep.erro };
  // Condicional: só acrescenta enquanto houver menos de 5 (outra fila pode ter mandado a dela entre a leitura e aqui)
  let gravou = 0;
  try {
    gravou = await prisma.$executeRaw`
      UPDATE equipamentos SET externa_fotos = array_append(COALESCE(externa_fotos, ARRAY[]::text[]), ${prep.fotos[0]}), atualizado_em = now()
      WHERE id = ${eq.id} AND empresa_id = ${empresaId} AND COALESCE(cardinality(externa_fotos), 0) < ${MAX_FOTOS_EXTERNA}
    `;
  } catch (e) {
    for (const g of prep.guardados) await apagarNuncaReferenciado(g.chave);
    throw e;
  }
  if (!gravou) {
    for (const g of prep.guardados) await apagarNuncaReferenciado(g.chave);
    return { ok: false, status: 409, erro: MSG_LIMITE_FOTOS_EXTERNA };
  }
  await historico(ctx, ACAO_EXTERNA_FOTO, `${tituloDe(eq)}: foto da unidade externa tirada em campo (app do técnico).`);
  return { ok: true, status: 200, dados: { equipamentoId: eq.id, gravada: true } };
}

/** O endereço de uma foto da unidade externa na rota do app (a "arquivo:" pelo id; a data URL antiga pela posição) */
export function enderecoFotoExterna(equipamentoId: string, f: { arquivo: string | null; posicao: number; versao: string | null }): string | null {
  const id = f.arquivo ? idDaFotoArquivo(f.arquivo) : null;
  if (id) return `${rotaFotoApp(equipamentoId)}?x=1&f=${id}`;
  if (f.versao) return `${rotaFotoApp(equipamentoId)}?x=1&i=${f.posicao}&v=${f.versao.slice(0, 12)}`;
  return null;
}

/** As fotos da unidade externa destes equipamentos, para o retrato (só os endereços: as imagens vêm pela rota do app) */
export async function fotosExternaParaRetrato(empresaId: string, equipamentoIds: readonly string[]): Promise<Map<string, FotoExterna[]>> {
  const ids = [...new Set(equipamentoIds)];
  const mapa = new Map<string, FotoExterna[]>();
  if (!ids.length) return mapa;
  const linhas = await prisma.$queryRaw<{ id: string; posicao: number; arquivo: string | null; versao: string | null }[]>`
    SELECT e.id, (t.ord - 1)::int AS posicao,
      CASE WHEN t.f LIKE 'arquivo:%' THEN t.f END AS arquivo,
      CASE WHEN t.f LIKE 'data:image/%' THEN md5(t.f) END AS versao
    FROM equipamentos e, unnest(e.externa_fotos) WITH ORDINALITY AS t(f, ord)
    WHERE e.empresa_id = ${empresaId} AND e.id IN (${Prisma.join(ids)}) AND COALESCE(cardinality(e.externa_fotos), 0) > 0
    ORDER BY e.id, t.ord
  `;
  for (const l of linhas) {
    const src = enderecoFotoExterna(l.id, l);
    if (src) mapa.set(l.id, [...(mapa.get(l.id) ?? []), { src }]);
  }
  return mapa;
}

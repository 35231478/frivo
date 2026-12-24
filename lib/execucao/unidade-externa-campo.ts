/**
 * Item 12 da 2ª rodada (A30+A31) — a UNIDADE EXTERNA depois do cadastro, o lado do SERVIDOR (as regras puras em
 * lib/tecnico/unidade-externa). O aparelho decidiu com o que sabia, às vezes sem sinal; aqui tudo é conferido de novo:
 *  - ligar/desligar e as fotos — quem pode: "Equipamentos › Editar" (a mesma permissão da ligação no escritório, PUT
 *    /api/equipamentos/[id]/ligacao; o perfil Técnico de fábrica tem), o módulo Equipamentos e "Permitir cadastrar
 *    equipamento em campo" (a mesma chave da empresa que vale para o cadastro, a série e a etiqueta pelo app);
 *  - só equipamento DESTA empresa e do MESMO cliente da OS (a condensadora e as evaporadoras são da unidade, nem sempre
 *    desta OS); a condensadora nunca é a própria evaporadora nem uma ligada a ela; o resto da regra da ligação é a do
 *    escritório (lib/equipamento-externa-server › ligarEvaporadoras / ligarUnidadeExterna: a condensadora é uma unidade
 *    externa e as evaporadoras não);
 *  - os DADOS da externa (split 1 para 1) são uma correção do cadastro como as outras (A24/A30,
 *    lib/equipamento/alteracoes-campo-server › corrigirEquipamentoEmCampo: o modo da empresa, a conferência no
 *    escritório, o histórico); aqui só a regra própria deste item, antes dela: não no equipamento que já é a externa;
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
import { MSG_LIGACAO_INVALIDA, ligarEvaporadoras, ligarUnidadeExterna } from "@/lib/equipamento-externa-server";
import { ehUnidadeExterna } from "@/lib/equipamento-externa";
import { prepararFotosEquipamento } from "@/lib/arquivos/foto-equipamento-gravar";
import { apagarNuncaReferenciado } from "@/lib/arquivos/servidor";
import { idDaFotoArquivo } from "@/lib/arquivos/foto-equipamento-ref";
import { rotaFotoApp } from "@/lib/execucao/ficha-equipamento";
import {
  CAMPO_CORRECAO_DA_EXTERNA, MAX_FOTOS_EXTERNA, MSG_EXTERNA_SEM_PERMISSAO, MSG_JA_E_EXTERNA, MSG_LIMITE_FOTOS_EXTERNA, correcaoMexeNaExterna,
  type FotoExternaEntrada, type LigarExterna,
} from "@/lib/tecnico/unidade-externa";
import type { CorrecaoEquipamento } from "@/lib/equipamento/alteracoes-campo";
import type { ContextoExecucao } from "@/lib/execucao/contexto";
import type { ResultadoAcao } from "@/lib/execucao/acoes";
import { DO_APP } from "@/lib/colaborador/app";
import type { EquipamentoInfo, FotoExterna } from "@/lib/tecnico/offline/tipos";

export const ACAO_EXTERNA_LIGADA = "Unidade externa ligada em campo";
export const ACAO_EXTERNA_DESLIGADA = "Unidade externa desligada em campo";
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

/**
 * Liga as evaporadoras à condensadora (ou desliga, com `condensadoraId: null`). Aqui o que é do app: a porta, o cliente
 * DA OS, o ciclo, o reenvio que não regrava e o histórico da OS. A gravação e o resto da regra são os do escritório
 * (ligarEvaporadoras: a condensadora é uma unidade externa, as evaporadoras não; ligarUnidadeExterna(null): desligar).
 */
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
  if (alvo) {
    const r = await ligarEvaporadoras(empresaId, alvo, { adicionar: mudam.map((e) => e.id) });
    if (!r.ok) return { ok: false, status: r.status, erro: r.erro };
  } else {
    for (const e of mudam) {
      const r = await ligarUnidadeExterna(empresaId, e.id, null);
      if (!r.ok) return { ok: false, status: r.status, erro: r.erro };
    }
  }

  const nomes = mudam.map(tituloDe).join(", ");
  if (cond) await historico(ctx, ACAO_EXTERNA_LIGADA, `${nomes}: ligada a ${tituloDe(cond)} ${DO_APP}.`);
  else {
    const de = [...new Set(mudam.map((e) => e.ligadaAId).filter((x): x is string => !!x))];
    const condAntes = de.length ? await prisma.equipamento.findMany({ where: { id: { in: de }, empresaId }, select: sel }) : [];
    await historico(ctx, ACAO_EXTERNA_DESLIGADA, `${nomes}: desligada de ${condAntes.map(tituloDe).join(", ") || "a unidade externa"} ${DO_APP}.`);
  }
  return { ok: true, status: 200, dados: { condensadoraId: alvo, equipamentoIds: ids, gravada: true, antes } };
}

/**
 * Os dados da unidade externa chegam como correção do cadastro (`corrigirEquipamento`, A24/A30). A regra própria deste
 * item, conferida ANTES da correção: no equipamento que já É a externa (condensadora/VRF), os campos externa* não
 * entram — os dados dele ficam no cadastro dele. null = segue para a correção (o modo da empresa decide o resto).
 */
export async function recusaDaCorrecaoNaExterna(ctx: ContextoExecucao, equipamentoId: string, d: CorrecaoEquipamento): Promise<ResultadoAcao<never> | null> {
  if (!correcaoMexeNaExterna(d.campos)) return null;
  const eq = await prisma.equipamento.findFirst({ where: { id: equipamentoId, empresaId: ctx.empresaId }, select: { tipo: true, tipoEquipamento: { select: { nome: true } } } });
  if (eq && ehUnidadeExterna({ chave: eq.tipo, nome: eq.tipoEquipamento?.nome })) return { ok: false, status: 409, erro: MSG_JA_E_EXTERNA };
  return null;
}

const CAMPO_DA_CORRECAO = new Map(Object.entries(CAMPO_CORRECAO_DA_EXTERNA).map(([tela, campo]) => [campo as string, tela]));

/**
 * Os dados da unidade externa SUGERIDOS em campo e ainda a conferir (a empresa no "só sugere"), para o retrato: o app
 * mostra a sugestão sem mudar o cadastro. Do mais antigo para o mais novo: o último valor de cada campo vale.
 */
export async function sugestoesExternaParaRetrato(empresaId: string, equipamentoIds: readonly string[]): Promise<Map<string, NonNullable<EquipamentoInfo["externaSugerida"]>>> {
  const ids = [...new Set(equipamentoIds)];
  const mapa = new Map<string, NonNullable<EquipamentoInfo["externaSugerida"]>>();
  if (!ids.length) return mapa;
  const linhas = await prisma.equipamentoAlteracaoCampo.findMany({
    where: { empresaId, equipamentoId: { in: ids }, situacao: "PENDENTE", aplicada: false, campo: { in: [...CAMPO_DA_CORRECAO.keys()] } },
    orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
    select: { equipamentoId: true, campo: true, valorDepois: true },
  });
  for (const l of linhas) {
    const tela = CAMPO_DA_CORRECAO.get(l.campo);
    if (tela) mapa.set(l.equipamentoId, { ...(mapa.get(l.equipamentoId) ?? {}), [tela]: l.valorDepois });
  }
  return mapa;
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
  if (!eq) return { ok: false, status: 404, erro: "Equipamento não encontrado neste cliente. Atualize a tela." };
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
  await historico(ctx, ACAO_EXTERNA_FOTO, `${tituloDe(eq)}: foto da unidade externa tirada em campo ${DO_APP}.`);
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

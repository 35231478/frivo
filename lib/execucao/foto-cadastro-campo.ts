/**
 * Item 7 (2ª rodada, ficha do equipamento) — "Adicionar foto" no cadastro SEM foto, o lado do SERVIDOR. O técnico
 * abre a ficha, o cadastro não tem foto: um toque na câmera e a foto vira a capa do cadastro. Regras (conferidas de
 * novo aqui, na sincronização — o aparelho decidiu com o que sabia, às vezes sem sinal):
 *  - só equipamento DESTA empresa e vinculado à atividade (o contexto já confere o vínculo);
 *  - só preenche o cadastro SEM foto, nunca troca nem acrescenta a uma foto que já existe (a gravação é condicional:
 *    se o escritório pôs uma foto nesse meio-tempo, nada é trocado);
 *  - quem pode: a mesma regra do cadastro em campo e do "Gravar a série" (módulo Equipamentos + "Permitir cadastrar
 *    equipamento em campo", em Configurações › App do técnico);
 *  - a foto passa pelo MESMO caminho de toda foto de equipamento (lib/arquivos/foto-equipamento-gravar: tipo pelos
 *    bytes, reduzida, guardada fora do banco quando há armazenamento);
 *  - fica no histórico da OS, com quem gravou (o registro de campo).
 */
import { prisma } from "@/lib/prisma";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { temModulo } from "@/lib/modulos/servidor";
import { MSG_MODULO_DESLIGADO } from "@/lib/modulos/catalogo";
import { MSG_CADASTRO_DESLIGADO } from "@/lib/tecnico/cadastro-equipamento";
import { prepararFotosEquipamento } from "@/lib/arquivos/foto-equipamento-gravar";
import { apagarNuncaReferenciado } from "@/lib/arquivos/servidor";
import { horaDaGravacao, type ContextoExecucao } from "@/lib/execucao/contexto";
import type { ResultadoAcao } from "@/lib/execucao/acoes";
import { DO_APP } from "@/lib/colaborador/app";

export const ACAO_FOTO_CADASTRO_CAMPO = "Foto do cadastro gravada em campo";
export const MSG_CADASTRO_JA_TEM_FOTO = "O cadastro já tem foto: nada foi trocado.";

export interface ResultadoFotoCadastro { equipamentoId: string; gravada: boolean }

const temFoto = (fotos: readonly string[] | null | undefined) => (fotos ?? []).some((f) => !!f);

export async function gravarFotoCadastroEmCampo(ctx: ContextoExecucao, equipamentoId: string, d: { dataUrl: string }): Promise<ResultadoAcao<ResultadoFotoCadastro>> {
  const { empresaId, usuarioId } = ctx;
  if (!(await temModulo(empresaId, "equipamentos"))) return { ok: false, status: 403, erro: MSG_MODULO_DESLIGADO("equipamentos") };
  if (!(await carregarConfigApp(empresaId)).cadastrarEquipamento) return { ok: false, status: 403, erro: MSG_CADASTRO_DESLIGADO };

  const eq = await prisma.equipamento.findFirst({ where: { id: equipamentoId, empresaId }, select: { id: true, nome: true, marca: true, modelo: true, fotos: true } });
  if (!eq) return { ok: false, status: 404, erro: "Equipamento não encontrado. Atualize a página." };
  if (temFoto(eq.fotos)) return { ok: false, status: 409, erro: MSG_CADASTRO_JA_TEM_FOTO };

  const p = await prepararFotosEquipamento(empresaId, [d.dataUrl], []);
  if (!p.ok) return { ok: false, status: 400, erro: p.erro };

  // Condicional: só grava se o cadastro AINDA estiver sem foto (o escritório pode ter posto uma entre a leitura e aqui).
  // Sem foto = lista vazia OU nula (cadastros antigos têm a coluna nula): por isso a condição vai em SQL
  let gravou = 0;
  try {
    gravou = await prisma.$executeRaw`
      UPDATE equipamentos SET fotos = ${p.fotos}::text[], atualizado_em = now()
      WHERE id = ${eq.id} AND empresa_id = ${empresaId} AND COALESCE(cardinality(fotos), 0) = 0
    `;
  } catch (e) {
    for (const g of p.guardados) await apagarNuncaReferenciado(g.chave);
    throw e;
  }
  if (!gravou) {
    for (const g of p.guardados) await apagarNuncaReferenciado(g.chave);
    return { ok: false, status: 409, erro: MSG_CADASTRO_JA_TEM_FOTO };
  }

  const titulo = (eq.nome ?? "").trim() || [eq.marca, eq.modelo].filter((v) => (v ?? "").trim()).join(" ") || "Equipamento";
  await prisma.osHistorico.create({
    data: { ordemServicoId: ctx.atividade.ordemServico.id, usuarioId, acao: ACAO_FOTO_CADASTRO_CAMPO, detalhes: `${titulo}: foto do cadastro tirada em campo ${DO_APP}.`, criadoEm: horaDaGravacao(ctx) },
  });
  return { ok: true, status: 200, dados: { equipamentoId: eq.id, gravada: true } };
}

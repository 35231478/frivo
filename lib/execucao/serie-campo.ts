/**
 * Correção T3 (campo 05/12) — "Gravar a série no cadastro", o lado do SERVIDOR. O técnico achou o equipamento pela
 * marca/modelo, o cadastro está sem série e a etiqueta tem: um toque grava. Regras (conferidas de novo aqui, na
 * sincronização):
 *  - só equipamento DESTA empresa e vinculado à atividade (o contexto já confere o vínculo);
 *  - só preenche o campo VAZIO, nunca troca uma série que já existe (a gravação é condicional: se o escritório
 *    preencheu nesse meio-tempo, nada é trocado);
 *  - quem pode: a mesma regra do cadastro em campo (módulo Equipamentos + "Permitir cadastrar equipamento em campo");
 *  - fica no histórico da OS, com quem gravou (não há histórico por equipamento: o da OS é o registro de campo).
 */
import { prisma } from "@/lib/prisma";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { temModulo } from "@/lib/modulos/servidor";
import { MSG_MODULO_DESLIGADO } from "@/lib/modulos/catalogo";
import { MSG_CADASTRO_DESLIGADO } from "@/lib/tecnico/cadastro-equipamento";
import { podeGravarSerie } from "@/lib/tecnico/leitor-etiqueta";
import { mesmaChave } from "@/lib/texto/comparar";
import { registrarSerieDeCampo } from "@/lib/equipamento/alteracoes-campo-server";
import { horaDaGravacao, type ContextoExecucao } from "@/lib/execucao/contexto";
import type { ResultadoAcao } from "@/lib/execucao/acoes";
import { DO_APP } from "@/lib/colaborador/app";

export const ACAO_SERIE_CAMPO = "Nº de série gravado em campo";
export const MSG_SERIE_JA_PREENCHIDA = "O cadastro já tem nº de série: nada foi trocado.";
export const MSG_SERIE_DA_EXTERNA = "Este nº de série é o da unidade externa do mesmo cadastro: nada foi gravado.";

export interface ResultadoSerieCampo { equipamentoId: string; numeroSerie: string; gravada: boolean }

export async function gravarSerieEmCampo(ctx: ContextoExecucao, equipamentoId: string, d: { numeroSerie: string }): Promise<ResultadoAcao<ResultadoSerieCampo>> {
  const { empresaId, usuarioId } = ctx;
  if (!(await temModulo(empresaId, "equipamentos"))) return { ok: false, status: 403, erro: MSG_MODULO_DESLIGADO("equipamentos") };
  if (!(await carregarConfigApp(empresaId)).cadastrarEquipamento) return { ok: false, status: 403, erro: MSG_CADASTRO_DESLIGADO };
  const serie = d.numeroSerie.replace(/\s+/g, " ").trim();
  if (!serie) return { ok: false, status: 400, erro: "Nº de série vazio." };

  const eq = await prisma.equipamento.findFirst({
    where: { id: equipamentoId, empresaId },
    select: { id: true, nome: true, marca: true, modelo: true, numeroSerie: true, externaNumeroSerie: true },
  });
  if (!eq) return { ok: false, status: 404, erro: "Equipamento não encontrado. Atualize a página." };
  // Reenvio (ou a mesma série já gravada pelo escritório): nada a fazer
  if (mesmaChave(eq.numeroSerie, serie)) return { ok: true, status: 200, dados: { equipamentoId: eq.id, numeroSerie: eq.numeroSerie!, gravada: false } };
  if (mesmaChave(eq.externaNumeroSerie, serie)) return { ok: false, status: 409, erro: MSG_SERIE_DA_EXTERNA };
  if (!podeGravarSerie({ numeroSerie: eq.numeroSerie }, serie)) return { ok: false, status: 409, erro: MSG_SERIE_JA_PREENCHIDA };

  // Condicional: só grava se o campo AINDA estiver vazio (o escritório pode ter preenchido entre a leitura e aqui)
  const r = await prisma.equipamento.updateMany({
    where: { id: eq.id, empresaId, OR: [{ numeroSerie: null }, { numeroSerie: "" }] },
    data: { numeroSerie: serie },
  });
  if (!r.count) return { ok: false, status: 409, erro: MSG_SERIE_JA_PREENCHIDA };
  // A24/A30: entra em Equipamentos › Conferir cadastro › Alterados em campo (o escritório mantém ou volta ao vazio)
  await registrarSerieDeCampo({ empresaId, equipamentoId: eq.id, numeroSerie: serie, porId: usuarioId, ordemServicoId: ctx.atividade.ordemServico.id });

  const titulo = (eq.nome ?? "").trim() || [eq.marca, eq.modelo].filter((v) => v.trim()).join(" ") || "Equipamento";
  await prisma.osHistorico.create({
    data: { ordemServicoId: ctx.atividade.ordemServico.id, usuarioId, acao: ACAO_SERIE_CAMPO, detalhes: `${titulo}: nº de série ${serie}, lido da etiqueta ${DO_APP}.`, criadoEm: horaDaGravacao(ctx) },
  });
  return { ok: true, status: 200, dados: { equipamentoId: eq.id, numeroSerie: serie, gravada: true } };
}

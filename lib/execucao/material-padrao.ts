/**
 * MATERIAL PADRÃO POR EQUIPAMENTO no SERVIDOR (leva campo 05/12, item 16):
 *  - o retrato da atividade leva as regras dos serviços da OS (sem preço nem custo) e a capacidade de cada equipamento,
 *    para o app montar a lista pronta sem sinal;
 *  - a atividade concluída pelo app SEM material lançado deixa no histórico da OS "Material sugerido, a conferir" com
 *    a lista (material padrão × equipamentos concluídos). Nada baixa o estoque aqui: a baixa é só a do material lançado.
 * As regras são as puras de lib/tecnico/material-padrao.
 */
import { prisma } from "@/lib/prisma";
import { apresentarEquipamento, SELECT_EQUIP_EXECUCAO } from "@/lib/execucao/dados";
import { capacidadeBtuh } from "@/lib/projetos/sugestao";
import { validarRefsEmpresa } from "@/lib/ref-empresa";
import { qtd } from "@/lib/estoque/composicao";
import {
  ACAO_MATERIAL_SUGERIDO, detalheMaterialSugerido, sugestaoDeMaterial, type MaterialPadraoRetrato, type RegraMaterialPadrao,
} from "@/lib/tecnico/material-padrao";
import type { ContextoExecucao } from "@/lib/execucao/contexto";
import { porDaLinha } from "@/lib/materiais/regras";

/**
 * O cadastro (Serviços › "Material padrão por equipamento"): as linhas como vão para o banco, com a empresa. Produto da
 * empresa; produto novo precisa estar ativo (o que o serviço já tinha fica, mesmo inativo — o app não o sugere).
 */
export async function montarMaterialEquipamento(
  linhas: readonly { produtoId: string; quantidade: unknown; capacidadeMin?: number | null; capacidadeMax?: number | null; por?: string | null }[], empresaId: string,
  jaTinha: readonly { produtoId?: unknown }[] = [],
) {
  await validarRefsEmpresa("produto", linhas.map((l) => l.produtoId), empresaId, "Produto", { novoAtivo: true, manter: jaTinha.map((l) => l.produtoId as string) });
  return linhas.map((l, ordem) => {
    // A17: "Por OS" não tem faixa (vale uma vez, qualquer que seja o equipamento)
    const porOs = porDaLinha(l.por) === "OS";
    return {
      empresaId, produtoId: l.produtoId, quantidade: qtd(l.quantidade), por: porOs ? "OS" : "EQUIPAMENTO",
      capacidadeMinBtuh: porOs ? null : l.capacidadeMin ?? null, capacidadeMaxBtuh: porOs ? null : l.capacidadeMax ?? null, ordem,
    };
  });
}

/** As regras dos serviços (do catálogo) que estão nas linhas da OS; só produto ativo, só da empresa */
export async function regrasDaOs(empresaId: string, osId: string): Promise<RegraMaterialPadrao[]> {
  const linhas = await prisma.osItemOrcamento.findMany({
    where: { ordemServicoId: osId, ordemServico: { empresaId }, servicoId: { not: null } }, select: { servicoId: true }, orderBy: { ordem: "asc" },
  });
  const servicoIds = [...new Set(linhas.map((l) => l.servicoId!))];
  if (!servicoIds.length) return [];
  const regras = await prisma.servicoMaterialEquipamento.findMany({
    where: { empresaId, servicoId: { in: servicoIds }, produto: { ativo: true, empresaId } },
    orderBy: [{ servicoId: "asc" }, { ordem: "asc" }],
    select: { servicoId: true, produtoId: true, quantidade: true, por: true, capacidadeMinBtuh: true, capacidadeMaxBtuh: true, produto: { select: { nome: true, unidade: true } } },
  });
  // A ordem das linhas da OS (o primeiro serviço primeiro)
  const pos = new Map(servicoIds.map((id, i) => [id, i]));
  return regras.sort((a, b) => pos.get(a.servicoId)! - pos.get(b.servicoId)!).map((r) => ({
    servicoId: r.servicoId, produtoId: r.produtoId, nome: r.produto.nome, unidade: r.produto.unidade,
    quantidade: r.quantidade.toNumber(), capacidadeMin: r.capacidadeMinBtuh, capacidadeMax: r.capacidadeMaxBtuh, por: porDaLinha(r.por),
  }));
}

/** O que o retrato leva (null = nenhum serviço da OS tem material padrão: o app não sugere nada) */
export async function materialPadraoParaRetrato(empresaId: string, osId: string, equipamentoIds: readonly string[]): Promise<MaterialPadraoRetrato | null> {
  const regras = await regrasDaOs(empresaId, osId);
  if (!regras.length) return null;
  const ids = [...new Set(equipamentoIds)];
  const equips = ids.length ? await prisma.equipamento.findMany({ where: { empresaId, id: { in: ids } }, select: { id: true, capacidade: true } }) : [];
  return { regras, capacidades: Object.fromEntries(equips.map((e) => [e.id, capacidadeBtuh(e.capacidade)])) };
}

/**
 * Concluída pelo app sem nenhum material lançado na atividade: a sugestão vai ao escritório pelo histórico da OS, "a
 * conferir", sem baixar estoque. Nada a sugerir (sem regra, sem equipamento concluído, ou já tem material): nada grava.
 */
export async function registrarMaterialSugerido(ctx: ContextoExecucao): Promise<boolean> {
  const { empresaId, atividade } = ctx;
  // O material estornado (removido) não conta: a atividade ficou sem material lançado
  if (await prisma.atividadeMaterial.count({ where: { empresaId, atividadeId: atividade.id, removidoEm: null } })) return false;
  const regras = await regrasDaOs(empresaId, atividade.ordemServico.id);
  if (!regras.length) return false;
  const feitos = await prisma.atividadeEquipamento.findMany({
    where: { atividadeId: atividade.id, feito: true, equipamento: { empresaId } }, orderBy: { criadoEm: "asc" },
    select: { equipamento: { select: SELECT_EQUIP_EXECUCAO } },
  });
  const capacidades = Object.fromEntries(feitos.map((f) => [f.equipamento.id, capacidadeBtuh(f.equipamento.capacidade)]));
  const linhas = sugestaoDeMaterial({ regras, capacidades }, feitos.map((f) => ({ id: f.equipamento.id, titulo: apresentarEquipamento(f.equipamento).titulo })));
  if (!linhas.length) return false;
  await prisma.osHistorico.create({
    data: { ordemServicoId: atividade.ordemServico.id, usuarioId: ctx.usuarioId, acao: ACAO_MATERIAL_SUGERIDO, detalhes: detalheMaterialSugerido(atividade.titulo, linhas).slice(0, 4000) },
  });
  return true;
}

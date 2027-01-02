/**
 * MATERIAL PADRÃO POR EQUIPAMENTO no SERVIDOR (leva campo 05/12, item 16):
 *  - o retrato da atividade leva as regras dos serviços da OS (sem preço nem custo) e a capacidade de cada equipamento,
 *    para o app montar a lista pronta sem sinal;
 *  - a atividade concluída pelo app SEM material lançado deixa no histórico da OS "Material sugerido, a conferir" com
 *    a lista (material padrão × equipamentos concluídos). Nada baixa o estoque aqui: a baixa é só a do material lançado.
 * As regras são as puras de lib/tecnico/material-padrao.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { apresentarEquipamento, SELECT_EQUIP_EXECUCAO } from "@/lib/execucao/dados";
import { capacidadeBtuh } from "@/lib/projetos/sugestao";
import { validarRefsEmpresa } from "@/lib/ref-empresa";
import { expandirComposicao, qtd, type MaterialEfetivo } from "@/lib/estoque/composicao";
import { arred } from "@/lib/estoque/regras";
import {
  ACAO_MATERIAL_SUGERIDO, detalheMaterialSugerido, type MaterialPadraoRetrato, type PrevistoSemEquipamento, type RegraMaterialPadrao,
} from "@/lib/tecnico/material-padrao";
import { modoMateriais, previstoAoConcluir } from "@/lib/tecnico/materiais-concluir";
import { horaDaGravacao, type ContextoExecucao } from "@/lib/execucao/contexto";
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

const PRODUTO_COMPOSICAO = { id: true, nome: true, unidade: true, ativo: true, empresaId: true, uso: true, categoriaProduto: { select: { comportamento: true } } } satisfies Prisma.ProdutoSelect;

/**
 * A17 — o PREVISTO dos serviços (do catálogo) que estão nas linhas da OS; só produto ativo, só da empresa:
 *  - `regras` (por equipamento atendido): o material padrão POR EQUIPAMENTO do serviço (servico_materiais_equipamento,
 *    com a faixa de capacidade); o serviço SEM ele entra com a sua COMPOSIÇÃO (servico_materiais, kit aberto), no mínimo
 *    uma unidade do serviço por equipamento (origem "COMPOSICAO"). Vendido em quantidade maior que os equipamentos da OS
 *    (5 m para um equipamento), a quantidade se divide entre eles. Os dois juntos contariam em dobro: vale o por equipamento.
 *  - `semEquipamento` (a atividade sem equipamento nenhum): a composição × a quantidade da linha da OS, somada por produto.
 */
export async function previstoDaOs(empresaId: string, osId: string): Promise<{ regras: RegraMaterialPadrao[]; semEquipamento: PrevistoSemEquipamento[] }> {
  const linhas = await prisma.osItemOrcamento.findMany({
    where: { ordemServicoId: osId, ordemServico: { empresaId }, servicoId: { not: null }, servico: { empresaId } }, orderBy: { ordem: "asc" },
    select: {
      servicoId: true, quantidade: true,
      servico: {
        select: {
          materiais: {
            orderBy: { ordem: "asc" },
            select: {
              produtoId: true, kitId: true, quantidade: true, comportamento: true, produto: { select: PRODUTO_COMPOSICAO },
              kit: { select: { id: true, nome: true, ativo: true, comprimentoPadrao: true, valorMetroAdicional: true, itens: { orderBy: { ordem: "asc" }, select: { produtoId: true, quantidade: true, escalaComprimento: true, arredondaCima: true, produto: { select: PRODUTO_COMPOSICAO } } } } },
            },
          },
        },
      },
    },
  });
  const servicoIds = [...new Set(linhas.map((l) => l.servicoId!))];
  if (!servicoIds.length) return { regras: [], semEquipamento: [] };
  const porEquip = await prisma.servicoMaterialEquipamento.findMany({
    where: { empresaId, servicoId: { in: servicoIds }, produto: { ativo: true, empresaId } },
    orderBy: [{ servicoId: "asc" }, { ordem: "asc" }],
    select: { servicoId: true, produtoId: true, quantidade: true, por: true, capacidadeMinBtuh: true, capacidadeMaxBtuh: true, produto: { select: { nome: true, unidade: true } } },
  });
  // A composição de cada serviço (kit aberto), só o produto ativo da empresa
  const composicao = new Map<string, MaterialEfetivo[]>();
  for (const l of linhas) {
    if (composicao.has(l.servicoId!)) continue;
    composicao.set(l.servicoId!, expandirComposicao(l.servico?.materiais ?? []).filter((m) => !m.inativo && m.quantidade > 0));
  }
  const ativosDaEmpresa = new Set(linhas.flatMap((l) => (l.servico?.materiais ?? []).flatMap((m) => [m.produto, ...(m.kit?.itens ?? []).map((i) => i.produto)]))
    .filter((p): p is NonNullable<typeof p> => !!p && p.ativo && p.empresaId === empresaId).map((p) => p.id));
  const equipamentosDaOs = (await prisma.atividadeEquipamento.findMany({
    where: { atividade: { ordemServicoId: osId, empresaId, status: { not: "CANCELADA" } }, equipamento: { empresaId } }, distinct: ["equipamentoId"], select: { equipamentoId: true },
  })).length;
  const porEquipamento = (sid: string) => {
    const vendida = linhas.reduce((s, l) => s + (l.servicoId === sid ? Number(l.quantidade) : 0), 0);
    return equipamentosDaOs ? Math.max(1, vendida / equipamentosDaOs) : 1;
  };
  const regras: RegraMaterialPadrao[] = [];
  for (const sid of servicoIds) { // a ordem das linhas da OS (o primeiro serviço primeiro)
    const doServico = porEquip.filter((r) => r.servicoId === sid);
    if (doServico.length) {
      regras.push(...doServico.map((r) => ({
        servicoId: r.servicoId, produtoId: r.produtoId, nome: r.produto.nome, unidade: r.produto.unidade,
        quantidade: r.quantidade.toNumber(), capacidadeMin: r.capacidadeMinBtuh, capacidadeMax: r.capacidadeMaxBtuh, por: porDaLinha(r.por),
      })));
      continue;
    }
    for (const m of composicao.get(sid) ?? []) {
      if (!ativosDaEmpresa.has(m.produtoId)) continue;
      regras.push({ servicoId: sid, produtoId: m.produtoId, nome: m.nome, unidade: m.unidade, quantidade: arred(m.quantidade * porEquipamento(sid)), capacidadeMin: null, capacidadeMax: null, origem: "COMPOSICAO" });
    }
  }
  const semEquipamento: PrevistoSemEquipamento[] = [];
  for (const l of linhas) {
    const vezes = Number(l.quantidade) > 0 ? Number(l.quantidade) : 1;
    for (const m of composicao.get(l.servicoId!) ?? []) {
      if (!ativosDaEmpresa.has(m.produtoId)) continue;
      const ja = semEquipamento.find((s) => s.produtoId === m.produtoId);
      if (ja) ja.quantidade = arred(ja.quantidade + m.quantidade * vezes);
      else semEquipamento.push({ produtoId: m.produtoId, nome: m.nome, unidade: m.unidade, quantidade: arred(m.quantidade * vezes) });
    }
  }
  return { regras, semEquipamento };
}

/**
 * O que o retrato leva (null = nenhum serviço da OS tem material padrão nem composição: o app não sugere nada). É a
 * função única do previsto no servidor: o app faz a conta com ela sem sinal (lib/tecnico/materiais-concluir ›
 * previstoAoConcluir), e o servidor com a mesma (registrarMaterialSugerido).
 */
export async function materialPadraoParaRetrato(empresaId: string, osId: string, equipamentoIds: readonly string[]): Promise<MaterialPadraoRetrato | null> {
  const { regras, semEquipamento } = await previstoDaOs(empresaId, osId);
  if (!regras.length && !semEquipamento.length) return null;
  const ids = [...new Set(equipamentoIds)];
  const equips = ids.length ? await prisma.equipamento.findMany({ where: { empresaId, id: { in: ids } }, select: { id: true, capacidade: true } }) : [];
  return { regras, capacidades: Object.fromEntries(equips.map((e) => [e.id, capacidadeBtuh(e.capacidade)])), ...(semEquipamento.length && { semEquipamento }) };
}

/**
 * O material PREVISTO da atividade ao concluir: o previsto da OS × os equipamentos atendidos (a mesma conta do app,
 * previstoAoConcluir). Vazio = nada previsto. Serve à sugestão ao escritório e à trava do QA-22 (tipo Opcional).
 */
export async function previstoDaAtividade(ctx: Pick<ContextoExecucao, "empresaId" | "atividade">) {
  const { empresaId, atividade } = ctx;
  const previsto = await previstoDaOs(empresaId, atividade.ordemServico.id);
  if (!previsto.regras.length && !previsto.semEquipamento.length) return [];
  const vinculos = await prisma.atividadeEquipamento.findMany({
    where: { atividadeId: atividade.id, equipamento: { empresaId } }, orderBy: { criadoEm: "asc" },
    select: { feito: true, equipamento: { select: SELECT_EQUIP_EXECUCAO } },
  });
  const capacidades = Object.fromEntries(vinculos.map((f) => [f.equipamento.id, capacidadeBtuh(f.equipamento.capacidade)]));
  return previstoAoConcluir({ ...previsto, capacidades }, vinculos.map((f) => ({ id: f.equipamento.id, titulo: apresentarEquipamento(f.equipamento).titulo, feito: f.feito })));
}

/**
 * Concluída pelo app sem nenhum material lançado na atividade: a sugestão vai ao escritório pelo histórico da OS, "a
 * conferir", sem baixar estoque. Nada a sugerir (sem regra, sem equipamento concluído, ou já tem material): nada grava.
 * A17: o técnico que tocou "Não usei material" disse que não usou — nada a conferir; o tipo que não usa material, idem.
 */
export async function registrarMaterialSugerido(ctx: ContextoExecucao): Promise<boolean> {
  const { empresaId, atividade } = ctx;
  // O material estornado (removido) não conta: a atividade ficou sem material lançado
  if (await prisma.atividadeMaterial.count({ where: { empresaId, atividadeId: atividade.id, removidoEm: null } })) return false;
  const a = await prisma.atividadeOs.findFirst({ where: { id: atividade.id, empresaId }, select: { semMaterialEm: true, tipoOs: { select: { materiaisAoConcluir: true } } } });
  if (a?.semMaterialEm || modoMateriais(a?.tipoOs) === "NAO_USA") return false;
  const linhas = await previstoDaAtividade(ctx);
  if (!linhas.length) return false;
  await prisma.osHistorico.create({
    data: { ordemServicoId: atividade.ordemServico.id, usuarioId: ctx.usuarioId, acao: ACAO_MATERIAL_SUGERIDO, detalhes: detalheMaterialSugerido(atividade.titulo, linhas).slice(0, 4000), criadoEm: horaDaGravacao(ctx) },
  });
  return true;
}

/**
 * Configurar DRE e Configurar Visão de caixa no servidor (lib/financeiro/dre-config.ts): uma configuração por empresa e
 * base, só da empresa de quem chama. Sem registro, vale o que a empresa já tinha: a linha gravada na categoria e a tabela dre_grupos.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ehSecaoDre, type BaseDre, type CategoriaDre, type ItemEstruturaDre } from "@/lib/financeiro/dre";
import { pode, type Permissoes } from "@/lib/permissoes";
import { CADASTROS } from "@/lib/cadastros/registro";
import type { Db } from "@/lib/financeiro/movimentos-server";
import {
  TITULO_CONFIGURAR, configDoLegado, lerConfigDre, limparConfig, planoConfigurado, type ConfigDre, type GrupoDreProprio,
} from "@/lib/financeiro/dre-config";
import { categoriasDeRetencao } from "@/lib/financeiro/relatorio-retencoes";
import { categoriasDePerda } from "@/lib/financeiro/perdas-dre";
import { categoriasDeEncargo } from "@/lib/financeiro/encargos-baixa";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";

/** Quem abre Configurar DRE: quem edita o plano de categorias (a mesma porta da rota) */
export function podeConfigurarDre(u: { permissoes: Permissoes | null | undefined; role?: string }): boolean {
  const req = CADASTROS["categorias-financeiras"].permissoes.editar;
  return !req || req.some(([m, a]) => pode(u.permissoes, m, a, u.role));
}

async function gruposGravados(empresaId: string, db: Db): Promise<GrupoDreProprio[]> {
  const grupos = await db.dreGrupo.findMany({ where: { empresaId }, select: { id: true, secao: true, nome: true, ordem: true }, orderBy: [{ ordem: "asc" }, { nome: "asc" }] });
  return grupos.filter((g) => ehSecaoDre(g.secao));
}

export async function configDreDaEmpresa(empresaId: string, base: BaseDre, plano: readonly CategoriaDre[], db: Db = prisma): Promise<ConfigDre> {
  const gravada = lerConfigDre((await db.dreConfiguracao.findUnique({ where: { empresaId_base: { empresaId, base } }, select: { config: true } }))?.config);
  return gravada ?? configDoLegado(plano, await gruposGravados(empresaId, db));
}

/** O que a montagem da DRE lê: a estrutura e as categorias com as escolhas; retenções, perdas e encargos entram em grupos deles */
export async function estruturaDaDre(empresaId: string, base: BaseDre, plano: readonly CategoriaDre[], db: Db = prisma): Promise<{ itens: ItemEstruturaDre[]; categorias: CategoriaDre[]; doPlano: CategoriaDre[] }> {
  const c = await configDreDaEmpresa(empresaId, base, plano, db);
  const doPlano = planoConfigurado(plano, c);
  return { itens: c.itens, doPlano, categorias: [...doPlano, ...categoriasDeRetencao(), ...categoriasDePerda(), ...categoriasDeEncargo()] };
}

export async function salvarConfigDre(empresaId: string, base: BaseDre, config: ConfigDre, usuarioId: string): Promise<void> {
  const plano = await prisma.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true } });
  const limpa = limparConfig(config, plano) as unknown as Prisma.InputJsonValue;
  await prisma.dreConfiguracao.upsert({
    where: { empresaId_base: { empresaId, base } },
    create: { empresaId, base, config: limpa, atualizadoPorId: usuarioId },
    update: { config: limpa, atualizadoPorId: usuarioId },
  });
  await registrarTrilha({ empresaId, usuarioId, grupo: "CADASTRO_FINANCEIRO", acao: "Alterou a configuração", nome: TITULO_CONFIGURAR[base] });
}

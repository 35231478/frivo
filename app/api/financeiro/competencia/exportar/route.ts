import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { paramsDe } from "@/lib/listagem";
import { formatarData } from "@/lib/utils";
import { protegerFormula } from "@/lib/exportacao/formula";
import { categoriasDaLinha, centrosDaLinha } from "@/lib/financeiro/rateio-filtro";
import { dinheiro } from "@/lib/exportacao/arquivos";
import { ROTULO_ORIGEM_COMPETENCIA } from "@/lib/financeiro/competencia";
import { competenciaDaEmpresa } from "@/lib/financeiro/competencia-server";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { registrarExportacao } from "@/lib/auditoria/trilha-server";
import { corpoDoTexto } from "@/lib/pdf/fluxo";

/** O arquivo do ano inteiro de uma empresa grande passa dos segundos do padrão da hospedagem */
export const maxDuration = 60;

/**
 * Exportar da Visão de competência: a lista inteira da tela (período e filtros da URL), não só a página visível. A mesma
 * permissão da tela (Fluxo de caixa). GET /api/financeiro/competencia/exportar?<os da tela>
 */
export async function GET(req: NextRequest) {
  const g = await exigirPermissao("financeiro", "fluxoCaixa");
  if (g.erro) return g.resposta;
  const empresaId = g.session.user!.empresaId;
  const sp = paramsDe(new URL(req.url).searchParams);

  const [c, categorias, centros] = await Promise.all([
    competenciaDaEmpresa(empresaId, sp, undefined, undefined, { semFolha: semFolhaPara(g.session.user!) }),
    prisma.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true, cor: true, ativo: true } }),
    prisma.centroCusto.findMany({ where: { empresaId }, select: { id: true, nome: true } }),
  ]);
  const centro = new Map(centros.map((x) => [x.id, x.nome]));
  const reais = dinheiro;

  const linhas = [["Competência", "Origem do lançamento", "Descrição", "Cliente/Fornecedor", "Categoria", "Centro de custo", "Condição de pagamento", "Valor", "Código de referência", "Documento de origem"]];
  for (const l of c.visiveis) {
    linhas.push([
      formatarData(l.dia), ROTULO_ORIGEM_COMPETENCIA[l.origem], l.descricao, l.nome, categoriasDaLinha(l, categorias),
      centrosDaLinha(l, (id) => centro.get(id)), l.condicao + (l.repeticao ? " (repetição)" : ""),
      reais(l.tipo === "SAIDA" ? -l.valor : l.valor), l.numero, l.origemFrivo?.rotulo ?? "",
    ]);
  }
  const csv = linhas.map((l) => l.map((x) => `"${String(protegerFormula(x)).replace(/"/g, '""')}"`).join(";")).join("\n");
  await registrarExportacao(g.session.user!, "Visão de competência", { linhas: linhas.length - 1, formato: "csv" });
  return new NextResponse(corpoDoTexto("﻿" + csv), {
    status: 200,
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="competencia.csv"' },
  });
}

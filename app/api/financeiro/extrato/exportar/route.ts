import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { paramsDe } from "@/lib/listagem";
import { formatarData } from "@/lib/utils";
import { protegerFormula } from "@/lib/exportacao/formula";
import { categoriasDaLinha, centrosDaLinha } from "@/lib/financeiro/rateio-filtro";
import { dinheiro } from "@/lib/exportacao/arquivos";
import { extratoDaEmpresa } from "@/lib/financeiro/extrato-server";
import { pessoaDaLinha, ROTULO_SITUACAO_EXTRATO, ROTULO_TIPO_EXTRATO, tipoDaLinha, valorNaLista } from "@/lib/financeiro/extrato";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { registrarExportacao } from "@/lib/auditoria/trilha-server";
import { corpoDoTexto } from "@/lib/pdf/fluxo";

/** O arquivo do ano inteiro de uma empresa grande passa dos segundos do padrão da hospedagem */
export const maxDuration = 60;

/**
 * Exportar do extrato: a lista da tela inteira (período, conta e filtros da URL), não só a página visível, com o saldo
 * de cada linha. A mesma permissão da tela (Fluxo de caixa). GET /api/financeiro/extrato/exportar?<os da tela>
 */
export async function GET(req: NextRequest) {
  const g = await exigirPermissao("financeiro", "fluxoCaixa");
  if (g.erro) return g.resposta;
  const empresaId = g.session.user!.empresaId;
  const sp = paramsDe(new URL(req.url).searchParams);

  const [e, categorias, centros] = await Promise.all([
    // `travada`: a aba Movimentações da conta, que mostra também a conta inativa
    extratoDaEmpresa(empresaId, sp, undefined, undefined, { semFolha: semFolhaPara(g.session.user!), contaTravada: new URL(req.url).searchParams.get("travada") ?? undefined }),
    prisma.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true, cor: true, ativo: true } }),
    prisma.centroCusto.findMany({ where: { empresaId }, select: { id: true, nome: true } }),
  ]);
  const conta = new Map(e.contas.map((c) => [c.id, c.nome]));
  const centro = new Map(centros.map((c) => [c.id, c.nome]));
  const reais = dinheiro;

  // As colunas do Conta Azul que o Frivo tem, na ordem dele, e a conta de cada linha
  const linhas = [["Data", "Descrição", "Situação", "Valor", "Saldo", "Cliente/Fornecedor", "Categoria", "Centro de custo", "Tipo", "Código de referência", "Conta"]];
  for (const l of e.visiveis) {
    linhas.push([
      formatarData(l.dia), l.parcela ? `${l.parcela} - ${l.descricao}` : l.descricao, ROTULO_SITUACAO_EXTRATO[l.situacao],
      reais(l.tipo === "SAIDA" ? -valorNaLista(l) : valorNaLista(l)), reais(l.saldo), pessoaDaLinha(l),
      categoriasDaLinha(l, categorias), centrosDaLinha(l, (id) => centro.get(id)),
      l.origem === "SALDO_INICIAL" ? "" : ROTULO_TIPO_EXTRATO[tipoDaLinha(l)], l.numero,
      l.contaBancariaId ? conta.get(l.contaBancariaId) ?? "" : "(Em branco)",
    ]);
  }
  // Texto que começa com = + - @ sai com apóstrofo (contra fórmula; números não) — lib/exportacao/formula
  const csv = linhas.map((l) => l.map((x) => `"${String(protegerFormula(x)).replace(/"/g, '""')}"`).join(";")).join("\n");
  await registrarExportacao(g.session.user!, "Extrato", { linhas: linhas.length - 1, formato: "csv" });
  return new NextResponse(corpoDoTexto("﻿" + csv), {
    status: 200,
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="extrato.csv"' },
  });
}

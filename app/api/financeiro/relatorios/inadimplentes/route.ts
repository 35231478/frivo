import type { NextRequest } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { chaveDiaCivil, hojeDiaCivil } from "@/lib/fuso";
import { filtrosEmTexto } from "@/lib/relatorios/montador";
import { periodoEmTexto } from "@/lib/financeiro/analise-base";
import { paramsDe } from "@/lib/listagem";
import { relatorioInadimplentes } from "@/lib/financeiro/inadimplentes-server";
import {
  ehAbaInadimplentes, ehFaixaAtraso, filtrarInadimplentes, filtrarResolvidas, filtrosInadimplentesEmTexto, tabelaInadimplentes, tabelaResolvidas,
} from "@/lib/financeiro/inadimplentes";
import { exportarTabela } from "@/lib/relatorios/rota";
import { formatoTabelaDaUrl } from "@/lib/relatorios/tabela";

/** O arquivo do ano inteiro de uma empresa grande passa dos segundos do padrão da hospedagem */
export const maxDuration = 60;

/**
 * Exportar da Análise de inadimplentes em PDF, planilha ou CSV: a aba, a faixa, a busca, o período, a data e as pílulas da tela, com a permissão do
 * Contas a receber. GET ?aba=atrasadas|andamento|resolvidas&faixa=…&busca=…&formato=pdf|xlsx|csv
 */
export async function GET(req: NextRequest) {
  const g = await exigirPermissao("financeiro", "contasReceber");
  if (g.erro) return g.resposta;
  const u = g.session.user!, sp = new URL(req.url).searchParams, agora = new Date();
  const abaUrl = sp.get("aba"), faixaUrl = sp.get("faixa");
  const o = { aba: ehAbaInadimplentes(abaUrl) ? abaUrl : "atrasadas" as const, faixa: ehFaixaAtraso(faixaUrl) ? faixaUrl : null, busca: sp.get("busca") ?? "", hoje: chaveDiaCivil(hojeDiaCivil(agora)) };
  const r = await relatorioInadimplentes(u.empresaId, paramsDe(sp), agora);
  const filtros = filtrosInadimplentesEmTexto({ ...o, periodo: periodoEmTexto(r), pilulas: filtrosEmTexto(r.filtros) });
  const tabela = o.aba === "resolvidas"
    ? tabelaResolvidas(filtrarResolvidas(r.resolvidas, o.busca), filtros, o.hoje)
    : tabelaInadimplentes(filtrarInadimplentes(r.analise, { busca: o.busca, faixa: o.faixa, aba: o.aba }), filtros, o.hoje);
  return exportarTabela(formatoTabelaDaUrl(sp.get("formato")), tabela, u, agora);
}

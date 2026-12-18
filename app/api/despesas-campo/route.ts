import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { contarExcluidas, despesasExcluidas, paginaDespesas, soEscritorio } from "@/lib/execucao/despesas";
import { filtrosDespesasDaUrl } from "@/lib/execucao/despesas-filtros";
import { lerPaginacao, paramsDe } from "@/lib/listagem";

const SEM_CACHE = { headers: { "Cache-Control": "private, no-store" } };

/**
 * Financeiro › Despesas de campo: a lista (padrão: as pendentes), paginada (FIN-92), com o total e os números de cada
 * situação para os cards (FIN-90). O período vem da barra de período (mes, periodo, de/ate; padrão: todo o período).
 * Sem foto (a foto vem por rota própria).
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "visualizar");
  if (guard.erro) return guard.resposta;
  const fora = soEscritorio(guard.session);
  if (fora) return fora;
  const empresaId = guard.session.user.empresaId;
  const sp = req.nextUrl.searchParams;
  const s = sp.get("status") ?? "PENDENTE";
  // D7: as que o colaborador excluiu pelo app antes da decisão (a trilha: o que ela era)
  if (s === "EXCLUIDAS") {
    const excluidas = await despesasExcluidas(empresaId);
    return NextResponse.json({ despesas: [], total: 0, situacoes: null, excluidas, qtdExcluidas: excluidas.length }, SEM_CACHE);
  }
  const { pagina, porPagina } = lerPaginacao(paramsDe(sp));
  const [r, qtdExcluidas] = await Promise.all([
    paginaDespesas(empresaId, filtrosDespesasDaUrl(sp), pagina, porPagina),
    contarExcluidas(empresaId),
  ]);
  return NextResponse.json({ ...r, qtdExcluidas, pagina, porPagina }, SEM_CACHE);
}

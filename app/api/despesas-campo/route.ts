import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { contarExcluidas, despesasExcluidas, paginaDespesas, soEscritorio } from "@/lib/execucao/despesas";
import { CATEGORIAS_DESPESA, type CategoriaDespesa, type StatusDespesa } from "@/lib/tecnico/despesas";
import { lerPaginacao, paramsDe } from "@/lib/listagem";
import { lerPeriodo } from "@/lib/periodo";

const STATUS = ["PENDENTE", "APROVADA", "RECUSADA", "TODAS"] as const;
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
  const status = (STATUS as readonly string[]).includes(s) ? (s as StatusDespesa | "TODAS") : "PENDENTE";
  // REEMBOLSO: filtros (colaborador, OS, período, categoria, "com alerta") e o contexto de cada despesa
  const periodo = lerPeriodo(paramsDe(sp), new Date(), { permitirTodos: true, padrao: "todos" });
  const cat = sp.get("categoria");
  const sinal = sp.get("sinal");
  const { pagina, porPagina } = lerPaginacao(paramsDe(sp));
  const [r, qtdExcluidas] = await Promise.all([
    paginaDespesas(empresaId, {
      status, contexto: true,
      tecnicoId: sp.get("colaborador") || undefined, os: (sp.get("os") ?? "").slice(0, 40) || undefined,
      de: periodo.dias?.de ?? undefined, ate: periodo.dias?.ate ?? undefined,
      categoria: CATEGORIAS_DESPESA.some((c) => c.id === cat) ? (cat as CategoriaDespesa) : undefined,
      comSinal: sinal === "com" ? true : sinal === "sem" ? false : undefined,
    }, pagina, porPagina),
    contarExcluidas(empresaId),
  ]);
  return NextResponse.json({ ...r, qtdExcluidas, pagina, porPagina }, SEM_CACHE);
}

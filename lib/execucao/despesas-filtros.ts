import { CATEGORIAS_DESPESA, type CategoriaDespesa, type StatusDespesa } from "@/lib/tecnico/despesas";
import { paramsDe } from "@/lib/listagem";
import { lerPeriodo } from "@/lib/periodo";
import type { FiltrosDespesas } from "@/lib/execucao/despesas";

const STATUS = ["PENDENTE", "APROVADA", "RECUSADA", "TODAS"] as const;

/**
 * Os filtros da tela de despesas de campo lidos da URL: situação (padrão: as pendentes), colaborador, busca, período
 * (dia da despesa; padrão: todo o período), categoria e "com alerta". A lista e o Exportar leem por aqui, e o arquivo
 * sai com o mesmo recorte da tela.
 */
export function filtrosDespesasDaUrl(sp: URLSearchParams): FiltrosDespesas {
  const s = sp.get("status") ?? "PENDENTE";
  const status = (STATUS as readonly string[]).includes(s) ? (s as StatusDespesa | "TODAS") : "PENDENTE";
  const periodo = lerPeriodo(paramsDe(sp), new Date(), { permitirTodos: true, padrao: "todos" });
  const cat = sp.get("categoria");
  const sinal = sp.get("sinal");
  return {
    status, contexto: true,
    tecnicoId: sp.get("colaborador") || undefined, os: (sp.get("os") ?? "").slice(0, 40) || undefined,
    de: periodo.dias?.de ?? undefined, ate: periodo.dias?.ate ?? undefined,
    categoria: CATEGORIAS_DESPESA.some((c) => c.id === cat) ? (cat as CategoriaDespesa) : undefined,
    comSinal: sinal === "com" ? true : sinal === "sem" ? false : undefined,
  };
}

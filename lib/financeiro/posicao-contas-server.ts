/**
 * A Posição de contas por cliente/fornecedor no servidor (regras em posicao-contas.ts): as parcelas da empresa pelo
 * vencimento no período da tela (padrão: todo o período), as mesmas da Relação de contas a receber/pagar. O receber
 * com a permissão do Contas a receber, o pagar com a do Contas a pagar.
 */
import { hojeBR, lerPeriodo, periodoTela } from "@/lib/periodo";
import { ladosPermitidos, parcelasPorData } from "@/lib/financeiro/relacao-contas-server";
import { LADOS_POSICAO, ladoPosicaoDaUrl, montarPosicao, type LadoPosicao } from "@/lib/financeiro/posicao-contas";
import type { Permissoes } from "@/lib/permissoes";

/** Os lados que a pessoa vê, Clientes primeiro */
export function ladosDaPosicao(u: { permissoes: Permissoes | null | undefined; role?: string }): LadoPosicao[] {
  const pode = new Set(ladosPermitidos(u));
  return LADOS_POSICAO.filter((l) => pode.has(l));
}

export async function posicaoDaEmpresa(
  empresaId: string, sp: Record<string, string | undefined>, lados: readonly LadoPosicao[], agora = new Date(), semFolha = false,
) {
  const periodo = lerPeriodo(sp, agora, { permitirTodos: true, padrao: "todos" });
  const lado = ladoPosicaoDaUrl(sp.lado, lados);
  const busca = sp.busca?.trim() || null;
  const parcelas = await parcelasPorData(empresaId, { dias: periodo.dias, filtro: "vencimento", lados: [lado], semFolha });
  return { ...montarPosicao({ parcelas, lado, hoje: hojeBR(agora), busca }), periodo: periodoTela(periodo), busca };
}

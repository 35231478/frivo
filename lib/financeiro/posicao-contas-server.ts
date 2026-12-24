/**
 * A Posição de contas por cliente/fornecedor no servidor (regras em posicao-contas.ts): as parcelas da empresa no
 * período da tela (padrão: todo o período, pelo vencimento), as mesmas da Relação de contas a receber/pagar. O receber
 * com a permissão do Contas a receber, o pagar com a do Contas a pagar.
 */
import { hojeBR, lerPeriodo, periodoTela } from "@/lib/periodo";
import { filtrarPelasPilulas, pilulasDoCadastro } from "@/lib/financeiro/pilulas-parcelas";
import type { ParcelaRelacao } from "@/lib/financeiro/relacao-contas";
import { ladosPermitidos, nomesDasPilulas, parcelasDaPosicao, parcelasDaRelacao, parcelasPorData } from "@/lib/financeiro/relacao-contas-server";
import { LADOS_POSICAO, ladoPosicaoDaUrl, montarPosicao, valorPosicaoDaUrl, type LadoPosicao } from "@/lib/financeiro/posicao-contas";
import { diasDaBusca } from "@/lib/financeiro/vendas-relatorios-server";
import type { Permissoes } from "@/lib/permissoes";
import { baseDaUrl } from "@/lib/relatorios/modelos";
import { marcadosDaUrl } from "@/lib/relatorios/montador";

/** Os lados que a pessoa vê, Clientes primeiro */
export function ladosDaPosicao(u: { permissoes: Permissoes | null | undefined; role?: string }): LadoPosicao[] {
  const pode = new Set(ladosPermitidos(u));
  return LADOS_POSICAO.filter((l) => pode.has(l));
}

const PILULAS = ["origem", "categoria", "centro", "conta"] as const;

export async function posicaoDaEmpresa(
  empresaId: string, sp: Record<string, string | undefined>, lados: readonly LadoPosicao[], agora = new Date(), semFolha = false,
) {
  const periodo = lerPeriodo(sp, agora, { permitirTodos: true, padrao: "todos" });
  const lado = ladoPosicaoDaUrl(sp.lado, lados), base = baseDaUrl(sp.base), valor = valorPosicaoDaUrl(sp.valor);
  const busca = sp.busca?.trim() || null, hoje = hojeBR(agora);
  const marcados = marcadosDaUrl(sp);
  const nomes = await nomesDasPilulas(empresaId);
  const comum = { lado, hoje, busca, valor };
  // Todo o período, sem pílula: a leitura curta, sem rateio nem origem (é a que abre a tela, com anos de contas)
  if (base === "vencimento" && !periodo.dias && !PILULAS.some((p) => marcados[p]?.length)) {
    const parcelas = await parcelasDaPosicao(empresaId, null, lado, semFolha);
    return { ...montarPosicao({ ...comum, parcelas }), periodo: periodoTela(periodo), busca, base, valor, filtros: pilulasDoCadastro(nomes, PILULAS) };
  }
  const parcelas = base === "baixa"
    ? await parcelasDaRelacao(empresaId, { mes: hoje.slice(0, 7), dias: diasDaBusca(periodo.dias, agora), filtro: "baixa", lados: [lado] }, agora, semFolha)
    : await parcelasPorData(empresaId, { dias: periodo.dias, filtro: base, lados: [lado], semFolha });
  const { registros, filtros } = filtrarPelasPilulas(parcelas, marcados, nomes, (p: ParcelaRelacao, parte) => {
    const c = (v: number, antes = 0) => Math.round(parte(v / 100, antes / 100) * 100);
    const nova = { ...p, aberto: c(p.aberto, p.antes?.aberto), baixado: c(p.baixado, p.antes?.baixado), perda: c(p.perda, p.antes?.perda), ...(p.tarifa && { tarifa: c(p.tarifa) }) };
    return nova.aberto || nova.baixado || nova.perda || !(p.aberto || p.baixado || p.perda) ? nova : null;
  }, { quais: PILULAS });
  return { ...montarPosicao({ ...comum, parcelas: registros }), periodo: periodoTela(periodo), busca, base, valor, filtros };
}

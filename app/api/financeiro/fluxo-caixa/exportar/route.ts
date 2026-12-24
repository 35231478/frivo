import type { NextRequest } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { paramsDe, um } from "@/lib/listagem";
import { analiseCategoriasDaEmpresa } from "@/lib/financeiro/analise-categorias-server";
import { fluxoDiarioDaEmpresa, fluxoMensalDaEmpresa, visaoDoFluxo } from "@/lib/financeiro/fluxo-caixa-server";
import { tabelaAnaliseCategorias, tabelaFluxoDiario, tabelaFluxoMensal } from "@/lib/financeiro/fluxo-exportar";
import { exportarTabela } from "@/lib/relatorios/rota";
import { formatoTabelaDaUrl } from "@/lib/relatorios/tabela";

/** O arquivo do ano inteiro de uma empresa grande passa dos segundos do padrão da hospedagem */
export const maxDuration = 60;

/**
 * Exportar do Fluxo de caixa em PDF, planilha ou CSV, com a permissão e os filtros da tela:
 *  - diário: GET /api/financeiro/fluxo-caixa/exportar?mes=AAAA-MM&contas=…&formato=pdf|xlsx|csv
 *  - mensal: GET …?visao=mensal&ano=AAAA&contas=…&centro=…&ver=…
 *  - análise por categorias: GET …?visao=categorias&mes=AAAA-MM&contas=…&lado=…
 * Sem `formato`, o CSV: os links antigos continuam baixando a planilha.
 */
export async function GET(req: NextRequest) {
  const g = await exigirPermissao("financeiro", "fluxoCaixa");
  if (g.erro) return g.resposta;
  const u = g.session.user!, sp = paramsDe(new URL(req.url).searchParams), agora = new Date();
  const tabela = visaoDoFluxo(sp) === "mensal" ? tabelaFluxoMensal(await fluxoMensalDaEmpresa(u.empresaId, sp, agora))
    : um(sp.visao) === "categorias" ? tabelaAnaliseCategorias(await analiseCategoriasDaEmpresa(u.empresaId, sp, agora, undefined, semFolhaPara(u)))
      : tabelaFluxoDiario(await fluxoDiarioDaEmpresa(u.empresaId, sp, agora));
  return exportarTabela(um(sp.formato) ? formatoTabelaDaUrl(um(sp.formato)) : "csv", tabela, u, agora);
}

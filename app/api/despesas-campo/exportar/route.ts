import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { paginaDespesas, soEscritorio } from "@/lib/execucao/despesas";
import { filtrosDespesasDaUrl } from "@/lib/execucao/despesas-filtros";
import { PAGAMENTO_ESCRITORIO, ROTULO_SITUACAO, situacaoDespesa } from "@/lib/tecnico/despesas";
import { lerListaInteira } from "@/lib/exportacao/lista-inteira";
import { protegerFormula } from "@/lib/exportacao/formula";
import { formatarData } from "@/lib/utils";
import { registrarExportacao } from "@/lib/auditoria/trilha-server";
import { corpoDoTexto } from "@/lib/pdf/fluxo";

/** O arquivo do ano inteiro de uma empresa grande passa dos segundos do padrão da hospedagem */
export const maxDuration = 60;

/**
 * Exportar das despesas de campo: a lista inteira do recorte da tela (situação, colaborador, busca, período, categoria e
 * alerta), não só a página visível. A mesma permissão da tela. GET /api/despesas-campo/exportar?<os da tela>
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "visualizar");
  if (guard.erro) return guard.resposta;
  const fora = soEscritorio(guard.session);
  if (fora) return fora;
  const empresaId = guard.session.user.empresaId;
  const f = filtrosDespesasDaUrl(new URL(req.url).searchParams);
  const despesas = await lerListaInteira(async ({ skip, take }) => (await paginaDespesas(empresaId, { ...f, contexto: false }, skip / take + 1, take)).despesas);

  const reais = (v: number) => v.toFixed(2).replace(".", ",");
  const linhas = [["Data", "Colaborador", "Categoria", "Descrição", "OS", "Pagamento", "Valor", "Situação", "Decidida por", "Decidida em", "Motivo da recusa", "Conta a pagar", "Litros", "Veículo"]]; // as novas no fim: a planilha de quem já usa não desloca
  for (const d of despesas) {
    const conta = d.reembolso ?? d.contaPagar;
    const paga = conta?.status === "PAGO_TOTAL";
    linhas.push([
      d.data.split("-").reverse().join("/"), d.colaborador, d.categoriaNome, d.descricao ?? "", d.os?.numero ?? "", PAGAMENTO_ESCRITORIO[d.pagamento],
      reais(d.valor), ROTULO_SITUACAO[situacaoDespesa({ status: d.status, pagamento: d.pagamento, contaPaga: paga })],
      d.decididoPor ?? "", d.decididoEm ? formatarData(d.decididoEm) : "", d.motivoRecusa ?? "", conta?.numero ?? "",
      d.litros == null ? "" : String(d.litros).replace(".", ","), d.veiculo?.placa ?? "",
    ]);
  }
  const csv = linhas.map((l) => l.map((x) => `"${String(protegerFormula(x)).replace(/"/g, '""')}"`).join(";")).join("\n");
  await registrarExportacao(guard.session.user, "Despesas de campo", { linhas: linhas.length - 1, formato: "csv" });
  return new NextResponse(corpoDoTexto("\uFEFF" + csv), {
    status: 200,
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="despesas-de-campo.csv"', "Cache-Control": "private, no-store" },
  });
}

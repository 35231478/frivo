import { NextRequest } from "next/server";
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { gerarCsv, gerarXlsx } from "@/lib/folha/planilha";
import { respostaArquivo } from "@/lib/pdf/resposta";
import { notasParaExportar } from "@/lib/nfe/central-nfe-server";
import { CABECALHO_PLANILHA_NFE, linhasPlanilhaNfe } from "@/lib/nfe/planilha-nfe";
import { registrarExportacao } from "@/lib/auditoria/trilha-server";

/** O arquivo do ano inteiro de uma empresa grande passa dos segundos do padrão da hospedagem */
export const maxDuration = 60;

/**
 * NF-e de produto (PR7): "Ações › Exportar planilha" da aba NF-e, com os filtros da tela (período, busca e situação),
 * sem paginar. Financeiro › Fiscal ou Emitir NF-e; sempre a empresa da sessão.
 *
 *   GET /api/fiscal/nfe/exportar?formato=xlsx|csv&mes=…&q=…&situacao=…
 */
export async function GET(req: NextRequest) {
  const guard = await exigirAlgumaPermissao([["financeiro", "fiscal"], ["financeiro", "emitirNfe"]]);
  if (guard.erro) return guard.resposta;
  const sp = Object.fromEntries(req.nextUrl.searchParams.entries());
  const formato = sp.formato === "csv" ? "csv" : "xlsx";
  const { notas, periodo } = await notasParaExportar(guard.session.user!.empresaId, sp);
  await registrarExportacao(guard.session.user!, "Notas fiscais de produto", { linhas: notas.length, formato, filtro: periodo });
  const linhas = linhasPlanilhaNfe(notas);
  const nome = `notas-fiscais-produto-${periodo.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "periodo"}`;
  if (formato === "csv") {
    // Caçada NF-e N-6: só a coluna Valor leva os centavos; antes o número da nota saía "15,00"
    const COLUNA_VALOR = CABECALHO_PLANILHA_NFE.indexOf("Valor (R$)");
    const csv = gerarCsv(linhas.map((l) => l.map((c, i) => (typeof c === "number" ? (i === COLUNA_VALOR ? c.toFixed(2).replace(".", ",") : String(c)) : c))));
    return respostaArquivo({ bytes: new TextEncoder().encode(csv), nomeArquivo: `${nome}.csv` }, "text/csv; charset=utf-8");
  }
  const xlsx = gerarXlsx([{ nome: "NF-e de produto", linhas, larguras: [8, 10, 12, 40, 20, 8, 28, 16, 14, 48, 14],
    formatos: linhas[0].map((c) => (c === "Valor (R$)" ? "valor" : undefined)) }]); // o Valor como 1.234,56
  return respostaArquivo({ bytes: new Uint8Array(xlsx), nomeArquivo: `${nome}.xlsx` }, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
}

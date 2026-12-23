import { NextRequest } from "next/server";
import { gerarCsv, gerarXlsx } from "@/lib/folha/planilha";
import { linhasModelo } from "@/lib/importacao/motor";
import { anexo, XLSX } from "@/lib/importacao/rotas";
import { defLancamentos, EXEMPLO_DESPESA } from "@/lib/importacao/lancamentos";
import { opcoesDoModelo } from "@/lib/importacao/lancamentos-server";
import { exigirImportarLancamentos } from "@/lib/importacao/lancamentos-rotas";

/** O modelo da planilha única (?formato=xlsx|csv): uma receita e uma despesa de exemplo, e a aba de instruções com os nomes da empresa */
export async function GET(req: NextRequest) {
  const g = await exigirImportarLancamentos();
  if (!g.ok) return g.resposta;
  const def = defLancamentos("SINAL", {});
  const { cabecalho, exemplo, instrucoes } = linhasModelo(def, await opcoesDoModelo(g.quem), { exemplos: 2 });
  const saida = def.colunas.map((c) => EXEMPLO_DESPESA[c.chave] ?? "");
  if (req.nextUrl.searchParams.get("formato") === "csv") return anexo(gerarCsv([cabecalho, exemplo, saida]), "text/csv; charset=utf-8", "modelo-receitas-e-despesas.csv");
  return anexo(new Uint8Array(gerarXlsx([
    { nome: "Receitas e despesas", linhas: [cabecalho, exemplo, saida], larguras: cabecalho.map((c, i) => Math.max(14, c.length + 4, exemplo[i].length + 2, saida[i].length + 2)) },
    { nome: "Instruções", linhas: instrucoes, larguras: [22, 12, 70, 60] },
  ])), XLSX, "modelo-receitas-e-despesas.xlsx");
}

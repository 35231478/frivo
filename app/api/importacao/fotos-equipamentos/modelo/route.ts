import { NextRequest } from "next/server";
import { gerarCsv, gerarXlsx } from "@/lib/folha/planilha";
import { anexo, exigirImportarFotos, XLSX } from "@/lib/importacao/rotas";
import { modeloFotos } from "@/lib/importacao/fotos-equipamentos";
import { ABA_INSTRUCOES } from "@/lib/importacao/planilha-equipamentos";

/** Modelo da planilha "Fotos dos equipamentos" (?formato=xlsx|csv): as colunas, 1 exemplo e a aba de instruções. */
export async function GET(req: NextRequest) {
  const g = await exigirImportarFotos();
  if (!g.ok) return g.resposta;
  const { cabecalho, exemplo, instrucoes } = modeloFotos();
  if (req.nextUrl.searchParams.get("formato") === "csv") return anexo(gerarCsv([cabecalho, exemplo]), "text/csv; charset=utf-8", "modelo-fotos-equipamentos.csv");
  const xlsx = gerarXlsx([
    { nome: "Fotos", linhas: [cabecalho, exemplo], larguras: [20, 20, 60] },
    { nome: ABA_INSTRUCOES, linhas: instrucoes, larguras: [16, 14, 100] },
  ]);
  return anexo(new Uint8Array(xlsx), XLSX, "modelo-fotos-equipamentos.xlsx");
}

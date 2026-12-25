import { NextRequest } from "next/server";
import { gerarCsv, gerarXlsx } from "@/lib/folha/planilha";
import { anexo, exigirImportarEtiquetas, XLSX } from "@/lib/importacao/rotas";
import { modeloEtiquetas } from "@/lib/importacao/etiquetas-equipamentos";
import { ABA_INSTRUCOES } from "@/lib/importacao/planilha-equipamentos";

/** Modelo da planilha "Etiquetas QR dos equipamentos" (?formato=xlsx|csv): as colunas, 1 exemplo e a aba de instruções. */
export async function GET(req: NextRequest) {
  const g = await exigirImportarEtiquetas();
  if (!g.ok) return g.resposta;
  const { cabecalho, exemplo, instrucoes } = modeloEtiquetas();
  if (req.nextUrl.searchParams.get("formato") === "csv") return anexo(gerarCsv([cabecalho, exemplo]), "text/csv; charset=utf-8", "modelo-etiquetas-equipamentos.csv");
  const xlsx = gerarXlsx([
    { nome: "Etiquetas", linhas: [cabecalho, exemplo], larguras: [20, 20, 80] },
    { nome: ABA_INSTRUCOES, linhas: instrucoes, larguras: [16, 14, 100] },
  ]);
  return anexo(new Uint8Array(xlsx), XLSX, "modelo-etiquetas-equipamentos.xlsx");
}

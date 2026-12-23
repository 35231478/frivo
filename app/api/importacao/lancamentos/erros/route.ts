import { NextRequest, NextResponse } from "next/server";
import { gerarXlsx } from "@/lib/folha/planilha";
import { linhasErros, MAX_LINHAS_IMPORTACAO } from "@/lib/importacao/motor";
import { anexo, XLSX } from "@/lib/importacao/rotas";
import { defLancamentos } from "@/lib/importacao/lancamentos";
import { exigirImportarLancamentos } from "@/lib/importacao/lancamentos-rotas";

/** A planilha das linhas que ficaram de fora, com o motivo na última coluna: corrigir e enviar de novo */
export async function POST(req: NextRequest) {
  const g = await exigirImportarLancamentos();
  if (!g.ok) return g.resposta;
  const corpo = await req.json().catch(() => null);
  if (!Array.isArray(corpo?.erros)) return NextResponse.json({ erro: "Nada para exportar." }, { status: 400 });
  const limpos = corpo.erros.slice(0, MAX_LINHAS_IMPORTACAO).map((e: any) => ({
    linha: Number(e?.linha) || 0, erros: Array.isArray(e?.erros) ? e.erros.map(String) : [],
    valores: e?.valores && typeof e.valores === "object" ? Object.fromEntries(Object.entries(e.valores).map(([k, v]) => [k, String(v ?? "")])) : {},
  }));
  const linhas = linhasErros(defLancamentos("SINAL", {}), limpos);
  return anexo(new Uint8Array(gerarXlsx([{ nome: "Erros", linhas, larguras: linhas[0].map((c, i) => (i === linhas[0].length - 1 ? 70 : Math.max(14, c.length + 4))) }])), XLSX, "erros-receitas-e-despesas.xlsx");
}

import { NextRequest, NextResponse } from "next/server";
import { ErroPlanilha, lerPlanilhaAbas } from "@/lib/folha/planilha";
import { ErroImportacao, MAX_BYTES_IMPORTACAO } from "@/lib/importacao/motor";
import { exigirImportarEtiquetas } from "@/lib/importacao/rotas";
import { TAMANHO_LOTE_ETIQUETAS } from "@/lib/importacao/etiquetas-equipamentos";
import { analisarPlanilhaEtiquetas, ErroLoteEtiquetas, gravarLoteEtiquetas } from "@/lib/importacao/etiquetas-equipamentos-server";

/**
 * Importação "Etiquetas QR dos equipamentos" (Implantação), no molde da de fotos:
 *  - etapa=previa: analisa a planilha (todas as abas); nada é gravado;
 *  - etapa=gravar: `linhas` (JSON, até TAMANHO_LOTE_ETIQUETAS números de linha) e `loteId` (vazio na 1ª): o servidor
 *    analisa o arquivo DE NOVO e cria só as etiquetas das linhas "achado" pedidas, todas no MESMO lote da Implantação.
 */
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const g = await exigirImportarEtiquetas();
  if (!g.ok) return g.resposta;
  const form = await req.formData().catch(() => null);
  const arquivo = form?.get("arquivo");
  if (!form || !(arquivo instanceof Blob)) return NextResponse.json({ erro: "Envie o arquivo da planilha (.xlsx, .xls ou .csv)." }, { status: 400 });
  if (arquivo.size > MAX_BYTES_IMPORTACAO) return NextResponse.json({ erro: "Arquivo maior que 5 MB." }, { status: 400 });
  const nome = (arquivo as File).name ?? "planilha";
  try {
    const abas = lerPlanilhaAbas(Buffer.from(await arquivo.arrayBuffer()), nome, MAX_BYTES_IMPORTACAO);
    if (form.get("etapa") !== "gravar") return NextResponse.json({ analise: await analisarPlanilhaEtiquetas(abas, g.empresaId) });
    let linhas: unknown;
    try { linhas = JSON.parse(String(form.get("linhas") ?? "[]")); } catch { linhas = null; }
    if (!Array.isArray(linhas) || !linhas.length || linhas.length > TAMANHO_LOTE_ETIQUETAS || !linhas.every((n) => Number.isInteger(n) && n > 0))
      return NextResponse.json({ erro: `Envie de 1 a ${TAMANHO_LOTE_ETIQUETAS} linhas por vez.` }, { status: 400 });
    const loteId = String(form.get("loteId") ?? "") || null;
    return NextResponse.json(await gravarLoteEtiquetas(abas, linhas as number[], { empresaId: g.empresaId, usuarioId: g.usuarioId, arquivo: nome, loteId }));
  } catch (e) {
    if (e instanceof ErroPlanilha || e instanceof ErroImportacao || e instanceof ErroLoteEtiquetas) return NextResponse.json({ erro: e.message }, { status: 400 });
    throw e;
  }
}

import { NextRequest, NextResponse } from "next/server";
import { ErroPlanilha, lerPlanilhaAbas } from "@/lib/folha/planilha";
import { ErroImportacao, MAX_BYTES_IMPORTACAO } from "@/lib/importacao/motor";
import { exigirImportarFotos } from "@/lib/importacao/rotas";
import { TAMANHO_LOTE_FOTOS } from "@/lib/importacao/fotos-equipamentos";
import { analisarPlanilhaFotos, ErroLoteFotos, gravarLoteFotos } from "@/lib/importacao/fotos-equipamentos-server";

/**
 * Importação "Fotos dos equipamentos" (Implantação):
 *  - etapa=previa: analisa a planilha, todas as abas (achados / não achados / repetidos / link com erro / sem espaço). Nada é baixado
 *    nem gravado;
 *  - etapa=gravar: `linhas` (JSON, até TAMANHO_LOTE_FOTOS números de linha) e `loteId` (vazio na 1ª): o servidor
 *    analisa o arquivo DE NOVO, baixa, reduz, guarda e prende só as linhas "achado" pedidas. A tela chama em lotes e
 *    mostra o progresso; todas as chamadas vão para o MESMO lote da Implantação (desfazer tira só estas fotos).
 */
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const g = await exigirImportarFotos();
  if (!g.ok) return g.resposta;
  const form = await req.formData().catch(() => null);
  const arquivo = form?.get("arquivo");
  if (!form || !(arquivo instanceof Blob)) return NextResponse.json({ erro: "Envie o arquivo da planilha (.xlsx, .xls ou .csv)." }, { status: 400 });
  if (arquivo.size > MAX_BYTES_IMPORTACAO) return NextResponse.json({ erro: "Arquivo maior que 5 MB." }, { status: 400 });
  const nome = (arquivo as File).name ?? "planilha";
  let abas;
  try {
    abas = lerPlanilhaAbas(Buffer.from(await arquivo.arrayBuffer()), nome, MAX_BYTES_IMPORTACAO);
  } catch (e) {
    if (e instanceof ErroPlanilha) return NextResponse.json({ erro: e.message }, { status: 400 });
    throw e;
  }

  try {
    if (form.get("etapa") !== "gravar") {
      const { analise } = await analisarPlanilhaFotos(abas, g.empresaId);
      return NextResponse.json({ analise });
    }
    let linhas: unknown;
    try { linhas = JSON.parse(String(form.get("linhas") ?? "[]")); } catch { linhas = null; }
    if (!Array.isArray(linhas) || !linhas.length || linhas.length > TAMANHO_LOTE_FOTOS || !linhas.every((n) => Number.isInteger(n) && n > 0))
      return NextResponse.json({ erro: `Envie de 1 a ${TAMANHO_LOTE_FOTOS} linhas por vez.` }, { status: 400 });
    const loteId = String(form.get("loteId") ?? "") || null;
    const r = await gravarLoteFotos(abas, linhas as number[], { empresaId: g.empresaId, usuarioId: g.usuarioId, arquivo: nome, loteId });
    return NextResponse.json(r);
  } catch (e) {
    if (e instanceof ErroImportacao || e instanceof ErroLoteFotos) return NextResponse.json({ erro: e.message }, { status: 400 });
    throw e;
  }
}

import { NextRequest, NextResponse } from "next/server";
import { ErroPlanilha } from "@/lib/folha/planilha";
import { importarArquivo } from "@/lib/projetos/planilha-server";
import { exigirPlanilha } from "@/lib/projetos/rotas-planilha";

/**
 * POST (multipart: arquivo, ligadas?) — lê o Excel (xlsx) ou CSV e devolve a prévia: as colunas e a ligação (sugerida ou a
 * escolhida), os capítulos e itens interpretados e os erros por linha. Não grava: a tela põe na grade e a pessoa salva.
 * Projetos › Editar.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string; planilha: string }> }) {
  const { planilha: p } = await params;
  const guard = await exigirPlanilha(p, "editar");
  if (guard.erro) return guard.resposta;
  const form = await req.formData().catch(() => null);
  const arquivo = form?.get("arquivo");
  if (!(arquivo instanceof File) || !arquivo.size) return NextResponse.json({ erro: "Escolha o arquivo.", campos: { arquivo: "Escolha o arquivo." } }, { status: 400 });
  let ligadas: Record<string, string | null> | null = null;
  const bruto = form?.get("ligadas");
  if (typeof bruto === "string" && bruto) {
    try {
      const j = JSON.parse(bruto);
      if (j && typeof j === "object") ligadas = Object.fromEntries(Object.entries(j).filter(([, v]) => v === null || (typeof v === "string" && v.length <= 200))) as Record<string, string | null>;
    } catch { /* ligação inválida: usa a sugerida */ }
  }
  try {
    return NextResponse.json(importarArquivo(Buffer.from(await arquivo.arrayBuffer()), arquivo.name, ligadas));
  } catch (e) {
    if (e instanceof ErroPlanilha) {
      // O leitor é o da casa (o da folha fala do modelo dela); aqui não há modelo para baixar
      const msg = e.message.replace(" Baixe o modelo e preencha nele.", "");
      return NextResponse.json({ erro: msg, campos: { arquivo: msg } }, { status: 400 });
    }
    throw e;
  }
}

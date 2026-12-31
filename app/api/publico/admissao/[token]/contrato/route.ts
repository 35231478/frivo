import { NextRequest, NextResponse } from "next/server";
import { admissaoDaVia } from "@/lib/admissao/admissao-server";
import { contratoDaAdmissao } from "@/lib/admissao/admissao-entrega-server";
import { responderPublico } from "@/lib/admissao/admissao-rotas";
import { respostaPdfArquivo } from "@/lib/pdf/resposta";

/** A via assinada do contrato, para o colaborador baixar no próprio link. Só o assinado com a prova reforçada. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
  const { token } = await params;
  let via: Response | null = null;
  const resposta: NextResponse = await responderPublico(req, async () => {
    const a = await admissaoDaVia(token);
    via = respostaPdfArquivo(await contratoDaAdmissao(a.id, a.empresaId), false);
    return {};
  });
  return via ?? resposta;
}

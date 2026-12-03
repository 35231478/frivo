import { NextRequest, NextResponse } from "next/server";
import { errosDoZod, renovacaoSchema } from "@/lib/arts/art";
import { ErroArt } from "@/lib/arts/art-server";
import { abrirLinkRenovacao, receberRenovacao } from "@/lib/arts/renovacao-server";
import { arquivoDoForm, responderPublicoArt, textosDoForm } from "@/lib/arts/rotas";

type Params = { params: Promise<{ token: string }> };

/**
 * O LINK DA RENOVAÇÃO DA ART (anotações 01/12, D3), sem login: o RT vê os dados da ART que vence (só a deste link) e
 * manda a nova — o PDF, o número, o início e o término. Token recusado (não existe, venceu, já usado) conta no
 * limite por IP; o link bom, não.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const { token } = await params;
  return responderPublicoArt(req, () => abrirLinkRenovacao(token));
}

export async function POST(req: NextRequest, { params }: Params) {
  const { token } = await params;
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ erro: "Dados inválidos." }, { status: 400 });
  return responderPublicoArt(req, async () => {
    const parsed = renovacaoSchema.safeParse(textosDoForm(form));
    if (!parsed.success) { const e = errosDoZod(parsed.error.issues); throw new ErroArt(e.erro, 400, e.campos); }
    const arquivo = await arquivoDoForm(form);
    if (!arquivo) throw new ErroArt("Anexe o PDF da ART nova.", 400, { arquivo: "Anexe o PDF da ART nova." });
    return receberRenovacao(token, parsed.data, arquivo);
  }, 201);
}

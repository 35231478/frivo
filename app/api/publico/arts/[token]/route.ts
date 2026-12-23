import { NextRequest, NextResponse } from "next/server";
import { errosDoZod, renovacaoSchema } from "@/lib/arts/art";
import { ErroArt } from "@/lib/arts/art-server";
import { abrirLinkRenovacao, receberRenovacao } from "@/lib/arts/renovacao-server";
import { arquivoDoForm, responderPublicoArt, textosDoForm } from "@/lib/arts/rotas";

const MSG_SEM_ARQUIVO = "Anexe o PDF da ART nova.";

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
  if (!form) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  return responderPublicoArt(req, async () => {
    const parsed = renovacaoSchema.safeParse(textosDoForm(form));
    if (!parsed.success) { 
      const e = errosDoZod(parsed.error.issues);
      // A falta do arquivo aparece junto com a dos outros campos, e não só na tentativa seguinte
      const anexo = form.get("arquivo");
      throw new ErroArt(e.erro, 400, { ...(anexo instanceof File && anexo.size ? {} : { arquivo: MSG_SEM_ARQUIVO }), ...e.campos });
    }
    const arquivo = await arquivoDoForm(form);
    if (!arquivo) throw new ErroArt(MSG_SEM_ARQUIVO, 400, { arquivo: MSG_SEM_ARQUIVO });
    return receberRenovacao(token, parsed.data, arquivo);
  }, 201);
}

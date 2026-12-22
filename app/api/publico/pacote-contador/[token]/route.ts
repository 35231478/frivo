import { NextResponse, type NextRequest } from "next/server";
import { respostaArquivo } from "@/lib/pdf/resposta";
import { conferirBloqueio, ipDaRequisicao, registrarTentativa } from "@/lib/acesso/limite";
import { ErroPacote, zipDoLink } from "@/lib/contador/pacote-server";

/**
 * Acesso e contador, PR 5: o ZIP grande do pacote, pelo link do e-mail (sem login), enquanto o link vale. Só token
 * recusado conta no limite por IP: quem tem o link bom baixa; varrer tokens no escuro, não.
 */
export const maxDuration = 300;
const SEM_CACHE = { "Cache-Control": "private, no-store" };

export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const alvos = { ip: ipDaRequisicao(req.headers) };
  const bloqueio = await conferirBloqueio("PACOTE_CONTADOR_PUBLICO", alvos);
  if (bloqueio.bloqueado) {
    return NextResponse.json({ erro: `Muitas tentativas. Tente de novo em ${bloqueio.minutos} min.` }, { status: 429, headers: SEM_CACHE });
  }
  try {
    return respostaArquivo(await zipDoLink((await params).token), "application/zip");
  } catch (e) {
    if (!(e instanceof ErroPacote)) throw e;
    await registrarTentativa("PACOTE_CONTADOR_PUBLICO", alvos);
    return NextResponse.json({ erro: e.message }, { status: e.status, headers: SEM_CACHE });
  }
}

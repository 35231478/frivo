import { NextRequest, NextResponse } from "next/server";
import { ipDaRequisicao } from "@/lib/orcamentos/ciclo";
import { getPortalSession } from "@/lib/auth-portal";
import { aceitePublicoSchema } from "@/lib/os/aceite";
import { ErroAceite, confirmarAceitePublico } from "@/lib/os/aceite-server";
import { aceiteVencidoNoLink, respostaLinkVencido } from "@/lib/publico/validade-server";
import { rotaDoLink } from "@/lib/publico/limite-do-link-server";

/**
 * Aceite pelo link público: quem tem o token confirma, sem login. Grava o nome de quem confirmou, a
 * data/hora, o IP e o navegador — o mesmo mecanismo da aprovação do orçamento, com troca atômica
 * (dois cliques não confirmam duas vezes). Se quem confirma está logado no portal do mesmo cliente,
 * o contato fica registrado junto.
 */
async function responder(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const parsed = aceitePublicoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  if (await aceiteVencidoNoLink(token)) return respostaLinkVencido();
  const sessao = await getPortalSession().catch(() => null);
  const contato = sessao?.user ? { id: sessao.user.id, clienteId: sessao.user.clienteId, empresaId: sessao.user.empresaId } : null;
  try {
    const r = await confirmarAceitePublico(token, parsed.data, { ip: ipDaRequisicao(req.headers), userAgent: req.headers.get("user-agent"), contato });
    return NextResponse.json({ ok: true, situacao: "CONFIRMADO", ...r });
  } catch (e) {
    if (e instanceof ErroAceite) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}

export const POST = rotaDoLink(responder);

import { NextRequest } from "next/server";
import { ErroAssinatura, assinar, comecarTeste, telaDaAssinatura } from "@/lib/assinatura/servidor";
import { guardaDaAssinatura, responderAssinatura } from "@/lib/assinatura/rotas";

/**
 * A assinatura da empresa da sessão (Configurações › Plano e assinatura). Só o administrador da empresa.
 * GET: situação, planos e faturas. POST { acao: "teste", planoId } começa o teste grátis (sem cartão);
 * POST { acao: "assinar", planoId, forma } assina ou troca de plano ou de forma. Liberada mesmo com a assinatura em
 * atraso (lib/assinatura/bloqueio): é por aqui que a empresa volta a pagar.
 */
export async function GET() {
  const g = await guardaDaAssinatura();
  if (g.erro) return g.erro;
  return responderAssinatura(() => telaDaAssinatura(g.session.user.empresaId));
}

export async function POST(req: NextRequest) {
  const g = await guardaDaAssinatura();
  if (g.erro) return g.erro;
  const corpo = (await req.json().catch(() => ({}))) as { acao?: unknown; planoId?: unknown; forma?: unknown };
  const empresaId = g.session.user.empresaId;
  return responderAssinatura(async () => {
    if (corpo.acao === "teste") return comecarTeste(empresaId, corpo.planoId);
    if (corpo.acao === "assinar") return assinar(empresaId, corpo);
    throw new ErroAssinatura("Ação inválida.", 400);
  });
}

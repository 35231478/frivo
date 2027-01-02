import { NextRequest, NextResponse } from "next/server";
import { aprovacaoPublicaSchema } from "@/lib/validations";
import { ipDaRequisicao } from "@/lib/orcamentos/ciclo";
import { erroValidacaoPublica } from "@/lib/publico/erro-validacao";
import { linkVencido, MSG_LINK_VENCIDO } from "@/lib/publico/validade";
import { abreSemValidade } from "@/lib/publico/validade-server";
import { cpfValido } from "@/lib/documento";
import { assinarPlanos, ErroAssinaturaPmoc, pedidoPeloToken } from "@/lib/pmoc-assinatura-server";
import { rotaDoLink } from "@/lib/publico/limite-do-link-server";

/**
 * O cliente assina os planos de manutenção pelo link: nome, CPF e assinatura, com data, IP e navegador gravados. Os mesmos
 * limites do aceite da proposta (CPF válido, PNG até 300 KB) e a mesma validade do link (180 dias do último envio).
 */
async function responder(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const body = await req.json().catch(() => null);
  const parsed = aprovacaoPublicaSchema.safeParse(body);
  if (!parsed.success) return erroValidacaoPublica(parsed.error, "Faltam dados da assinatura. Confira o nome, o CPF e a assinatura.");
  if (!cpfValido(parsed.data.cpf)) return NextResponse.json({ erro: "Informe um CPF válido.", campos: { cpf: "Informe um CPF válido." } }, { status: 400 });
  const pedido = await pedidoPeloToken(token);
  if (!pedido) return NextResponse.json({ erro: "Link indisponível. Peça um novo link a quem enviou." }, { status: 404 });
  if (linkVencido([pedido.enviadoEm]) && !(await abreSemValidade(pedido))) return NextResponse.json({ erro: MSG_LINK_VENCIDO }, { status: 410 });
  try {
    const r = await assinarPlanos(token, {
      nome: parsed.data.nome.trim(), cpf: parsed.data.cpf.replace(/\D/g, ""), assinatura: parsed.data.assinaturaUrl,
      versao: typeof body?.versao === "string" ? body.versao : "",
      ip: ipDaRequisicao(req.headers), userAgent: req.headers.get("user-agent")?.slice(0, 300) ?? null,
    });
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    if (e instanceof ErroAssinaturaPmoc) return NextResponse.json({ erro: e.message, ...e.extra }, { status: e.status });
    throw e;
  }
}

export const POST = rotaDoLink(responder);

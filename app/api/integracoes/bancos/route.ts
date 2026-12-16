import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { cartoesDosBancos } from "@/lib/bancos/situacao-server";

/** Integrações bancárias: um cartão por banco que emite boleto (situação, ambiente, conta do Frivo, último aviso). */
export async function GET() {
  const guard = await exigirPermissao("configuracoes", "visualizar");
  if (guard.erro) return guard.resposta;
  return NextResponse.json({ bancos: await cartoesDosBancos(guard.session.user.empresaId) });
}

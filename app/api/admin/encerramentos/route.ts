import { NextRequest, NextResponse } from "next/server";
import { exigirDonoDoFrivo } from "@/lib/empresa/guarda-dono";
import { salvarPrazo } from "@/lib/encerramento/servidor";
import { lerPrazo, MSG_PRAZO_INVALIDO } from "@/lib/encerramento/regras";

/** O prazo para reativar uma conta em encerramento. PUT { prazoDias }: só o dono do Frivo; vale para os próximos pedidos. */
export async function PUT(req: NextRequest) {
  const g = await exigirDonoDoFrivo();
  if (g.erro) return g.erro;
  const dias = lerPrazo((await req.json().catch(() => null))?.prazoDias);
  if (dias === null) return NextResponse.json({ erro: MSG_PRAZO_INVALIDO, campos: { prazoDias: MSG_PRAZO_INVALIDO } }, { status: 400 });
  await salvarPrazo(dias, g.session.user.id);
  return NextResponse.json({ ok: true, prazoDias: dias });
}

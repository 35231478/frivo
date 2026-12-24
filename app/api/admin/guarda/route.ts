import { NextRequest, NextResponse } from "next/server";
import { exigirDonoDoFrivo } from "@/lib/empresa/guarda-dono";
import { lerPrazos } from "@/lib/guarda/regras";
import { salvarPrazosDeGuarda } from "@/lib/guarda/servidor";

/** Os prazos de guarda por assunto, em meses. PUT { OS: 60, ... }: só o dono do Frivo. Não apaga nada: muda só a prévia. */
export async function PUT(req: NextRequest) {
  const g = await exigirDonoDoFrivo();
  if (g.erro) return g.erro;
  const l = lerPrazos(await req.json().catch(() => null));
  if (!l.ok) return NextResponse.json({ erro: "Há prazo inválido. Confira os campos.", campos: l.campos }, { status: 400 });
  await salvarPrazosDeGuarda(l.prazos, g.session.user.id);
  return NextResponse.json({ ok: true });
}

import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { modeloSchema } from "@/lib/whatsapp/modelos";
import { criarModelo, listarModelos } from "@/lib/whatsapp/modelos-server";

/**
 * Configurações › WhatsApp — os MODELOS de mensagem (PR 5): só CADASTRO (como foram aprovados na Meta). Só "Atendimento
 * pelo WhatsApp › Gerenciar", com o módulo ligado. Sem número conectado, 404.
 */
export async function GET() {
  const guard = await exigirPermissao("atendimento", "gerenciar");
  if (guard.erro) return guard.resposta;
  const modelos = await listarModelos(guard.session.user.empresaId);
  if (!modelos) return NextResponse.json({ erro: "Conecte o número antes." }, { status: 404 });
  return NextResponse.json({ modelos });
}

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("atendimento", "gerenciar");
  if (guard.erro) return guard.resposta;
  const parsed = modeloSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json({ erro: issue?.message ?? "Dados inválidos. Confira os campos e tente de novo.", campo: issue?.path.join(".") }, { status: 400 });
  }
  const r = await criarModelo(guard.session.user.empresaId, guard.session.user.id ?? null, parsed.data);
  if (!r.ok) return NextResponse.json({ erro: r.erro, campo: r.campo }, { status: r.status });
  return NextResponse.json({ ok: true, modelo: r.modelo }, { status: 201 });
}

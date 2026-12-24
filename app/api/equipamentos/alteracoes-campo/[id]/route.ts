import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { decidirAlteracao } from "@/lib/equipamento/alteracoes-campo-server";

type Params = { params: Promise<{ id: string }> };

const corpoSchema = z.object({ acao: z.enum(["manter", "voltar", "aplicar", "descartar"]) }).strict();

/** A24/A30: um clique na alteração em campo (Manter, Voltar ao anterior, Aplicar, Descartar). Equipamentos › Editar */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("equipamentos", "editar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const parsed = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: "Ação inválida. Atualize a página e tente de novo." }, { status: 400 });
  const r = await decidirAlteracao(guard.session.user!.empresaId, guard.session.user!.id, id, parsed.data.acao);
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json(r.dados);
}

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { listarMesmoModelo, padronizarTipoDoModelo } from "@/lib/equipamento/alteracoes-campo-server";

/** A24/A30: Equipamentos › Conferir cadastro › Mesmo modelo com tipos diferentes. Equipamentos › Visualizar */
export async function GET() {
  const guard = await exigirPermissao("equipamentos", "visualizar");
  if (guard.erro) return guard.resposta;
  return NextResponse.json({ grupos: await listarMesmoModelo(guard.session.user!.empresaId) });
}

const corpoSchema = z.object({ chave: z.string().min(1).max(500), tipoEquipamentoId: z.string().min(1).max(64) }).strict();

/** "Usar este tipo em todos" do grupo. Equipamentos › Editar */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("equipamentos", "editar");
  if (guard.erro) return guard.resposta;
  const parsed = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const r = await padronizarTipoDoModelo(guard.session.user!.empresaId, parsed.data.chave, parsed.data.tipoEquipamentoId);
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json(r.dados);
}

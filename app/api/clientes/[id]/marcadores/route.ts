import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { definirMarcadoresDoCliente } from "@/lib/clientes/marcadores-server";

const corpoSchema = z.object({ ids: z.array(z.string().min(1)).max(50) });

/** PUT { ids } (Clientes › Editar): os marcadores do cliente, a lista inteira de uma vez. O antes e o depois ficam no Histórico */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("clientes", "editar");
  if (guard.erro) return guard.resposta;
  const bloqueio = bloqueioPainelTecnico(guard.session);
  if (bloqueio) return bloqueio;
  const { id } = await params;
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const u = guard.session.user;
  const r = await definirMarcadoresDoCliente(id, corpo.data.ids, { empresaId: u.empresaId, usuarioId: u.id, usuarioNome: u.name });
  return r.ok ? NextResponse.json({ marcadores: r.marcadores }) : NextResponse.json({ erro: r.erro }, { status: r.status });
}

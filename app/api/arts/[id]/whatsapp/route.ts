import { NextRequest } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { whatsappDaRenovacao } from "@/lib/arts/renovacao-server";
import { responderArt } from "@/lib/arts/rotas";

type Params = { params: Promise<{ id: string }> };

/**
 * POST { itemId? } — anotações 01/12 (D3): o WhatsApp da renovação pronto (texto + link seguro novo), para o botão
 * "Enviar pelo WhatsApp". Fica no histórico da ART. Clientes › Editar; só desta empresa.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("clientes", "editar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const b = await req.json().catch(() => ({}));
  const itemId = typeof b?.itemId === "string" && b.itemId ? b.itemId : null;
  return responderArt(() => whatsappDaRenovacao(guard.session.user!.empresaId, { artId: id, itemId }));
}

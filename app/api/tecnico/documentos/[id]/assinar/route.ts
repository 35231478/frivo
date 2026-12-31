import { type NextRequest } from "next/server";
import { corpo, lerAssinatura, responderDocumento } from "@/lib/documentos/documentos-rotas";
import { assinarNoApp } from "@/lib/documentos/documentos-server";
import { guardaDosMeusDocumentos } from "@/lib/tecnico/documentos-app";
import { ipDaRequisicao } from "@/lib/acesso/limite";

/** A assinatura pelo app: a mesma prova da admissão. IP, navegador e hora são do servidor. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guardaDosMeusDocumentos();
  if (g.resposta) return g.resposta;
  const { id } = await params;
  const b = await corpo(req);
  return responderDocumento(() => assinarNoApp(id, g.empresaId, g.colaboradorId, lerAssinatura(b), { ip: ipDaRequisicao(req.headers), userAgent: req.headers.get("user-agent") }));
}

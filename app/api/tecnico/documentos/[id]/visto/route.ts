import { type NextRequest } from "next/server";
import { corpo, lerVisto, responderDocumento } from "@/lib/documentos/documentos-rotas";
import { vistoNoApp } from "@/lib/documentos/documentos-server";
import { guardaDosMeusDocumentos } from "@/lib/tecnico/documentos-app";

/** O visto numa parte do documento. A hora gravada é a do servidor. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guardaDosMeusDocumentos();
  if (g.resposta) return g.resposta;
  const { id } = await params;
  const b = await corpo(req);
  return responderDocumento(() => vistoNoApp(id, g.empresaId, g.colaboradorId, lerVisto(b)));
}

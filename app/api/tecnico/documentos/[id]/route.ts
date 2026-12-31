import { type NextRequest } from "next/server";
import { responderDocumento } from "@/lib/documentos/documentos-rotas";
import { leituraNoApp } from "@/lib/documentos/documentos-server";
import { guardaDosMeusDocumentos } from "@/lib/tecnico/documentos-app";

/** O documento por partes, para ler e assinar no app. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guardaDosMeusDocumentos();
  if (g.resposta) return g.resposta;
  const { id } = await params;
  return responderDocumento(() => leituraNoApp(id, g.empresaId, g.colaboradorId));
}

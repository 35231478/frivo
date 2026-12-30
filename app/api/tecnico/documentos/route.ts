import { responderDocumento } from "@/lib/documentos/documentos-rotas";
import { documentosNoApp } from "@/lib/documentos/documentos-server";
import { guardaDosMeusDocumentos } from "@/lib/tecnico/documentos-app";

/** Perfil › Documentos: os que a empresa enviou para a própria pessoa assinar, e os já assinados. */
export async function GET() {
  const g = await guardaDosMeusDocumentos();
  if (g.resposta) return g.resposta;
  return responderDocumento(async () => ({ documentos: await documentosNoApp(g.empresaId, g.colaboradorId) }));
}

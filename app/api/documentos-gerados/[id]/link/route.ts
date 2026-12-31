import { type NextRequest } from "next/server";
import { guardaDeDocumentos, responderDocumento } from "@/lib/documentos/documentos-rotas";
import { desativarLink, enviarParaAssinar } from "@/lib/documentos/documentos-server";
import { caminhoDoDocumento } from "@/lib/assinatura-reforcada/regras";
import { whatsappLink } from "@/lib/utils";

type Params = { params: Promise<{ id: string }> };

/** Libera a assinatura à distância e devolve o link (o que ainda vale, ou um novo). Papel disciplinar segue a permissão própria. */
export async function POST(req: NextRequest, { params }: Params) {
  const { ator, resposta } = await guardaDeDocumentos();
  if (!ator) return resposta;
  const { id } = await params;
  return responderDocumento(async () => {
    const r = await enviarParaAssinar(id, ator.empresaId, ator);
    const link = `${new URL(req.url).origin}${caminhoDoDocumento(r.token)}`;
    // O título não vai na mensagem: ela aparece na tela bloqueada, e o papel pode ser disciplinar
    return { link, whatsapp: r.telefone ? whatsappLink(r.telefone, `${r.empresa}: documento para assinatura.\n${link}`) : null, documento: r.documento };
  });
}

/** Desativa o link: ele para de abrir e o documento sai do app do colaborador. */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const { ator, resposta } = await guardaDeDocumentos();
  if (!ator) return resposta;
  const { id } = await params;
  return responderDocumento(() => desativarLink(id, ator.empresaId, ator.podeDisciplinar));
}

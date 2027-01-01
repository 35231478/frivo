import { NextRequest } from "next/server";
import { gerarDocumento, respostaPdf } from "@/lib/pmoc-documento-server";
import { paginaIndisponivel } from "@/lib/publico/indisponivel";
import { abrirLinkDoPlano } from "@/lib/pmoc-link-publico";
import { rotaDoLink } from "@/lib/publico/limite-do-link-server";

const indisponivel = () => paginaIndisponivel("Documento indisponível", "Peça um novo link a quem enviou.");

/**
 * Link público do documento do PMOC (o que vai ao cliente por WhatsApp ou e-mail). Quem tem o link
 * abre o PDF, sem login — por isso o token é longo e aleatório, e só vale enquanto o plano está
 * publicado e ativo: voltou para rascunho ou foi inativado, o link para de abrir.
 * O link que vai ao responsável por um local é assinado e abre só o local dele (lib/pmoc-link-publico).
 */
async function responder(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const link = await abrirLinkDoPlano(token, new URL(req.url).searchParams.get("local")); // SEG-30: confere antes de montar o PDF
  if (!link) return indisponivel();
  const pdf = await gerarDocumento(link.ref, new Date(), new URL(req.url).origin, link.local);
  if (!pdf || !pdf.carregado.ativo || pdf.carregado.status !== "PUBLICADO") return indisponivel();
  return respostaPdf(pdf, true, req); // DOC-83: com o ETag da versão, quem já tem o arquivo recebe 304
}

export const GET = rotaDoLink(responder);

import { NextRequest } from "next/server";
import { gerarDocumento, respostaPdf } from "@/lib/pmoc-documento-server";
import { paginaIndisponivel } from "@/lib/publico/indisponivel";
import { localPedido } from "@/lib/pmoc-local";
import { linkDoPlanoAberto } from "@/lib/pmoc-link-publico";

const indisponivel = () => paginaIndisponivel("Documento indisponível", "Peça um novo link a quem enviou.");

/**
 * Link público do documento do PMOC (o que vai ao cliente por WhatsApp ou e-mail). Quem tem o link
 * abre o PDF, sem login — por isso o token é longo e aleatório, e só vale enquanto o plano está
 * (?local=<id>: só aquele local, o que vai ao responsável por ele)
 * publicado e ativo: voltou para rascunho ou foi inativado, o link para de abrir.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{20,80}$/.test(token)) return indisponivel();
  if (!(await linkDoPlanoAberto(token))) return indisponivel(); // SEG-30: confere antes de montar o PDF
  const pdf = await gerarDocumento({ tokenPublico: token }, new Date(), new URL(req.url).origin, localPedido(new URL(req.url).searchParams.get("local")));
  if (!pdf || !pdf.carregado.ativo || pdf.carregado.status !== "PUBLICADO") return indisponivel();
  return respostaPdf(pdf, true, req); // DOC-83: com o ETag da versão, quem já tem o arquivo recebe 304
}

import { NextRequest } from "next/server";
import { respostaFoto } from "@/lib/anexos-server";
import { imagemDaConversa } from "@/lib/chat/identidade-servidor";

/**
 * GET /api/publico/conversa-imagem/:empresaId?v=<versão> — CHAT-1.3: a imagem da conversa do técnico com o escritório
 * (a enviada em Configurações; senão a logo da empresa). É a marca da empresa — a mesma da logo do relatório e do
 * portal —, por isso pública: o ícone da notificação é buscado pelo próprio sistema do aparelho, sem a sessão. O tipo
 * sai dos BYTES (só JPG/PNG/WEBP; outra coisa gravada é 404). Com a versão no endereço, o cache é longo.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ empresaId: string }> }) {
  const { empresaId } = await params;
  const r = respostaFoto(await imagemDaConversa(empresaId));
  if (!r.ok) return r;
  const headers = new Headers(r.headers);
  headers.set("Cache-Control", "public, max-age=31536000, immutable");
  return new Response(r.body, { status: r.status, headers });
}

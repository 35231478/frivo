import { NextRequest } from "next/server";
import { respostaFoto } from "@/lib/anexos-server";
import { imagemDoSetor } from "@/lib/chat/setores-servidor";

/**
 * GET /api/publico/setor-imagem/:setorId?v=<versão> — CHAT-2 (PR B): a imagem de um setor da conversa (como a da
 * conversa principal: é a identidade da empresa, pública, porque o ícone da notificação é buscado pelo sistema do
 * aparelho, sem a sessão). O tipo sai dos BYTES (só JPG/PNG/WEBP); sem imagem, 404. Com a versão no endereço, cache longo.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ setorId: string }> }) {
  const { setorId } = await params;
  const r = respostaFoto(await imagemDoSetor(setorId));
  if (!r.ok) return r;
  const headers = new Headers(r.headers);
  headers.set("Cache-Control", "public, max-age=31536000, immutable");
  return new Response(r.body, { status: r.status, headers });
}

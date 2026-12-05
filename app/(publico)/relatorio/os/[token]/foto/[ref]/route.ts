import { NextRequest } from "next/server";
import { escopoDoRelatorio, respostaFotoLink } from "@/lib/relatorio-os/foto-servir";

export const dynamic = "force-dynamic";

/**
 * Uma foto do relatório da OS (versão do cliente): /relatorio/os/<token>/foto/<ref>?tam=mini|cheia. Só foto desta OS
 * e da empresa dela; token que não existe, a mesma 404.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string; ref: string }> }) {
  const { token, ref } = await params;
  return respostaFotoLink(await escopoDoRelatorio(token), ref, req.nextUrl.searchParams.get("tam"));
}

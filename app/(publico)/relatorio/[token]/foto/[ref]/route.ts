import { NextRequest } from "next/server";
import { escopoDoRelatorio, respostaFotoLink } from "@/lib/relatorio-os/foto-servir";
import { rotaDoLink } from "@/lib/publico/limite-do-link-server";

export const dynamic = "force-dynamic";

/**
 * Uma foto do relatório pelo link antigo: /relatorio/<token>/foto/<ref>?tam=mini|cheia. Só foto da OS do relatório e
 * da empresa dele; senão, a mesma 404.
 */
async function responder(req: NextRequest, { params }: { params: Promise<{ token: string; ref: string }> }) {
  const { token, ref } = await params;
  return respostaFotoLink(await escopoDoRelatorio(token), ref, req.nextUrl.searchParams.get("tam"));
}

export const GET = rotaDoLink(responder, { soConfere: true });

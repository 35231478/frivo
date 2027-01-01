import { NextRequest } from "next/server";
import { escopoDoAceite, respostaFotoLink } from "@/lib/relatorio-os/foto-servir";
import { rotaDoLink } from "@/lib/publico/limite-do-link-server";

export const dynamic = "force-dynamic";

/**
 * DOC-23 — uma foto do relatório na página do aceite: /relatorio/aceite/<token>/foto/<ref>?tam=mini|cheia. Só foto da OS
 * do aceite e da empresa dele; senão, a mesma 404. A página não leva mais as fotos dentro do HTML.
 */
async function responder(req: NextRequest, { params }: { params: Promise<{ token: string; ref: string }> }) {
  const { token, ref } = await params;
  return respostaFotoLink(await escopoDoAceite(token), ref, req.nextUrl.searchParams.get("tam"));
}

export const GET = rotaDoLink(responder, { soConfere: true });

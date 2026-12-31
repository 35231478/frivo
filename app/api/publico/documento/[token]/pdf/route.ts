import { type NextRequest } from "next/server";
import { corpo, responderLink } from "@/lib/documentos/documentos-rotas";
import { viaNoLink } from "@/lib/documentos/documentos-server";
import { respostaPdfArquivo } from "@/lib/pdf/resposta";

/** A via assinada, para a pessoa baixar no próprio link. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const b = await corpo(req), cpf = String(b.cpf ?? "");
  return responderLink(req, async () => respostaPdfArquivo(await viaNoLink(token, cpf), false));
}

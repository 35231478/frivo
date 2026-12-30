import { type NextRequest } from "next/server";
import { corpo, responderLink, semCache } from "@/lib/documentos/documentos-rotas";
import { leituraNoLink } from "@/lib/documentos/documentos-server";

/** O documento do link, só depois do CPF conferido (POST: o CPF não vai no endereço, que fica em registro). */
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const b = await corpo(req), cpf = String(b.cpf ?? "");
  return responderLink(req, async () => semCache(await leituraNoLink(token, cpf)));
}

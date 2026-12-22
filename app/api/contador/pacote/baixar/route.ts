import { NextRequest } from "next/server";
import { respostaArquivo } from "@/lib/pdf/resposta";
import { baixarPacote } from "@/lib/contador/pacote-server";
import { guardaDoPacote, responderPacote } from "@/lib/contador/pacote-rotas";

/** Acesso e contador, PR 5: GET ?mes=AAAA-MM — o ZIP do mês, o mesmo que vai para o contador (o "Baixar"). */
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  const g = await guardaDoPacote();
  if (g.resposta) return g.resposta;
  const mes = req.nextUrl.searchParams.get("mes") ?? "";
  return responderPacote(async () => respostaArquivo(await baixarPacote(g.ator.empresaId, mes, undefined, g.ator.semFolha), "application/zip"));
}

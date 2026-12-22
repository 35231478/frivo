import { NextRequest } from "next/server";
import { respostaArquivo } from "@/lib/pdf/resposta";
import { baixarPacote } from "@/lib/contador/pacote-server";
import { guardaDoPacote, responderPacote } from "@/lib/contador/pacote-rotas";
import { registrarExportacao } from "@/lib/auditoria/trilha-server";

/** Acesso e contador, PR 5: GET ?mes=AAAA-MM — o ZIP do mês, o mesmo que vai para o contador (o "Baixar"). */
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  const g = await guardaDoPacote();
  if (g.resposta) return g.resposta;
  const mes = req.nextUrl.searchParams.get("mes") ?? "";
  return responderPacote(async () => {
    const pacote = await baixarPacote(g.ator.empresaId, mes, undefined, g.ator.semFolha);
    await registrarExportacao(g.ator, "Pacote do contador", { formato: "zip", filtro: mes });
    return respostaArquivo(pacote, "application/zip");
  });
}

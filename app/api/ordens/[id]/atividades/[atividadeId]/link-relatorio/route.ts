import { NextRequest } from "next/server";
import { cancelarLinks } from "@/lib/relatorio-envio/server";
import { guardaDoEnvio, responderEnvio } from "@/lib/relatorio-envio/rotas";

type Params = { params: Promise<{ id: string; atividadeId: string }> };

/**
 * "Novo link" do relatório da atividade (RENOVAR): troca o token do link comprido e cancela os links curtos (os dos
 * envios também); o que foi mandado antes passa a dar 404. Devolve o link comprido novo (`link`) e o curto novo de
 * copiar (`linkCurto`). Leva 05/12 (R2): exige OS › Enviar relatório ao cliente (antes: OS › Editar).
 */
export async function POST(req: NextRequest, { params }: Params) {
  const { id, atividadeId } = await params;
  const { ator, resposta } = await guardaDoEnvio(id, "enviarRelatorio");
  if (!ator) return resposta;
  return responderEnvio(async () => {
    const r = await cancelarLinks(ator, id, atividadeId, { renovar: true, origem: new URL(req.url).origin });
    return { link: r.linkComprido, linkCurto: r.link };
  });
}

/** "Cancelar link": o mesmo, sem link novo. Até renovar (ou reenviar), o relatório não abre para ninguém de fora. */
export async function DELETE(req: NextRequest, { params }: Params) {
  const { id, atividadeId } = await params;
  const { ator, resposta } = await guardaDoEnvio(id, "enviarRelatorio");
  if (!ator) return resposta;
  return responderEnvio(async () => {
    const r = await cancelarLinks(ator, id, atividadeId, { renovar: false, origem: new URL(req.url).origin });
    return { link: r.linkComprido, linkCurto: null };
  });
}

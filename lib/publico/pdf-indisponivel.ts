import { NextResponse, type NextRequest } from "next/server";
import { MSG_DOCUMENTO_CANCELADO } from "@/lib/publico/cancelado";
import type { EmpresaDoLink } from "@/lib/publico/empresa-do-link";
import { paginaIndisponivel } from "@/lib/publico/indisponivel";
import { textoCancelado, textoLinkVencido } from "@/lib/publico/textos-do-link";
import { MSG_LINK_VENCIDO } from "@/lib/publico/validade";

/**
 * O PDF de um link público vencido ou cancelado (410). Aberto direto no navegador (o endereço do PDF guardado na conversa),
 * a pessoa via `{"erro":"Este link venceu..."}` no canto da tela: agora vê a mesma mensagem da página, com a empresa.
 * O botão da página ("Baixar PDF", com `etapa`) e quem chama por código continuam com o JSON de sempre.
 */
export async function respostaPdfIndisponivel(req: NextRequest, motivo: "vencido" | "cancelado", empresa: () => Promise<EmpresaDoLink | null>): Promise<Response> {
  const navegador = (req.headers.get("accept") ?? "").includes("text/html") && !new URL(req.url).searchParams.has("etapa");
  if (!navegador) return NextResponse.json({ erro: motivo === "vencido" ? MSG_LINK_VENCIDO : MSG_DOCUMENTO_CANCELADO }, { status: 410 });
  const e = await empresa();
  const { titulo, texto } = motivo === "vencido" ? textoLinkVencido(e?.nome) : textoCancelado(e?.nome);
  return paginaIndisponivel(titulo, texto, 410);
}

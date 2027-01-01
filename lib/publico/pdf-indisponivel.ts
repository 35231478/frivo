import { NextResponse, type NextRequest } from "next/server";
import { MSG_DOCUMENTO_CANCELADO } from "@/lib/publico/cancelado";
import type { EmpresaDoLink } from "@/lib/publico/empresa-do-link";
import { paginaIndisponivel } from "@/lib/publico/indisponivel";
import { textoCancelado, textoEmRevisao, textoLinkVencido, textoRelatorioEmRevisao } from "@/lib/publico/textos-do-link";
import { MSG_AGUARDA_RT } from "@/lib/relatorio-os/revisao-rt";
import { MSG_LINK_VENCIDO } from "@/lib/publico/validade";

/** Cada motivo: a mensagem para quem chama por código e o texto da página. Em revisão, o mesmo endereço volta a servir (409) */
const MOTIVOS = {
  vencido: { status: 410, erro: MSG_LINK_VENCIDO, texto: textoLinkVencido },
  cancelado: { status: 410, erro: MSG_DOCUMENTO_CANCELADO, texto: textoCancelado },
  "em-revisao": { status: 409, erro: MSG_AGUARDA_RT, texto: textoRelatorioEmRevisao },
  "medicao-em-revisao": { status: 409, erro: textoEmRevisao(null, "medicao").texto, texto: (empresa?: string | null) => textoEmRevisao(empresa, "medicao") },
  "aditivo-em-revisao": { status: 409, erro: textoEmRevisao(null, "aditivo").texto, texto: (empresa?: string | null) => textoEmRevisao(empresa, "aditivo") },
} as const;

/**
 * O PDF de um link público vencido ou cancelado (410). Aberto direto no navegador (o endereço do PDF guardado na conversa),
 * a pessoa via `{"erro":"Este link venceu..."}` no canto da tela: agora vê a mesma mensagem da página, com a empresa.
 * O botão da página ("Baixar PDF", com `etapa`) e quem chama por código continuam com o JSON de sempre.
 */
export async function respostaPdfIndisponivel(req: NextRequest, motivo: keyof typeof MOTIVOS, empresa: () => Promise<EmpresaDoLink | null>): Promise<Response> {
  const { status, erro, texto: textoDe } = MOTIVOS[motivo];
  const navegador = (req.headers.get("accept") ?? "").includes("text/html") && !new URL(req.url).searchParams.has("etapa");
  if (!navegador) return NextResponse.json({ erro }, { status });
  const { titulo, texto } = textoDe((await empresa())?.nome);
  return paginaIndisponivel(titulo, texto, status);
}

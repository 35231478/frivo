import { NextResponse } from "next/server";
import { avisosDoCorpo, lerCorpoCsp } from "@/lib/seguranca/csp-relatorio";

/**
 * SEG-16 (varredura de segurança 18/12): recebe do navegador os avisos da CSP em Report-Only (next.config.ts,
 * politicaDeConteudo). Não grava nada: escreve uma linha curta no log, sem token (lib/seguranca/csp-relatorio.ts),
 * para conferir na Vercel o que a política teria bloqueado antes de ela passar a valer. Responde sempre 204.
 */
export async function POST(req: Request) {
  const texto = await lerCorpoCsp(req).catch(() => null);
  if (texto) {
    let json: unknown = null;
    try {
      json = JSON.parse(texto);
    } catch {
      json = null;
    }
    for (const a of avisosDoCorpo(json)) console.warn(`[csp] ${a.pagina} ${a.diretiva} ${a.bloqueado}`);
  }
  return new NextResponse(null, { status: 204 });
}

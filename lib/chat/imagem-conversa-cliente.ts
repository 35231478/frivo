/**
 * CHAT-1.3 — a imagem da conversa, no NAVEGADOR (Configurações): recorta o quadrado do centro (o círculo do avatar
 * mostra o que fica), reduz a até 256 px e comprime. PNG quando a imagem tem transparência (logo sem fundo); JPEG nas
 * outras. Se ainda passar do limite, desce o lado e a qualidade (nunca grava a imagem grande).
 */
import { IMAGEM_CONVERSA_LADO, IMAGEM_CONVERSA_MAX } from "@/lib/chat/identidade";

export const MSG_IMAGEM_GRANDE = "Esta imagem não ficou pequena o bastante. Escolha outra, mais simples.";
export const MSG_IMAGEM_INVALIDA = "Não foi possível abrir esta imagem. Envie JPG, PNG ou WEBP.";

/** O quadrado do centro: de onde recortar (fonte) para um lado de saída */
export function recorteQuadrado(largura: number, altura: number, ladoMax = IMAGEM_CONVERSA_LADO) {
  const lado = Math.min(largura, altura);
  return { sx: Math.round((largura - lado) / 2), sy: Math.round((altura - lado) / 2), lado, saida: Math.max(1, Math.min(ladoMax, lado)) };
}

function temTransparencia(ctx: CanvasRenderingContext2D, lado: number): boolean {
  const d = ctx.getImageData(0, 0, lado, lado).data;
  for (let i = 3; i < d.length; i += 16) if (d[i] < 250) return true;
  return false;
}

export async function prepararImagemConversa(arquivo: Blob): Promise<{ ok: true; imagem: string } | { ok: false; erro: string }> {
  let bmp: ImageBitmap;
  try { bmp = await createImageBitmap(arquivo); } catch { return { ok: false, erro: MSG_IMAGEM_INVALIDA }; }
  const r = recorteQuadrado(bmp.width, bmp.height);
  for (const [fator, qualidade] of [[1, 0.85], [0.75, 0.75], [0.5, 0.7]] as const) {
    const lado = Math.max(1, Math.round(r.saida * fator));
    const c = document.createElement("canvas");
    c.width = lado; c.height = lado;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(bmp, r.sx, r.sy, r.lado, r.lado, 0, 0, lado, lado);
    let imagem = temTransparencia(ctx, lado) ? c.toDataURL("image/png") : "";
    if (!imagem || imagem.length > IMAGEM_CONVERSA_MAX) {
      // Sem transparência (ou o PNG ficou grande): JPEG sobre fundo branco
      ctx.globalCompositeOperation = "destination-over";
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, lado, lado);
      imagem = c.toDataURL("image/jpeg", qualidade);
    }
    if (imagem.length <= IMAGEM_CONVERSA_MAX) { bmp.close?.(); return { ok: true, imagem }; }
  }
  bmp.close?.();
  return { ok: false, erro: MSG_IMAGEM_GRANDE };
}

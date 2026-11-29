"use client";

/**
 * CHAT-1.3 — a imagem da conversa com o escritório no app (a enviada em Configurações, ou a logo da empresa). Baixa UMA
 * vez por versão, reduz a 128 px no aparelho e guarda no banco do aparelho: aparece sem sinal e não pesa (a logo pode
 * ter MB). Sem imagem (ou sem conseguir baixar nem ter guardada): o ícone de sempre, o prédio.
 */
import { useEffect, useState } from "react";
import { Building2 } from "lucide-react";
import { useTecnico } from "@/components/tecnico/contexto";
import { IMAGEM_CONVERSA_LADO_APP } from "@/lib/chat/identidade";
import { cn } from "@/lib/utils";

/** A chave no banco do aparelho (`dados`): { url, imagem } da última baixada */
export const CHAVE_IMAGEM_CONVERSA = "conversa-imagem" as const;
type Guardada = { url: string; imagem: string };

/** Reduz a imagem baixada a um quadrado de até 128 px (o centro), em PNG */
async function reduzir(blob: Blob): Promise<string> {
  const bmp = await createImageBitmap(blob);
  const lado = Math.min(bmp.width, bmp.height);
  const alvo = Math.min(IMAGEM_CONVERSA_LADO_APP, lado);
  const c = document.createElement("canvas");
  c.width = alvo; c.height = alvo;
  c.getContext("2d")!.drawImage(bmp, (bmp.width - lado) / 2, (bmp.height - lado) / 2, lado, lado, 0, 0, alvo, alvo);
  bmp.close?.();
  return c.toDataURL("image/png");
}

/** `chave`: onde fica guardada no aparelho (a da conversa principal; CHAT-2, uma por setor) */
export function useImagemConversa(url: string | null | undefined, chave: string = CHAVE_IMAGEM_CONVERSA): string | null {
  const { motor } = useTecnico();
  const [imagem, setImagem] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    if (!url) { setImagem(null); return; }
    (async () => {
      const guardada = motor ? await motor.banco.ler<Guardada>(chave).catch(() => null) : null;
      if (guardada?.url === url) { if (vivo) setImagem(guardada.imagem); return; }
      // Versão nova (ou nunca baixada): mostra a guardada enquanto baixa; sem sinal, fica com ela
      if (guardada && vivo) setImagem(guardada.imagem);
      try {
        const r = await fetch(url);
        if (!r.ok) throw new Error(String(r.status));
        const nova = await reduzir(await r.blob());
        if (!vivo) return;
        setImagem(nova);
        await motor?.banco.gravar(chave, { url, imagem: nova } satisfies Guardada).catch(() => {});
      } catch { /* sem sinal ou sem imagem: a guardada, ou o ícone */ }
    })();
    return () => { vivo = false; };
  }, [url, motor, chave]);
  return imagem;
}

/** O avatar da conversa: a imagem (redonda) ou o prédio */
export function AvatarConversa({ url, className, chave }: { url: string | null | undefined; className?: string; chave?: string }) {
  const imagem = useImagemConversa(url, chave);
  return (
    <span className={cn("shrink-0 w-10 h-10 rounded-full overflow-hidden bg-primary-50 text-primary-700 inline-flex items-center justify-center", className)} aria-hidden data-avatar-conversa={imagem ? "imagem" : "icone"}>
      {imagem
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={imagem} alt="" className="w-full h-full object-cover" />
        : <Building2 className="w-5 h-5" />}
    </span>
  );
}

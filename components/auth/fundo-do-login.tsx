"use client";

import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { enderecoDoFundo, ESCURECIDO, fundoDoDia, LARGURA_CELULAR, LISTA, lerCreditos, semFundo } from "@/lib/login/fundo-do-dia";

/**
 * O fundo do login: a imagem do dia (public/login/, a lista em CREDITOS.md) atrás do cartão branco de sempre.
 *  - o formulário aparece PRIMEIRO, no fundo limpo de hoje; só depois a lista e a imagem são buscadas, e a imagem entra
 *    com fade quando estiver inteira (nunca pela metade);
 *  - com a foto, o logo, o subtítulo e o rodapé ganham uma faixa branca (contraste AA sobre qualquer foto) — o cartão já é
 *    branco; um escurecido leve na foto é só estética;
 *  - sem foto (falhou, menos dados, menos movimento, app do técnico instalado no celular): o fundo limpo de sempre.
 */
export function FundoDoLogin({ children }: { children: ReactNode }) {
  const [foto, setFoto] = useState<string | null>(null);
  const [visivel, setVisivel] = useState(false);

  useEffect(() => {
    const conexao = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    const consulta = (q: string) => typeof window.matchMedia === "function" && window.matchMedia(q).matches;
    const celular = consulta(`(max-width: ${LARGURA_CELULAR}px)`);
    if (semFundo({
      economiaDeDados: !!conexao?.saveData,
      menosDados: consulta("(prefers-reduced-data: reduce)"),
      menosMovimento: consulta("(prefers-reduced-motion: reduce)"),
      appInstaladoNoCelular: celular && consulta("(display-mode: standalone)"),
    })) return;
    let vivo = true;
    fetch(LISTA, { cache: "force-cache" })
      .then((r) => (r.ok ? r.text() : ""))
      .then((md) => {
        const f = fundoDoDia(lerCreditos(md));
        if (!vivo || !f) return;
        const url = enderecoDoFundo(f, celular);
        // Só mostra a foto inteira: carrega antes (falhou = fica o fundo limpo)
        const img = new Image();
        img.onload = () => { if (vivo) { setFoto(url); requestAnimationFrame(() => vivo && setVisivel(true)); } };
        img.onerror = () => {};
        img.src = url;
      })
      .catch(() => {});
    return () => { vivo = false; };
  }, []);

  return (
    <div className="group relative min-h-screen flex items-center justify-center p-4 bg-surface-page" data-com-foto={foto ? "" : undefined} data-fundo-login>
      {foto && (
        <div aria-hidden className={cn("absolute inset-0 bg-cover bg-center transition-opacity duration-700", visivel ? "opacity-100" : "opacity-0")}
          style={{ backgroundImage: `linear-gradient(rgba(10,20,30,${ESCURECIDO}), rgba(10,20,30,${ESCURECIDO})), url("${foto}")` }} data-foto-fundo={foto} />
      )}
      <div className="relative w-full max-w-md">{children}</div>
    </div>
  );
}

/** A faixa branca atrás do que fica fora do cartão (só com a foto; sem ela, nada muda) */
export const FAIXA = "group-data-[com-foto]:bg-white/95 group-data-[com-foto]:rounded-card group-data-[com-foto]:px-4 group-data-[com-foto]:py-2 group-data-[com-foto]:shadow-card";

"use client";

import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { enderecoDoFundo, fundoPedido, LARGURA_CELULAR, LISTA, lerCreditos, semFundo } from "@/lib/login/fundo-do-dia";

/**
 * O fundo do login: a imagem do dia (public/login/, a lista em CREDITOS.md) atrás do cartão branco de sempre.
 *  - o formulário aparece PRIMEIRO, no fundo limpo de hoje; só depois a lista e a imagem são buscadas, e a imagem entra
 *    com fade quando estiver inteira (nunca pela metade);
 *  - com a foto, o logo, o subtítulo e o rodapé ganham uma faixa branca (contraste AA sobre qualquer foto) — o cartão já é
 *    branco; um escurecido leve na foto é só estética;
 *  - sem foto (falhou, menos dados, menos movimento): o fundo limpo de sempre; no celular (o app do técnico instalado
 *    também), a versão leve.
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
    })) return;
    let vivo = true;
    // O cache normal do navegador (revalida): trocar a lista vale para todos no mesmo dia
    fetch(LISTA)
      .then((r) => (r.ok ? r.text() : ""))
      .then((md) => {
        // ?fundo=<nome>: conferir uma imagem da lista (aprovar a foto); sem isso, a do dia
        const f = fundoPedido(lerCreditos(md), new URLSearchParams(window.location.search).get("fundo"));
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
          style={{ backgroundImage: `url("${foto}")` }} data-foto-fundo={foto}>
          {/* O escurecido leve (ESCURECIDO = 25%), na cor de texto do sistema */}
          <div className="absolute inset-0 bg-ink/25" data-escurecido />
        </div>
      )}
      <div className="relative w-full max-w-md">{children}</div>
    </div>
  );
}


import { useEffect, useRef, type RefObject } from "react";
import { ancoraSaiuDoLugar, rolagemMoveAncora } from "@/lib/ui/flutuante";

/**
 * Fecha o flutuante quando o botão dele SAI DO LUGAR (a página rolou, a janela mudou), e não a cada evento. O navegador
 * entrega no quadro seguinte a rolagem que acabou antes do toque, e a barra de endereço do celular avisa mudança de janela
 * ao aparecer e sumir: nos dois casos o botão está parado, e o menu recém-aberto se fechava sozinho.
 * `reposicionar`: a janela mudou só de altura com o botão parado (o menu que abre para cima se prende ao rodapé).
 */
export function useFecharAoMover(aberto: boolean, ancora: RefObject<Element | null> | (() => Element | null), fechar: () => void, reposicionar?: () => void) {
  const atual = useRef({ ancora, fechar, reposicionar });
  atual.current = { ancora, fechar, reposicionar };
  useEffect(() => {
    if (!aberto) return;
    const elemento = () => { const a = atual.current.ancora; return typeof a === "function" ? a() : a.current; };
    const ao = elemento()?.getBoundingClientRect(), largura = window.innerWidth;
    const saiu = () => { const e = elemento(); return !ao || !e?.isConnected || ancoraSaiuDoLugar(ao, e.getBoundingClientRect()); };
    const rolar = (e: Event) => { if (rolagemMoveAncora(e, elemento()) && saiu()) atual.current.fechar(); };
    const mudar = () => { if (window.innerWidth !== largura || saiu()) atual.current.fechar(); else atual.current.reposicionar?.(); };
    window.addEventListener("scroll", rolar, true);
    window.addEventListener("resize", mudar);
    return () => { window.removeEventListener("scroll", rolar, true); window.removeEventListener("resize", mudar); };
  }, [aberto]);
}

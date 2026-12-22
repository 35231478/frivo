"use client";

/**
 * Varredura do app (g3-01, g3-02, g3-03) — a folha ou a tela com o que foi digitado e ainda não salvo: o X, a seta
 * voltar, o toque fora e o Esc perguntam antes de fechar, com a MESMA pergunta do voltar do aparelho ("Sair sem
 * salvar?" / "Continuar editando" / "Sair sem salvar", lib/ui/sair-sem-salvar). Sem rascunho, fecham direto.
 *
 * O voltar do aparelho já pergunta sozinho (components/ui/voltar-camada) e depois chama o MESMO onFechar da camada.
 * Para não perguntar duas vezes, a pergunta daqui vale só para o fechar que nasce de um toque ou de uma tecla DENTRO
 * da camada (o X, a seta, o fundo, o Esc): o `ToqueNaCamada` em volta dela marca esse toque na captura. O salvar
 * chama o onFechar original (sem pergunta).
 */
import { useCallback, useRef } from "react";
import { confirmar } from "@/components/ui/avisos";
import { quandoHistoricoLivre } from "@/components/ui/camadas";
import { TEXTO_SAIR_SEM_SALVAR } from "@/lib/ui/sair-sem-salvar";

export function useFecharComRascunho(rascunho: boolean, onFechar: () => void) {
  const rascunhoRef = useRef(rascunho);
  rascunhoRef.current = rascunho;
  const fecharRef = useRef(onFechar);
  fecharRef.current = onFechar;
  const doToque = useRef(false);

  /** Marca o toque (ou a tecla) dentro da camada: só vale para o fechar chamado por ele, no mesmo evento */
  const marcarToque = useCallback(() => {
    doToque.current = true;
    setTimeout(() => { doToque.current = false; }, 0);
  }, []);

  /**
   * Com rascunho, pergunta; true = pode descartar (sem rascunho ou "Sair sem salvar"). A pergunta é uma camada com a
   * entrada dela no histórico: com "Sair sem salvar", espera o history.back() dela chegar antes de seguir — senão a
   * camada de trás, fechando logo depois, não tira a entrada dela (o voltar seguinte não faria nada).
   */
  const podeDescartar = useCallback(async () => {
    if (!rascunhoRef.current) return true;
    const ok = await confirmar({ ...TEXTO_SAIR_SEM_SALVAR, perigo: true });
    if (ok) await new Promise<void>((seguir) => quandoHistoricoLivre(seguir));
    return ok;
  }, []);

  /** O onFechar da camada (Modal, TelaInterna) */
  const fechar = useCallback(() => {
    const toque = doToque.current;
    doToque.current = false;
    if (!toque) { fecharRef.current(); return; }
    void podeDescartar().then((ok) => { if (ok) fecharRef.current(); });
  }, [podeDescartar]);

  return { fechar, marcarToque, podeDescartar };
}

/** Em volta da camada (o Modal e a TelaInterna ficam no lugar, sem portal): marca o toque e a tecla na captura */
export function ToqueNaCamada({ onToque, children }: { onToque: () => void; children?: React.ReactNode }) {
  // data-pergunta-propria: a camada de dentro não pergunta de novo (a pergunta é esta, com o rascunho do app)
  return <div className="contents" onClickCapture={onToque} onKeyDownCapture={onToque} data-pergunta-propria>{children}</div>;
}

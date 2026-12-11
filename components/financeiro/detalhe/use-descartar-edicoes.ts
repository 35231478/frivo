"use client";

import { useCallback, useEffect, useRef, type RefObject } from "react";
import { confirmar } from "@/components/ui/avisos";
import { EVENTO_FORMULARIO_SALVO, TEXTO_DESCARTAR_EDICOES } from "@/lib/ui/sair-sem-salvar";

/**
 * O Editar empilhado no detalhe (`?painel=editar`), como no Conta Azul: com alteração não salva, o Esc, o X e o Voltar
 * perguntam "Descartar edições?" antes de fechar; sem alteração, fecham direto. Conta como alteração o que a pessoa
 * digita ou muda dentro de `ref` (o que estiver em [data-sem-aviso] não conta), como o aviso de sair da página.
 *
 * Devolve o `sair` que substitui o `onFechar` do painel e o `onVoltar` do formulário. Esc com a pergunta aberta não
 * abre outra (a pergunta é a camada do topo e responde ao Esc com "Voltar à edição").
 */
export function useDescartarEdicoes(ref: RefObject<HTMLElement | null>, onFechar: () => void, alterado = false): () => void {
  const sujo = useRef(false);
  const perguntando = useRef(false);
  const fecharRef = useRef(onFechar);
  fecharRef.current = onFechar;
  // `alterado`: o que o formulário sabe pelo próprio estado (escolhas por clique, que não disparam input/change)
  const alteradoRef = useRef(alterado);
  alteradoRef.current = alterado;

  useEffect(() => {
    // No documento (o formulário monta depois do painel: carrega a conta), conferindo se foi dentro de `ref`
    const mudou = (ev: Event) => {
      const alvo = ev.target as HTMLElement | null;
      const el = ref.current;
      if (!alvo || !el || !el.contains(alvo) || alvo.closest?.("[data-sem-aviso]")) return;
      sujo.current = true;
    };
    const salvo = () => { sujo.current = false; };
    document.addEventListener("input", mudou, true);
    document.addEventListener("change", mudou, true);
    window.addEventListener(EVENTO_FORMULARIO_SALVO, salvo);
    return () => {
      document.removeEventListener("input", mudou, true);
      document.removeEventListener("change", mudou, true);
      window.removeEventListener(EVENTO_FORMULARIO_SALVO, salvo);
    };
  }, [ref]);

  return useCallback(() => {
    if (!sujo.current && !alteradoRef.current) { fecharRef.current(); return; }
    if (perguntando.current) return;
    perguntando.current = true;
    void confirmar({ ...TEXTO_DESCARTAR_EDICOES, perigo: true }).then((ok) => {
      perguntando.current = false;
      if (ok) { sujo.current = false; alteradoRef.current = false; fecharRef.current(); }
    });
  }, []);
}

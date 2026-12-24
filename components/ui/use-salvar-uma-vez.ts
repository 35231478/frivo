"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { marcarFormularioSalvo } from "@/lib/ui/sair-sem-salvar";

/**
 * SALVAR UMA VEZ: o salvar de todo formulário que cria (ou edita) e depois muda de página.
 *
 * A tela só troca quando a página seguinte chega. Com rede lenta são segundos com o cadastro já gravado e o formulário
 * ainda à vista: se o Salvar volta a valer nesse meio-tempo, o segundo clique cria outro igual. Aqui a trava só abre
 * quando a gravação falha; depois de `vaiSair()` ela fica fechada até a tela sair.
 *
 *   const { salvando, comecar, terminar, vaiSair } = useSalvarUmaVez();
 *   if (!comecar()) return;                       // o 2º clique para aqui, mesmo antes de a tela redesenhar
 *   try { ...grava...; vaiSair(); router.push(destino); } catch { ... } finally { terminar(); }
 *   <Button loading={salvando}>Salvar</Button>
 */
export function useSalvarUmaVez() {
  const trava = useRef<"livre" | "salvando" | "saindo">("livre");
  const [salvando, setSalvando] = useState(false);

  /** Fecha a trava. false = já está salvando ou saindo: não grave de novo */
  const comecar = useCallback(() => {
    if (trava.current !== "livre") return false;
    trava.current = "salvando";
    setSalvando(true);
    return true;
  }, []);

  /** Gravou e a tela vai trocar: o salvar fica travado, e sair não pergunta mais "Descartar edições?" */
  const vaiSair = useCallback(() => {
    trava.current = "saindo";
    setSalvando(true);
    marcarFormularioSalvo();
  }, []);

  /** Abre a trava (no `finally`). Com a tela já saindo não abre, e devolve false */
  const terminar = useCallback(() => {
    if (trava.current === "saindo") return false;
    trava.current = "livre";
    setSalvando(false);
    return true;
  }, []);

  // O Voltar do navegador pode trazer a página como ela estava ao sair (guardada na memória): o salvar volta a valer
  useEffect(() => {
    const voltou = (e: PageTransitionEvent) => { if (e.persisted) { trava.current = "livre"; setSalvando(false); } };
    window.addEventListener("pageshow", voltou);
    return () => window.removeEventListener("pageshow", voltou);
  }, []);

  return { salvando, comecar, terminar, vaiSair };
}

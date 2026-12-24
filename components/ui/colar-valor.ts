"use client";

/**
 * VALOR COLADO de planilha, extrato ou e-mail, em todo campo de valor e de quantidade (os `inputMode="decimal"`): entra
 * o número da primeira célula, no jeito brasileiro. Antes, "1,234.56" virava 1,23 e duas células coladas juntas viravam
 * um número só. O que não é número, ou já serve como está, segue pelo colar do navegador. Só no computador.
 */
import { useEffect } from "react";
import { valorColado } from "@/lib/ui/valor-colado";

export function useColarValor() {
  useEffect(() => {
    const colar = (e: ClipboardEvent) => {
      const campo = e.target;
      if (e.defaultPrevented || !(campo instanceof HTMLInputElement) || campo.inputMode !== "decimal" || campo.readOnly || campo.disabled) return;
      if (!window.matchMedia?.("(hover: hover) and (pointer: fine)").matches) return;
      const texto = e.clipboardData?.getData("text") ?? "", valor = valorColado(texto);
      if (valor == null || valor === texto) return;
      e.preventDefault();
      // O navegador escreve no lugar do que está marcado e avisa a tela; onde ele não souber, escreve aqui
      if (document.execCommand?.("insertText", false, valor)) return;
      const de = campo.selectionStart ?? campo.value.length, ate = campo.selectionEnd ?? de;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(campo, campo.value.slice(0, de) + valor + campo.value.slice(ate));
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    };
    document.addEventListener("paste", colar);
    return () => document.removeEventListener("paste", colar);
  }, []);
}

/** No painel, uma vez só (app/(dashboard)/layout.tsx) */
export function ColarValor() {
  useColarValor();
  return null;
}

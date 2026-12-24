"use client";

import { useEffect, useRef, useState } from "react";

/** De quanto em quanto tempo a OS aberta pergunta se algo mudou (a pergunta devolve só a versão: lib/os/versao-server) */
export const INTERVALO_OS_MS = 20_000;
/** Com mudança esperando, a tela confere mais vezes se a pessoa já terminou */
export const INTERVALO_ESPERA_MS = 1_500;

const CAMPO = "textarea, select, [contenteditable=true], input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=file])";
const valorDe = (el: Element) => (el as HTMLInputElement).value ?? el.textContent ?? "";
const visivel = (el: Element) => el.getClientRects().length > 0;

/** Uma janela, gaveta, menu ou formulário da OS está aberto? (o próprio painel da OS também é uma janela e não conta) */
export function formularioAberto(doc: Document = document): boolean {
  if (doc.querySelector("[data-editar-atividade-pagina], [data-form-nova-atividade]")) return true;
  return [...doc.querySelectorAll("[role=dialog], [role=alertdialog], [role=menu], [role=listbox]")]
    .some((el) => !el.hasAttribute("data-painel-os-conteudo") && visivel(el));
}

/**
 * A OS ABERTA SE ATUALIZA SOZINHA: o que o técnico faz no celular, ou outra pessoa no escritório, aparece em até 20 segundos.
 * Nunca embaixo da mão: com um campo em uso, um texto ainda não gravado ou uma janela aberta, a mudança espera (devolve a hora
 * em que chegou, para a faixa) e entra assim que a pessoa termina.
 */
export function useOsViva({ osId, versao, atualizar, ligada = true }: { osId: string; versao: string; atualizar: () => void; ligada?: boolean }): Date | null {
  const atual = useRef(versao);
  const chamar = useRef(atualizar);
  chamar.current = atualizar;
  /** Os campos que a pessoa mudou, com o valor de antes: enquanto o texto está lá, a tela não troca */
  const mexidos = useRef(new Map<Element, string>());
  const [esperando, setEsperando] = useState<Date | null>(null);
  const esperaRef = useRef(false);

  // A página chegou nova (daqui ou de um "Salvar"): nada mais a esperar, e o que foi gravado deixa de contar como texto pendente
  useEffect(() => { atual.current = versao; mexidos.current.clear(); esperaRef.current = false; setEsperando(null); }, [versao]);

  useEffect(() => {
    if (!ligada) return;
    let vivo = true, perguntando = false;
    const aoFocar = (e: Event) => {
      const el = e.target as Element | null;
      if (el?.matches?.(CAMPO) && !mexidos.current.has(el)) mexidos.current.set(el, valorDe(el));
    };
    const digitando = () => {
      const foco = document.activeElement;
      if (foco?.matches(CAMPO)) return true;
      for (const [el, antes] of mexidos.current) {
        if (!el.isConnected || valorDe(el) === antes) mexidos.current.delete(el);
        else return true;
      }
      return false;
    };
    const ocupada = () => digitando() || formularioAberto();
    const aplicar = () => { esperaRef.current = false; setEsperando(null); chamar.current(); };
    const conferir = async () => {
      if (perguntando || esperaRef.current || document.visibilityState !== "visible") return;
      perguntando = true;
      try {
        const r = await fetch(`/api/ordens/${osId}/versao`, { cache: "no-store" });
        const d = r.ok ? await r.json() : null;
        if (!vivo || typeof d?.versao !== "string" || d.versao === atual.current) return;
        atual.current = d.versao;
        if (ocupada()) { esperaRef.current = true; setEsperando(new Date()); } else aplicar();
      } catch { /* sem rede: a próxima volta tenta de novo */ } finally { perguntando = false; }
    };
    const terminou = () => { if (esperaRef.current && document.visibilityState === "visible" && !ocupada()) aplicar(); };
    const id = setInterval(conferir, INTERVALO_OS_MS), idEspera = setInterval(terminou, INTERVALO_ESPERA_MS);
    document.addEventListener("focusin", aoFocar);
    document.addEventListener("visibilitychange", conferir);
    return () => { vivo = false; clearInterval(id); clearInterval(idEspera); document.removeEventListener("focusin", aoFocar); document.removeEventListener("visibilitychange", conferir); };
  }, [osId, ligada]);
  return esperando;
}

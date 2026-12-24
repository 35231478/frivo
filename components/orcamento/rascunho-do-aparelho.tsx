"use client";

import { useCallback, useEffect, useRef } from "react";
import { History } from "lucide-react";
import { confirmar } from "@/components/ui/avisos";
import { marcarFormularioSalvo, TEXTO_DESCARTAR_EDICOES } from "@/lib/ui/sair-sem-salvar";
import { apagarRascunho, guardarRascunho } from "@/lib/orcamentos/rascunho-aparelho";
import { formatarDataHora } from "@/lib/utils";

/** Espera a pessoa parar de digitar; ao trocar de aplicativo, guarda na hora */
const ESPERA_MS = 400;

/**
 * Guarda no aparelho o que está no formulário e ainda não foi salvo (lib/orcamentos/rascunho-aparelho). Só depois que a
 * pessoa mexeu: o que a tela preenche sozinha ao abrir não é rascunho. Devolve o `esquecer`, para depois de salvar.
 */
export function useGuardarRascunho<T>({ chave, versao, dados, recuperado }: { chave: string | null; versao: string | null; dados: T; recuperado: boolean }) {
  const texto = JSON.stringify(dados);
  const atual = useRef({ texto, dados });
  atual.current = { texto, dados };
  const inicio = useRef<string | null>(recuperado ? "" : null);
  const acabou = useRef(false);

  const gravar = useCallback(() => {
    if (acabou.current || inicio.current === null) return;
    if (atual.current.texto === inicio.current) apagarRascunho(chave);
    else guardarRascunho(chave, versao, atual.current.dados);
  }, [chave, versao]);
  const esquecer = useCallback(() => { acabou.current = true; apagarRascunho(chave); }, [chave]);

  useEffect(() => {
    if (!chave) return;
    const t = setTimeout(gravar, ESPERA_MS);
    return () => clearTimeout(t);
  }, [chave, texto, gravar]);

  useEffect(() => {
    if (!chave) return;
    acabou.current = false;
    const comecou = () => { inicio.current ??= atual.current.texto; };
    const saiuDaVista = () => { if (document.visibilityState === "hidden") gravar(); };
    document.addEventListener("pointerdown", comecou, true);
    document.addEventListener("focusin", comecou, true);
    document.addEventListener("input", comecou, true);
    document.addEventListener("visibilitychange", saiuDaVista);
    window.addEventListener("pagehide", gravar);
    return () => {
      document.removeEventListener("pointerdown", comecou, true);
      document.removeEventListener("focusin", comecou, true);
      document.removeEventListener("input", comecou, true);
      document.removeEventListener("visibilitychange", saiuDaVista);
      window.removeEventListener("pagehide", gravar);
      // Saiu da tela por vontade própria (o aviso de sair sem salvar já perguntou): o rascunho não volta
      if (inicio.current !== null) esquecer();
    };
  }, [chave, gravar, esquecer]);

  return esquecer;
}

/** A faixa que diz de onde veio o que está preenchido, com a saída para começar em branco */
export function RascunhoRecuperado({ em, onDescartar }: { em: number; onDescartar: () => void }) {
  const faixa = useRef<HTMLDivElement>(null);
  // O que voltou ainda não foi salvo: sair pergunta, como se tivesse acabado de digitar (components/ui/proteger-saida)
  useEffect(() => { faixa.current?.dispatchEvent(new Event("input", { bubbles: true })); }, []);
  return (
    <div ref={faixa} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg border border-surface-border bg-white px-4 py-2 text-sm text-ink" role="status" data-rascunho-recuperado>
      <span className="flex items-center gap-2"><History className="h-4 w-4 shrink-0 text-acento" aria-hidden />Edição não salva recuperada, de {formatarDataHora(new Date(em))}.</span>
      <button type="button" className="min-h-[44px] font-semibold text-primary-600 hover:underline sm:min-h-0"
        onClick={async () => {
          if (!(await confirmar({ ...TEXTO_DESCARTAR_EDICOES, perigo: true }))) return;
          // O formulário volta em branco: não há mais o que perder, e sair (×, Esc, voltar) não pergunta outra vez
          marcarFormularioSalvo();
          onDescartar();
        }}>
        Descartar edições
      </button>
    </div>
  );
}

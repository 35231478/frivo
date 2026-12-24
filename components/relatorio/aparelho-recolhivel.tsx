"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

/**
 * O equipamento sem problema, no relatório da OS com mais de um: na tela fica o cabeçalho e o botão com a contagem
 * ("Ver 14 itens e 16 fotos"); o conteúdo abre no botão ou quando o endereço aponta para ele (o índice, o link com
 * #equipamento-<id>). Na impressão e no PDF sai sempre inteiro, e o botão some.
 *
 * `inicio` fica no mesmo bloco do cabeçalho: na impressão, o cabeçalho nunca fica sozinho no fim da folha.
 */
export function AparelhoRecolhivel({ ancora, cabecalho, inicio, children, abrir, fechar, nome, estiloInicio }: {
  /** O id do bloco (`equipamento-<id>`): o endereço com esta âncora abre o conteúdo */
  ancora: string;
  cabecalho: React.ReactNode; inicio: React.ReactNode; children: React.ReactNode;
  /** "Ver 14 itens e 16 fotos" e "Recolher" */
  abrir: string; fechar: string;
  /** O equipamento, para o leitor de tela ("Ver 14 itens e 16 fotos: Sala 101") */
  nome: string;
  estiloInicio?: React.CSSProperties;
}) {
  const [aberto, setAberto] = useState(false);
  const botao = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const alvo = `#${ancora}`;
    const conferir = () => { if (window.location.hash === alvo) setAberto(true); };
    // O toque repetido no mesmo item do índice não muda o endereço: o clique também abre
    const clique = (e: MouseEvent) => { if ((e.target as Element | null)?.closest?.("a")?.getAttribute("href") === alvo) setAberto(true); };
    conferir();
    window.addEventListener("hashchange", conferir);
    document.addEventListener("click", clique);
    return () => { window.removeEventListener("hashchange", conferir); document.removeEventListener("click", clique); };
  }, [ancora]);

  // Recolhido lá embaixo, depois das fotos: o cabeçalho volta para a tela
  const alternar = () => {
    if (aberto) requestAnimationFrame(() => { const b = botao.current; if (b && b.getBoundingClientRect().top < 0) document.getElementById(ancora)?.scrollIntoView({ block: "start" }); });
    setAberto((a) => !a);
  };
  const corpo = aberto ? "space-y-2" : "hidden print:block space-y-2";
  return (
    <div data-aparelho-recolhivel={aberto ? "aberto" : "fechado"}>
      <div style={estiloInicio} data-inicio-equipamento>
        {cabecalho}
        <div className={corpo} data-aparelho-conteudo>{inicio}</div>
      </div>
      <div className={`${corpo} mt-2`} data-aparelho-conteudo>{children}</div>
      <button ref={botao} type="button" onClick={alternar} aria-expanded={aberto} aria-label={`${aberto ? fechar : abrir}: ${nome}`} data-aparelho-botao
        className="print:hidden inline-flex min-h-[44px] items-center gap-1 pr-4 text-sm font-semibold text-primary-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-acento rounded">
        {aberto ? fechar : abrir}
        {aberto ? <ChevronUp className="w-4 h-4" aria-hidden /> : <ChevronDown className="w-4 h-4" aria-hidden />}
      </button>
    </div>
  );
}

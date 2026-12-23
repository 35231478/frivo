"use client";
import { useState } from "react";

/** Quantas linhas a lista mostra de cada vez */
export const PASSO_LISTA = 100;

/**
 * A lista longa que chega inteira do servidor: mostra PASSO_LISTA linhas e o rodapé diz quantas são no total, com
 * "Mostrar mais". Os totais, filtros e contagens da tela seguem sobre a lista inteira. `chave` muda (filtro, aba): volta ao começo.
 */
export function useAosPoucos<T>(lista: readonly T[], chave = "", passo = PASSO_LISTA) {
  const [estado, setEstado] = useState({ chave, ate: passo });
  const ate = estado.chave === chave ? estado.ate : passo;
  const visiveis = lista.length > ate ? lista.slice(0, ate) : [...lista];
  return { visiveis, rodape: <MostrarMais mostrando={visiveis.length} total={lista.length} onMais={() => setEstado({ chave, ate: ate + passo })} /> };
}

/** "Mostrando 100 de 340" e "Mostrar mais". Sem nada escondido, não aparece. Sem `onMais`, só o aviso (com a `saida`: como ver as demais) */
export function MostrarMais({ mostrando, total, onMais, saida }: { mostrando: number; total: number; onMais?: () => void; saida?: string }) {
  if (total <= mostrando) return null;
  const n = (v: number) => v.toLocaleString("pt-BR");
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-3 text-sm text-ink-muted" data-mostrar-mais>
      <span role="status">Mostrando {n(mostrando)} de {n(total)}.{saida ? ` ${saida}` : ""}</span>
      {onMais && <button type="button" onClick={onMais} className="min-h-11 font-medium text-primary-600 hover:underline">Mostrar mais</button>}
    </div>
  );
}

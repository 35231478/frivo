import { ICONES_EQUIPAMENTO, TRACO_ICONE, iconeValido, type IconeEquipamento as Icone } from "@/lib/equipamento/icones";

/**
 * O ícone do tipo de equipamento na tela (escritório, app do técnico, relatório pelo link). Um componente só, sem
 * estado: serve no servidor e no cliente. A cor vem do `className` (ex.: `text-acento`, a cor da marca), o tamanho
 * também (ex.: `w-6 h-6`). Sem `titulo` é decorativo (`aria-hidden`); com `titulo`, é uma imagem com nome.
 *
 * Qual ícone: `iconeDoTipo(tipo, equipamento.tipo)` de lib/equipamento/icones.ts. Valor fora do conjunto: genérico.
 */
export function IconeEquipamento({ icone, className, titulo }: { icone: Icone | string | null | undefined; className?: string; titulo?: string }) {
  const chave = iconeValido(icone) ?? "generico";
  const rotulo = titulo?.trim();
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={TRACO_ICONE}
      strokeLinecap="round" strokeLinejoin="round" className={className ?? "w-6 h-6"} data-icone-equipamento={chave}
      {...(rotulo ? { role: "img" } : { "aria-hidden": true, focusable: "false" })}
    >
      {rotulo && <title>{rotulo}</title>}
      {ICONES_EQUIPAMENTO[chave].caminhos.map((d) => <path key={d} d={d} />)}
    </svg>
  );
}

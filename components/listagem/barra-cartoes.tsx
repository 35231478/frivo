"use client";

import type { ReactNode } from "react";
import { ArrowDown, ArrowDownUp, ArrowUp } from "lucide-react";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { cn } from "@/lib/utils";

const Vazio = ({ className }: { className?: string }) => <span className={className} aria-hidden />;

/** Onde a barra entra quando os cartões ficam fora da `TabelaPro`: a tabela a desenha neste lugar, com as colunas dela */
export function LugarBarraCartoes({ tela, className }: { tela: string; className?: string }) {
  return <div data-lugar-barra-cartoes={tela} className={cn("min-h-[52px]", className)} />;
}

interface ColunaBarra { id: string; titulo: string; ordenar?: string; oculta?: boolean; cabecalho?: ReactNode }

/** A coluna das caixas, em qualquer lista */
const SELECAO = new Set(["sel", "escolher"]);

/**
 * O que o cabeçalho da tabela faz, para a lista em cartões do celular (docs/padrao-celular.md): Selecionar a página à
 * esquerda e Ordenar à direita, com as mesmas colunas e a mesma regra (tocar na escolhida inverte a ordem).
 * A `TabelaPro` já a desenha acima dos cartões; sem caixas e sem coluna que ordena, não aparece nada.
 */
export function BarraCartoes({ colunas, ordenacao, className }: {
  colunas: ColunaBarra[];
  ordenacao?: { ativa: string | null; dir: "asc" | "desc"; onOrdenar: (k: string) => void };
  className?: string;
}) {
  const caixa = colunas.find((c) => SELECAO.has(c.id))?.cabecalho;
  const ordens = ordenacao ? colunas.filter((c) => c.ordenar && (!c.oculta || c.ordenar === ordenacao.ativa)) : [];
  if (!caixa && !ordens.length) return null;
  const Seta = ordenacao?.dir === "desc" ? ArrowDown : ArrowUp;
  return (
    <div className={cn("flex items-center justify-between gap-3 min-h-[52px] px-4 border-b border-surface-border print:hidden", className)} data-barra-cartoes>
      {/* Sem nada marcável na página a caixa não aparece, e o texto sai junto. Tocar no texto marca; a setinha e as opções
          dela (que chegam aqui pelo portal) são botões e só fazem o que dizem */}
      {caixa ? (
        <div className="flex items-center gap-3 min-h-11 text-sm text-ink cursor-pointer [&:not(:has(input))]:invisible" data-selecionar-pagina
          onClick={(e) => { if (!(e.target as HTMLElement).closest("label, input, button")) e.currentTarget.querySelector("input")?.click(); }}>
          {caixa}<span>Selecionar a página</span>
        </div>
      ) : <span />}
      {ordens.length > 0 && (
        <MenuAcoes rotulo="Ordenar" largura="min-w-60" dadosGatilho={{ "data-ordenar-cartoes": "" }}
          classeGatilho="inline-flex items-center gap-1.5 min-h-11 px-3 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink whitespace-nowrap"
          gatilho={<><ArrowDownUp className="w-4 h-4" aria-hidden />Ordenar</>}>
          {(fechar) => ordens.map((c) => {
            const ativa = c.ordenar === ordenacao!.ativa;
            return (
              <ItemMenu key={c.id} id={`ordem-${c.ordenar}`} icone={ativa ? Seta : Vazio} className={ativa ? "font-semibold text-primary-700" : undefined}
                onClick={() => { fechar(); ordenacao!.onOrdenar(c.ordenar!); }}>
                {c.titulo}{ativa && <span className="sr-only">{ordenacao!.dir === "desc" ? ", ordem decrescente" : ", ordem crescente"}</span>}
              </ItemMenu>
            );
          })}
        </MenuAcoes>
      )}
    </div>
  );
}

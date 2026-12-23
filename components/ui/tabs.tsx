"use client";

import { useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { IndicadorErroAba } from "@/components/ui/formulario-erros";
import { useFaixaDeAbas } from "@/components/ui/aba-ativa-visivel";

/** A aparência de uma aba (a mesma nas abas de estado e nas abas de link) */
const classeAba = (ativa: boolean) => cn(
  "px-3.5 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap rounded-t-md",
  "focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-acento",
  ativa
    ? "border-acento text-acento font-semibold"
    : "border-transparent text-ink-muted hover:text-ink hover:border-surface-border",
);

/**
 * As mesmas abas, para a tela cuja aba fica na URL e é montada no servidor (ex.: Fluxo de caixa, `?aba=`):
 * cada aba é um link (o "voltar" do navegador e o link compartilhado funcionam).
 */
export function AbasLink({ tabs, active, rotulo, compacta }: { tabs: { id: string; label: string; href: string }[]; active: string; rotulo?: string; /** Muitas abas: menos espaço entre elas */ compacta?: boolean }) {
  const faixa = useFaixaDeAbas<HTMLDivElement>(active);
  return (
    <div ref={faixa} className="border-b border-surface-border overflow-x-auto" data-faixa-abas>
      <nav className={cn("flex -mb-px", !compacta && "gap-1 px-1")} aria-label={rotulo}>
        {tabs.map((tab) => (
          <Link key={tab.id} href={tab.href} data-aba={tab.id} aria-current={active === tab.id ? "page" : undefined} className={cn(classeAba(active === tab.id), compacta && "px-3")}>
            {tab.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

interface Tab {
  id: string;
  label: string;
  badge?: number;
  /** Erros de formulário nesta aba (ERRO NO CAMPO): ponto vermelho com a contagem */
  erros?: number;
}

interface TabsProps {
  tabs: Tab[];
  defaultTab?: string;
  /** Modo controlado (opcional): a aba ativa vem de fora e muda por `onChange`. */
  active?: string;
  onChange?: (id: string) => void;
  children: (activeTab: string) => React.ReactNode;
}

export function Tabs({ tabs, defaultTab, active: ativaControlada, onChange, children }: TabsProps) {
  const [interna, setInterna] = useState(defaultTab ?? tabs[0]?.id ?? "");
  const active = ativaControlada ?? interna;
  const setActive = (id: string) => { if (ativaControlada === undefined) setInterna(id); onChange?.(id); };
  const faixa = useFaixaDeAbas<HTMLDivElement>(active);

  return (
    <div>
      <div ref={faixa} className="border-b border-surface-border overflow-x-auto" data-faixa-abas>
        <nav className="flex gap-1 -mb-px px-1">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              data-aba={tab.id}
              aria-current={active === tab.id ? "page" : undefined}
              onClick={() => setActive(tab.id)}
              className={classeAba(active === tab.id)}
            >
              {tab.label}
              {tab.badge !== undefined && tab.badge > 0 && (
                <span
                  className={cn(
                    "ml-1.5 text-[10px] font-semibold px-1.5 py-0.5 rounded-full",
                    active === tab.id
                      ? "bg-acento-claro text-acento"
                      : "bg-surface-linha text-ink-muted"
                  )}
                >
                  {tab.badge}
                </span>
              )}
              {!!tab.erros && <span className="ml-1.5 align-middle"><IndicadorErroAba n={tab.erros} /></span>}
            </button>
          ))}
        </nav>
      </div>
      <div className="pt-5">{children(active)}</div>
    </div>
  );
}

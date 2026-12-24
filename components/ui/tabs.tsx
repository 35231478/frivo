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

/** Quantos há na aba (sem número ou zero: nada) */
const Contagem = ({ n, ativa }: { n?: number; ativa: boolean }) => (n ? (
  <span data-contagem-aba className={cn("ml-1.5 text-[10px] font-semibold px-1.5 py-0.5 rounded-full", ativa ? "bg-acento-claro text-acento" : "bg-surface-linha text-ink-muted")}>{n}</span>
) : null);

/**
 * As mesmas abas, para a tela cuja aba fica na URL e é montada no servidor (ex.: Fluxo de caixa, `?aba=`):
 * cada aba é um link (o "voltar" do navegador e o link compartilhado funcionam).
 */
export function AbasLink({ tabs, active, rotulo, compacta }: { tabs: { id: string; label: string; href: string; badge?: number }[]; active: string; rotulo?: string; /** Muitas abas: menos espaço entre elas */ compacta?: boolean }) {
  const faixa = useFaixaDeAbas<HTMLDivElement>(active);
  return (
    <div ref={faixa} className="border-b border-surface-border overflow-x-auto" data-faixa-abas>
      <nav className={cn("flex -mb-px", !compacta && "gap-1 px-1")} aria-label={rotulo}>
        {tabs.map((tab) => (
          <Link key={tab.id} href={tab.href} data-aba={tab.id} aria-current={active === tab.id ? "page" : undefined} className={cn(classeAba(active === tab.id), compacta && "px-3")}>
            {tab.label}
            <Contagem n={tab.badge} ativa={active === tab.id} />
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
  /** O conteúdo da aba; `null` quando ela só filtra a lista logo abaixo (sem o painel vazio, que gastava 20 px) */
  children: (activeTab: string) => React.ReactNode;
}

export function Tabs({ tabs, defaultTab, active: ativaControlada, onChange, children }: TabsProps) {
  const [interna, setInterna] = useState(defaultTab ?? tabs[0]?.id ?? "");
  const active = ativaControlada ?? interna;
  const setActive = (id: string) => { if (ativaControlada === undefined) setInterna(id); onChange?.(id); };
  const faixa = useFaixaDeAbas<HTMLDivElement>(active);
  const conteudo = children(active);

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
              <Contagem n={tab.badge} ativa={active === tab.id} />
              {!!tab.erros && <span className="ml-1.5 align-middle"><IndicadorErroAba n={tab.erros} /></span>}
            </button>
          ))}
        </nav>
      </div>
      {conteudo != null && <div className="pt-5">{conteudo}</div>}
    </div>
  );
}

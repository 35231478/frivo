"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, RotateCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { chaveHojeBR } from "@/lib/fuso";
import { mesMais, rotuloMes } from "@/lib/financeiro/relacao-contas";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";

/** O ano com as setas (diferenças do Conta Azul, linhas 125 e 145): trocar já recarrega o relatório */
export function AnoComSetas({ ano, ir }: { ano: number; ir: (ano: number) => void }) {
  const seta = "h-9 px-2 max-lg:min-w-11 max-lg:inline-flex max-lg:items-center max-lg:justify-center text-primary-700 hover:bg-surface-alt disabled:opacity-40";
  return (
    <div className="text-xs text-ink-muted space-y-1" role="group" aria-label="Ano">
      <span className="block" data-rotulo-ano>Ano</span>
      <div className="flex w-fit items-center h-9 rounded-lg border border-surface-border bg-white overflow-hidden" data-ano-relatorio>
        <button type="button" onClick={() => ir(ano - 1)} disabled={ano <= 2000} className={seta} aria-label="Ano anterior" data-ano-anterior><ChevronLeft className="w-4 h-4" /></button>
        <span className="px-6 max-md:px-2.5 text-sm font-semibold text-ink tabular-nums border-x border-surface-border leading-9" data-ano-rotulo>{ano}</span>
        <button type="button" onClick={() => ir(ano + 1)} disabled={ano >= 2100} className={seta} aria-label="Próximo ano" data-ano-seguinte><ChevronRight className="w-4 h-4" /></button>
      </div>
    </div>
  );
}

/**
 * O mês ou o ano com as setas, como na DRE do Conta Azul: "Dezembro de 2026 ▾" ou "2026 ▾". As setas andam um mês ou um
 * ano; o menu troca entre os dois.
 */
export function MesOuAnoComSetas({ ano, mes, ir }: { ano: number; mes?: string | null; ir: (p: { ano: number; mes: string | null }) => void }) {
  const hoje = chaveHojeBR().slice(0, 7);
  const anoDeHoje = Number(hoje.slice(0, 4));
  const noMes = (m: string) => ({ ano: Number(m.slice(0, 4)), mes: m });
  const doAno = (a: number) => ({ ano: a, mes: null });
  const andar = (n: number) => ir(mes ? noMes(mesMais(mes, n)) : doAno(ano + n));
  const opcoes = [
    { id: "mes", rotulo: "Este mês", para: noMes(hoje) }, { id: "mes-passado", rotulo: "Mês passado", para: noMes(mesMais(hoje, -1)) },
    { id: "ano", rotulo: "Este ano", para: doAno(anoDeHoje) }, { id: "ano-passado", rotulo: "Ano passado", para: doAno(anoDeHoje - 1) },
    ...(ano !== anoDeHoje && ano !== anoDeHoje - 1 ? [{ id: "ano-da-tela", rotulo: `Ano de ${ano}`, para: doAno(ano) }] : []),
  ];
  const seta = "h-9 px-2 max-lg:min-w-11 max-lg:inline-flex max-lg:items-center max-lg:justify-center text-primary-700 hover:bg-surface-alt disabled:opacity-40";
  return (
    <div className="text-xs text-ink-muted space-y-1" role="group" aria-label="Período">
      <span className="block" data-rotulo-ano>Período</span>
      <div className="flex w-fit items-center h-9 rounded-lg border border-surface-border bg-white" data-periodo-dre={mes ? "mes" : "ano"}>
        <button type="button" onClick={() => andar(-1)} disabled={mes ? mes <= "2000-01" : ano <= 2000} className={cn(seta, "rounded-l-lg")} aria-label={mes ? "Mês anterior" : "Ano anterior"} data-periodo-anterior><ChevronLeft className="w-4 h-4" /></button>
        <MenuAcoes rotulo="Escolher o período" largura="min-w-44" semIcones dadosGatilho={{ "data-escolher-periodo": "" }}
          classeGatilho="inline-flex items-center justify-center gap-1.5 h-9 px-4 max-md:px-2.5 md:min-w-[12rem] text-sm font-semibold text-ink tabular-nums border-x border-surface-border hover:bg-surface-alt whitespace-nowrap"
          gatilho={<><span data-periodo-dre-rotulo>{mes ? rotuloMes(mes) : ano}</span> <ChevronDown className="w-4 h-4" aria-hidden /></>}>
          {(fechar) => opcoes.map((o) => <ItemMenu key={o.id} icone={CalendarDays} id={`periodo-${o.id}`} onClick={() => { fechar(); ir(o.para); }}>{o.rotulo}</ItemMenu>)}
        </MenuAcoes>
        <button type="button" onClick={() => andar(1)} disabled={mes ? mes >= "2100-12" : ano >= 2100} className={cn(seta, "rounded-r-lg")} aria-label={mes ? "Próximo mês" : "Próximo ano"} data-periodo-seguinte><ChevronRight className="w-4 h-4" /></button>
      </div>
    </div>
  );
}

/** Busca os dados de novo, sem recarregar a página */
export function BotaoAtualizar({ atualizar, carregando }: { atualizar: () => void; carregando: boolean }) {
  return (
    <button type="button" onClick={atualizar} className="h-9 px-2 max-lg:min-w-11 max-lg:inline-flex max-lg:items-center max-lg:justify-center rounded-lg text-primary-700 hover:bg-surface-alt self-end" aria-label="Atualizar" title="Atualizar" data-atualizar-relatorio>
      <RotateCw className={cn("w-4 h-4", carregando && "animate-spin")} />
    </button>
  );
}

/** O Atualizar das telas que o servidor monta: pede a página de novo, com os mesmos filtros */
export function AtualizarRelatorio() {
  const router = useRouter();
  const [carregando, comecar] = useTransition();
  return <BotaoAtualizar carregando={carregando} atualizar={() => comecar(() => router.refresh())} />;
}

/** Uma escolha da barra do relatório, com o rótulo em cima; trocar já recarrega */
export function EscolhaRelatorio<T extends string>({ rotulo, valor, opcoes, aoEscolher, travado, dado }: {
  rotulo: string; valor: T; opcoes: readonly { valor: T; rotulo: string }[]; aoEscolher: (v: T) => void; travado?: boolean; dado: string;
}) {
  return (
    <label className="text-xs text-ink-muted space-y-1">
      <span className="block">{rotulo}</span>
      <select value={valor} disabled={travado} onChange={(e) => aoEscolher(e.target.value as T)} data-escolha={dado}
        className="block h-9 rounded-lg border border-surface-border bg-white pl-3 pr-8 text-sm text-ink disabled:bg-surface-alt disabled:text-ink-muted">
        {opcoes.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
      </select>
    </label>
  );
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { LancamentosDoMes } from "@/components/folha/lancamentos-do-mes";
import { cn, formatarMoeda } from "@/lib/utils";

/**
 * O atalho da linha do Custo de pessoal para os LANÇAMENTOS DO MÊS do colaborador: mostra o saldo do mês (+ HE + bônus
 * − desconto) e abre a gaveta com o componente único (components/folha/lancamentos-do-mes). Ao fechar depois de lançar,
 * a lista refaz as contas pelo servidor.
 */
export function BotaoLancamentos({ colaboradorId, nome, valorHoraExtra, quantidade, saldo, compacto = false }: {
  colaboradorId: string; nome: string; valorHoraExtra: number; quantidade: number; saldo: number; compacto?: boolean;
}) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [mudou, setMudou] = useState(false);
  const fechar = () => { setAberto(false); if (mudou) { setMudou(false); router.refresh(); } };
  const rotulo = quantidade
    ? `${saldo < 0 ? "− " : "+ "}${formatarMoeda(Math.abs(saldo))}`
    : "Lançar";
  return (
    <>
      <button
        type="button" onClick={() => setAberto(true)} data-abrir-lancamentos={colaboradorId}
        aria-label={`Lançamentos do mês de ${nome}${quantidade ? ` (${quantidade === 1 ? "1 lançamento" : `${quantidade} lançamentos`})` : ""}`}
        title="Hora extra, bônus e desconto do mês"
        className={cn("inline-flex items-center gap-1 rounded-md border text-xs font-medium tabular-nums whitespace-nowrap transition-colors",
          compacto ? "px-2 py-1" : "px-2 h-7",
          quantidade ? "border-primary-200 bg-primary-50 text-primary-700 hover:bg-primary-100" : "border-surface-border bg-white text-ink-muted hover:text-primary-700 hover:bg-primary-50")}
      >
        <CalendarPlus className="w-3.5 h-3.5 shrink-0" aria-hidden /> {rotulo}
      </button>
      <Drawer aberto={aberto} onFechar={fechar} titulo={`Lançamentos do mês — ${nome}`}>
        {aberto && <LancamentosDoMes colaboradorId={colaboradorId} nome={nome} valorHoraExtra={valorHoraExtra} aoMudar={() => setMudou(true)} />}
      </Drawer>
    </>
  );
}

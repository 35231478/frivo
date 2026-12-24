"use client";

import Link from "next/link";
import { CalendarCheck, Plus } from "lucide-react";
import { ItemMenu } from "@/components/ui/menu-acoes";
import { MenuTopoCelular } from "@/components/ui/menu-topo-celular";

const FATURAR = "/financeiro/faturar";

/** Os botões do topo de Faturas. No celular, o Nova fatura fica à vista e o Faturar o mês vai para o ⋮, como no Extrato. */
export function TopoFaturas() {
  return (
    <div className="flex flex-wrap items-center gap-2 relative" data-topo-botoes>
      {/* Faturar o mês (PR3): o caminho do mês é a tela A faturar (o "Gerar medições do mês" saiu nos ajustes) */}
      <Link href={FATURAR} className="btn-secondary max-md:hidden" data-faturar-mes><CalendarCheck className="w-4 h-4" aria-hidden /> Faturar o mês</Link>
      <Link href="/financeiro/faturas/nova" data-nova-fatura
        className="inline-flex items-center gap-2 bg-primary-500 hover:bg-primary-600 text-white px-4 py-2.5 rounded-lg text-sm font-semibold transition-all shadow-sm hover:shadow">
        <Plus className="w-4 h-4" aria-hidden /> Nova fatura
      </Link>
      <MenuTopoCelular>
        {(fechar) => <ItemMenu id="faturar-mes" icone={CalendarCheck} href={FATURAR} onClick={fechar}>Faturar o mês</ItemMenu>}
      </MenuTopoCelular>
    </div>
  );
}

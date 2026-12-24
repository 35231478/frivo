"use client";

import { SelectFiltro } from "@/components/listagem/listagem-ui";
import { BuscaSelect } from "@/components/ui/busca-select";
import { cn } from "@/lib/utils";

/** Acima disto (rede de escolas ou de lojas), escolher um local pede busca: rolar 40 nomes no celular leva vários toques */
export const LOCAIS_SEM_BUSCA = 8;

/** O campo da lista com busca: 44 px no toque, a altura dos outros filtros no computador */
const TOQUE = "[&_button[role=combobox]]:min-h-[44px]";
const FINO = "sm:[&_button[role=combobox]]:min-h-[36px] sm:[&_button[role=combobox]]:py-1.5";

/**
 * A escolha de local dos filtros do portal, a mesma em todas as telas: a lista simples com poucos locais e, com muitos, a
 * lista com busca ("cen" acha "Unidade Central"). Vazio = "Todos os locais".
 */
export function SeletorDeLocal({ locais, valor, onChange, className }: {
  locais: { value: string; label: string }[]; valor: string; onChange: (v: string) => void; className?: string;
}) {
  if (locais.length <= LOCAIS_SEM_BUSCA)
    return <SelectFiltro valor={valor} onChange={onChange} vazio="Todos os locais" rotulo="Local" opcoes={locais} className={className} />;
  return (
    <BuscaSelect value={valor} onChange={onChange} options={locais} placeholder="Todos os locais" rotulo="Local"
      atributos={{ "data-local-com-busca": "" }} className={cn("w-full sm:w-60", TOQUE, FINO, className)} />
  );
}

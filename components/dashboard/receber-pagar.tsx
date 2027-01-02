"use client";

import { useState } from "react";
import { Check, ChevronDown, Columns2, ArrowDownCircle, ArrowUpCircle } from "lucide-react";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { guardarPreferenciaPainel, LADOS_PAINEL, ROTULO_LADO, type LadoPainel } from "@/lib/dashboard/preferencia-painel";
import { cn } from "@/lib/utils";

const ICONE = { ambos: Columns2, receber: ArrowDownCircle, pagar: ArrowUpCircle } as const;

/**
 * O seletor "A receber e a pagar ▾" acima dos cartões (como no Conta Azul): os dois lados, só o A receber ou só o
 * A pagar. A escolha fica na conta da pessoa. Quem só vê o A pagar não recebe o seletor.
 */
export function LadosReceberPagar({ inicial, receber, pagar, acao }: {
  inicial: LadoPainel; receber: React.ReactNode; pagar: React.ReactNode;
  /** À direita, na linha do seletor (a Relação de contas) */
  acao?: React.ReactNode;
}) {
  const [lado, setLado] = useState<LadoPainel>(inicial);
  function escolher(novo: LadoPainel) {
    setLado(novo);
    void guardarPreferenciaPainel({ lado: novo });
  }
  return (
    <div data-bloco="receber-pagar" data-lado={lado}>
      {(receber || acao) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {receber && <MenuAcoes rotulo="Escolher o que ver" largura="min-w-48" dadosGatilho={{ "data-acao": "lado-painel" }}
            classeGatilho="inline-flex items-center justify-between gap-1.5 sm:min-w-[13.5rem] h-9 px-3 max-sm:px-2.5 rounded-lg border border-surface-border bg-white text-sm text-ink hover:bg-surface-alt"
            gatilho={<>{ROTULO_LADO[lado]} <ChevronDown className="w-4 h-4" aria-hidden /></>}>
            {(fechar) => LADOS_PAINEL.map((l) => (
              <ItemMenu key={l} id={`lado-${l}`} icone={ICONE[l]} onClick={() => { fechar(); escolher(l); }}>
                <span className="flex-1">{ROTULO_LADO[l]}</span>
                {l === lado && <Check className="w-4 h-4 ml-3 text-acento" aria-label="Selecionado" />}
              </ItemMenu>
            ))}
          </MenuAcoes>}
          {acao && <div className="ml-auto">{acao}</div>}
        </div>
      )}
      <div className={cn("grid grid-cols-1 gap-x-6 gap-y-5", lado === "ambos" && "lg:grid-cols-2")}>
        {receber && lado !== "pagar" && receber}
        {lado !== "receber" && pagar}
      </div>
    </div>
  );
}

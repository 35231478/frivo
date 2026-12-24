"use client";

import type { MutableRefObject } from "react";
import { ChevronDown, FilePlus2, Printer, ReceiptText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { SalvarENovo } from "@/components/ui/salvar-e-novo";

/** O que fazer depois de salvar (null = abrir o registro) */
export type DepoisDeSalvar = "emitir" | "imprimir" | "outra" | null;

/**
 * O rodapé do formulário (como no Conta Azul): "Salvar" em todos os tipos, com a seta das outras opções, e "Salvar e emitir
 * nota fiscal" ao lado quando a venda está aprovada (no celular, dentro da seta).
 */
export function SalvarDividido({ idForm, salvando, depois, emitir, opcoes, outra, rotuloOutra }: {
  /** Vazio até a tela montar (useIdDoForm) */
  idForm: string | undefined; salvando: boolean; depois: MutableRefObject<DepoisDeSalvar>;
  emitir: boolean;
  /** Dentro da OS, só o Salvar */
  opcoes: boolean;
  outra: boolean; rotuloOutra: string;
}) {
  const salvarE = (d: DepoisDeSalvar) => {
    depois.current = d;
    if (idForm) (document.getElementById(idForm) as HTMLFormElement | null)?.requestSubmit();
  };
  const salvar = (
    <Button type="submit" form={idForm} loading={salvando} onClick={() => { depois.current = null; }} className={opcoes ? "rounded-r-none" : undefined} data-salvar-orcamento>Salvar</Button>
  );
  if (!opcoes) return salvar;
  return (
    <div className="flex items-center gap-2">
      {emitir && (
        <Button type="button" variant="secondary" className="hidden sm:inline-flex" disabled={salvando} onClick={() => salvarE("emitir")} data-salvar-e-emitir>
          Salvar e emitir nota fiscal
        </Button>
      )}
      <div className="inline-flex" data-salvar-dividido>
        {outra && <SalvarENovo onSalvar={() => salvarE("outra")} desabilitado={salvando} />}
        {salvar}
        <MenuAcoes rotulo="Mais opções de salvar" largura="min-w-64" ocupado={false} desabilitado={salvando}
          gatilho={<ChevronDown className="h-4 w-4" />} dadosGatilho={{ "data-salvar-mais": "" }}
          classeGatilho="inline-flex items-center px-2.5 rounded-r-lg rounded-l-none border-l border-white/30 bg-acento text-white hover:bg-acento-hover disabled:opacity-60">
          {(fechar) => (
            <>
              {emitir && <div className="sm:hidden"><ItemMenu id="salvar-emitir" icone={ReceiptText} onClick={() => { fechar(); salvarE("emitir"); }}>Salvar e emitir nota fiscal</ItemMenu></div>}
              {outra && <ItemMenu id="salvar-outra" icone={FilePlus2} onClick={() => { fechar(); salvarE("outra"); }}>{rotuloOutra}</ItemMenu>}
              <ItemMenu id="salvar-imprimir" icone={Printer} onClick={() => { fechar(); salvarE("imprimir"); }}>Salvar e imprimir</ItemMenu>
            </>
          )}
        </MenuAcoes>
      </div>
    </div>
  );
}

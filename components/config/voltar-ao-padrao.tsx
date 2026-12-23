"use client";

import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/avisos";

/**
 * O MESMO "Voltar ao padrão" em toda tela de Configurações (22/12): preenche a tela com os valores de fábrica e não grava.
 * Quem confere e grava é o Salvar ao lado; sair sem salvar deixa tudo como estava. `fica` = o que não volta (ex.: "O remetente").
 */
export function VoltarAoPadrao({ aplicar, disabled, fica }: { aplicar: () => void; disabled?: boolean; fica?: string }) {
  return (
    <Button type="button" variant="secondary" disabled={disabled} data-voltar-ao-padrao
      onClick={() => { aplicar(); toast(`Padrão preenchido. Falta salvar.${fica ? ` ${fica}` : ""}`, "info"); }}>
      <RotateCcw className="w-4 h-4" aria-hidden /> Voltar ao padrão
    </Button>
  );
}

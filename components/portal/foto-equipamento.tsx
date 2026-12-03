"use client";

import { useState } from "react";
import { Snowflake } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A FOTO DO EQUIPAMENTO no portal — o único lugar que a mostra (lista, cartão do celular e detalhe). Recebe o endereço
 * pronto (lib/portal/equipamentos-server › fotoDoEquipamentoPortal), carrega sob demanda e, sem foto ou com a imagem que
 * não abre, mostra o marcador neutro do mesmo tamanho (a linha não "pula").
 * O endereço vem do leitor da foto do #365 (lib/arquivos/foto-equipamento-ref): os dois formatos, pela rota do portal.
 */
const TAMANHO = { sm: "w-10 h-10", md: "w-14 h-14", lg: "w-full aspect-[4/3]" } as const;

export function FotoEquipamento({ src, nome, tamanho = "sm", className }: { src: string | null; nome: string; tamanho?: keyof typeof TAMANHO; className?: string }) {
  const [falhou, setFalhou] = useState(false);
  const caixa = cn("shrink-0 rounded-lg border border-surface-border bg-surface-page overflow-hidden", TAMANHO[tamanho], className);
  if (!src || falhou) {
    return (
      <span className={cn(caixa, "inline-flex items-center justify-center")} data-foto-equipamento="vazia" aria-hidden>
        <Snowflake className={tamanho === "lg" ? "w-8 h-8 text-ink-subtle" : "w-4 h-4 text-ink-subtle"} />
      </span>
    );
  }
  return (
    <span className={cn(caixa, "inline-block")} data-foto-equipamento="foto">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={`Foto: ${nome}`} loading="lazy" decoding="async" onError={() => setFalhou(true)} className="w-full h-full object-cover" />
    </span>
  );
}

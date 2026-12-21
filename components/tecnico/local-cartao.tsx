"use client";

import { cn } from "@/lib/utils";
import { localNumaLinha, type localDoInicio } from "@/lib/tecnico/inicio-dia";

/**
 * O local do cartão: "Crm · Goiânia" numa linha; longo, o cliente numa linha e a unidade com a cidade na outra
 * (quebra só entre as partes ou entre palavras, nunca corta com reticências). `destaque`: no cartão escuro.
 */
export function LocalDoCartao({ onde, destaque }: { onde: ReturnType<typeof localDoInicio>; destaque?: boolean }) {
  if (!onde.cliente) return null;
  const forte = destaque ? "text-base font-semibold text-white" : "text-sm text-ink-muted";
  const fraco = destaque ? "text-sm text-white/70" : "text-sm text-ink-subtle";
  const unidade = destaque ? "text-base text-white/90" : "text-sm text-ink-muted";
  // Com unidade e longo, o cliente fica sozinho na primeira linha e a unidade + cidade vão para a de baixo
  const clienteSozinho = !!onde.unidade && !localNumaLinha(onde, destaque ? 32 : 28);
  // Cada parte quebra inteira para a linha de baixo; o "·" fica à esquerda dela e some quando ela abre a linha
  // (a faixa é puxada 0,75rem para fora e cortada pelo overflow)
  const parte = "relative min-w-0 break-words pl-3 before:absolute before:left-0 before:w-3 before:text-center before:content-['·']";
  return (
    <span className={cn("block overflow-hidden leading-snug", destaque && "mt-1")} data-local-os data-uma-linha={(!!onde.unidade && !clienteSozinho) || undefined}>
      <span className="-ml-3 flex flex-wrap items-baseline">
        <span className={cn(parte, forte, clienteSozinho && "basis-full")} data-cliente-os>{onde.cliente}</span>
        {onde.unidade && <span className={cn(parte, unidade)} data-unidade-os>{onde.unidade}</span>}
        {onde.cidade && <span className={cn(parte, fraco)} data-cidade-os>{onde.cidade}</span>}
      </span>
    </span>
  );
}

"use client";

import { Copy } from "lucide-react";
import { toast } from "@/components/ui/avisos";
import { formatarCpfCnpj } from "@/lib/utils";

/** O tipo pelo tamanho: CPF (11 dígitos), CNPJ (14, inclusive o alfanumérico) ou documento (o do cadastro estrangeiro) */
export const tipoDocumento = (doc: string) => {
  const c = doc.replace(/[.\-/\s]/g, "");
  return /^\d{11}$/.test(c) ? "CPF" : /^[A-Z0-9]{12}\d{2}$/i.test(c) ? "CNPJ" : "documento";
};

/**
 * O CPF/CNPJ na lista, com o botão de copiar ao lado (para colar no site da Receita, no banco, num e-mail).
 * Copia como aparece na tela, com a pontuação.
 */
export function CopiarDocumento({ documento, className }: { documento: string | null | undefined; className?: string }) {
  const texto = formatarCpfCnpj(documento ?? "");
  if (!texto) return null;
  const tipo = tipoDocumento(documento ?? "");
  const copiar = () => {
    (navigator.clipboard?.writeText(texto) ?? Promise.reject()).then(
      () => toast(`${tipo[0].toUpperCase()}${tipo.slice(1)} copiado.`),
      () => toast(`Não foi possível copiar. Selecione o ${tipo} e copie.`, "erro"),
    );
  };
  return (
    <span className={className ?? "inline-flex items-center gap-1 min-w-0"} data-documento-cliente>
      <span className="whitespace-nowrap tabular-nums truncate">{texto}</span>
      <button
        type="button" onClick={copiar} data-copiar-documento
        aria-label={`Copiar ${tipo} ${texto}`} title={`Copiar ${tipo}`}
        className="p-1 rounded text-ink-subtle hover:text-primary-600 hover:bg-primary-50 transition-colors shrink-0"
      >
        <Copy className="w-3.5 h-3.5" aria-hidden />
      </button>
    </span>
  );
}

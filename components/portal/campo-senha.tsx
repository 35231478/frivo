"use client";

import { useState, type ComponentProps } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/ui/input";

/** Senha com o botão de mostrar (44 px): quem digita devagar confere antes de enviar. `mostrar` de fora vale para os dois campos */
export function CampoSenha({ mostrar, aoAlternar, className = "", ...props }: Omit<ComponentProps<typeof Input>, "type"> & { mostrar?: boolean; aoAlternar?: () => void }) {
  const [proprio, setProprio] = useState(false);
  const ver = mostrar ?? proprio;
  return (
    <div className="relative">
      <Input {...props} type={ver ? "text" : "password"} className={`min-h-[44px] pr-12 disabled:opacity-50 ${className}`} />
      <button type="button" onClick={() => (aoAlternar ? aoAlternar() : setProprio((v) => !v))} data-mostrar-senha
        className="absolute right-0 top-1/2 -translate-y-1/2 w-11 h-11 inline-flex items-center justify-center text-ink-muted hover:text-ink"
        aria-label={ver ? "Ocultar senha" : "Mostrar senha"} title={ver ? "Ocultar senha" : "Mostrar senha"}>
        {ver ? <EyeOff className="w-4 h-4" aria-hidden /> : <Eye className="w-4 h-4" aria-hidden />}
      </button>
    </div>
  );
}

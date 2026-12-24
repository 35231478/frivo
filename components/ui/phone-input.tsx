"use client";

import { forwardRef } from "react";
import { cn } from "@/lib/utils";
import { propsDoCampo, useCampo } from "@/components/ui/campo-contexto";
import { Phone } from "lucide-react";
import type { InputHTMLAttributes } from "react";

interface PhoneInputProps extends InputHTMLAttributes<HTMLInputElement> {
  error?: boolean;
}

function limparNumero(num: string) {
  return num.replace(/\D/g, "");
}

export const PhoneInput = forwardRef<HTMLInputElement, PhoneInputProps>(
  ({ className, error: errorProp, value, defaultValue, ...props }, ref) => {
    const { error, ...aria } = propsDoCampo(useCampo(), { error: errorProp, "aria-invalid": props["aria-invalid"], "aria-describedby": props["aria-describedby"] });
    const numero = String(value ?? defaultValue ?? "");
    const tel = limparNumero(numero);

    return (
      <div className="relative">
        <input
          ref={ref}
          value={value}
          defaultValue={defaultValue}
          {...props}
          {...aria}
          className={cn(
            "w-full border rounded-lg px-3 py-2.5 pr-10 text-sm text-ink bg-white transition-colors",
            "focus:outline-none focus:ring-4 focus:ring-acento/15 focus:border-acento",
            "disabled:bg-surface-page disabled:text-ink-muted disabled:cursor-not-allowed placeholder:text-ink-subtle",
            error ? "border-atrasado focus:border-atrasado focus:ring-atrasado/15" : "border-surface-campo",
            className
          )}
        />
        {tel.length >= 8 && (
          <a
            href={`tel:${tel}`}
            className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-ink-muted hover:text-acento transition-colors"
            title="Ligar"
            tabIndex={-1}
          >
            <Phone className="w-4 h-4" />
          </a>
        )}
      </div>
    );
  }
);
PhoneInput.displayName = "PhoneInput";
(PhoneInput as unknown as { campoDeFormulario: boolean }).campoDeFormulario = true;

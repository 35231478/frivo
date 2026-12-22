import { cn } from "@/lib/utils";
import type { FocusEvent, InputHTMLAttributes } from "react";
import { forwardRef } from "react";
import { normalizarTexto, type TipoTexto } from "@/lib/texto/normalizar";
import { propsDoCampo, useCampo } from "@/components/ui/campo-contexto";

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  error?: boolean;
  valido?: boolean;
  /**
   * Limpa a digitação ao sair do campo (onBlur): "nome", "cidade", "endereco" e "livre" só aparam
   * espaços (maiúsculas e minúsculas ficam como foram digitadas), "email" → minúsculo. A MESMA função
   * roda no servidor ao gravar — aqui é só o conforto de ver o valor já ajeitado. Não usar em senha,
   * documento mascarado nem campo fiscal.
   */
  caixa?: TipoTexto;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, error: errorProp, valido, caixa, onBlur, onFocus, onWheel, ...props }, ref) => {
    // Dentro de um FormField com erro: borda vermelha + aria-invalid + aria-describedby (o explícito ganha)
    const { error, ...aria } = propsDoCampo(useCampo(), { error: errorProp, "aria-invalid": props["aria-invalid"], "aria-describedby": props["aria-describedby"] });
    const aoSair = (e: FocusEvent<HTMLInputElement>) => {
      if (caixa) {
        const el = e.currentTarget;
        const novo = normalizarTexto(el.value, caixa);
        if (novo !== el.value) {
          // Troca o valor pelo caminho nativo e dispara "input": tanto o estado controlado quanto o
          // react-hook-form (register) ouvem esse evento e recebem o valor já limpo.
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
          setter?.call(el, novo);
          el.dispatchEvent(new Event("input", { bubbles: true }));
        }
      }
      onBlur?.(e);
    };
    // Campo de número ou de valor: ao entrar, o valor fica selecionado (digitar troca o valor inteiro, como no Conta
    // Azul), e a rodinha do mouse sobre ele não muda o número sem querer
    const deNumero = props.type === "number" || props.inputMode === "decimal" || props.inputMode === "numeric";
    const aoEntrar = (e: FocusEvent<HTMLInputElement>) => {
      const el = e.currentTarget;
      if (deNumero && el.value && !props.readOnly) requestAnimationFrame(() => { if (document.activeElement === el) el.select(); });
      onFocus?.(e);
    };
    return (
      <input
        ref={ref}
        {...props}
        {...aria}
        onBlur={aoSair}
        onFocus={aoEntrar}
        onWheel={(e) => { if (props.type === "number" && document.activeElement === e.currentTarget) e.currentTarget.blur(); onWheel?.(e); }}
        className={cn(
          "w-full bg-white border rounded-lg px-3 py-2.5 text-sm text-ink transition-colors",
          "focus:outline-none focus:border-acento focus:ring-4 focus:ring-acento/15",
          "disabled:bg-surface-page disabled:text-ink-muted disabled:cursor-not-allowed",
          "placeholder:text-ink-subtle",
          error
            ? "border-atrasado focus:border-atrasado focus:ring-atrasado/15"
            : valido
              ? "border-ok focus:border-ok focus:ring-ok/15"
              : "border-surface-campo",
          className
        )}
      />
    );
  }
);
Input.displayName = "Input";
(Input as unknown as { campoDeFormulario: boolean }).campoDeFormulario = true;

"use client";

import { useEffect, useRef, useState } from "react";
import { Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCampo } from "@/components/ui/campo-contexto";
import { completarHora, horaValida, mascararHora, selecionarAoFocar } from "@/components/ui/input-data-hora";

export { completarHora };

/**
 * Hora sempre em hh:mm de 24 horas — no lugar do <input type="time"> nativo, que num navegador em
 * inglês mostra 12 h com AM/PM. Para fora trabalha com "HH:mm" (ou "" vazio), o mesmo valor que o
 * campo nativo entregava: troca direta — hora completa e válida sai como "HH:mm"; incompleta ou que
 * não existe sai como "" (nunca fica valendo, calada, a hora anterior). Ao sair do campo completa o
 * que der ("9" → 09:00) e marca em vermelho o que não é hora.
 */
export function InputHora({ value, onChange, onTexto, id, className, disabled, invalido = false, placeholder = "hh:mm", "aria-label": ariaLabel }: {
  /** "HH:mm" ou "" */
  value: string;
  onChange: (hora: string) => void;
  /** O texto como está no campo (já com a máscara): separa "vazio" (hora opcional) de "começada e incompleta" */
  onTexto?: (texto: string) => void;
  id?: string;
  className?: string;
  disabled?: boolean;
  /** O formulário exige a hora e ela não veio (ex.: tentou salvar com o campo vazio): marca em vermelho */
  invalido?: boolean;
  placeholder?: string;
  "aria-label"?: string;
}) {
  const [texto, setTexto] = useState(value ?? "");
  const [saiu, setSaiu] = useState(false);
  // O último valor que este campo entregou: só o que vem DE FORA (reset/edição) troca o texto —
  // o "" de uma hora ainda incompleta não apaga o que a pessoa está digitando
  const entregue = useRef(value ?? "");
  useEffect(() => {
    const v = value ?? "";
    if (v === entregue.current) return;
    entregue.current = v; setTexto(v); setSaiu(false);
  }, [value]);
  const entregar = (h: string) => { if (h !== entregue.current) { entregue.current = h; onChange(h); } };

  const campo = useCampo();
  const invalida = (!!texto && !horaValida(texto) && (saiu || texto.length === 5)) || (invalido && !horaValida(texto)) || !!campo?.invalido;

  return (
    <div className={cn("relative", className)} data-input-hora-campo>
      <input
        id={id} type="text" inputMode="numeric" autoComplete="off" placeholder={placeholder} disabled={disabled}
        aria-label={ariaLabel} aria-invalid={invalida || undefined} aria-describedby={campo?.descricaoId} data-input-hora
        onFocus={selecionarAoFocar}
        value={texto}
        onChange={(e) => {
          const h = mascararHora(e.target.value);
          setTexto(h); setSaiu(false); onTexto?.(h);
          entregar(horaValida(h) ? h : "");
        }}
        onBlur={() => {
          if (!texto || horaValida(texto)) return;
          const completa = completarHora(texto);
          if (completa) { setTexto(completa); onTexto?.(completa); entregar(completa); } else setSaiu(true);
        }}
        className={cn(
          "w-full bg-white border rounded-lg pl-3 pr-8 py-2.5 text-sm text-ink tabular-nums focus:outline-none focus:ring-4 transition-all disabled:opacity-60",
          invalida ? "border-atrasado focus:border-atrasado focus:ring-atrasado/10" : "border-surface-campo focus:border-primary-500 focus:ring-primary-500/10",
        )}
      />
      <Clock className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-subtle pointer-events-none" aria-hidden />
    </div>
  );
}
(InputHora as unknown as { campoDeFormulario: boolean }).campoDeFormulario = true;

"use client";

import { useEffect, useRef, useState, type InputHTMLAttributes } from "react";
import { Input } from "@/components/ui/input";
import { numeroDigitado } from "@/lib/forms/erros";
import { limparDigitacaoDinheiro } from "@/lib/ui/dinheiro";

const textoDe = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? "" : n.toLocaleString("pt-BR", { maximumFractionDigits: 4 }));

/**
 * Quantidade com vírgula, para quem guarda o NÚMERO no estado. O texto é do campo enquanto a pessoa digita: guardar só o
 * número apagava a vírgula de "2," e o "5" seguinte virava 25. Fora do foco, o texto segue o valor.
 */
export function InputNumero({ valor, onChange, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "defaultValue" | "onChange" | "type"> & {
  valor: number | null; onChange: (v: number | null) => void;
}) {
  const [texto, setTexto] = useState(() => textoDe(valor));
  const focado = useRef(false);
  useEffect(() => {
    if (!focado.current && numeroDigitado(texto) !== valor) setTexto(textoDe(valor));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor]);
  return (
    <Input
      {...props} type="text" inputMode="decimal" autoComplete="off" value={texto}
      onFocus={(e) => { focado.current = true; props.onFocus?.(e); }}
      onChange={(e) => { const t = limparDigitacaoDinheiro(e.target.value); setTexto(t); onChange(numeroDigitado(t)); }}
      onBlur={(e) => { focado.current = false; setTexto(textoDe(numeroDigitado(texto))); props.onBlur?.(e); }}
    />
  );
}
(InputNumero as unknown as { campoDeFormulario: boolean }).campoDeFormulario = true;

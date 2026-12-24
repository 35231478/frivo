"use client";

import { useEffect, useRef, useState, type InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { lerDinheiro, limparDigitacaoDinheiro, textoDinheiro } from "@/lib/ui/dinheiro";

/**
 * Campo de dinheiro: "R$" na frente, vírgula nos centavos e o milhar com ponto ao sair do campo
 * ("1850,5" vira "1.850,50"). Ao entrar no campo, o valor fica selecionado, e o que se digita troca o valor inteiro.
 * Aceita "1850", "1850,5", "1.850,50" e "1850.50". O valor é o número em reais (null quando vazio). O componente único para
 * dinheiro daqui em diante (docs/contas-receber/proposta.md, 1.2).
 */
export function InputDinheiro({ valor, onChange, className, semPrefixo, comCaixa, comSinal = false, ...props }: {
  valor: number | null;
  onChange: (valor: number | null) => void;
  /** Sem o "R$" na frente (célula de tabela cujo cabeçalho já diz "Valor (R$)") */
  semPrefixo?: boolean;
  /** Aceita valor negativo ("-250,00"): só o saldo de uma conta financeira. No celular abre o teclado que tem o menos */
  comSinal?: boolean;
  /** O "R$" numa caixa cinza e o número logo depois dela (receita e despesa, como no Conta Azul) */
  comCaixa?: boolean;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type">) {
  const [texto, setTexto] = useState(() => textoDinheiro(valor));
  const focado = useRef(false);
  // O valor mudou por fora (clonar, nova em branco): o texto acompanha, se a pessoa não está digitando nele
  useEffect(() => {
    if (!focado.current && lerDinheiro(texto, comSinal) !== valor) setTexto(textoDinheiro(valor));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor]);
  return (
    <div className="relative">
      {comCaixa && <span className="pointer-events-none absolute left-px inset-y-px z-[1] w-10 flex items-center justify-center rounded-l-[7px] border-r border-surface-border bg-surface-alt text-xs font-medium text-ink-muted" aria-hidden data-caixa-moeda>R$</span>}
      {!semPrefixo && !comCaixa && <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink-muted" aria-hidden>R$</span>}
      <Input
        {...props}
        type="text" inputMode={comSinal ? "text" : "decimal"} autoComplete="off" placeholder={props.placeholder ?? "0,00"}
        className={cn(comCaixa ? "pl-[52px]" : cn(!semPrefixo && "pl-9", "text-right"), "tabular-nums", className)}
        value={texto}
        // Ao entrar, o valor fica selecionado (o Input faz isso com todo campo de valor): digitar troca o valor inteiro
        onFocus={(e) => { focado.current = true; props.onFocus?.(e); }}
        onChange={(e) => { const t = limparDigitacaoDinheiro(e.target.value, comSinal); setTexto(t); onChange(lerDinheiro(t, comSinal)); }}
        onBlur={(e) => { focado.current = false; setTexto(textoDinheiro(lerDinheiro(texto, comSinal))); props.onBlur?.(e); }}
        data-input-dinheiro
      />
    </div>
  );
}
(InputDinheiro as unknown as { campoDeFormulario: boolean }).campoDeFormulario = true;

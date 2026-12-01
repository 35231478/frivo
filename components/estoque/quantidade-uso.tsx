"use client";

import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { formatarQtd } from "@/lib/estoque/regras";
import { paraEstoque, paraUso, usoDoProduto, type ProdutoComUso } from "@/lib/estoque/unidade-uso";

/** "1.234,5" / "2,5" / "3" → número; vazio ou inválido = NaN */
const lerNumero = (t: string) => { const s = t.trim(); if (!s) return NaN; return Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s); };
const mostrar = (n: number) => (Number.isFinite(n) ? String(n).replace(".", ",") : "");

/**
 * Campo de quantidade do kit e da composição (ESTOQUE-CONTAGEM, parte 2). Produto com unidade de uso: digita-se na de
 * uso (ex.: 5 m) e o valor que sobe é o da unidade de ESTOQUE (0,615 kg), mostrado embaixo. Sem unidade de uso, é o
 * campo de sempre. `valor`/`onValor` são sempre na unidade de estoque (texto, como o formulário já guardava).
 */
export function QuantidadeUso({ produto, valor, onValor, ...props }: {
  produto: ProdutoComUso | null | undefined;
  valor: string;
  onValor: (estoque: string) => void;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const uso = usoDoProduto(produto);
  const [texto, setTexto] = useState(() => (uso ? mostrar(paraUso(lerNumero(valor), uso.fator)) : valor));
  const focado = useRef(false);
  // Fora do foco, acompanha o valor de fora (trocou o produto, carregou o kit)
  useEffect(() => {
    if (focado.current) return;
    setTexto(uso ? mostrar(paraUso(lerNumero(valor), uso.fator)) : valor);
  }, [valor, uso?.fator, uso?.unidadeUso]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!uso) return <Input type="text" inputMode="decimal" value={valor} onChange={(e) => onValor(e.target.value)} {...props} />;
  const n = lerNumero(texto);
  return (
    <div data-quantidade-uso={uso.unidadeUso}>
      <div className="relative">
        <Input type="text" inputMode="decimal" value={texto} {...props}
          onFocus={() => { focado.current = true; }}
          onBlur={() => { focado.current = false; }}
          onChange={(e) => { const t = e.target.value; setTexto(t); const q = lerNumero(t); onValor(Number.isFinite(q) ? String(paraEstoque(q, uso.fator)) : t); }}
          className="pr-10" />
        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-ink-muted pointer-events-none">{uso.unidadeUso}</span>
      </div>
      <p className="mt-0.5 text-[11px] text-ink-muted tabular-nums" data-em-estoque>{Number.isFinite(n) ? `${formatarQtd(paraEstoque(n, uso.fator))} ${uso.unidade}` : " "}</p>
    </div>
  );
}

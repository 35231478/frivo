"use client";

import { cloneElement, useEffect, useRef, useState, type ReactElement } from "react";
import { Pencil } from "lucide-react";

/**
 * Editar lançamento, como no Conta Azul: a categoria, o centro de custo e a descrição aparecem como texto, com um lápis;
 * o lápis abre o campo ali mesmo (quem grava é o Salvar do painel). Sem valor, ou com erro no campo (`forcar`), já abre.
 * Vai dentro de um FormField: o `id` do rótulo chega aqui e segue para o campo (ou para o lápis, fechado).
 */
export function CampoLapis({ rotulo, texto, forcar = false, id, children }: {
  rotulo: string;
  /** O valor na leitura; vazio = o campo já aberto */
  texto: string | null | undefined;
  forcar?: boolean;
  id?: string;
  children: ReactElement<{ id?: string }>;
}) {
  const [abriu, setAbriu] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  // Uma vez aberto, fica aberto (limpar a descrição não fecha nem muda o campo de lugar)
  const aberto = abriu || forcar || !texto;
  useEffect(() => { if (aberto && !abriu) setAbriu(true); }, [aberto, abriu]);
  const pediu = useRef(false);
  useEffect(() => {
    if (!abriu || !pediu.current) return;
    pediu.current = false;
    caixa.current?.querySelector<HTMLElement>("input:not([type=hidden]), textarea, select, button")?.focus();
  }, [abriu]);
  if (aberto) return <div ref={caixa} data-lapis-aberto={rotulo}>{id && !children.props.id ? cloneElement(children, { id }) : children}</div>;
  return (
    <div className="flex items-start gap-1.5 py-2 text-sm text-ink" data-lapis-fechado={rotulo}>
      <span className="min-w-0 break-words">{texto}</span>
      <button type="button" id={id} aria-label={`Editar ${rotulo.toLowerCase()}`} title={`Editar ${rotulo.toLowerCase()}`} data-lapis={rotulo}
        onClick={() => { pediu.current = true; setAbriu(true); }} className="shrink-0 -my-0.5 p-1 rounded text-acento hover:bg-acento-claro">
        <Pencil className="w-3.5 h-3.5" aria-hidden />
      </button>
    </div>
  );
}

"use client";

import { useCallback, useRef, type RefObject } from "react";
import { Braces } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import type { LinhaVariavel } from "@/lib/email-variaveis";
import { cn } from "@/lib/utils";

/** Os textos da gaveta (fora do JSX: a régua de despoluição pede textos longos em constantes) */
const TEXTO = {
  oQueE: "Cada variável é um nome entre chaves. No envio, ela dá lugar ao conteúdo de verdade.",
  naoMude: "O nome não pode ser alterado: escrito de outro jeito, a variável não é reconhecida.",
};

type CampoTexto = HTMLInputElement | HTMLTextAreaElement;

type EventoCursor = { currentTarget: CampoTexto; type: string };

/**
 * Inserir a variável onde o cursor estava, em qualquer um dos campos registrados (o assunto ou o corpo). O campo perde o
 * foco quando a gaveta abre: a posição fica guardada a cada toque, e o foco volta para depois da variável inserida.
 */
export function useInserirNoCursor() {
  const ultimo = useRef<{ campo: CampoTexto; ini: number; fim: number } | null>(null);
  const tocados = useRef(new WeakSet<CampoTexto>());
  const guardar = useCallback((e: EventoCursor) => {
    const c = e.currentTarget;
    // O foco automático da gaveta não é escolha de ninguém: só vale o campo em que a pessoa clicou ou escreveu
    if (e.type === "blur" || e.type === "select") { if (!tocados.current.has(c)) return; } else tocados.current.add(c);
    ultimo.current = { campo: c, ini: c.selectionStart ?? c.value.length, fim: c.selectionEnd ?? c.value.length };
  }, []);
  /** `padrao`: o campo que recebe quando nenhum foi tocado ainda (no fim do texto) */
  const inserir = useCallback((marca: string, padrao: RefObject<CampoTexto | null>, mudar: (campo: CampoTexto, texto: string) => void) => {
    const alvo = ultimo.current?.campo.isConnected ? ultimo.current : null;
    const campo = alvo?.campo ?? padrao.current;
    if (!campo) return;
    const ini = Math.min(alvo?.ini ?? campo.value.length, campo.value.length), fim = Math.min(alvo?.fim ?? campo.value.length, campo.value.length);
    mudar(campo, campo.value.slice(0, ini) + marca + campo.value.slice(fim));
    const pos = ini + marca.length;
    ultimo.current = { campo, ini: pos, fim: pos };
    // Depois que a gaveta fecha e devolve o foco a quem a abriu
    setTimeout(() => { if (campo.isConnected) { campo.focus(); campo.setSelectionRange(pos, pos); } }, 50);
  }, []);
  return { guardar, inserir };
}

/** Os eventos do campo que guardam a posição do cursor */
export const eventosDoCursor = (guardar: (e: EventoCursor) => void) => ({ onSelect: guardar, onKeyUp: guardar, onClick: guardar, onInput: guardar, onBlur: guardar });

export function BotaoVariaveis({ onClick }: { onClick: () => void }) {
  return (
    <Button type="button" variant="secondary" size="sm" onClick={onClick} data-ver-variaveis>
      <Braces className="w-4 h-4" aria-hidden /> Visualizar as variáveis disponíveis
    </Button>
  );
}

/** "120 / 1000", no canto do campo; perto do fim, em destaque */
export function Contador({ tamanho, limite }: { tamanho: number; limite: number }) {
  return <span className={cn("shrink-0 text-xs tabular-nums text-ink-muted", tamanho > limite && "font-semibold text-atrasado")} data-contador>{tamanho} / {limite}</span>;
}

/**
 * A gaveta "Variáveis disponíveis" (como no Conta Azul): a variável, um exemplo e de onde ela vem, só as que servem
 * para aquele modelo. Clicar insere no texto. `onInserir` ausente: só leitura.
 */
export function GavetaVariaveis({ aberta, onFechar, variaveis, onInserir }: {
  aberta: boolean; onFechar: () => void; variaveis: LinhaVariavel[]; onInserir?: (marca: string) => void;
}) {
  return (
    <Drawer aberto={aberta} onFechar={onFechar} titulo="Variáveis disponíveis" tamanho="media" alteracoesNaoSalvas={false}
      rodape={<Button type="button" onClick={onFechar} data-fechar-variaveis>Fechar</Button>}>
      <div className="space-y-4" data-gaveta-variaveis>
        <div className="space-y-1 text-sm text-ink-muted">
          <p>{TEXTO.oQueE}</p>
          <p>{TEXTO.naoMude}</p>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-surface-alt text-xs text-ink-muted">
            <tr>
              <th scope="col" className="px-3 py-2 text-left font-medium">Variável</th>
              <th scope="col" className="px-3 py-2 text-left font-medium">Exemplo de conteúdo</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-surface-border">
            {variaveis.map((v) => (
              <tr key={v.marca} data-variavel={v.marca}>
                <td className="px-3 py-2.5 align-top w-2/5">
                  {onInserir ? (
                    <button type="button" onClick={() => onInserir(v.marca)} title="Inserir no texto" data-inserir-variavel={v.marca}
                      className="text-left text-acento font-medium break-all hover:underline">{v.marca}</button>
                  ) : <span className="text-ink break-all">{v.marca}</span>}
                </td>
                <td className="px-3 py-2.5 align-top min-w-0">
                  <p className="font-semibold text-ink whitespace-pre-line [overflow-wrap:anywhere]">{v.exemplo}</p>
                  <p className="text-xs text-ink-muted">{v.origem}</p>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Drawer>
  );
}

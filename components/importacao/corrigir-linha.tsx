"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { plural } from "@/lib/texto/plural";
import { colunasDoMotivo, contagemAjustes, type Ajustes } from "@/lib/importacao/ajustes";
import type { ColunaImportacao } from "@/lib/importacao/motor";
import { nomeDaColuna } from "@/lib/importacao/nome-coluna";

export interface LinhaParaCorrigir { linha: number; status: string; erros: string[]; avisos?: string[]; valores: Record<string, string> }
type Correcoes = Record<string, Record<string, string> | null>;

const motivosDe = (l: LinhaParaCorrigir) => (l.status === "erro" ? l.erros : l.status === "fora" ? [] : l.avisos ?? []);

/**
 * Corrigir a linha na própria prévia: os campos que o motivo cita, já preenchidos com o que a planilha traz. A planilha
 * não muda, e a conferência roda de novo com a correção. O mesmo valor errado em várias linhas se corrige de uma vez.
 */
export function CorrigirLinha({ l, colunas, linhas, ocupado, onCorrigir }: {
  l: LinhaParaCorrigir; colunas: readonly ColunaImportacao[];
  /** Todas as da prévia: as que têm o mesmo valor com o mesmo problema */
  linhas: readonly LinhaParaCorrigir[]; ocupado: boolean; onCorrigir: (c: Correcoes) => void;
}) {
  const id = useId();
  const [aberto, setAberto] = useState(false);
  const [todos, setTodos] = useState(false);
  const [digitado, setDigitado] = useState<Record<string, string>>({});
  const [emTodas, setEmTodas] = useState(true);
  const form = useRef<HTMLFormElement>(null);
  // O rodapé fica preso embaixo da janela: o formulário aberto sobe até o Aplicar aparecer
  useEffect(() => { if (aberto) form.current?.scrollIntoView?.({ block: "nearest" }); }, [aberto]);
  const citadas = colunasDoMotivo(motivosDe(l), colunas);
  const erro = l.status === "erro";
  // O aviso sem coluna para preencher (ex.: possível repetido) não tem o que corrigir aqui
  if (!erro && !citadas.length) return null;

  const editaveis = colunas.filter((c) => c.chave !== "id_sistema");
  const campos = todos || !citadas.length ? editaveis : citadas;
  const mudou = Object.entries(digitado).filter(([k, v]) => v !== (l.valores[colunas.find((c) => c.chave === k)!.titulo] ?? ""));
  // As outras linhas com o mesmo valor e o mesmo motivo, no campo que a pessoa mudou
  const iguais = (k: string) => {
    const c = colunas.find((x) => x.chave === k)!, valor = l.valores[c.titulo] ?? "";
    return citadas.includes(c) && valor ? linhas.filter((o) => o.linha !== l.linha && o.status === l.status && o.valores[c.titulo] === valor && colunasDoMotivo(motivosDe(o), [c]).length) : [];
  };
  const repetidas = mudou.map(([k, v]) => ({ k, v, outras: iguais(k) })).filter((x) => x.outras.length);
  const nRepetidas = new Set(repetidas.flatMap((r) => r.outras.map((o) => o.linha))).size;

  function aplicar() {
    const c: Correcoes = { [l.linha]: Object.fromEntries(mudou) };
    if (emTodas) for (const r of repetidas) for (const o of r.outras) c[o.linha] = { ...(c[o.linha] ?? {}), [r.k]: r.v };
    setAberto(false); setDigitado({});
    onCorrigir(c);
  }
  if (!aberto) return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1">
      <button type="button" onClick={() => setAberto(true)} disabled={ocupado} className="text-xs font-medium text-primary-700 hover:underline max-md:py-1.5" data-acao="corrigir-linha">Corrigir</button>
      {erro && <button type="button" onClick={() => onCorrigir({ [l.linha]: null })} disabled={ocupado} className="text-xs font-medium text-ink-muted hover:text-ink hover:underline max-md:py-1.5" data-acao="retirar-linha">Retirar a linha</button>}
    </div>
  );
  return (
    <form ref={form} className="mt-2 scroll-mb-48 rounded-lg border border-surface-border bg-surface-alt/40 p-3 space-y-3" data-corrigir={l.linha}
      onSubmit={(e) => { e.preventDefault(); if (mudou.length && !ocupado) aplicar(); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        {campos.map((c, i) => {
          const comum = { id: `${id}-${c.chave}`, value: digitado[c.chave] ?? l.valores[c.titulo] ?? "", className: "input-base text-sm", "data-corrigir-campo": c.chave, autoFocus: i === 0 };
          const mudar = (v: string) => setDigitado((d) => ({ ...d, [c.chave]: v }));
          return (
            <div key={c.chave}>
              <label htmlFor={comum.id} className="block text-xs font-medium text-ink mb-1">{nomeDaColuna(c.titulo)}</label>
              <input {...comum} onChange={(e) => mudar(e.target.value)} list={c.opcoes ? `${comum.id}-opcoes` : undefined} autoComplete="off" />
              {c.opcoes && <datalist id={`${comum.id}-opcoes`}>{c.opcoes.map((o) => <option key={o} value={o} />)}</datalist>}
            </div>
          );
        })}
      </div>
      {nRepetidas > 0 && (
        <label className="flex items-start gap-2 text-xs text-ink">
          <input type="checkbox" checked={emTodas} onChange={(e) => setEmTodas(e.target.checked)} className="h-4 w-4 accent-primary-600 shrink-0" data-corrigir-iguais={nRepetidas} />
          Aplicar também {nRepetidas === 1 ? "à outra linha" : `às outras ${nRepetidas} linhas`} com o mesmo valor
        </label>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {citadas.length > 0 && !todos && <button type="button" onClick={() => setTodos(true)} className="mr-auto text-xs font-medium text-primary-700 hover:underline" data-acao="todos-os-campos">Todos os campos</button>}
        <Button type="button" variant="secondary" onClick={() => { setAberto(false); setDigitado({}); }}>Cancelar</Button>
        <Button type="submit" disabled={!mudou.length} loading={ocupado} data-acao="aplicar-correcao">Aplicar</Button>
      </div>
    </form>
  );
}

/** O que foi corrigido na tela, com a volta para o que a planilha traz */
export function ResumoAjustes({ ajustes, ocupado, onDesfazer }: { ajustes: Ajustes; ocupado: boolean; onDesfazer: () => void }) {
  const { corrigidas, retiradas } = contagemAjustes(ajustes);
  if (!corrigidas && !retiradas) return null;
  const partes = [corrigidas && plural(corrigidas, "linha corrigida", "linhas corrigidas"), retiradas && plural(retiradas, "linha retirada", "linhas retiradas")].filter(Boolean);
  return (
    <p className="text-xs text-ink-muted" data-resumo-ajustes>
      {partes.join(" e ")} nesta tela. O arquivo não muda.{" "}
      <button type="button" onClick={onDesfazer} disabled={ocupado} className="font-medium text-primary-700 hover:underline" data-acao="desfazer-correcoes">Desfazer correções</button>
    </p>
  );
}

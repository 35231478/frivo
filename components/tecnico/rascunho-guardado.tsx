"use client";

/**
 * O FORMULÁRIO QUE O SISTEMA FECHOU NO MEIO (24/12, antes da equipe de verdade em janeiro). Com pouca memória, o celular
 * encerra o app enquanto a câmera ou o mapa está aberto; a bateria acaba; a versão nova recarrega a página. As respostas
 * e as fotos do equipamento já estavam na fila, mas o que se preenche antes de um "Salvar" (cadastro do equipamento,
 * despesa, pausa, serviço extra, nova OS, recado) vivia só na tela.
 *
 * O que foi preenchido fica no aparelho (IndexedDB, porque leva foto) e volta quando o mesmo formulário abre de novo, com
 * "Começar de novo". Salvar ou fechar o formulário apaga: fechar com o que foi digitado já pergunta "Sair sem salvar?".
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useTecnicoOpcional } from "@/components/tecnico/contexto";
import { useAoSairDaTela } from "@/lib/tecnico/ao-sair-da-tela";

export const PREFIXO_RASCUNHO = "rascunho-tela:";
/** Depois disso o rascunho não serve mais (a OS já andou): some em vez de voltar */
export const VALIDADE_RASCUNHO_MS = 3 * 86_400_000;
const ESPERA_MS = 400;
interface Guardado { valor: Record<string, unknown>; em: number }

/**
 * `campos` são os estados do formulário, sempre com as mesmas chaves; `preenchido`, se há algo digitado; `restaurar`
 * põe os campos de volta. `chave` null desliga (correção de um registro que já existe, formulário só de leitura).
 */
export function useRascunhoGuardado<T extends object>({ chave, campos, preenchido, restaurar }: {
  chave: string | null; campos: T; preenchido: boolean; restaurar: (guardado: T) => void;
}): { recuperado: boolean; esquecer: () => void; dispensar: () => void } {
  const banco = useTecnicoOpcional()?.motor?.banco ?? null;
  const k = chave ? PREFIXO_RASCUNHO + chave : null;
  const [recuperado, setRecuperado] = useState(false);
  const atual = useRef({ campos, preenchido, restaurar });
  atual.current = { campos, preenchido, restaurar };
  // `pronto` só depois de ler: o formulário ainda vazio não pode apagar o que ficou guardado
  const pronto = useRef(false), fim = useRef(false), tem = useRef(false);

  useEffect(() => {
    if (!k || !banco) return;
    let vivo = true;
    void banco.ler<Guardado>(k).catch(() => null).then((g) => {
      if (!vivo) return;
      const serve = !!g?.valor && Date.now() - g.em < VALIDADE_RASCUNHO_MS;
      tem.current = !!g;
      // Quem já começou a digitar antes de a leitura voltar fica com o que digitou
      if (serve && !atual.current.preenchido) { atual.current.restaurar(g!.valor as T); setRecuperado(true); }
      pronto.current = true;
    });
    return () => { vivo = false; };
  }, [k, banco]);

  const apagar = useCallback(() => {
    if (!k || !banco || !tem.current) return;
    tem.current = false;
    void banco.apagar([k]).catch(() => { /* banco fechado: a validade cuida */ });
  }, [k, banco]);
  const guardar = useCallback(() => {
    if (!k || !banco || !pronto.current || fim.current) return;
    if (!atual.current.preenchido) { apagar(); return; }
    tem.current = true;
    // Sem espaço no aparelho: o formulário continua na tela, e o aviso de espaço aparece ao salvar
    void banco.gravar(k, { valor: atual.current.campos, em: Date.now() }).catch(() => { tem.current = false; });
  }, [k, banco, apagar]);

  useEffect(() => {
    const t = setTimeout(guardar, ESPERA_MS);
    return () => clearTimeout(t);
  }, [guardar, preenchido, ...Object.values(campos)]); // eslint-disable-line react-hooks/exhaustive-deps
  useAoSairDaTela(guardar);

  /** Salvou, ou fechou o formulário: nada volta */
  const esquecer = useCallback(() => { fim.current = true; tem.current = true; apagar(); }, [apagar]);
  /** O aviso já cumpriu o papel ("Começar de novo" limpa os campos na própria tela) */
  const dispensar = useCallback(() => setRecuperado(false), []);
  return { recuperado, esquecer, dispensar };
}

/** O formulário terminou por outro caminho (o Concluir lança o que ficou na lista de materiais): nada volta */
export const esquecerRascunho = (banco: { apagar(chaves: string[]): Promise<void> } | null | undefined, chave: string) =>
  void banco?.apagar([PREFIXO_RASCUNHO + chave]).catch(() => { /* banco fechado: a validade cuida */ });

/** A linha no alto do formulário recuperado */
export function AvisoRascunho({ recuperado, aoRecomecar }: { recuperado: boolean; aoRecomecar: () => void }) {
  if (!recuperado) return null;
  return (
    <div role="status" className="flex items-center gap-2 rounded-card border border-surface-border bg-surface-alt pl-3 pr-1 min-h-[48px] text-sm text-ink" data-rascunho-recuperado>
      <p className="min-w-0 flex-1 leading-snug">Preenchimento anterior recuperado.</p>
      <button type="button" onClick={aoRecomecar} data-recomecar className="px-2 min-h-[44px] font-semibold text-primary-700 touch-target">Começar de novo</button>
    </div>
  );
}

"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Tag, X } from "lucide-react";
import { toast } from "@/components/ui/avisos";
import { ETIQUETA_MAX, ETIQUETAS_POR_CLIENTE_MAX, normalizarEtiqueta } from "@/lib/clientes/etiquetas";

/**
 * As etiquetas do cliente na Geral, como no Field: "Adicionar etiquetas" abre o campo (com as etiquetas já usadas na
 * empresa como sugestão), Enter grava na hora; o X da etiqueta tira. Sem "Clientes › Editar", só mostra.
 */
export function EtiquetasCliente({ clienteId, iniciais, podeEditar }: { clienteId: string; iniciais: string[]; podeEditar: boolean }) {
  const router = useRouter();
  const [etiquetas, setEtiquetas] = useState(iniciais);
  const [aberto, setAberto] = useState(false);
  const [texto, setTexto] = useState("");
  const [gravando, setGravando] = useState(false);
  const [sugestoes, setSugestoes] = useState<string[]>([]);
  const campo = useRef<HTMLInputElement>(null);
  const idLista = useId();

  // O que veio do servidor (depois do refresh) vale; a chave evita resetar a cada render com o mesmo conteúdo
  const chaveIniciais = iniciais.join("\u0001");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setEtiquetas(iniciais); }, [chaveIniciais]);
  useEffect(() => {
    if (!aberto) return;
    campo.current?.focus();
    let vivo = true;
    fetch("/api/clientes/etiquetas").then((r) => (r.ok ? r.json() : null)).then((d) => { if (vivo && Array.isArray(d?.etiquetas)) setSugestoes(d.etiquetas); }).catch(() => {});
    return () => { vivo = false; };
  }, [aberto]);

  async function gravar(nova: string[]) {
    setGravando(true);
    try {
      const r = await fetch(`/api/clientes/${clienteId}/etiquetas`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ etiquetas: nova }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok || !Array.isArray(d?.etiquetas)) { toast(d?.erro ?? "Não foi possível gravar as etiquetas. Tente de novo.", "erro"); return false; }
      setEtiquetas(d.etiquetas);
      router.refresh();
      return true;
    } catch { toast("Sem conexão. Tente de novo.", "erro"); return false; } finally { setGravando(false); }
  }

  async function adicionar() {
    const e = normalizarEtiqueta(texto);
    if (!e) { setAberto(false); return; }
    if (etiquetas.some((x) => x.toLocaleLowerCase("pt-BR") === e.toLocaleLowerCase("pt-BR"))) { setTexto(""); return; }
    if (await gravar([...etiquetas, e])) setTexto("");
  }

  const livres = sugestoes.filter((s) => !etiquetas.some((x) => x.toLocaleLowerCase("pt-BR") === s.toLocaleLowerCase("pt-BR")));
  if (!podeEditar && !etiquetas.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2" data-etiquetas-cliente>
      {etiquetas.map((e) => (
        <span key={e} className="inline-flex items-center gap-1 h-7 pl-2.5 pr-1.5 rounded-full bg-primary-50 border border-primary-200 text-xs font-semibold text-primary-800" data-etiqueta={e}>
          <Tag className="w-3 h-3" aria-hidden /> {e}
          {podeEditar && (
            <button type="button" onClick={() => void gravar(etiquetas.filter((x) => x !== e))} disabled={gravando}
              className="p-0.5 rounded-full hover:bg-primary-100 disabled:opacity-50" aria-label={`Remover a etiqueta ${e}`} title={`Tirar a etiqueta ${e}`} data-tirar-etiqueta={e}>
              <X className="w-3 h-3" aria-hidden />
            </button>
          )}
        </span>
      ))}
      {podeEditar && (aberto ? (
        // Sem formulário próprio: o bloco fica dentro do formulário do cliente (form dentro de form não vale). Enter grava aqui.
        <div className="inline-flex items-center gap-1.5" role="group" aria-label="Adicionar etiqueta">
          <input ref={campo} value={texto} onChange={(ev) => setTexto(ev.target.value)} list={idLista} maxLength={ETIQUETA_MAX} disabled={gravando}
            onKeyDown={(ev) => {
              if (ev.key === "Enter") { ev.preventDefault(); void adicionar(); }
              if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); setAberto(false); setTexto(""); }
            }}
            placeholder="Nova etiqueta" aria-label="Nova etiqueta" data-campo-etiqueta
            className="h-8 w-48 rounded-lg border border-surface-border px-2.5 text-sm focus:outline-none focus:border-primary-500" />
          <datalist id={idLista}>{livres.map((s) => <option key={s} value={s} />)}</datalist>
          <button type="button" onClick={() => void adicionar()} disabled={gravando || !texto.trim()} className="h-8 px-2.5 rounded-lg bg-primary-600 text-white text-xs font-semibold disabled:opacity-50" data-gravar-etiqueta>Adicionar</button>
          <button type="button" onClick={() => { setAberto(false); setTexto(""); }} className="h-8 px-2 rounded-lg text-xs font-semibold text-ink-muted hover:bg-surface-page">Fechar</button>
        </div>
      ) : etiquetas.length < ETIQUETAS_POR_CLIENTE_MAX && (
        <button type="button" onClick={() => setAberto(true)} data-adicionar-etiquetas
          className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-primary-200 text-primary-700 text-xs font-semibold hover:bg-primary-50">
          <Plus className="w-3.5 h-3.5" aria-hidden /> Adicionar etiquetas
        </button>
      ))}
    </div>
  );
}

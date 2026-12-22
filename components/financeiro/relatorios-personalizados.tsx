"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { BookmarkPlus, Pencil, Trash2 } from "lucide-react";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { Modal } from "@/components/ui/modal";
import { confirmar, toast } from "@/components/ui/avisos";
import { Dica } from "@/components/ui/dica";
import type { GrupoRelatorios } from "@/lib/financeiro/relatorios";
import {
  AJUDA_SALVAR_PERSONALIZADO, CHAVE_PERSONALIZADOS, TITULO_SALVAR_PERSONALIZADO, VAZIO_PERSONALIZADOS, excluirPersonalizado, hrefDoFiltro,
  lerPersonalizados, personalizadosVisiveis, renomearPersonalizado, salvarPersonalizado, type Personalizado,
} from "@/lib/financeiro/relatorios-personalizados";

/** A lista de personalizados da pessoa: o navegador na hora, o servidor (preferências) como a fonte; grava nos dois */
export function usePersonalizados() {
  const { usuarioId } = usePermissoes();
  const local = usuarioId ? `frivo:${CHAVE_PERSONALIZADOS}:${usuarioId}` : `frivo:${CHAVE_PERSONALIZADOS}`;
  const [itens, setItens] = useState<Personalizado[]>([]);
  useEffect(() => {
    try { const raw = localStorage.getItem(local); if (raw) setItens(lerPersonalizados(JSON.parse(raw)).itens); } catch { /* sem storage */ }
    let vivo = true;
    fetch(`/api/preferencias/${CHAVE_PERSONALIZADOS}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j: { valor?: unknown } | null) => {
      if (!vivo || !j?.valor) return;
      const lidos = lerPersonalizados(j.valor).itens;
      setItens(lidos);
      try { localStorage.setItem(local, JSON.stringify({ itens: lidos })); } catch { /* sem storage */ }
    }).catch(() => {});
    return () => { vivo = false; };
  }, [local]);
  const gravar = useCallback(async (prox: Personalizado[]) => {
    setItens(prox);
    try { localStorage.setItem(local, JSON.stringify({ itens: prox })); } catch { /* sem storage */ }
    const r = await fetch(`/api/preferencias/${CHAVE_PERSONALIZADOS}`, {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itens: prox }),
    }).catch(() => null);
    return !!r?.ok;
  }, [local]);
  return { itens, gravar };
}

const novoId = () => `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** O diálogo do nome (salvar e editar) */
function DialogoNome({ aberto, titulo, inicial, onFechar, onSalvar, ajuda }: {
  aberto: boolean; titulo: string; inicial: string; onFechar: () => void; onSalvar: (nome: string) => Promise<void>; ajuda?: string;
}) {
  const [nome, setNome] = useState(inicial);
  const [salvando, setSalvando] = useState(false);
  useEffect(() => { if (aberto) setNome(inicial); }, [aberto, inicial]);
  const valido = nome.trim().length > 0 && nome.trim().length <= 80;
  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo={titulo} tamanho="sm">
      <form className="space-y-4" data-dialogo-personalizado
        onSubmit={async (e) => { e.preventDefault(); if (!valido || salvando) return; setSalvando(true); await onSalvar(nome.trim()); setSalvando(false); }}>
        {ajuda && <p className="text-sm text-ink-muted">{ajuda}</p>}
        <label className="block text-sm font-medium text-ink">
          Nome
          <input autoFocus value={nome} maxLength={80} onChange={(e) => setNome(e.target.value)} className="input-base w-full mt-1" data-nome-personalizado />
        </label>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onFechar}>Cancelar</button>
          <button type="submit" className="btn-primary" disabled={!valido || salvando} data-salvar-personalizado>Salvar</button>
        </div>
      </form>
    </Modal>
  );
}

/**
 * "Salvar filtros", no topo do relatório aberto: guarda o endereço de agora (o caminho e os filtros, sem a página) com
 * um nome, na aba Personalizados. O mesmo nome troca os filtros do que já existe.
 */
export function SalvarPersonalizado({ nome }: { nome: string }) {
  const { itens, gravar } = usePersonalizados();
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setAberto(true)} data-abrir-salvar-personalizado title={AJUDA_SALVAR_PERSONALIZADO}
        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink-muted hover:bg-surface-alt transition-colors">
        <BookmarkPlus className="w-4 h-4" aria-hidden /> Salvar filtros
      </button>
      <DialogoNome aberto={aberto} titulo={TITULO_SALVAR_PERSONALIZADO} inicial={nome} ajuda={AJUDA_SALVAR_PERSONALIZADO} onFechar={() => setAberto(false)}
        onSalvar={async (n) => {
          const href = hrefDoFiltro(window.location.pathname, window.location.search);
          const ok = await gravar(salvarPersonalizado(itens, { nome: n, href }, novoId(), new Date()));
          setAberto(false);
          toast(ok ? "Salvo em Relatórios › Personalizados" : "Não foi possível salvar. Tente de novo.", ok ? "sucesso" : "erro");
        }} />
    </>
  );
}

/** A aba Personalizados: cada um abre o relatório com os filtros dele; Editar troca o nome; Excluir tira da lista */
export function AbaPersonalizados({ grupos, itens, gravar }: { grupos: GrupoRelatorios[]; itens: Personalizado[]; gravar: (p: Personalizado[]) => Promise<boolean> }) {
  const lista = personalizadosVisiveis(grupos, itens);
  const [editando, setEditando] = useState<Personalizado | null>(null);
  if (lista.length === 0) return <p className="px-2 py-10 text-center text-sm text-ink-muted" data-personalizados-vazio>{VAZIO_PERSONALIZADOS}</p>;
  return (
    <>
      <ul className="mt-4 rounded-card border border-surface-border divide-y divide-surface-border" data-lista-personalizados>
        {lista.map((p) => (
          <li key={p.id} className="flex items-center gap-3 px-3 py-2.5 hover:bg-surface-alt/40" data-personalizado={p.id}>
            <div className="min-w-0 flex-1">
              <Link href={p.href} className="text-sm font-medium text-ink hover:text-acento hover:underline" data-abrir-personalizado>{p.nome}</Link>
              <p className="text-xs text-ink-muted sm:truncate">{p.relatorio} · {p.resumo}</p>
            </div>
            <button type="button" onClick={() => setEditando(p)} data-editar-personalizado aria-label={`Editar o nome de ${p.nome}`} title="Editar"
              className="p-1.5 rounded-md text-ink-muted hover:text-ink hover:bg-surface-alt"><Pencil className="w-4 h-4" aria-hidden /></button>
            <button type="button" data-excluir-personalizado aria-label={`Excluir ${p.nome}`} title="Excluir"
              onClick={async () => {
                if (!(await confirmar({ titulo: "Excluir relatório personalizado", mensagem: `Excluir "${p.nome}"? O relatório de origem continua no catálogo.`, confirmarTexto: "Excluir", perigo: true }))) return;
                const ok = await gravar(excluirPersonalizado(itens, p.id));
                if (!ok) toast("Não foi possível excluir. Tente de novo.", "erro");
              }}
              className="p-1.5 rounded-md text-ink-muted hover:text-atrasado hover:bg-surface-alt"><Trash2 className="w-4 h-4" aria-hidden /></button>
          </li>
        ))}
      </ul>
      <p className="mt-2 flex items-center gap-1.5 text-xs text-ink-muted">
        Os personalizados são de cada usuário: só quem salvou vê.
        <Dica rotulo="Como criar um personalizado" texto={AJUDA_SALVAR_PERSONALIZADO} />
      </p>
      <DialogoNome aberto={!!editando} titulo="Editar relatório personalizado" inicial={editando?.nome ?? ""} onFechar={() => setEditando(null)}
        onSalvar={async (n) => {
          if (!editando) return;
          const ok = await gravar(renomearPersonalizado(itens, editando.id, n));
          setEditando(null);
          if (!ok) toast("Não foi possível salvar. Tente de novo.", "erro");
        }} />
    </>
  );
}

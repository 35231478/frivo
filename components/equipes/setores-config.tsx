"use client";

/**
 * CHAT-2 (PR B) — Equipes › App do colaborador › Conversas › Setores: os setores da conversa (Financeiro, RH…). Cada
 * setor é uma fila à parte no Chat do app: nome (até 30), imagem (como a da conversa), ativo e quem atende. A ordem
 * da lista é a do app. Setor nunca se apaga: desmarcar "Ativo" deixa a conversa só para leitura.
 */
import { useRef } from "react";
import { ArrowDown, ArrowUp, ImagePlus, Plus, Trash2, Users, X } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { NOME_SETOR_MAX, SETORES_MAX, type SetorEdicao, type SetoresConfig } from "@/lib/chat/setores";
import { prepararImagemConversa } from "@/lib/chat/imagem-conversa-cliente";
import { cn } from "@/lib/utils";

let seq = 0;
const novaChave = () => `novo-${++seq}`;

export function SetoresConfigSecao({ valor, onValor, onErro }: { valor: SetoresConfig; onValor: (v: SetoresConfig) => void; onErro: (erro: string) => void }) {
  const arquivo = useRef<HTMLInputElement>(null);
  const alvoImagem = useRef<string | null>(null);
  const muda = (chave: string, m: Partial<SetorEdicao>) => onValor({ ...valor, setores: valor.setores.map((s) => (s.chave === chave ? { ...s, ...m } : s)) });
  function mover(i: number, d: -1 | 1) {
    const l = [...valor.setores];
    [l[i], l[i + d]] = [l[i + d], l[i]];
    onValor({ ...valor, setores: l });
  }
  async function escolher(f: File | undefined) {
    const chave = alvoImagem.current;
    if (!f || !chave) return;
    const r = await prepararImagemConversa(f);
    if (!r.ok) { onErro(r.erro); return; }
    onErro("");
    muda(chave, { imagem: r.imagem, imagemNova: r.imagem });
  }
  const nomeDe = (id: string) => valor.pessoas.find((p) => p.id === id)?.nome ?? "Pessoa";
  return (
    <div className="space-y-3 border-t border-surface-border pt-5 mt-5" data-secao-setores>
      <h3 className="text-base font-semibold text-ink flex items-center gap-1.5">Setores
        <Dica rotulo="Setores" texto="Cada setor (Financeiro, RH…) vira uma conversa à parte no Chat do app, na ordem desta lista. Só quem atende o setor e o administrador leem; o resto do escritório e o líder da equipe não. Setor não se apaga: inativo, a conversa fica só para leitura." />
      </h3>
      <input ref={arquivo} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" data-arquivo-setor
        aria-label="Imagem do setor" tabIndex={-1}
        onChange={(e) => { void escolher(e.target.files?.[0]); e.target.value = ""; }} />
      {!valor.setores.length && <p className="text-sm text-ink-muted" data-sem-setores>Nenhum setor. Sem setores, o Chat do app tem só a conversa com o escritório.</p>}
      <ul className="space-y-3">
        {valor.setores.map((s, i) => {
          const livres = valor.pessoas.filter((p) => !s.atendentes.includes(p.id));
          return (
            <li key={s.chave} className={cn("rounded-card border border-surface-border p-3 space-y-3", !s.ativo && "bg-surface-page")} data-setor={s.id ?? "novo"}>
              <div className="flex items-center gap-3">
                <button type="button" onClick={() => { alvoImagem.current = s.chave; arquivo.current?.click(); }} aria-label={`Imagem do setor ${s.nome || "novo"}`} title="Escolher imagem"
                  className="shrink-0 w-12 h-12 rounded-full overflow-hidden bg-primary-50 text-primary-700 inline-flex items-center justify-center border border-surface-border" data-imagem-setor={s.imagem ? "imagem" : "icone"}>
                  {s.imagem
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={s.imagem} alt="" className="w-full h-full object-cover" />
                    : <ImagePlus className="w-5 h-5" aria-hidden />}
                </button>
                <label className="flex-1 min-w-0">
                  <span className="sr-only">Nome do setor</span>
                  <input value={s.nome} onChange={(e) => muda(s.chave, { nome: e.target.value.slice(0, NOME_SETOR_MAX) })} maxLength={NOME_SETOR_MAX} placeholder="Ex.: Financeiro" data-nome-setor
                    className="w-full rounded-lg border border-surface-border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/40" />
                </label>
                <div className="shrink-0 flex flex-col">
                  <button type="button" onClick={() => mover(i, -1)} disabled={i === 0} aria-label="Subir" title="Subir" data-subir-setor className="p-1 text-ink-muted disabled:opacity-30"><ArrowUp className="w-4 h-4" /></button>
                  <button type="button" onClick={() => mover(i, 1)} disabled={i === valor.setores.length - 1} aria-label="Descer" title="Descer" data-descer-setor className="p-1 text-ink-muted disabled:opacity-30"><ArrowDown className="w-4 h-4" /></button>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <div className="min-w-[10rem]" data-ativo-setor>
                  <ToggleSwitch checked={s.ativo} onChange={(v) => muda(s.chave, { ativo: v })} label="Ativo" />
                </div>
                {s.imagem && (
                  <button type="button" onClick={() => muda(s.chave, { imagem: null, imagemNova: null })} className="inline-flex items-center gap-1 text-xs font-semibold text-ink-muted" data-tirar-imagem-setor>
                    <Trash2 className="w-3.5 h-3.5" aria-hidden /> Tirar a imagem
                  </button>
                )}
                {/* O setor novo ainda não salvo pode sair da lista (o salvo, só inativar) */}
                {!s.id && (
                  <button type="button" onClick={() => onValor({ ...valor, setores: valor.setores.filter((x) => x.chave !== s.chave) })} className="inline-flex items-center gap-1 text-xs font-semibold text-ink-muted" data-desistir-setor>
                    <X className="w-3.5 h-3.5" aria-hidden /> Desistir
                  </button>
                )}
              </div>
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-ink flex items-center gap-1"><Users className="w-3.5 h-3.5" aria-hidden /> Quem atende</p>
                <div className="flex flex-wrap gap-1.5" data-atendentes>
                  {s.atendentes.map((id) => (
                    <span key={id} className="inline-flex items-center gap-1 rounded-full bg-primary-50 text-primary-700 text-xs font-semibold pl-2.5 pr-1 py-0.5" data-atendente={id}>
                      {nomeDe(id)}
                      <button type="button" onClick={() => muda(s.chave, { atendentes: s.atendentes.filter((x) => x !== id) })} aria-label={`Tirar ${nomeDe(id)}`} className="p-0.5"><X className="w-3 h-3" /></button>
                    </span>
                  ))}
                  {!s.atendentes.length && <span className="text-xs text-ink-muted">Ninguém ainda: só o administrador vê este setor.</span>}
                </div>
                {livres.length > 0 && (
                  <select value="" onChange={(e) => { if (e.target.value) muda(s.chave, { atendentes: [...s.atendentes, e.target.value] }); }} aria-label="Adicionar quem atende" data-adicionar-atendente
                    className="rounded-lg border border-surface-border bg-white px-2.5 py-1.5 text-sm text-ink">
                    <option value="">Adicionar quem atende…</option>
                    {livres.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                  </select>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {valor.setores.length < SETORES_MAX && (
        <button type="button" onClick={() => onValor({ ...valor, setores: [...valor.setores, { chave: novaChave(), nome: "", ativo: true, imagem: null, atendentes: [] }] })} data-novo-setor
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-700 touch-target">
          <Plus className="w-4 h-4" aria-hidden /> Novo setor
        </button>
      )}
    </div>
  );
}

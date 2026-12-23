"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BookmarkPlus, Pencil, Trash2 } from "lucide-react";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { Modal } from "@/components/ui/modal";
import { confirmar, toast } from "@/components/ui/avisos";
import { Dica } from "@/components/ui/dica";
import { chavePersonalizado, MSG_PERSONALIZADO, NOME_MAX, urlParaSalvar, type LinhaPersonalizado } from "@/lib/financeiro/relatorios-personalizados";
import { EstrelaDaLista } from "@/components/financeiro/estrela-da-lista";

export const API_PERSONALIZADOS = "/api/financeiro/relatorios/personalizados";
const API = API_PERSONALIZADOS;
export const SEM_CONEXAO = "Sem conexão. Tente de novo.";

/** O diálogo do nome: Salvar filtros (com a escolha do período) e Editar (só o nome) */
function DialogoNome({ aberto, titulo, inicial, onFechar, onSalvar, ajuda, comPeriodo }: {
  aberto: boolean; titulo: string; inicial: string; onFechar: () => void; ajuda?: string; comPeriodo?: boolean;
  onSalvar: (nome: string, periodoAtual: boolean) => Promise<string | null>;
}) {
  const [nome, setNome] = useState(inicial);
  const [periodoAtual, setPeriodoAtual] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => { if (aberto) { setNome(inicial); setPeriodoAtual(true); setErro(null); } }, [aberto, inicial]);
  const valido = nome.trim().length > 0 && nome.trim().length <= NOME_MAX;
  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo={titulo} tamanho="sm">
      <form className="space-y-4" data-dialogo-personalizado
        onSubmit={async (e) => {
          e.preventDefault();
          if (!valido || salvando) return;
          setSalvando(true);
          setErro(await onSalvar(nome.trim(), periodoAtual));
          setSalvando(false);
        }}>
        {ajuda && <p className="text-sm text-ink-muted">{ajuda}</p>}
        <label className="block text-sm font-medium text-ink">
          Nome
          <input autoFocus value={nome} maxLength={NOME_MAX} onChange={(e) => { setNome(e.target.value); setErro(null); }} className="input-base w-full mt-1" data-nome-personalizado />
        </label>
        {comPeriodo && (
          <label className="flex items-start gap-2 text-sm text-ink cursor-pointer">
            <input type="checkbox" checked={periodoAtual} onChange={(e) => setPeriodoAtual(e.target.checked)} className="mt-0.5" data-personalizado-periodo />
            <span>{MSG_PERSONALIZADO.periodoAtual}<span className="block text-ink-muted">{MSG_PERSONALIZADO.periodoAtualDica}</span></span>
          </label>
        )}
        {erro && <p className="text-sm text-atrasado" role="alert">{erro}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onFechar}>Cancelar</button>
          <button type="submit" className="btn-primary" disabled={!valido || salvando} data-salvar-personalizado>Salvar</button>
        </div>
      </form>
    </Modal>
  );
}

async function postar(corpo: object): Promise<{ ok: boolean; status: number; d: { id?: string; erro?: string; podeSubstituir?: boolean; substituido?: boolean } }> {
  const r = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  return { ok: r.ok, status: r.status, d: await r.json().catch(() => ({})) };
}

/**
 * "Salvar filtros", ao lado do título do relatório aberto (o jeito do Conta Azul): guarda a tela com os filtros de
 * agora e um nome na aba Personalizados, para a empresa. Um nome que já existe troca os filtros dele, depois de
 * perguntar (só para quem criou ou o administrador).
 */
export function SalvarPersonalizado({ nome, rotulo = MSG_PERSONALIZADO.botao, principal, aoSalvar }: {
  nome: string; rotulo?: string;
  /** O botão principal da edição do relatório */
  principal?: boolean;
  aoSalvar?: (id: string) => void;
}) {
  const { somenteLeitura } = usePermissoes();
  const [aberto, setAberto] = useState(false);
  if (somenteLeitura) return null;
  return (
    <>
      <button type="button" onClick={() => setAberto(true)} data-abrir-salvar-personalizado title={MSG_PERSONALIZADO.ajuda}
        className={principal ? "btn-primary text-sm" : "inline-flex items-center gap-1.5 whitespace-nowrap max-sm:min-h-11 px-3 py-2 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink-muted hover:bg-surface-alt transition-colors"}>
        {!principal && <BookmarkPlus className="w-4 h-4" aria-hidden />} {rotulo}
      </button>
      <DialogoNome aberto={aberto} titulo={MSG_PERSONALIZADO.titulo} inicial={nome} ajuda={MSG_PERSONALIZADO.ajuda} comPeriodo onFechar={() => setAberto(false)}
        onSalvar={async (n, periodoAtual) => {
          const url = urlParaSalvar(window.location.pathname, window.location.search, periodoAtual);
          try {
            let r = await postar({ nome: n, url, periodoAtual });
            if (r.status === 409 && r.d.podeSubstituir) {
              if (!(await confirmar({ titulo: MSG_PERSONALIZADO.titulo, mensagem: MSG_PERSONALIZADO.substituir, confirmarTexto: "Trocar os filtros" }))) return null;
              r = await postar({ nome: n, url, periodoAtual, substituir: true });
            }
            if (!r.ok) return r.d.erro ?? "Não foi possível salvar. Tente de novo.";
            setAberto(false);
            toast(r.d.substituido ? MSG_PERSONALIZADO.atualizado : MSG_PERSONALIZADO.salvo);
            if (r.d.id) aoSalvar?.(r.d.id);
            return null;
          } catch { return SEM_CONEXAO; }
        }} />
    </>
  );
}

/**
 * A aba Personalizados: os da empresa cujo relatório de base a pessoa abre. Cada um abre a tela com os filtros dele;
 * Editar troca o nome e Excluir tira da lista (quem criou ou o administrador).
 */
export function ListaPersonalizados({ linhas, somenteLeitura, favoritos, alternar }: {
  linhas: LinhaPersonalizado[]; somenteLeitura: boolean; favoritos: string[]; alternar: (id: string) => void;
}) {
  const router = useRouter();
  const [editando, setEditando] = useState<LinhaPersonalizado | null>(null);

  async function excluir(l: LinhaPersonalizado) {
    if (!(await confirmar({ titulo: "Excluir relatório personalizado", mensagem: MSG_PERSONALIZADO.excluirPergunta, confirmarTexto: "Excluir", perigo: true }))) return;
    try {
      const r = await fetch(`${API}/${l.id}`, { method: "DELETE" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível excluir. Tente de novo.", "erro"); return; }
      toast(MSG_PERSONALIZADO.excluido);
      router.refresh();
    } catch { toast(SEM_CONEXAO, "erro"); }
  }

  if (linhas.length === 0) return <p className="px-2 py-10 text-center text-sm text-ink-muted" data-personalizados-vazio>{MSG_PERSONALIZADO.vazio}</p>;
  return (
    <>
      <ul className="mt-4 rounded-card border border-surface-border divide-y divide-surface-border" data-lista-personalizados>
        {linhas.map((l) => (
          <li key={l.id} className="flex items-center gap-3 px-3 py-2.5 hover:bg-surface-alt/40" data-personalizado={l.id}>
            <div className="min-w-0 flex-1">
              <Link href={l.href} className="text-sm font-medium text-ink hover:text-acento hover:underline" data-abrir-personalizado>{l.nome}</Link>
              <p className="text-xs text-ink-muted sm:truncate">
                {l.relatorioNome} · {l.resumo}{l.criadoPor ? ` · por ${l.criadoPor}` : ""}
              </p>
            </div>
            {l.podeAlterar && !somenteLeitura && (
              <>
                <button type="button" onClick={() => setEditando(l)} data-editar-personalizado aria-label={`Editar o nome de ${l.nome}`} title="Editar"
                  className="p-1.5 rounded-md text-ink-muted hover:text-ink hover:bg-surface-alt"><Pencil className="w-4 h-4" aria-hidden /></button>
                <button type="button" onClick={() => void excluir(l)} data-excluir-personalizado aria-label={`Excluir ${l.nome}`} title="Excluir"
                  className="p-1.5 rounded-md text-ink-muted hover:text-atrasado hover:bg-surface-alt"><Trash2 className="w-4 h-4" aria-hidden /></button>
              </>
            )}
            <EstrelaDaLista id={chavePersonalizado(l.id)} nome={l.nome} favorito={favoritos.includes(chavePersonalizado(l.id))} alternar={alternar} />
          </li>
        ))}
      </ul>
      <p className="mt-2 flex items-center gap-1.5 text-xs text-ink-muted">
        Os personalizados são da empresa; só quem criou ou um administrador muda.
        <Dica rotulo="Como criar um personalizado" texto={MSG_PERSONALIZADO.vazio} />
      </p>
      <DialogoNome aberto={!!editando} titulo="Editar relatório personalizado" inicial={editando?.nome ?? ""} onFechar={() => setEditando(null)}
        onSalvar={async (n) => {
          if (!editando) return null;
          try {
            const r = await fetch(`${API}/${editando.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome: n }) });
            const d = await r.json().catch(() => ({}));
            if (!r.ok) return d.erro ?? "Não foi possível salvar. Tente de novo.";
            setEditando(null);
            toast(MSG_PERSONALIZADO.renomeado);
            router.refresh();
            return null;
          } catch { return SEM_CONEXAO; }
        }} />
    </>
  );
}

"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Search } from "lucide-react";
import { cn, formatarMoeda } from "@/lib/utils";
import { PLANILHA, valorSemMoeda } from "@/lib/planilha";
import { tipoNaLista } from "@/lib/financeiro/contas-financeiras";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { Input } from "@/components/ui/input";
import { StatusPill } from "@/components/ui/status-pill";
import { confirmar, toast } from "@/components/ui/avisos";
import type { ItemCadastroTela } from "@/components/cadastros/cadastro-padrao";
import { EditorContaFinanceira } from "@/components/cadastros/editores/editor-conta-financeira";

/** Uma conta da lista (lib/financeiro/contas-financeiras-server › ContaFinanceiraTela) */
export type ContaDaLista = ItemCadastroTela & {
  bancoNome: string; tipo: string | null; saldo: number; padrao: boolean;
  contaPagamentoId: string | null;
  /** Parte 7: só quando a conta já teve extrato importado */
  conciliacao?: { pendencias: number } | null;
};

export interface ContasFinanceirasViewProps {
  contas: ContaDaLista[];
  emBranco: number;
  total: number;
  /** Criar, editar, excluir e inativar (Fluxo de caixa ou Configurações › gerenciar) */
  podeEditar: boolean;
  /** Abrir o detalhe da conta (o extrato: permissão Fluxo de caixa) */
  podeVerDetalhe: boolean;
  hoje: string;
}

type Ordem = { col: "banco" | "nome"; dir: "asc" | "desc" } | null;

/** Sem diferença de acento nem de maiúscula (a busca pelo nome) */
const simples = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Contas financeiras (docs/fluxo-extrato/proposta.md, Parte 6): a lista do Conta Azul, na ordem dele. Banco, Nome da
 * conta, Tipo de conta, Conciliações e Extrato bancário (Parte 7), Saldo atual (o que o Frivo já mostrava, pergunta 7),
 * Editar e Excluir; no fim, "(Em branco)" e "Saldo de todas as contas". As inativas ficam na aba ao lado (o Frivo já tinha), com Reativar.
 */
export function ContasFinanceirasView({ contas, emBranco, total, podeEditar, podeVerDetalhe, hoje }: ContasFinanceirasViewProps) {
  const router = useRouter();
  const [busca, setBusca] = useState("");
  const [aba, setAba] = useState<"ativas" | "inativas">("ativas");
  const [ordem, setOrdem] = useState<Ordem>(null);
  const [editando, setEditando] = useState<ContaDaLista | "nova" | null>(null);

  const ativas = contas.filter((c) => c.ativo);
  const inativas = contas.filter((c) => !c.ativo);
  const linhas = useMemo(() => {
    const q = simples(busca.trim());
    const base = (aba === "ativas" ? ativas : inativas).filter((c) => !q || simples(c.nome).includes(q));
    if (!ordem) return base;
    const k = (c: ContaDaLista) => simples(ordem.col === "banco" ? c.bancoNome : c.nome);
    return [...base].sort((a, b) => (ordem.dir === "asc" ? 1 : -1) * k(a).localeCompare(k(b), "pt-BR"));
  }, [ativas, inativas, aba, busca, ordem]);

  const atualizar = () => router.refresh();
  const hrefDetalhe = (c: ContaDaLista) => (podeVerDetalhe ? `/financeiro/contas-financeiras/${c.id}` : undefined);

  async function excluir(c: ContaDaLista) {
    if (!(await confirmar({ mensagem: `Excluir a conta “${c.nome}”?`, perigo: true, confirmarTexto: "Excluir", cancelarTexto: "Voltar" }))) return;
    const res = await fetch(`/api/contas-bancarias/${encodeURIComponent(c.id)}`, { method: "DELETE" }).catch(() => null);
    if (res?.ok) { toast("Conta excluída."); atualizar(); return; }
    const erro = (await res?.json().catch(() => null))?.erro ?? "Não foi possível excluir a conta.";
    // Com movimento, a conta não se exclui: o motivo e a saída de hoje, inativar
    if (res?.status === 409 && /Inative/.test(erro)) {
      if (!(await confirmar({ titulo: "Não dá para excluir", mensagem: erro, confirmarTexto: "Inativar", cancelarTexto: "Voltar" }))) return;
      await mudarAtivo(c, false);
      return;
    }
    toast(erro, "erro");
  }

  async function mudarAtivo(c: ContaDaLista, ativo: boolean) {
    const res = await fetch(`/api/cadastros/contas-bancarias/${encodeURIComponent(c.id)}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ativo }),
    }).catch(() => null);
    if (!res?.ok) { toast((await res?.json().catch(() => null))?.erro ?? "Não foi possível mudar a conta.", "erro"); return; }
    toast(ativo ? "Conta reativada." : "Conta inativada.");
    atualizar();
  }

  const botao = "inline-flex items-center px-3 py-1.5 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink hover:bg-surface-alt transition-colors";
  const Acoes = ({ c }: { c: ContaDaLista }) => !podeEditar ? null : (
    <div className="flex items-center justify-end gap-2 ml-auto">
      <button type="button" className={botao} onClick={(e) => { e.preventDefault(); e.stopPropagation(); setEditando(c); }} data-editar-conta={c.id}>Editar</button>
      {c.ativo
        ? <button type="button" className={botao} onClick={(e) => { e.preventDefault(); e.stopPropagation(); void excluir(c); }} data-excluir-conta={c.id}>Excluir</button>
        : <button type="button" className={botao} onClick={(e) => { e.preventDefault(); e.stopPropagation(); void mudarAtivo(c, true); }} data-reativar-conta={c.id}>Reativar</button>}
    </div>
  );
  const Nome = ({ c }: { c: ContaDaLista }) => (
    <span className="inline-flex items-center gap-2 min-w-0">
      <span className="truncate">{c.nome}</span>
      {c.padrao && <StatusPill tom="acento" tamanho="sm" data-padrao>Padrão</StatusPill>}
    </span>
  );
  /** Conciliações: as pendências do extrato importado (vazio enquanto a conta nunca importou) */
  const Conciliacoes = ({ c }: { c: ContaDaLista }) => !c.conciliacao ? <span className={PLANILHA.apagado}>—</span> : c.conciliacao.pendencias > 0
    ? <StatusPill tom="atencao" tamanho="sm" data-pendencias={c.conciliacao.pendencias}>{c.conciliacao.pendencias} {c.conciliacao.pendencias === 1 ? "pendência" : "pendências"}</StatusPill>
    : <StatusPill tom="ok" tamanho="sm" data-pendencias={0}>Sem pendências</StatusPill>;
  /** Extrato bancário: "Importar" abre o detalhe da conta já com a janela de importar */
  const Importar = ({ c }: { c: ContaDaLista }) => !podeVerDetalhe || !c.ativo ? null : (
    <Link href={`/financeiro/contas-financeiras/${c.id}?aba=pendentes&importar=1`} onClick={(e) => e.stopPropagation()} data-importar-extrato={c.id}
      className="text-sm font-medium text-primary-600 hover:underline">Importar</Link>
  );
  const saldoCls = (v: number) => (v < 0 ? "text-atrasado" : "text-ink");

  const abaBotao = (id: "ativas" | "inativas", rotulo: string, n: number) => (
    <button type="button" role="tab" aria-selected={aba === id} onClick={() => setAba(id)} data-aba-contas={id}
      className={cn("px-3 py-1.5 text-sm rounded-md transition-colors", aba === id ? "bg-white shadow-sm text-ink font-medium" : "text-ink-muted hover:text-ink")}>
      {rotulo} <span className="tabular-nums text-ink-subtle">{n}</span>
    </button>
  );

  return (
    <div className="space-y-3" data-contas-financeiras>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h1 className="page-title">Contas financeiras</h1>
        {podeEditar && (
          <button type="button" onClick={() => setEditando("nova")} data-nova-conta
            className="inline-flex items-center gap-2 bg-primary-500 hover:bg-primary-600 text-white px-4 py-2 rounded-lg text-sm font-semibold transition-all shadow-sm">
            <Plus className="w-4 h-4" /> Nova conta financeira
          </button>
        )}
      </div>

      <div className="card overflow-hidden">
        <div className="flex items-end justify-between gap-3 flex-wrap p-4">
          <label className="block w-full sm:w-80">
            <span className="block text-sm font-medium text-ink mb-1">Pesquise pelo nome da conta</span>
            <span className="relative block">
              <Search className="w-4 h-4 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2" aria-hidden />
              <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome da conta" className="pl-9" data-busca-contas />
            </span>
          </label>
          {inativas.length > 0 && (
            <div role="tablist" aria-label="Situação das contas" className="inline-flex gap-1 p-1 rounded-lg bg-surface-alt">
              {abaBotao("ativas", "Ativas", ativas.length)}
              {abaBotao("inativas", "Inativas", inativas.length)}
            </div>
          )}
        </div>

        {linhas.length === 0 ? (
          <p className="text-sm text-ink-muted text-center py-10 border-t border-surface-border" data-lista-vazia>
            {busca.trim() ? "Nenhuma conta com este nome" : aba === "ativas" ? "Nenhuma conta cadastrada" : "Nenhuma conta inativa"}
          </p>
        ) : (
          <TabelaPro
            tela="contas-financeiras"
            atributos={{ "data-tabela-contas": true }}
            ordenacao={{
              ativa: ordem?.col ?? null, dir: ordem?.dir ?? "asc",
              onOrdenar: (k) => setOrdem((o) => (o?.col === k ? (o.dir === "asc" ? { col: o.col, dir: "desc" } : null) : { col: k as "banco" | "nome", dir: "asc" })),
            }}
            colunas={[
              { id: "banco", titulo: "Banco", largura: 170, ordenar: "banco", obrigatoria: true },
              { id: "nome", titulo: "Nome da conta", ordenar: "nome", obrigatoria: true },
              { id: "tipo", titulo: "Tipo de conta", largura: 170 },
              { id: "conciliacoes", titulo: "Conciliações", largura: 150 },
              { id: "extrato", titulo: "Extrato bancário", largura: 140 },
              { id: "saldo", titulo: "Saldo atual (R$)", alinhar: "direita", largura: 150, dica: "O saldo de hoje: o saldo inicial mais o que entrou, menos o que saiu." },
              { id: "acoes", titulo: "Ações", semTitulo: true, fixa: true, largura: 180, alinhar: "direita" },
            ]}
            cartoes={(
              <ul className="divide-y divide-surface-border" data-cartoes-contas>
                {linhas.map((c) => {
                  const corpo = (
                    <>
                      <p className="text-xs text-ink-muted">{[c.bancoNome, tipoNaLista(c.tipo)].filter(Boolean).join(" · ") || "—"}</p>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-ink min-w-0"><Nome c={c} /></span>
                        <span className={cn("tabular-nums font-semibold", saldoCls(c.saldo))}>{formatarMoeda(c.saldo)}</span>
                      </div>
                      {c.conciliacao && <div><Conciliacoes c={c} /></div>}
                    </>
                  );
                  const href = hrefDetalhe(c);
                  return (
                    <li key={c.id} data-cartao-conta={c.id} className="px-4 py-3 space-y-2">
                      {href ? <Link href={href} className="block space-y-1">{corpo}</Link> : <div className="space-y-1">{corpo}</div>}
                      <div className="flex items-center justify-between gap-2">
                        <Importar c={c} />
                        <Acoes c={c} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            linhas={linhas.map((c) => ({
              id: c.id,
              href: hrefDetalhe(c),
              aoAbrir: !hrefDetalhe(c) && podeEditar ? () => setEditando(c) : undefined,
              atributos: { "data-linha-conta": c.id },
              celulas: {
                banco: <span className={c.bancoNome ? "" : PLANILHA.apagado}>{c.bancoNome || "—"}</span>,
                nome: <Nome c={c} />,
                tipo: <span data-tipo>{tipoNaLista(c.tipo)}</span>,
                conciliacoes: <Conciliacoes c={c} />,
                extrato: <Importar c={c} />,
                saldo: <span className={cn(PLANILHA.numero, saldoCls(c.saldo))} data-saldo>{valorSemMoeda(c.saldo)}</span>,
                acoes: <Acoes c={c} />,
              },
            }))}
          />
        )}

        {aba === "ativas" && !busca.trim() && (
          <dl className="border-t border-surface-border text-sm" data-rodape-contas>
            {/* Movimentos sem conta, como no Conta Azul: aparecem enquanto houver (pergunta 2) */}
            {emBranco !== 0 && (
              <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-surface-border" data-saldo-em-branco>
                <dt className="text-ink-muted">(Em branco)</dt>
                <dd className={cn("tabular-nums", saldoCls(emBranco))}>{formatarMoeda(emBranco)}</dd>
              </div>
            )}
            <div className="flex items-center justify-between gap-3 px-4 py-3" data-saldo-total>
              <dt className="font-semibold text-ink">Saldo de todas as contas</dt>
              <dd className={cn("tabular-nums font-semibold", saldoCls(total))}>{formatarMoeda(total)}</dd>
            </div>
          </dl>
        )}
      </div>

      <EditorContaFinanceira
        aberto={editando !== null} item={editando === "nova" ? null : editando}
        onFechar={() => setEditando(null)}
        onSalvo={() => { toast(editando === "nova" ? "Conta criada." : "Conta salva."); setEditando(null); atualizar(); }}
        aoMudarFora={atualizar}
        contas={contas.map((c) => ({ id: c.id, nome: c.nome, tipo: c.tipo, ativo: c.ativo }))}
        hoje={hoje}
      />
    </div>
  );
}

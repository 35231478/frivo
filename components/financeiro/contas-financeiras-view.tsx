"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { cn, formatarMoeda } from "@/lib/utils";
import { PLANILHA } from "@/lib/planilha";
import { tipoNaLista } from "@/lib/financeiro/contas-financeiras";
import { nomeCurtoBanco } from "@/lib/financeiro/bancos-marcas";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { CampoBusca, ListaVazia } from "@/components/listagem/listagem-ui";
import { AbasSituacao } from "@/components/listagem/abas-situacao";
import { AcoesLinha } from "@/components/ui/acoes-linha";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { PageHeader } from "@/components/ui/page-header";
import { StatusPill } from "@/components/ui/status-pill";
import { toast } from "@/components/ui/avisos";
import { excluirContaFinanceira, mudarAtivoConta } from "@/components/financeiro/excluir-conta-financeira";
import { LogoBanco } from "@/components/financeiro/logo-banco";
import type { ItemCadastroTela } from "@/components/cadastros/cadastro-padrao";
import { EditorContaFinanceira } from "@/components/cadastros/editores/editor-conta-financeira";

/** Uma conta da lista (lib/financeiro/contas-financeiras-server › ContaFinanceiraTela) */
export type ContaDaLista = ItemCadastroTela & {
  bancoNome: string; tipo: string | null; saldo: number; padrao: boolean;
  codigoBanco?: string | null;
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
type Aba = "ativas" | "inativas";
const ABAS: readonly { id: Aba; label: string }[] = [{ id: "ativas", label: "Ativas" }, { id: "inativas", label: "Inativas" }];

/** O nome da linha dos movimentos sem conta, no rodapé (o mesmo número de lib/financeiro/movimentos › emBranco) */
export const ROTULO_SEM_CONTA = "Lançamentos sem conta";
const DICA_SEM_CONTA = "Pagamentos e recebimentos registrados sem conta financeira. Entram no saldo de todas as contas.";

/** Sem diferença de acento nem de maiúscula (a busca pelo nome) */
const simples = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Contas financeiras (docs/fluxo-extrato/proposta.md, Parte 6), no padrão das listas do Financeiro: o cabeçalho com
 * Voltar e a ⓘ, as abas Ativas / Inativas (sempre à vista), a busca, a tabela (Banco com o selo, Nome da conta, Tipo,
 * Conciliações, Extrato bancário, Saldo atual em R$) e as ações da linha em ícones (Editar abre a gaveta do cadastro;
 * Excluir, ou Reativar na inativa). A linha abre a conta. No rodapé, os lançamentos sem conta e o saldo de todas.
 */
export function ContasFinanceirasView({ contas, emBranco, total, podeEditar, podeVerDetalhe, hoje }: ContasFinanceirasViewProps) {
  const router = useRouter();
  const [busca, setBusca] = useState("");
  const [aba, setAba] = useState<Aba>("ativas");
  const [ordem, setOrdem] = useState<Ordem>(null);
  const [editando, setEditando] = useState<ContaDaLista | "nova" | null>(null);

  const ativas = contas.filter((c) => c.ativo);
  const inativas = contas.filter((c) => !c.ativo);
  const nomeBanco = (c: ContaDaLista) => nomeCurtoBanco(c.codigoBanco, c.bancoNome);
  const linhas = useMemo(() => {
    const q = simples(busca.trim());
    const base = contas.filter((c) => c.ativo === (aba === "ativas") && (!q || simples(c.nome).includes(q)));
    if (!ordem) return base;
    const k = (c: ContaDaLista) => simples(ordem.col === "banco" ? nomeCurtoBanco(c.codigoBanco, c.bancoNome) : c.nome);
    return [...base].sort((a, b) => (ordem.dir === "asc" ? 1 : -1) * k(a).localeCompare(k(b), "pt-BR"));
  }, [contas, aba, busca, ordem]);

  const atualizar = () => router.refresh();
  // A conta abre no detalhe (extrato e conciliação); sem o Fluxo de caixa, na página da conta (informações e saldo)
  const hrefDetalhe = (c: ContaDaLista) => (podeVerDetalhe ? `/financeiro/contas-financeiras/${c.id}` : undefined);
  const hrefPagina = (c: ContaDaLista) => `/financeiro/contas-financeiras/${encodeURIComponent(c.id)}/editar`;

  async function excluir(c: ContaDaLista) {
    if (await excluirContaFinanceira(c)) atualizar();
  }
  async function mudarAtivo(c: ContaDaLista, ativo: boolean) {
    if (await mudarAtivoConta(c, ativo)) atualizar();
  }

  const icone = "p-1.5 rounded text-ink-muted transition-colors";
  const Acoes = ({ c }: { c: ContaDaLista }) => !podeEditar ? null : (
    <AcoesLinha rotulo={c.nome}>
      <button type="button" onClick={() => setEditando(c)} data-editar-conta={c.id}
        className={cn(icone, "hover:text-primary-600 hover:bg-primary-50")} title={`Editar ${c.nome}`} aria-label={`Editar ${c.nome}`}>
        <Pencil className="w-4 h-4" aria-hidden />
      </button>
      {c.ativo ? (
        <button type="button" onClick={() => void excluir(c)} data-excluir-conta={c.id}
          className={cn(icone, "hover:text-atrasado hover:bg-atrasado-claro")} title={`Excluir ${c.nome}`} aria-label={`Excluir ${c.nome}`}>
          <Trash2 className="w-4 h-4" aria-hidden />
        </button>
      ) : (
        <button type="button" onClick={() => void mudarAtivo(c, true)} data-reativar-conta={c.id}
          className={cn(icone, "hover:text-ok hover:bg-surface-alt")} title={`Reativar ${c.nome}`} aria-label={`Reativar ${c.nome}`}>
          <RotateCcw className="w-4 h-4" aria-hidden />
        </button>
      )}
    </AcoesLinha>
  );
  const Nome = ({ c }: { c: ContaDaLista }) => (
    <span className="inline-flex items-center gap-2 min-w-0">
      <span className={cn("truncate font-medium", c.ativo ? "text-ink" : "text-ink-muted")}>{c.nome}</span>
      {c.padrao && <StatusPill tom="acento" tamanho="sm" data-padrao>Padrão</StatusPill>}
    </span>
  );
  const Banco = ({ c }: { c: ContaDaLista }) => (
    <span className="inline-flex items-center gap-2 min-w-0" data-banco>
      <LogoBanco codigoBanco={c.codigoBanco} banco={c.bancoNome} semBanco={c.tipo === "CAIXINHA" ? "Caixinha, sem banco" : "Sem banco"} />
      <span className={cn("truncate", !nomeBanco(c) && PLANILHA.apagado)}>{nomeBanco(c) || "Sem banco"}</span>
    </span>
  );
  /** Tipo de conta: a conta antiga, sem tipo, mostra o traço de célula vazia */
  const Tipo = ({ c }: { c: ContaDaLista }) => {
    const t = tipoNaLista(c.tipo);
    return <span className={t ? undefined : PLANILHA.apagado} data-tipo>{t || "—"}</span>;
  };
  /** Conciliações: as pendências do extrato importado (vazio enquanto a conta nunca importou) */
  const Conciliacoes = ({ c }: { c: ContaDaLista }) => {
    if (!c.conciliacao) return <span className={PLANILHA.apagado}>—</span>;
    const n = c.conciliacao.pendencias;
    const selo = n > 0
      ? <StatusPill tom="atencao" tamanho="sm" data-pendencias={n}>{n} {n === 1 ? "pendência" : "pendências"}</StatusPill>
      : <StatusPill tom="ok" tamanho="sm" data-pendencias={0}>Sem pendências</StatusPill>;
    // "N pendências" abre as Conciliações pendentes da conta, como no Conta Azul
    return podeVerDetalhe
      ? <Link href={`/financeiro/contas-financeiras/${encodeURIComponent(c.id)}?aba=pendentes`} onClick={(e) => e.stopPropagation()} className="hover:opacity-80" data-abrir-pendencias={c.id}>{selo}</Link>
      : selo;
  };
  /** Extrato bancário: "Importar" abre o detalhe da conta já com a janela de importar */
  const Importar = ({ c }: { c: ContaDaLista }) => !podeVerDetalhe || !c.ativo ? null : (
    <Link href={`/financeiro/contas-financeiras/${c.id}?aba=pendentes&importar=1`} onClick={(e) => e.stopPropagation()} data-importar-extrato={c.id}
      className="text-sm font-medium text-primary-600 hover:underline">Importar</Link>
  );
  const saldoCls = (v: number) => (v < 0 ? "text-atrasado" : "text-ink");
  const vazio = busca.trim() ? "Nenhuma conta encontrada" : aba === "ativas" ? "Nenhuma conta cadastrada." : "Nenhuma conta inativa.";

  return (
    <div className="space-y-4" data-contas-financeiras>
      <PageHeader
        title="Contas financeiras" backHref="/financeiro"
        dica="Onde o dinheiro da empresa fica: contas em banco, caixinhas e cartões. O saldo de cada uma sai dos lançamentos."
        actions={podeEditar && (
          <Button type="button" onClick={() => setEditando("nova")} data-nova-conta>
            <Plus className="w-4 h-4" /> Nova conta financeira
          </Button>
        )}
      />

      <div className="bg-white rounded-card border border-surface-border p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3">
          <AbasSituacao abas={ABAS} valor={aba} onChange={setAba} rotulo="Situação das contas"
            contagem={{ ativas: ativas.length, inativas: inativas.length }} />
          <div className="flex-1 sm:min-w-[240px] sm:max-w-sm" data-busca-contas>
            <CampoBusca valor={busca} onChange={setBusca} placeholder="Pesquisar pelo nome da conta" rotulo="Pesquisar contas financeiras" />
          </div>
        </div>

        {linhas.length === 0 ? (
          <div className="border border-surface-border rounded-lg">
            <ListaVazia mensagem={vazio} busca={busca.trim() || undefined} onLimpar={() => setBusca("")} />
          </div>
        ) : (
          <TabelaPro
            tela="contas-financeiras" className="border border-surface-border rounded-lg overflow-hidden"
            atributos={{ "data-tabela-contas": true }}
            ordenacao={{
              ativa: ordem?.col ?? null, dir: ordem?.dir ?? "asc",
              onOrdenar: (k) => setOrdem((o) => (o?.col === k ? (o.dir === "asc" ? { col: o.col, dir: "desc" } : null) : { col: k as "banco" | "nome", dir: "asc" })),
            }}
            colunas={[
              { id: "banco", titulo: "Banco", largura: 220, ordenar: "banco", obrigatoria: true },
              { id: "nome", titulo: "Nome da conta", ordenar: "nome", obrigatoria: true },
              { id: "tipo", titulo: "Tipo de conta", largura: 160 },
              { id: "conciliacoes", titulo: "Conciliações", largura: 150 },
              { id: "extrato", titulo: "Extrato bancário", largura: 140 },
              { id: "saldo", titulo: "Saldo atual", alinhar: "direita", largura: 150, dica: "O saldo de hoje: o saldo inicial mais o que entrou, menos o que saiu." },
              { id: "acoes", titulo: "Ações", semTitulo: true, fixa: true, grudada: true, largura: 96, alinhar: "direita", classe: "py-0.5" },
            ]}
            cartoes={(
              <ul className="divide-y divide-surface-border" data-cartoes-contas>
                {linhas.map((c) => {
                  // Link nenhum dentro do link do cartão (o HTML não aceita <a> dentro de <a>: o navegador desmonta e a
                  // hidratação falha); as pendências e o Importar ficam na linha de baixo, fora do bloco que abre a conta
                  const corpo = (
                    <>
                      <span className="flex items-center gap-2 text-xs text-ink-muted"><Banco c={c} /><span>{tipoNaLista(c.tipo) || "—"}</span></span>
                      <span className="flex items-center justify-between gap-2">
                        <span className="min-w-0"><Nome c={c} /></span>
                        <span className={cn("tabular-nums font-semibold", saldoCls(c.saldo))}>{formatarMoeda(c.saldo)}</span>
                      </span>
                    </>
                  );
                  const href = hrefDetalhe(c);
                  return (
                    <li key={c.id} data-cartao-conta={c.id} className="px-4 py-3 space-y-2">
                      {href ? <Link href={href} className="block space-y-1">{corpo}</Link> : <div className="space-y-1">{corpo}</div>}
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-3">{c.conciliacao && <Conciliacoes c={c} />}<Importar c={c} /></span>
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
              aoAbrir: !hrefDetalhe(c) && podeEditar ? () => router.push(hrefPagina(c)) : undefined,
              atributos: { "data-linha-conta": c.id },
              celulas: {
                banco: <Banco c={c} />,
                nome: <Nome c={c} />,
                tipo: <Tipo c={c} />,
                conciliacoes: <Conciliacoes c={c} />,
                extrato: <Importar c={c} />,
                saldo: <span className={cn(PLANILHA.numero, saldoCls(c.saldo))} data-saldo>{formatarMoeda(c.saldo)}</span>,
                acoes: <Acoes c={c} />,
              },
            }))}
          />
        )}

        {aba === "ativas" && !busca.trim() && (
          <dl className="border border-surface-border rounded-lg text-sm" data-rodape-contas>
            {/* Movimentos sem conta (o "(Em branco)" do Conta Azul): aparecem enquanto houver (pergunta 2) */}
            {emBranco !== 0 && (
              <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-surface-border" data-saldo-em-branco>
                <dt className="inline-flex items-center gap-1 text-ink-muted">{ROTULO_SEM_CONTA}<Dica texto={DICA_SEM_CONTA} rotulo={ROTULO_SEM_CONTA} /></dt>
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

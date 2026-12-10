"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Star } from "lucide-react";
import { CadastroPadrao, salvarCadastro, type EditorCadastroProps } from "@/components/cadastros/cadastro-padrao";
import { EditorContaBancaria } from "@/components/cadastros/editores/editor-conta-bancaria";
import { StatusPill } from "@/components/ui/status-pill";
import { toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { bancoDaConta } from "@/lib/financeiro/bancos";
import { formatarMoeda } from "@/lib/utils";

/**
 * Contas bancárias no padrão: criar/editar/inativar/reativar, nome único na empresa, banco da lista do Banco Central,
 * saldo, conta padrão e a situação do boleto. Excluir (só sem movimento) fica na gaveta.
 */
/** Saldos de hoje (lib/financeiro/movimentos-server): as contas ativas, os movimentos sem conta e os dois juntos */
export interface SaldosDaTela { ativas: number; emBranco: number; total: number }

export function ContasBancariasTela({ saldos }: { saldos: SaldosDaTela }) {
  const router = useRouter();
  const { pode } = usePermissoes();
  const podeEditar = pode("financeiro", "fluxoCaixa") || pode("configuracoes", "gerenciar");
  const recarregarRef = useRef<() => void>(() => {});
  const [marcando, setMarcando] = useState<string | null>(null);

  // Mudou algo fora do salvar (boleto, exclusão): a lista e o total de cima se atualizam
  const atualizar = useCallback(() => { recarregarRef.current(); router.refresh(); }, [router]);
  const Editor = useMemo(() => function EditorDaTela(p: EditorCadastroProps) {
    return <EditorContaBancaria {...p} onSalvo={(i) => { p.onSalvo(i); router.refresh(); }} aoMudarFora={atualizar} />;
  }, [atualizar, router]);

  async function tornarPadrao(id: string, recarregar: () => void) {
    setMarcando(id);
    const r = await salvarCadastro("contas-bancarias", id, { padrao: true });
    setMarcando(null);
    if (!r.ok) { toast(r.erro); return; }
    toast("Conta padrão trocada.");
    recarregar();
  }

  return (
    <CadastroPadrao
      entidade="contas-bancarias"
      Editor={Editor}
      ajuda="Onde o dinheiro entra e de onde sai. A conta padrão vem marcada nas cobranças e nas despesas novas. Inativar tira a conta dos lançamentos novos; os existentes continuam com ela. Excluir só sem movimento."
      aviso={(recarregar) => {
        recarregarRef.current = recarregar;
        return (
          <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1 text-sm text-ink-muted" data-saldo-ativas>
            <span>Saldo das contas ativas <span className="font-semibold text-ink tabular-nums">{formatarMoeda(saldos.ativas)}</span></span>
            {/* Movimentos sem conta, como no Conta Azul: aparecem enquanto houver (docs/fluxo-extrato, pergunta 2) */}
            {saldos.emBranco !== 0 && <>
              <span title="Recebimentos e pagamentos sem conta" data-saldo-em-branco>(Em branco) <span className="font-semibold text-ink tabular-nums">{formatarMoeda(saldos.emBranco)}</span></span>
              <span data-saldo-total>Total <span className="font-semibold text-ink tabular-nums">{formatarMoeda(saldos.total)}</span></span>
            </>}
          </div>
        );
      }}
      celula={(col, c) => {
        if (col === "nome") return (
          <span className="inline-flex items-center gap-2">
            <span>{c.nome}</span>
            {c.padrao && <StatusPill tom="acento" tamanho="sm" data-padrao>Padrão</StatusPill>}
          </span>
        );
        if (col === "banco") return bancoDaConta({ codigoBanco: c.codigoBanco as string | null, banco: c.banco as string | null }) || "—";
        if (col === "agconta") return [c.agencia, c.conta].filter(Boolean).join(" / ") || "—";
        if (col === "boleto") return c.boleto ? <StatusPill tom={c.boleto.tom} tamanho="sm" className="whitespace-normal">{c.boleto.texto}</StatusPill> : <span className="text-ink-muted">Não emite</span>;
        if (col === "saldo") return <span className="tabular-nums whitespace-nowrap">{typeof c.saldo === "number" ? formatarMoeda(c.saldo) : "—"}</span>;
        return undefined;
      }}
      acoesLinha={(c, recarregar) => podeEditar && c.ativo && !c.padrao && (
        <button
          type="button" title={`Tornar ${c.nome} a conta padrão`} aria-label={`Tornar ${c.nome} a conta padrão`} data-tornar-padrao={c.id}
          className="p-1.5 text-ink-muted hover:text-primary-600 hover:bg-primary-50 rounded disabled:opacity-50 disabled:pointer-events-none"
          disabled={marcando !== null} onClick={() => void tornarPadrao(c.id, recarregar)}
        >
          <Star className="w-4 h-4" />
        </button>
      )}
    />
  );
}

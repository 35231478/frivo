"use client";

import { useEffect, useState } from "react";
import { AlertCircle, ChevronDown, Plus, RefreshCw, ShoppingCart, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/avisos";
import { EditorPedido } from "@/components/compras/editor-pedido";
import { PedidoPainel, StatusPedidoBadge } from "@/components/compras/pedido-painel";
import { cn, formatarData } from "@/lib/utils";
import type { PedidoTela, StatusPedido } from "@/lib/compras/pedido";
import { useModulos } from "@/components/providers/modulos-provider";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { CompraFaltantes } from "@/components/orcamento/compra-faltantes";

interface PedidoLinha {
  id: string; numero: string; status: StatusPedido; statusEm?: string | null; prazoNecessario?: string | null;
  itens: { id: string; descricao: string; quantidade: unknown; unidade: string }[];
}

/**
 * Compras dentro da OS / do orçamento: solicitar material e, na lista, abrir cada pedido ALI MESMO
 * (editar, baixar/enviar o PC ao fornecedor, histórico) — sem trocar de tela.
 */
export function ComprasSecao({ ordemServicoId, orcamentoId, projetoId, versaoExterna = 0, onMudou, abrirNovo = 0, semVazio = false }: {
  ordemServicoId?: string; orcamentoId?: string;
  /** Projetos O-3: os pedidos da obra (aba Materiais); `versaoExterna` recarrega a lista e `onMudou` avisa a aba */
  projetoId?: string; versaoExterna?: number; onMudou?: () => void;
  /** OS › Movimentações: o "Solicitar compra" do alto da aba abre o pedido novo aqui (cada clique soma 1) */
  abrirNovo?: number;
  /** Sem pedidos, só o título e o "Solicitar compra" numa linha (sem o cartão vazio com "Nenhum pedido…") */
  semVazio?: boolean;
}) {
  const [pedidos, setPedidos] = useState<PedidoLinha[]>([]);
  const [novo, setNovo] = useState(false);
  useEffect(() => { if (abrirNovo) setNovo(true); }, [abrirNovo]);
  const [aberto, setAberto] = useState<string | null>(null);
  const [detalhe, setDetalhe] = useState<Record<string, PedidoTela>>({});
  const [erroAbrir, setErroAbrir] = useState("");
  // Orçamento, leva C: os "Itens sem estoque" recarregam quando a lista de pedidos muda
  const [versao, setVersao] = useState(0);
  // CAMPO-PONTE (Loja de Módulos): a OS e o orçamento são do núcleo, o pedido de compra é de
  // Compras. Com Compras desligado o pedido que já existe CONTINUA à vista (desligar não apaga o
  // passado); o que some é o botão de criar um novo — é a mesma regra do servidor, na tela.
  const temCompras = useModulos().tem("compras");
  // auditoria 05/12, E3: o botão segue a porta do POST /api/pedidos-compra (Compras › Gerenciar,
  // ou editar a origem); quem só visualiza não preenche o pedido para levar 403 no fim
  const { pode } = usePermissoes();
  const podeSolicitar = pode("compras", "gerenciar")
    || (!!ordemServicoId && pode("ordens", "editar"))
    || (!!orcamentoId && pode("orcamentos", "editar"))
    || (!!projetoId && pode("projetos", "editar"));
  // E3: falha ao listar é erro (com "Tentar de novo"), não "Nenhum pedido"
  const [erroLista, setErroLista] = useState("");

  const query = ordemServicoId ? `ordemServicoId=${ordemServicoId}` : orcamentoId ? `orcamentoId=${orcamentoId}` : `projetoId=${projetoId}`;
  async function carregar() {
    const r = await fetch(`/api/pedidos-compra?${query}`).catch(() => null);
    const d = r ? await r.json().catch(() => null) : null;
    if (!r?.ok || !Array.isArray(d)) { setErroLista((d && !Array.isArray(d) && d.erro) || "Não foi possível carregar os pedidos de compra. Tente de novo."); return; }
    setErroLista("");
    setPedidos(d);
    setVersao((v) => v + 1);
  }
  const mudou = () => { void carregar(); onMudou?.(); };
  useEffect(() => {
    void carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [versaoExterna]);

  async function abrir(id: string) {
    setErroAbrir("");
    if (aberto === id) { setAberto(null); return; }
    setAberto(id);
    const r = await fetch(`/api/pedidos-compra/${id}`, { cache: "no-store" }).catch(() => null);
    const d = r ? await r.json().catch(() => null) : null;
    if (!r?.ok || !d) { setErroAbrir(d?.erro ?? "Não foi possível abrir o pedido. Tente de novo."); return; }
    setDetalhe((m) => ({ ...m, [id]: d }));
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="section-title flex items-center gap-2"><ShoppingCart className="w-4 h-4 text-primary-600" /> Compras</h3>
        {temCompras && podeSolicitar && !novo && (
          <Button variant="outline" size="sm" onClick={() => setNovo(true)} data-solicitar-compra>
            <Plus className="w-4 h-4" /> Solicitar compra de material
          </Button>
        )}
      </div>

      {orcamentoId && (
        <CompraFaltantes orcamentoId={orcamentoId} versao={versao} onMudou={() => void carregar()}
          onAbrirPedido={(id) => { if (aberto !== id) void abrir(id); document.querySelector(`[data-abrir-pedido="${id}"]`)?.scrollIntoView({ block: "nearest" }); }} />
      )}

      {novo && (
        <div className="border border-primary-200 bg-primary-50/30 rounded-lg p-3 sm:p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-primary-700">Novo pedido de compra</h4>
            <button onClick={() => setNovo(false)} className="text-ink-muted hover:text-ink" aria-label="Fechar"><X className="w-4 h-4" /></button>
          </div>
          <EditorPedido
            ordemServicoId={ordemServicoId}
            orcamentoId={orcamentoId}
            projetoId={projetoId}
            onCancelar={() => setNovo(false)}
            onSalvo={(p) => {
              setNovo(false);
              toast(`Pedido ${p.numero} solicitado.`);
              mudou();
            }}
          />
        </div>
      )}

      {erroLista ? (
        <div className="flex flex-col items-center gap-2 py-6 text-sm text-atrasado-texto" data-erro-pedidos>
          <span className="flex items-center gap-2"><AlertCircle className="w-4 h-4" /> {erroLista}</span>
          <Button type="button" variant="secondary" size="sm" onClick={() => void carregar()}><RefreshCw className="w-4 h-4" /> Tentar de novo</Button>
        </div>
      ) : pedidos.length === 0 ? (
        semVazio ? null : <p className="text-sm text-ink-subtle text-center py-6">Nenhum pedido de compra para este registro.</p>
      ) : (
        <div className="divide-y divide-surface-border border border-surface-border rounded-lg">
          {pedidos.map((p) => (
            <div key={p.id}>
              <button type="button" onClick={() => abrir(p.id)} aria-expanded={aberto === p.id}
                className="w-full flex items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-surface-alt transition-colors" data-abrir-pedido={p.id}>
                <div className="min-w-0">
                  <p className="font-mono text-sm font-semibold text-primary-600">{p.numero}</p>
                  <p className="text-xs text-ink-muted truncate">
                    {p.itens.map((i) => `${i.descricao} (${Number(i.quantidade)} ${i.unidade})`).join(", ")}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  {p.prazoNecessario && <span className="text-xs text-ink-muted hidden sm:inline">{formatarData(p.prazoNecessario)}</span>}
                  <StatusPedidoBadge status={p.status} />
                  <ChevronDown className={cn("w-4 h-4 text-ink-muted transition-transform", aberto === p.id && "rotate-180")} />
                </div>
              </button>
              {aberto === p.id && (
                <div className="px-3 pb-4 pt-1 bg-surface-alt/30">
                  {detalhe[p.id] ? (
                    <PedidoPainel inicial={detalhe[p.id]} compacto
                      onMudou={(n) => { setDetalhe((m) => ({ ...m, [n.id]: n })); mudou(); }} />
                  ) : erroAbrir ? (
                    <p className="text-sm text-atrasado-texto py-2">{erroAbrir}</p>
                  ) : (
                    <p className="text-sm text-ink-muted py-2">Carregando…</p>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

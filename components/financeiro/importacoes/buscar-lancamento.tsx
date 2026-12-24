"use client";

/**
 * IMPORTAÇÕES › Pesquisar lançamento (auditoria de 23/12, linha 255): a conta deste documento já existe. Procura nas despesas
 * ou nas receitas, em aberto ou já pagas, e Anexar põe o arquivo nela, sem criar outra conta.
 */
import { useEffect, useRef, useState } from "react";
import { Loader2, Paperclip } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { CampoBusca } from "@/components/listagem/listagem-ui";
import { StatusPill } from "@/components/ui/status-pill";
import { formatarData, formatarMoeda } from "@/lib/utils";
import { ROTULO_LANCAMENTO, TIPOS_LANCAMENTO, type TipoLancamentoFila } from "@/lib/importacoes/tipos-lancamento";
import type { LancamentoParecido } from "@/lib/importacoes/parecidos-server";
import { ErroAoCarregar, PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";

/** Pago, recebido ou quanto falta */
export function SituacaoDoLancamento({ l }: { l: Pick<LancamentoParecido, "tipo" | "valor" | "emAberto"> }) {
  if (l.emAberto <= 0) return <StatusPill tom="ok" tamanho="sm">{l.tipo === "RECEITA" ? "Recebida" : "Paga"}</StatusPill>;
  return <StatusPill tom="atencao" tamanho="sm">{l.emAberto < l.valor ? `Falta ${formatarMoeda(l.emAberto)}` : "Em aberto"}</StatusPill>;
}

export function BuscarParaDocumento({ inicial, podeReceber, ocupado, onFechar, onAnexar }: {
  inicial: { tipo: TipoLancamentoFila; valor: number | null; titulo: string };
  podeReceber: boolean;
  ocupado: boolean;
  onFechar: () => void;
  onAnexar: (l: LancamentoParecido) => void;
}) {
  const [tipo, setTipo] = useState(inicial.tipo);
  const [q, setQ] = useState("");
  const [situacao, setSituacao] = useState("TODAS");
  const [r, setR] = useState<{ total: number; lancamentos: LancamentoParecido[] } | null>(null);
  const [erro, setErro] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const pedido = useRef(0);

  useEffect(() => {
    const este = ++pedido.current;
    const t = setTimeout(async () => {
      setErro("");
      const p = new URLSearchParams({ tipo, situacao, ...(q.trim() && { q: q.trim() }), ...(inicial.valor && { valor: String(inicial.valor) }) });
      try {
        const res = await fetch(`/api/contas-pagar/importacoes/buscar?${p}`);
        const d = await res.json().catch(() => ({}));
        if (este !== pedido.current) return;
        if (!res.ok) { setErro(d.erro ?? "Não foi possível pesquisar. Tente de novo."); setR(null); return; }
        setR(d);
      } catch { if (este === pedido.current) { setErro("Sem conexão. Tente de novo."); setR(null); } }
    }, q ? 300 : 0);
    return () => clearTimeout(t);
  }, [tipo, situacao, q, inicial.valor, tentativa]);

  return (
    <Modal aberto onFechar={onFechar} titulo="Pesquisar lançamento" telaCheia>
      <div className="space-y-4" data-buscar-lancamento>
        <p className="text-sm text-ink-muted">
          Escolha a conta de <strong className="font-medium text-ink">{inicial.titulo}</strong>{inicial.valor ? `, ${formatarMoeda(inicial.valor)}` : ""}. O arquivo vai anexado nela.
        </p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,1fr)_170px_170px]">
          <div className="col-span-2 sm:col-span-1">
            <CampoBusca valor={q} onChange={setQ} placeholder={tipo === "RECEITA" ? "Descrição, cliente ou número" : "Descrição, fornecedor ou número"} rotulo="Pesquisar lançamento" atalho={false} />
          </div>
          <Select value={tipo} onChange={(e) => { setR(null); setTipo(e.target.value as TipoLancamentoFila); }} aria-label="Tipo" data-buscar-tipo>
            {TIPOS_LANCAMENTO.filter((t) => t === "DESPESA" || podeReceber).map((t) => <option key={t} value={t}>{ROTULO_LANCAMENTO[t]}s</option>)}
          </Select>
          <Select value={situacao} onChange={(e) => setSituacao(e.target.value)} aria-label="Situação" data-buscar-situacao>
            <option value="TODAS">Todas</option><option value="ABERTAS">Em aberto</option><option value="BAIXADAS">{tipo === "RECEITA" ? "Recebidas" : "Pagas"}</option>
          </Select>
        </div>
        {erro ? <ErroAoCarregar compacto oque="os lançamentos" motivo={erro} onTentar={() => setTentativa((n) => n + 1)} />
          : !r ? <p className="flex items-center gap-2 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" aria-hidden />Buscando…</p>
          : !r.lancamentos.length ? (
            <div className="rounded-card border border-surface-border bg-white" data-buscar-vazio>
              {q.trim() || situacao !== "TODAS"
                ? <SemResultado busca={q.trim()} onLimpar={() => { setQ(""); setSituacao("TODAS"); }} />
                : <PrimeiraVez frase={tipo === "RECEITA" ? "Nenhuma receita cadastrada." : "Nenhuma despesa cadastrada."} />}
            </div>
          ) : (
          <>
            <ul className="divide-y divide-surface-border rounded-card border border-surface-border bg-white">
              {r.lancamentos.map((l) => (
                <li key={l.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3 text-sm sm:grid-cols-[6.5rem_minmax(0,1fr)_9rem_8rem_auto]" data-lancamento-encontrado={l.id}>
                  <span className="order-3 text-ink-muted tabular-nums sm:order-none">{l.vencimento ? formatarData(l.vencimento) : "Sem data"}</span>
                  <span className="min-w-0 order-1 sm:order-none"><span className="block truncate font-medium text-ink">{l.descricao}</span><span className="block truncate text-xs text-ink-muted">{[l.nome, l.numero].filter(Boolean).join(" · ")}</span></span>
                  <span className="order-5 sm:order-none"><SituacaoDoLancamento l={l} /></span>
                  <span className="order-2 text-right font-semibold tabular-nums text-ink sm:order-none">{formatarMoeda(l.valor)}</span>
                  <Button size="sm" variant="outline" className="order-4 justify-self-end sm:order-none" disabled={ocupado} onClick={() => onAnexar(l)} data-anexar={l.id}><Paperclip className="w-4 h-4" aria-hidden />Anexar</Button>
                </li>
              ))}
            </ul>
            {r.total > r.lancamentos.length && <p className="text-xs text-ink-muted">Mostrando {r.lancamentos.length} de {r.total.toLocaleString("pt-BR")}. Use a busca para achar os outros.</p>}
          </>
        )}
      </div>
    </Modal>
  );
}

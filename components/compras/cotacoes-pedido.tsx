"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, CheckCircle2, Copy, MessageCircle, PenLine, Plus, Scale, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { toast, confirmar } from "@/components/ui/avisos";
import { cn, formatarData, formatarMoeda, whatsappLink } from "@/lib/utils";
import { LABEL_SITUACAO_COTACAO, MAX_FORNECEDORES_COTACAO, cotacaoAberta, mensagemCotacao, podeEscolherCotacao, type ItemCotado, type SituacaoCotacao } from "@/lib/compras/cotacao";
import type { CotacaoTela } from "@/lib/compras/cotacao-server";
import { RespostaCotacaoForm, type DadosResposta } from "@/components/compras/resposta-cotacao-form";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";

export interface DadosCotacoes { itens: ItemCotado[]; cotacoes: CotacaoTela[]; menorPorItem: Record<string, string[]>; melhor: string | null }
export interface FornecedorOpcao { id: string; nome: string; telefone: string | null; email: string | null }

const TOM: Record<SituacaoCotacao, TomStatus> = { AGUARDANDO: "previsto", RESPONDIDA: "acento", ESCOLHIDA: "ok", DESCARTADA: "atrasado" };
const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/**
 * Frente F, item 3: as COTAÇÕES do pedido de compra. Pedir cotação a vários fornecedores, mandar o link de cada um
 * (copiar ou WhatsApp), digitar a resposta recebida por telefone, comparar os preços (o menor de cada item em
 * destaque, o menor total marcado) e escolher: o pedido fica com o fornecedor e os preços dele.
 */
export function CotacoesPedido({ pedidoId, numero, empresa, prazo, inicial, podeCotar, encerrado, fornecedores }: {
  pedidoId: string; numero: string; empresa: string; prazo: string | null;
  inicial: DadosCotacoes; podeCotar: boolean; encerrado: boolean; fornecedores: FornecedorOpcao[];
}) {
  const router = useRouter();
  const [dados, setDados] = useState(inicial);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [pedindo, setPedindo] = useState(false);
  const [escolhidos, setEscolhidos] = useState<string[]>([]);
  const [busca, setBusca] = useState("");
  const [erroPedir, setErroPedir] = useState<string | null>(null);
  const [digitando, setDigitando] = useState<CotacaoTela | null>(null);
  const [verDescartadas, setVerDescartadas] = useState(false);
  const podeAgir = podeCotar && !encerrado;

  const ativas = dados.cotacoes.filter((c) => c.situacao !== "DESCARTADA");
  const descartadas = dados.cotacoes.length - ativas.length;
  const lista = verDescartadas ? dados.cotacoes : ativas;
  const comparaveis = dados.cotacoes.filter((c) => c.situacao === "RESPONDIDA" || c.situacao === "ESCOLHIDA");
  // O descartado pode ser chamado de novo
  const jaCotados = new Set(ativas.map((c) => c.fornecedor.id));
  const opcoes = useMemo(() => fornecedores.filter((f) => !jaCotados.has(f.id) && (!busca.trim() || semAcento(f.nome).includes(semAcento(busca.trim())))), [fornecedores, busca, dados.cotacoes]);

  async function recarregar() {
    const r = await fetch(`/api/pedidos-compra/${pedidoId}/cotacoes`, { cache: "no-store" });
    if (r.ok) setDados(await r.json());
    router.refresh();
  }

  async function acao(c: CotacaoTela, tipo: "escolher" | "descartar" | "enviada", corpo?: unknown): Promise<string | null> {
    setOcupado(`${tipo}-${c.id}`);
    try {
      const r = await fetch(`/api/pedidos-compra/${pedidoId}/cotacoes/${c.id}/${tipo}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo ?? {}) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return j.erro ?? "Não foi possível concluir. Tente de novo.";
      return null;
    } catch { return "Sem conexão. Tente de novo."; } finally { setOcupado(null); }
  }

  async function pedir() {
    if (!escolhidos.length) { setErroPedir("Escolha pelo menos um fornecedor."); return; }
    setOcupado("pedir"); setErroPedir(null);
    try {
      const r = await fetch(`/api/pedidos-compra/${pedidoId}/cotacoes`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fornecedorIds: escolhidos }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErroPedir(j.erro ?? "Não foi possível pedir a cotação. Tente de novo."); return; }
      toast(j.criadas === 1 ? "Cotação pedida a 1 fornecedor. Mande o link para ele responder." : `Cotação pedida a ${j.criadas} fornecedores. Mande o link para cada um.`);
      setPedindo(false); setEscolhidos([]); setBusca("");
      await recarregar();
    } catch { setErroPedir("Sem conexão. Tente de novo."); } finally { setOcupado(null); }
  }

  const linkDe = (c: CotacaoTela) => `${window.location.origin}/cotacao/${c.token}`;
  async function copiar(c: CotacaoTela) {
    try { await navigator.clipboard.writeText(linkDe(c)); toast("Link copiado."); } catch { toast("Não foi possível copiar. Envie o link pelo WhatsApp.", "erro"); }
    if (podeAgir) void acao(c, "enviada");
  }
  function whatsapp(c: CotacaoTela) {
    const texto = mensagemCotacao({ numero, empresa, link: linkDe(c), prazo: prazo ? formatarData(prazo) : null });
    window.open(whatsappLink(c.fornecedor.telefone, texto), "_blank", "noopener");
    if (podeAgir) void acao(c, "enviada");
  }
  async function escolher(c: CotacaoTela) {
    const leva = c.frete ? "os preços e o frete" : "os preços";
    const mensagem = `O pedido fica com o fornecedor e ${leva} dele (${formatarMoeda(c.total)}). As outras são descartadas.`;
    const ok = await confirmar({ titulo: `Escolher ${c.fornecedor.nome}?`, mensagem, confirmarTexto: "Escolher" });
    if (!ok) return;
    const erro = await acao(c, "escolher");
    if (erro) { toast(erro, "erro"); return; }
    toast(`${c.fornecedor.nome} escolhido. Falta enviar o pedido.`);
    await recarregar();
  }
  async function descartar(c: CotacaoTela) {
    const ok = await confirmar({ titulo: `Descartar a cotação de ${c.fornecedor.nome}?`, mensagem: "Ela sai da comparação e fica no histórico do pedido.", confirmarTexto: "Descartar", perigo: true });
    if (!ok) return;
    const erro = await acao(c, "descartar");
    if (erro) { toast(erro, "erro"); return; }
    await recarregar();
  }
  async function salvarResposta(d: DadosResposta): Promise<string | null> {
    if (!digitando) return null;
    setOcupado(`resposta-${digitando.id}`);
    try {
      const r = await fetch(`/api/pedidos-compra/${pedidoId}/cotacoes/${digitando.id}/resposta`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(d) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return j.erro ?? "Não foi possível salvar a resposta. Tente de novo.";
      toast(`Resposta de ${digitando.fornecedor.nome} salva.`);
      setDigitando(null);
      await recarregar();
      return null;
    } catch { return "Sem conexão. Tente de novo."; } finally { setOcupado(null); }
  }

  const precoDe = (c: CotacaoTela, itemId: string) => c.precos.find((p) => p.pedidoItemId === itemId);
  const celulaPreco = (c: CotacaoTela, itemId: string) => {
    const p = precoDe(c, itemId);
    if (!p || (p.disponivel && p.valorUnitario == null)) return <span className="text-ink-subtle">—</span>;
    if (!p.disponivel) return <span className="text-xs text-ink-muted">Não tem</span>;
    return <span className="tabular-nums">{formatarMoeda(p.valorUnitario)}</span>;
  };

  return (
    <section className="card-padded space-y-4" data-cotacoes-pedido>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink flex items-center gap-2"><Scale className="w-4 h-4 text-ink-subtle" aria-hidden /> Cotações {ativas.length > 0 && <span className="text-ink-muted font-normal">({ativas.length})</span>}</h3>
        {podeAgir && (
          <Button size="sm" variant="secondary" onClick={() => { setPedindo(true); setErroPedir(null); }} data-pedir-cotacao>
            <Plus className="w-4 h-4" aria-hidden /> Pedir cotação
          </Button>
        )}
      </div>

      {dados.cotacoes.length === 0 ? (
        <PrimeiraVez compacto frase="Nenhuma cotação neste pedido." texto={podeAgir ? "Com mais de um fornecedor, os preços são comparados antes da compra." : undefined} data-sem-cotacao />
      ) : (
        <>
          <ul className="divide-y divide-surface-border border border-surface-border rounded-lg" data-lista-cotacoes>
            {lista.map((c) => (
              <li key={c.id} className="px-3 py-3 flex flex-col lg:flex-row lg:items-center gap-2" data-cotacao={c.id} data-situacao-cotacao={c.situacao}>
                <div className={cn("min-w-0 flex-1", c.situacao === "DESCARTADA" && "opacity-60")}>
                  <p className="text-sm font-medium text-ink flex flex-wrap items-center gap-2">
                    {c.fornecedor.nome}
                    <StatusPill tom={TOM[c.situacao]} tamanho="sm">{LABEL_SITUACAO_COTACAO[c.situacao]}</StatusPill>
                    {dados.melhor === c.id && comparaveis.length > 1 && <StatusPill tom="ok" tamanho="sm" data-menor-total>Menor total</StatusPill>}
                  </p>
                  <p className="text-xs text-ink-muted">
                    {!c.respondidaEm
                      ? "Ainda sem resposta"
                      : <>{formatarMoeda(c.total)} · {c.cobertos} de {dados.itens.length} {dados.itens.length === 1 ? "item" : "itens"}{c.prazoEntregaDias != null ? ` · entrega em ${c.prazoEntregaDias} ${c.prazoEntregaDias === 1 ? "dia" : "dias"}` : ""}{c.condicaoPagamento ? ` · ${c.condicaoPagamento}` : ""}{c.digitada ? " · digitada" : ""}</>}
                  </p>
                </div>
                {podeAgir && (c.situacao !== "DESCARTADA" || podeEscolherCotacao(c)) && (
                  <div className="flex flex-wrap gap-1.5" data-acoes-cotacao>
                    {cotacaoAberta(c.situacao, encerrado) && <>
                      <Button size="sm" variant="ghost" onClick={() => copiar(c)} title="Copiar o link da resposta" data-copiar-link-cotacao><Copy className="w-4 h-4" aria-hidden /><span className="hidden sm:inline">Link</span><span className="sr-only sm:hidden">Link</span></Button>
                      <Button size="sm" variant="ghost" onClick={() => whatsapp(c)} disabled={!c.fornecedor.telefone} title={c.fornecedor.telefone ? "Mandar o link pelo WhatsApp" : "O fornecedor não tem telefone no cadastro"} data-whatsapp-cotacao><MessageCircle className="w-4 h-4" aria-hidden /><span className="hidden sm:inline">WhatsApp</span><span className="sr-only sm:hidden">WhatsApp</span></Button>
                      <Button size="sm" variant="ghost" onClick={() => setDigitando(c)} data-digitar-cotacao><PenLine className="w-4 h-4" aria-hidden /><span className="hidden sm:inline">Digitar</span><span className="sr-only sm:hidden">Digitar</span></Button>
                    </>}
                    {podeEscolherCotacao(c) && <Button size="sm" onClick={() => escolher(c)} loading={ocupado === `escolher-${c.id}`} data-escolher-cotacao><CheckCircle2 className="w-4 h-4" aria-hidden /> Escolher</Button>}
                    {cotacaoAberta(c.situacao, encerrado) && <Button size="sm" variant="ghost" onClick={() => descartar(c)} loading={ocupado === `descartar-${c.id}`} title="Tirar da comparação" data-descartar-cotacao><Ban className="w-4 h-4" aria-hidden /><span className="sr-only">Descartar</span></Button>}
                  </div>
                )}
              </li>
            ))}
          </ul>
          {descartadas > 0 && (
            <button type="button" className="text-xs text-primary-700 hover:underline" onClick={() => setVerDescartadas((v) => !v)} data-ver-descartadas>
              {verDescartadas ? "Esconder as descartadas" : `Ver ${descartadas === 1 ? "a descartada" : `as ${descartadas} descartadas`}`}
            </button>
          )}

          {comparaveis.length > 0 && (
            <div className="overflow-x-auto border border-surface-border rounded-lg" data-comparacao-cotacoes>
              <table className="w-full text-sm">
                <thead className="bg-surface-alt border-b border-surface-border">
                  <tr>
                    <th className="text-left px-3 py-2 font-semibold text-ink-muted text-xs uppercase min-w-[140px] sm:min-w-[180px]">Item</th>
                    {comparaveis.map((c) => <th key={c.id} className="text-right px-3 py-2 font-semibold text-ink text-xs min-w-[110px]">{c.fornecedor.nome}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {dados.itens.map((i) => (
                    <tr key={i.id} className="border-b border-surface-border last:border-0">
                      <td className="px-3 py-2 text-ink">{i.descricao}<span className="block text-[11px] text-ink-muted">{i.quantidade.toLocaleString("pt-BR")} {i.unidade}</span></td>
                      {comparaveis.map((c) => {
                        const menor = dados.menorPorItem[i.id]?.includes(c.id) && comparaveis.length > 1;
                        return <td key={c.id} className={cn("px-3 py-2 text-right", menor && "bg-ok-claro text-ok-texto font-semibold")} data-preco-comparado={`${i.id}:${c.id}`} data-menor={menor || undefined}>{celulaPreco(c, i.id)}</td>;
                      })}
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t border-surface-border bg-surface-alt/50">
                  <tr>
                    <td className="px-3 py-1.5 text-xs text-ink-muted">Frete</td>
                    {comparaveis.map((c) => <td key={c.id} className="px-3 py-1.5 text-right text-xs text-ink-muted tabular-nums">{c.frete ? formatarMoeda(c.frete) : "—"}</td>)}
                  </tr>
                  <tr>
                    <td className="px-3 py-2 text-xs font-semibold text-ink">Total</td>
                    {comparaveis.map((c) => <td key={c.id} className={cn("px-3 py-2 text-right font-bold tabular-nums", dados.melhor === c.id && comparaveis.length > 1 ? "text-ok-texto" : "text-ink")} data-total-cotacao={c.id}>{formatarMoeda(c.total)}</td>)}
                  </tr>
                  <tr>
                    <td className="px-3 py-1.5 text-xs text-ink-muted">Entrega · validade</td>
                    {comparaveis.map((c) => <td key={c.id} className="px-3 py-1.5 text-right text-xs text-ink-muted">{c.prazoEntregaDias != null ? `${c.prazoEntregaDias} d` : "—"}{c.validadeEm ? ` · até ${formatarData(c.validadeEm)}` : ""}</td>)}
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </>
      )}

      <Modal aberto={pedindo} onFechar={() => setPedindo(false)} titulo="Pedir cotação" tamanho="md">
        <div className="space-y-3" data-modal-pedir-cotacao>
          <p className="text-sm text-ink-muted">Cada fornecedor recebe um link para responder com os preços, sem precisar de login.</p>
          <div className="relative">
            <Search className="w-4 h-4 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2" aria-hidden />
            <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar fornecedor" className="pl-9" aria-label="Pesquisar fornecedor" data-busca-fornecedor-cotacao />
          </div>
          <ul className="max-h-72 overflow-y-auto divide-y divide-surface-border border border-surface-border rounded-lg" data-opcoes-fornecedor-cotacao>
            {opcoes.length === 0 && <li>{fornecedores.length > 0 && busca.trim()
              ? <SemResultado compacto busca={busca.trim()} onLimpar={() => setBusca("")} />
              : <PrimeiraVez compacto frase={fornecedores.length ? "Todos os fornecedores ativos já têm cotação neste pedido." : "Nenhum fornecedor ativo."} texto={fornecedores.length ? undefined : "O cadastro fica em Clientes e fornecedores."} />}</li>}
            {opcoes.map((f) => (
              <li key={f.id}>
                <label className="flex items-center gap-3 px-3 py-2.5 cursor-pointer hover:bg-surface-alt">
                  <input type="checkbox" checked={escolhidos.includes(f.id)} onChange={(e) => { setEscolhidos((s) => e.target.checked ? [...s, f.id] : s.filter((x) => x !== f.id)); setErroPedir(null); }} data-fornecedor-cotacao={f.id} />
                  <span className="min-w-0">
                    <span className="block text-sm text-ink">{f.nome}</span>
                    <span className="block text-xs text-ink-muted truncate">{[f.telefone, f.email].filter(Boolean).join(" · ") || "Sem contato no cadastro"}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <p className="text-xs text-ink-subtle">{escolhidos.length} {escolhidos.length === 1 ? "escolhido" : "escolhidos"} · até {MAX_FORNECEDORES_COTACAO} por pedido</p>
          {erroPedir && <p role="alert" className="text-sm text-atrasado font-medium" data-erro-pedir-cotacao>{erroPedir}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setPedindo(false)}>Cancelar</Button>
            <Button type="button" onClick={pedir} loading={ocupado === "pedir"} data-confirmar-pedir-cotacao>Pedir cotação</Button>
          </div>
        </div>
      </Modal>

      <Modal aberto={!!digitando} onFechar={() => setDigitando(null)} titulo={digitando ? `Resposta de ${digitando.fornecedor.nome}` : "Resposta"} tamanho="lg">
        {digitando && (
          <RespostaCotacaoForm
            key={digitando.id} itens={dados.itens} inicial={digitando} rotuloEnviar="Salvar resposta"
            onEnviar={salvarResposta} onCancelar={() => setDigitando(null)}
          />
        )}
      </Modal>
    </section>
  );
}

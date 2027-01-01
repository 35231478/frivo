"use client";

import { forwardRef, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, Check, CheckCheck, ChevronRight, FileText, Loader2, Pencil, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Lightbox } from "@/components/ui/lightbox";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { confirmar, toast } from "@/components/ui/avisos";
import { CampoNumero } from "@/components/orcamento/itens-tabela";
import { avisarFaturado, hrefEmitirFatura } from "@/components/faturamento/botao-faturar";
import { cn, formatarDataHora, formatarMoeda } from "@/lib/utils";
import { nomeArquivoFoto, type FotoGaleria } from "@/lib/os/galeria";
import { formatarQtd } from "@/lib/estoque/regras";
import { ROTULO_DESTAQUE, type TipoDestaque } from "@/lib/materiais/regras";
import type { ItemFila, SituacaoConferenciaOs } from "@/lib/materiais/conferencia-server";
import {
  faltaAntesDeAprovar, quemLancou, painelConferir, rotuloParaOlhar, urlConferirOs, type LinhaConferir,
} from "@/lib/os/painel-conferir";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";
import { totalDaConta } from "@/lib/arredondar";

const TOM_DESTAQUE: Record<TipoDestaque, TomStatus> = { BAIXA_REPETIDA: "atrasado", ESTOQUE_NEGATIVO: "atrasado", FORA_DO_PREVISTO: "atencao", SEM_MATERIAL: "previsto" };

interface Resposta {
  conferencia: { situacao: SituacaoConferenciaOs; item: ItemFila } | null;
  podeAprovar: boolean;
  proxima: { id: string; restantes: number } | null;
}

/**
 * FICHA DA OS, parte 5c — O PAINEL CONFERIR, no alto da coluna do atendimento (o botão "Conferir materiais" ou
 * "Conferir e faturar" do topo abre). Numa lista só: os itens da OS, o material de campo a conferir (PJ4.2), os
 * adicionais e o material lançado em campo (A17), com os destaques da conferência na linha do produto. A regra é
 * pura (lib/os/painel-conferir); cada clique usa a rota de sempre, que confere a permissão no servidor:
 *  - Aprovar/Corrigir o material de campo: POST /api/ordens/[id]/orcamento/[itemId]/conferir-campo (Editar a OS);
 *  - Corrigir a quantidade lançada: PATCH /api/ordens/[id]/materiais-campo/[linhaId] (Editar a OS);
 *  - Aprovar a conferência: POST /api/materiais/conferencia (Conferir materiais);
 *  - Aprovar e faturar: depois, POST /api/ordens/[id]/faturar (Medições), que ainda recusa o que não pode.
 * As fotos da OS abrem daqui, em tela cheia, sem sair da conferência; o relato do técnico está logo abaixo, no atendimento.
 */
export const PainelConferir = forwardRef<HTMLElement, {
  os: any;
  /** Vê valores (Financeiro › Ver): sem isso, as colunas de preço e o "A cobrar" somem */
  verValores: boolean;
  /** Editar a OS: corrigir e aprovar a linha */
  podeEditar: boolean;
  /** A mesma pessoa confere e fatura (lib/os/painel-conferir › conferirEFaturar): "Aprovar e faturar" */
  faturarJunto: boolean;
  onFechar: () => void;
  /** O adicional a decidir: leva até ele, no atendimento */
  onDecidir: () => void;
  /** Uma linha mudou ou a conferência foi aprovada: a tela relê a OS */
  onMudou: () => void;
}>(function PainelConferir({ os, verValores, podeEditar, faturarJunto, onFechar, onDecidir, onMudou }, ref) {
  const router = useRouter();
  const [dados, setDados] = useState<Resposta | null>(null);
  const [carregando, setCarregando] = useState(true);
  // Falha não é "nada para conferir": sem a leitura, a tela não diz a situação
  const [falhou, setFalhou] = useState(false);
  const [enviando, setEnviando] = useState<null | "aprovar" | "proxima" | "faturar">(null);
  const [editando, setEditando] = useState<string | null>(null);
  const fotos: FotoGaleria[] = os.galeria?.fotos ?? [];
  const [foto, setFoto] = useState<number | null>(null);

  const carregar = useCallback(async () => {
    const r = await fetch(`/api/ordens/${os.id}/conferencia-materiais`, { cache: "no-store" }).catch(() => null);
    setDados(r?.ok ? await r.json() : null);
    setFalhou(!r?.ok);
    setCarregando(false);
  }, [os.id]);
  useEffect(() => { void carregar(); }, [carregar]);

  const item = dados?.conferencia?.item ?? null;
  const resumo = useMemo(() => painelConferir({
    itens: os.itensOrcamento ?? [], adicionais: os.servicosAdicionais ?? [],
    lancados: item?.lancados ?? [], destaques: item?.destaques ?? [],
    precosAprovados: os.precosAprovados ?? undefined, faturado: os.faturamento?.faturado,
  }), [os.itensOrcamento, os.servicosAdicionais, os.precosAprovados, os.faturamento?.faturado, item]);
  const faturado = Number(os.faturamento?.faturado ?? 0);
  const falta = faltaAntesDeAprovar(resumo);
  const pendente = dados?.conferencia?.situacao === "pendente";

  async function mudou() { setEditando(null); onMudou(); await carregar(); }

  async function aprovarConferencia(): Promise<boolean> {
    const r = await fetch("/api/materiais/conferencia", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ osIds: [os.id] }) }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    if (!r?.ok) { toast(j?.erro ?? "Não foi possível aprovar a conferência. Tente de novo.", "erro"); return false; }
    return true;
  }

  async function aprovar(depois: "fechar" | "proxima") {
    setEnviando(depois === "proxima" ? "proxima" : "aprovar");
    try {
      if (!(await aprovarConferencia())) return;
      toast("Conferência aprovada.");
      if (depois === "proxima" && dados?.proxima) { router.push(urlConferirOs(dados.proxima.id)); router.refresh(); return; }
      onMudou();
      onFechar();
    } finally { setEnviando(null); }
  }

  async function aprovarEFaturar() {
    const valor = formatarMoeda(resumo.aCobrar);
    const ok = await confirmar({
      titulo: "Aprovar e faturar a OS",
      mensagem: `Aprova a conferência e gera a fatura de ${valor}, já liberada para a nota fiscal.`,
      confirmarTexto: "Aprovar e faturar", cancelarTexto: "Voltar",
    });
    if (!ok) return;
    setEnviando("faturar");
    try {
      if (!(await aprovarConferencia())) return;
      const r = await fetch(`/api/ordens/${os.id}/faturar`, { method: "POST" }).catch(() => null);
      const d = await r?.json().catch(() => ({}));
      if (!r?.ok || !d?.id) {
        // A conferência ficou aprovada: o Faturar do topo continua de onde parou
        toast(`Conferência aprovada, mas a fatura não saiu: ${d?.erro ?? "tente pelo Faturar do topo."}`, "erro");
        onMudou(); onFechar();
        return;
      }
      avisarFaturado(d);
      router.push(hrefEmitirFatura(d.id)); router.refresh();
    } finally { setEnviando(null); }
  }

  return (
    <section ref={ref} tabIndex={-1} aria-labelledby="titulo-painel-conferir" data-painel-conferir={carregando ? "carregando" : pendente ? "pendente" : dados?.conferencia?.situacao ?? "fora"}
      className="bg-white rounded-card border border-atencao/40 shadow-card scroll-mt-28 outline-none overflow-hidden">
      <div className="flex max-sm:flex-wrap-reverse items-start justify-between gap-3 max-sm:gap-y-1 px-4 sm:px-5 pt-4 pb-3" data-topo-conferir>
        <div className="min-w-0 max-sm:w-full">
          <h2 id="titulo-painel-conferir" className="font-display text-base font-semibold text-ink">Conferir o que foi lançado em campo</h2>
          <p className="text-sm text-ink-muted mt-0.5">
            {quemLancou(item?.lancados ?? [], item?.tecnicos ?? [])}
          </p>
          {pendente && fotos.length > 0 && (
            <Button type="button" variant="secondary" size="sm" className="mt-2 max-sm:min-h-11" onClick={() => setFoto(0)} data-fotos-conferir={fotos.length}>
              <Camera className="w-4 h-4" aria-hidden /> Ver as fotos ({fotos.length})
            </Button>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0 max-sm:w-full max-sm:justify-between">
          {pendente && <StatusPill tom={resumo.paraOlhar ? "atencao" : "ok"} data-para-olhar={resumo.paraOlhar}>{rotuloParaOlhar(resumo.paraOlhar)}</StatusPill>}
          <button type="button" onClick={onFechar} aria-label="Fechar o painel Conferir" className="ml-auto p-1.5 max-sm:min-w-11 max-sm:min-h-11 max-sm:inline-flex max-sm:items-center max-sm:justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-page" data-fechar-conferir>
            <X className="w-4 h-4" aria-hidden />
          </button>
        </div>
      </div>

      {carregando ? (
        <div className="py-6 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-ink-subtle" aria-label="Carregando" /></div>
      ) : falhou ? (
        <ErroAoCarregar compacto oque="a conferência" onTentar={() => { setCarregando(true); void carregar(); }} />
      ) : !pendente ? (
        <p className="px-4 sm:px-5 pb-4 text-sm text-ink-muted inline-flex items-center gap-1.5" data-conferir-fora>
          <CheckCheck className="w-4 h-4 text-ok" aria-hidden />
          {dados?.conferencia?.situacao === "conferida"
            ? `Conferida${item?.conferidoPor ? ` por ${item.conferidoPor}` : ""}.`
            : "Esta OS não está esperando a conferência. Atualize a página."}
        </p>
      ) : (
        <>
          {resumo.destaquesDaOs.length > 0 && (
            <div className="px-4 sm:px-5 pb-3 flex flex-wrap gap-1.5" data-destaques-os>
              {resumo.destaquesDaOs.map((d, k) => <StatusPill key={k} tom={TOM_DESTAQUE[d.tipo]} tamanho="sm" data-destaque={d.tipo}>{ROTULO_DESTAQUE[d.tipo]}: {d.texto}</StatusPill>)}
            </div>
          )}

          <div className="hidden sm:grid grid-cols-[minmax(0,1fr)_5.5rem_6.5rem_6.5rem_11rem] gap-3 px-5 py-2 bg-surface-page border-y border-surface-linha text-[11px] font-semibold text-ink-muted uppercase tracking-wider" aria-hidden>
            <span>Lançado</span><span className="text-right">Qtd</span>
            <span className="text-right">{verValores ? "Unit. (R$)" : ""}</span><span className="text-right">{verValores ? "Total (R$)" : ""}</span><span />
          </div>
          <ul className="divide-y divide-surface-linha border-t sm:border-t-0 border-surface-linha" data-linhas-conferir>
            {resumo.linhas.map((l) => (
              <LinhaPainel key={l.chave} osId={os.id} linha={l} verValores={verValores} podeEditar={podeEditar}
                editando={editando === l.chave} onEditar={(v) => setEditando(v ? l.chave : null)} onMudou={mudou} onDecidir={onDecidir} />
            ))}
            {resumo.linhas.length === 0 && <li><PrimeiraVez compacto frase="Nada lançado nem cobrado nesta OS." /></li>}
          </ul>

          <div className="px-4 sm:px-5 py-4 border-t border-surface-linha space-y-3 bg-surface-page/40" data-rodape-conferir>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <p className="text-xs text-ink-muted max-w-prose">
                {resumo.aprovadas === 1 ? "1 linha já vem aprovada" : `${resumo.aprovadas} linhas já vêm aprovadas`} (como orçado ou já decididas).
                {" "}O relato do técnico está logo abaixo, no atendimento.
              </p>
              {verValores && (
                <p className="text-sm text-ink-muted whitespace-nowrap" data-a-cobrar={resumo.aCobrar} data-ja-faturado={faturado || undefined}>
                  {faturado > 0 && <span className="tabular-nums mr-3">Já faturado {formatarMoeda(faturado)}</span>}
                  A cobrar <strong className="text-lg text-ink tabular-nums ml-1">{formatarMoeda(resumo.aCobrar)}</strong>
                </p>
              )}
            </div>
            {dados?.podeAprovar ? (
              <div className="flex flex-wrap items-center gap-2 max-sm:[&>button]:w-full" data-botoes-conferir>
                {faturarJunto && verValores ? (
                  <Button type="button" onClick={aprovarEFaturar} loading={enviando === "faturar"} disabled={!!falta || !!enviando} data-aprovar-e-faturar>
                    <FileText className="w-4 h-4" aria-hidden /> Aprovar e faturar {formatarMoeda(resumo.aCobrar)}
                  </Button>
                ) : null}
                <Button type="button" variant={faturarJunto && verValores ? "secondary" : "primary"} onClick={() => aprovar("fechar")}
                  loading={enviando === "aprovar"} disabled={!!falta || !!enviando} data-aprovar-conferencia>
                  <CheckCheck className="w-4 h-4" aria-hidden /> Aprovar a conferência
                </Button>
                {dados.proxima && (
                  <Button type="button" variant="secondary" onClick={() => aprovar("proxima")} loading={enviando === "proxima"} disabled={!!falta || !!enviando} data-aprovar-proxima={dados.proxima.restantes}>
                    Aprovar e abrir a próxima ({dados.proxima.restantes}) <ChevronRight className="w-4 h-4" aria-hidden />
                  </Button>
                )}
                {falta && <span className="text-xs text-atencao-texto" data-falta-aprovar>{falta}</span>}
              </div>
            ) : (
              <p className="text-xs text-ink-muted">Aprovar a conferência pede a permissão Conferir materiais.</p>
            )}
          </div>
        </>
      )}
      {foto !== null && fotos[foto] && (
        <Lightbox indice={foto} onIndice={setFoto} onFechar={() => setFoto(null)}
          itens={fotos.map((f) => ({
            src: f.src, baixar: f.baixar, nomeArquivo: nomeArquivoFoto(f.legenda, f.id), titulo: f.legenda,
            detalhes: [f.atividade ? `Atividade: ${f.atividade.titulo}` : null, [f.enviadoPor, formatarDataHora(f.enviadoEm)].filter(Boolean).join(" · ")],
          }))} />
      )}
    </section>
  );
});

function LinhaPainel({ osId, linha: l, verValores, podeEditar, editando, onEditar, onMudou, onDecidir }: {
  osId: string; linha: LinhaConferir; verValores: boolean; podeEditar: boolean; editando: boolean;
  onEditar: (v: boolean) => void; onMudou: () => Promise<void>; onDecidir: () => void;
}) {
  const [quantidade, setQuantidade] = useState(l.quantidade ?? 0);
  const [valorUnitario, setValorUnitario] = useState(l.valorUnitario ?? 0);
  const [motivo, setMotivo] = useState("");
  const [pedeMotivo, setPedeMotivo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  useEffect(() => { if (!editando) { setQuantidade(l.quantidade ?? 0); setValorUnitario(l.valorUnitario ?? 0); setErro(""); } }, [editando, l.quantidade, l.valorUnitario]);

  async function conferirCampo(corpo: { quantidade: number; valorUnitario: number }) {
    setSalvando(true); setErro("");
    const r = await fetch(`/api/ordens/${osId}/orcamento/${l.id}/conferir-campo`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ acao: "confirmar", ...corpo, ...(motivo.trim() ? { motivoPrecoTabela: motivo.trim() } : {}) }),
    }).catch(() => null);
    const d = await r?.json().catch(() => null);
    setSalvando(false);
    if (!r?.ok) {
      if (d?.precoTabela && r?.status === 400) { setPedeMotivo(true); onEditar(true); }
      setErro(d?.erro ?? "Não foi possível conferir a linha. Tente de novo.");
      return;
    }
    await onMudou();
  }
  async function corrigirLancado() {
    setSalvando(true); setErro("");
    const r = await fetch(`/api/ordens/${osId}/materiais-campo/${l.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ quantidade }) }).catch(() => null);
    const d = await r?.json().catch(() => null);
    setSalvando(false);
    if (!r?.ok) { setErro(d?.erro ?? "Não foi possível corrigir. Tente de novo."); return; }
    if (d?.avisos?.length) toast(d.avisos.join(" "), "info");
    await onMudou();
  }
  const salvar = () => (l.acoes.corrigirPreco ? conferirCampo({ quantidade, valorUnitario }) : corrigirLancado());
  const semPreco = l.origem === "campo" && l.estado === "olhar" && !((l.valorUnitario ?? 0) > 0);
  const podeCorrigir = podeEditar && (l.acoes.corrigirPreco || l.acoes.corrigirQuantidade);
  const qtd = l.quantidade == null ? "" : `${formatarQtd(l.quantidade)}${l.unidade ? ` ${l.unidade}` : ""}`;

  return (
    <li data-linha-conferir={l.chave} data-origem={l.origem} data-estado={l.estado}
      className={cn("px-4 sm:px-5 py-3 sm:grid sm:grid-cols-[minmax(0,1fr)_5.5rem_6.5rem_6.5rem_11rem] sm:gap-3 sm:items-center space-y-2 sm:space-y-0",
        editando && "bg-atencao-claro/40", l.estado === "fora" && "text-ink-muted")}>
      <div className="min-w-0">
        <p className={cn("text-sm font-semibold", l.estado === "fora" ? "text-ink-muted" : "text-ink")}>{l.descricao}</p>
        <p className="text-xs text-ink-muted">{l.detalhe}</p>
        {l.destaques.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-1">
            {l.destaques.map((d, k) => <StatusPill key={k} tom={TOM_DESTAQUE[d.tipo]} tamanho="sm" className="whitespace-normal rounded-lg" data-destaque={d.tipo}>{ROTULO_DESTAQUE[d.tipo]}: {d.texto}</StatusPill>)}
          </div>
        )}
        {semPreco && !editando && <p className="text-xs text-atencao-texto mt-1" data-sem-preco>Sem preço de venda no catálogo: corrija com o preço.</p>}
      </div>

      {editando ? (
        <>
          <label className="block text-xs text-ink-muted sm:text-right">
            <span className="sm:sr-only">Quantidade</span>
            <CampoNumero valor={quantidade} onValor={setQuantidade} className="input-base mt-0.5 sm:mt-0 w-full !py-1.5 text-right sm:bg-white sm:border-surface-border" aria-label={`Quantidade de ${l.descricao}`} data-corrigir-qtd />
          </label>
          {l.acoes.corrigirPreco && verValores ? (
            <label className="block text-xs text-ink-muted sm:text-right">
              <span className="sm:sr-only">Preço unitário (R$)</span>
              <CampoNumero valor={valorUnitario} casas={2} onValor={setValorUnitario} className="input-base mt-0.5 sm:mt-0 w-full !py-1.5 text-right sm:bg-white sm:border-surface-border" aria-label={`Preço de venda de ${l.descricao}`} data-corrigir-preco />
            </label>
          ) : <span />}
          <span className="block text-sm text-right tabular-nums">{verValores && l.acoes.corrigirPreco ? formatarMoeda(totalDaConta(quantidade, valorUnitario)).replace("R$", "").trim() : ""}</span>
          <div className="flex justify-end gap-1.5">
            <Button type="button" size="sm" variant="success" onClick={salvar} loading={salvando} data-salvar-linha>Salvar</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => onEditar(false)} disabled={salvando}>Cancelar</Button>
          </div>
          {pedeMotivo && (
            <label className="block text-xs text-ink-muted sm:col-span-5">Motivo da alteração do preço de tabela (fica no histórico da OS)
              <Input value={motivo} onChange={(ev) => setMotivo(ev.target.value)} maxLength={300} placeholder="Ex.: desconto negociado com o cliente" className="mt-0.5" data-motivo-preco />
            </label>
          )}
        </>
      ) : (
        <>
          <span className="flex sm:block justify-between text-sm text-right tabular-nums" data-qtd-linha>
            <span className="sm:hidden text-xs text-ink-muted">Qtd</span>{qtd}
          </span>
          <span className="hidden sm:block text-sm text-right tabular-nums">{verValores && l.valorUnitario != null ? formatarMoeda(l.valorUnitario).replace("R$", "").trim() : ""}</span>
          <span className={cn("flex sm:block justify-between text-sm text-right tabular-nums", !verValores && "hidden sm:block")} data-total-linha>
            {verValores && l.total != null && <><span className="sm:hidden text-xs text-ink-muted">Total</span>{formatarMoeda(l.total).replace("R$", "").trim()}</>}
          </span>
          <div className="flex flex-wrap justify-end items-center gap-1.5">
            {l.estado === "aprovado" && <StatusPill tom="ok" data-linha-aprovada><Check className="w-3.5 h-3.5" aria-hidden /> Aprovado</StatusPill>}
            {l.estado === "fora" && <span className="text-xs">Fora da cobrança</span>}
            {l.estado === "olhar" && l.acoes.aprovar && podeEditar && !semPreco && (
              <Button type="button" size="sm" variant="outline" onClick={() => conferirCampo({ quantidade: l.quantidade ?? 0, valorUnitario: l.valorUnitario ?? 0 })} loading={salvando} data-aprovar-linha>
                <Check className="w-3.5 h-3.5" aria-hidden /> Aprovar
              </Button>
            )}
            {podeCorrigir && (
              <Button type="button" size="sm" variant="ghost" onClick={() => onEditar(true)} disabled={salvando} data-corrigir-linha>
                <Pencil className="w-3.5 h-3.5" aria-hidden /> Corrigir
              </Button>
            )}
            {l.acoes.decidir && (
              <Button type="button" size="sm" variant="outline" onClick={onDecidir} data-decidir-adicional>Decidir</Button>
            )}
          </div>
        </>
      )}
      {erro && <p role="alert" className="text-xs text-atrasado-texto sm:col-span-5" data-erro-linha>{erro}</p>}
    </li>
  );
}

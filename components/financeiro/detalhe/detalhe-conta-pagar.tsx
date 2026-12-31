"use client";

import { gravarConferindoMudanca } from "@/lib/ao-mesmo-tempo/gravar";
import { motivoNaoAbrirEditarPagar } from "@/lib/cadastros/regras-arquivar";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarCheck, CalendarX, ChevronDown, Clock, DollarSign, ExternalLink, FileText, Loader2, Paperclip, Pencil, Receipt, Repeat,
  ShieldCheck, ShoppingCart, StickyNote, Undo2, UserRound,
} from "lucide-react";
import { confirmar, toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { SeletorCadastro, useCadastro } from "@/components/cadastros/seletor-cadastro";
import { SeletorCategoria } from "@/components/financeiro/seletor-categoria";
import { AnexosDaConta, ListaAnexos } from "@/components/financeiro/lancamento/bloco-anexos";
import { CopiarCodigo } from "@/components/financeiro/copiar-codigo";
import { baixarComprovante, useAcoesContaPagar, type ContaPagarAcao } from "@/components/financeiro/conta-pagar-acoes";
import { Bloco, Campo, PainelDetalhe, QuadroValores, Recolhivel, Subtitulo, TabelaMovimentos, ValorGrande, type LinhaMovimento } from "@/components/financeiro/detalhe/painel-detalhe";
import { AvisoMesFechado } from "@/components/financeiro/detalhe/aviso-mes-fechado";
import { EditorInline } from "@/components/financeiro/detalhe/editor-inline";
import { TabelaCategorias } from "@/components/financeiro/detalhe/tabela-categorias";
import { InformacoesDoLancamento, RateioDoLancamento, resumoDoLancamento, type DadosDoLancamento } from "@/components/financeiro/detalhe/blocos-informar";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { cn, formatarCpfCnpj, formatarData, formatarDataHora, formatarMoeda, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
import { chaveHojeBR } from "@/lib/fuso";
import { textoSemJuros } from "@/lib/financeiro/vencimento-banco";
import { situacaoNaTela, statusVisualPagar, textoVencida } from "@/lib/financeiro-status";
import { ROTULO_ORIGEM_PAGAR } from "@/lib/financeiro/lista-pagar";
import { formatarLinhaDigitavel, lerBoleto } from "@/lib/financeiro/boleto";
import { CLASSE_APROVACAO, MSG_APROVACAO, ROTULO_APROVACAO } from "@/lib/financeiro/aprovacao-pagamento";
import { hrefReciboPagar } from "@/lib/financeiro/recibo-pagamento";
import { hrefAnexoPagar } from "@/lib/financeiro/anexos-receber";
import { numeroNoConjunto, rotuloNoConjunto } from "@/lib/financeiro/parcelas";
import { temRateio } from "@/lib/financeiro/rateio";
import { ROTULO_EVENTO_CP, textoDoEstorno } from "@/lib/financeiro/pagamento-pagar";
import type { ItemCadastro } from "@/lib/cadastros/opcoes";
import type { DetalhePagar } from "@/lib/financeiro/conta-pagar-detalhe-server";
import { ROTULOS_LANCAMENTO, movimentosDoPagar, quadroDeValores, tituloDoDetalhe, type PainelEmpilhado } from "@/lib/financeiro/detalhe-lancamento";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";
import { LinkSePode } from "@/components/ui/link-se-pode";

const ROT = ROTULOS_LANCAMENTO.despesa;
/** A regra do dinheiro, no ⓘ do valor (era o ⓘ da ficha antiga) */
const AJUDA = "Pagamento parcial deixa a conta em aberto pelo que falta. Conta lançada não se apaga: cancelar ou excluir deixa no histórico; com pagamento, estorne antes.";
const ABERTAS = new Set(["PENDENTE", "PAGO_PARCIAL", "VENCIDO"]);
const forma = (f: string | null | undefined) => (f ? LABELS_FORMA_PAGAMENTO[f] ?? f : "—");
const data = (d: string | null | undefined) => (d ? formatarData(d) : "—");
/** Os botões "Ações ▾" (linha) e "Outras ações ▾" (rodapé): os mesmos do receber */
const GATILHO = "inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-sm font-semibold text-acento bg-acento-claro hover:bg-acento-claro/70 whitespace-nowrap";
const GATILHO_RODAPE = "inline-flex items-center gap-1.5 px-3 sm:px-4 py-2.5 rounded-lg text-sm font-semibold bg-white border border-surface-border text-ink hover:bg-surface-alt whitespace-nowrap";
const BOTAO_SECAO = "inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold text-white bg-acento hover:bg-acento-hover";

type Secao = "observacoes" | "anexos" | "categorias" | "parcelas" | "boleto" | "historico";

/** As ações a partir do detalhe (a conta aberta fora da página da lista também tem tudo o que elas precisam) */
export function acoesDoDetalhePagar(d: DetalhePagar): ContaPagarAcao {
  return {
    id: d.id, numero: d.numero, fornecedor: d.fornecedor.nome, valorTotal: d.valorTotal, valorPago: d.valorPago, saldoRestante: d.saldo,
    status: d.status, recorrenciaId: d.recorrenciaId, descricao: d.descricao, dataVencimento: d.dataVencimento,
    semBoleto: !d.linhaDigitavel && !d.naoEditar, contaBancariaId: d.contaBancariaId, agendadoEm: d.agendadoEm, formaPagamento: d.formaPagamento,
    ehParcela: !!d.lancamentoId && (d.parcelaTotal ?? 0) > 1, baixaConciliadaId: d.baixaConciliadaId ?? null,
    situacaoAprovacao: d.aprovacao?.situacao ?? null, lancadaPorMim: d.aprovacao?.lancadaPorMim,
  };
}

/** Os blocos do "Informar pagamento" */
export function dadosDoLancamento(d: DetalhePagar, podeEditar: boolean): DadosDoLancamento {
  return {
    tipo: "despesa", id: d.id, pessoa: d.reembolso?.tecnico.nome ?? d.fornecedor.nome, codigoReferencia: d.codigoReferencia, competencia: d.dataCompetencia,
    categoriaId: d.categoriaId, categoria: d.categoria ? `${d.categoria.nome}${d.categoria.ativo ? "" : " (inativa)"}` : "—",
    centroCustoId: d.centroCustoId, centroCusto: d.centroCusto ? `${d.centroCusto.nome}${d.centroCusto.ativo ? "" : " (inativo)"}` : null,
    recorrente: !!d.recorrenciaId, vencimento: d.dataVencimento, parcela: numeroNoConjunto(d),
    descricao: d.descricao, valor: d.valorTotal, rateio: d.rateio, podeLapis: podeEditar && !d.naoEditar && !d.baixaConciliadaId, soDescricao: podeEditar && !!d.baixaConciliadaId,
  };
}

/** Enquanto o detalhe não chega: as ações não aparecem (o hook precisa de uma conta) */
const CONTA_VAZIA: ContaPagarAcao = { id: "", numero: "", fornecedor: "", valorTotal: 0, valorPago: 0, saldoRestante: 0, status: "CANCELADO" };

/**
 * "Detalhes da despesa" / "Detalhes da parcela 2/3" — o painel de Contas a pagar no desenho do Conta Azul (p00–p02),
 * com os MESMOS blocos do receber (PainelDetalhe, Bloco, Campo, TabelaMovimentos, QuadroValores, PainelInformar):
 * docs/financeiro/detalhe-do-lancamento.md, "Como ficou (PR C)". Busca a conta sozinho (GET
 * /api/contas-pagar/[id]/detalhe). As ações são as MESMAS do ⋮ da lista (useAcoesContaPagar).
 */
export function DetalheContaPagar({ id, onFechar, onAbrirConta, onAlterada, fundo, painel, onAbrirPainel, onFecharPainel }: {
  id: string | null; onFechar: () => void;
  /** Abre outra conta no mesmo painel (a parcela irmã) */
  onAbrirConta: (id: string) => void;
  /** Uma ação mudou a conta (além do router.refresh) */
  onAlterada?: () => void;
  /** O que fica por baixo, inerte (seletor CSS) */
  fundo?: string;
  /** O nível empilhado por cima ("Informar pagamento"), guardado no endereço (useDetalheNaUrl); os três juntos */
  painel?: PainelEmpilhado | null; onAbrirPainel?: (p: PainelEmpilhado) => void; onFecharPainel?: () => void;
}) {
  const router = useRouter();
  const podeEditar = usePermissoes().pode("financeiro", "fluxoCaixa");
  const [d, setD] = useState<DetalhePagar | null>(null);
  const [erro, setErro] = useState("");
  const [versao, setVersao] = useState(0);
  const recarregar = useCallback(() => setVersao((v) => v + 1), []);
  const carregado = useRef<string | null>(null);
  const abrirSecaoRef = useRef<((s: Secao, editar?: boolean) => void) | null>(null);

  useEffect(() => {
    if (!id) { setD(null); setErro(""); carregado.current = null; return; }
    let vivo = true;
    // Trocar de conta limpa a tela; reler a mesma (depois de uma ação) mantém o que está na tela até chegar
    if (carregado.current !== id) { setD(null); setErro(""); }
    fetch(`/api/contas-pagar/${id}/detalhe`)
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!vivo) return;
        if (r.ok) { setD({ ...j, pagamentos: j.pagamentos ?? [], eventos: j.eventos ?? [], parcelas: j.parcelas ?? [], rateio: j.rateio ?? [], anexos: j.anexos ?? [] }); carregado.current = id; }
        else setErro(r.status === 404 ? "Conta não encontrada. Atualize a página." : j.erro ?? "Não foi possível carregar. Tente de novo.");
      })
      .catch(() => vivo && setErro("Sem conexão. Tente de novo."));
    return () => { vivo = false; };
  }, [id, versao]);

  const conta = d ? acoesDoDetalhePagar(d) : null;
  const alterada = useCallback(() => { recarregar(); onAlterada?.(); }, [recarregar, onAlterada]);
  const controle = painel !== undefined && onAbrirPainel && onFecharPainel ? { atual: painel, abrir: onAbrirPainel, fechar: onFecharPainel } : undefined;
  const lancamento = d ? dadosDoLancamento(d, podeEditar) : null;
  const acoes = useAcoesContaPagar({
    conta: conta ?? CONTA_VAZIA, contaPadraoId: d?.contaPadraoId, painel: controle, onAlterada: alterada, onExcluida: () => { onFechar(); onAlterada?.(); },
    blocosInformar: lancamento ? {
      resumo: resumoDoLancamento(lancamento),
      antes: <InformacoesDoLancamento d={lancamento} onGravado={() => { alterada(); router.refresh(); }} />,
      depois: <RateioDoLancamento d={lancamento} />,
    } : undefined,
  });

  const titulo = d ? tituloDoDetalhe("despesa", d) : ROT.titulo;
  return (
    <PainelDetalhe aberto={!!id} onFechar={onFechar} titulo={titulo} fundo={fundo} dados={{ "data-detalhes-conta": id ?? "", "data-lado": "pagar" }}
      documento={d ? <Documento d={d} /> : undefined}
      rodape={d && conta ? <Rodape d={d} acoes={acoes} onFechar={onFechar} abrirSecao={(s, editar) => abrirSecaoRef.current?.(s, editar)} /> : (
        <Button variant="secondary" onClick={onFechar} data-detalhes-voltar>Voltar</Button>
      )}>
      {erro && <ErroAoCarregar oque="a conta" motivo={erro} onTentar={() => { setErro(""); recarregar(); }} data-erro-detalhe />}
      {!d && !erro && <p className="flex items-center gap-2 text-sm text-ink-muted" data-carregando-detalhe><Loader2 className="w-4 h-4 animate-spin" /> Carregando…</p>}
      {d && <AvisoMesFechado mes={d.mesFechado} />}
      {d && conta && (
        <Corpo d={d} acoes={acoes} podeEditar={podeEditar} onAbrirConta={onAbrirConta}
          recarregar={() => { recarregar(); router.refresh(); onAlterada?.(); }} registrarAbrirSecao={(f) => { abrirSecaoRef.current = f; }} />
      )}
      {d && conta && acoes.modais}
    </PainelDetalhe>
  );
}

type Acoes = ReturnType<typeof useAcoesContaPagar>;

/** Ao lado do título: o número e a origem com link (o "Compra: N" do Conta Azul) */
function Documento({ d }: { d: DetalhePagar }) {
  const vinculos: { href: string; rotulo: string; icone: ReactNode }[] = [];
  if (d.notaCompra) vinculos.push({ href: `/estoque/notas/${d.notaCompra.id}`, rotulo: `NF ${d.notaCompra.numero}/${d.notaCompra.serie}`, icone: <FileText className="w-3 h-3" aria-hidden /> });
  if (d.pedidoCompra) vinculos.push({ href: `/compras/pedidos/${d.pedidoCompra.id}`, rotulo: `Pedido ${d.pedidoCompra.numero}`, icone: <ShoppingCart className="w-3 h-3" aria-hidden /> });
  if (d.projeto) vinculos.push({ href: `/projetos/${d.projeto.id}`, rotulo: `Obra ${d.projeto.numero}`, icone: <ExternalLink className="w-3 h-3" aria-hidden /> });
  return (
    <>
      <span className="font-mono tabular-nums text-ink-muted" data-detalhe-numero>{d.numero}</span>
      {vinculos.length > 0 && (
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1" data-detalhe-origem={d.origem}>
          {vinculos.map((v) => (
            <LinkSePode key={v.href} href={v.href} className="inline-flex items-center gap-1 font-semibold text-acento hover:underline" data-vinculo={v.href}>
              {v.icone} {v.rotulo}
            </LinkSePode>
          ))}
        </span>
      )}
      {d.valorEstimado && <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-atencao-claro text-atencao-texto" title="Valor estimado: ajuste quando o boleto chegar" data-selo-estimado>a confirmar</span>}
    </>
  );
}

/* ───────── O rodapé: Voltar | Outras ações ▾ | Editar | Informar pagamento (a parcela se edita nas Outras ações, como no Conta Azul) ───────── */

function Rodape({ d, acoes, onFechar, abrirSecao }: { d: DetalhePagar; acoes: Acoes; onFechar: () => void; abrirSecao: (s: Secao, editar?: boolean) => void }) {
  const aberta = ABERTAS.has(d.status);
  return (
    <>
      <Button variant="secondary" onClick={onFechar} data-detalhes-voltar>Voltar</Button>
      <div className="flex items-center justify-end gap-2 min-w-0" data-acoes-detalhes>
        <MenuAcoes rotulo="Outras ações" semIcones largura="min-w-64" classeGatilho={GATILHO_RODAPE} dadosGatilho={{ "data-outras-acoes": "" }}
          gatilho={<><span className="sm:hidden">Mais</span><span className="hidden sm:inline">Outras ações</span> <ChevronDown className="w-4 h-4" /></>}>
          {(f) => (
            <>
              <p role="presentation" className="px-3 pt-2 pb-1 text-xs font-semibold text-acento" data-grupo-menu="lancamento">{d.lancamentoId ? "Ações da parcela" : "Ações do lançamento"}</p>
              {acoes.podeMexer && <ItemMenu icone={Paperclip} onClick={() => { f(); abrirSecao("anexos", true); }} id="adicionar-anexos">Adicionar anexos</ItemMenu>}
              {acoes.podeMexer && !d.naoEditar && !d.baixaConciliadaId && <ItemMenu icone={StickyNote} onClick={() => { f(); abrirSecao("observacoes", true); }} id="adicionar-observacao">Adicionar observação</ItemMenu>}
              <p role="presentation" className="px-3 pt-3 pb-1 text-xs font-semibold text-acento" data-grupo-menu="outras">Outras ações</p>
              {acoes.itens(f)}
            </>
          )}
        </MenuAcoes>
        {/* No celular o Editar fica no Mais: os quatro não cabem numa linha */}
        {aberta && acoes.podeMexer && !d.naoEditar && !d.lancamentoId && (
          <Button variant="secondary" onClick={() => acoes.abrir("editar")} className="hidden sm:inline-flex" data-detalhes-editar><Pencil className="w-4 h-4" /> Editar</Button>
        )}
        {/* Paga: o recibo vira a ação principal, como no Conta Azul (e na receita) */}
        {d.status === "PAGO_TOTAL" && (
          <a href={hrefReciboPagar(d.id)} target="_blank" rel="noreferrer" className="btn-primary inline-flex items-center gap-2" data-detalhes-recibo>
            <Receipt className="w-4 h-4" /> Emitir recibo
          </a>
        )}
        {/* Aprovar pagamento: até a decisão, os dois ficam no lugar do Informar pagamento (no celular, o Recusar fica no Mais) */}
        {aberta && acoes.semAprovacao && acoes.podeDecidir && !d.aprovacao?.lancadaPorMim && (
          <>
            {!acoes.naoRecusar && <Button variant="secondary" onClick={() => acoes.abrir("recusar")} className="hidden sm:inline-flex" data-detalhes-recusar>Recusar</Button>}
            <Button onClick={() => void acoes.aprovar()} loading={acoes.agendando} data-detalhes-aprovar><ShieldCheck className="w-4 h-4" /> Aprovar</Button>
          </>
        )}
        {aberta && acoes.podeMexer && !acoes.semAprovacao && (
          <Button onClick={() => acoes.abrir("pagar")} aria-label={ROT.informar} data-detalhes-pagar>
            <DollarSign className="w-4 h-4" /> <span className="sm:hidden">Pagar</span><span className="hidden sm:inline">{ROT.informar}</span>
          </Button>
        )}
      </div>
    </>
  );
}

/** Aprovar pagamento: a situação numa linha, com quem decidiu e o motivo da recusa */
function Aprovacao({ a }: { a: NonNullable<DetalhePagar["aprovacao"]> }) {
  const quem = [a.por && `por ${a.por}`, a.em && `em ${formatarDataHora(a.em)}`].filter(Boolean).join(" ");
  return (
    <p className={cn("rounded-lg px-3 py-2 text-sm", CLASSE_APROVACAO[a.situacao])} data-aprovacao={a.situacao}>
      <strong className="font-semibold">{ROTULO_APROVACAO[a.situacao]}</strong>{quem && ` ${quem}`}{a.motivo && `: ${a.motivo}`}
      {a.situacao === "AGUARDANDO" && a.lancadaPorMim && `. ${MSG_APROVACAO.propria}`}
    </p>
  );
}

/* ───────── O miolo ───────── */

function Corpo({ d, acoes, podeEditar, onAbrirConta, recarregar, registrarAbrirSecao }: {
  d: DetalhePagar; acoes: Acoes; podeEditar: boolean; onAbrirConta: (id: string) => void; recarregar: () => void;
  registrarAbrirSecao: (f: (s: Secao, editar?: boolean) => void) => void;
}) {
  const ehParcela = !!d.lancamentoId && (d.parcelaTotal ?? 0) > 1;
  const [abertas, setAbertas] = useState<Set<Secao>>(new Set());
  const [editandoObs, setEditandoObs] = useState(false);
  const [gerindoAnexos, setGerindoAnexos] = useState(false);
  const refs = useRef<Partial<Record<Secao, HTMLDivElement | null>>>({});
  const alternar = (s: Secao) => setAbertas((xs) => { const n = new Set(xs); if (n.has(s)) n.delete(s); else n.add(s); return n; });
  const abrirSecao = useCallback((s: Secao, editar = false) => {
    setAbertas((xs) => new Set(xs).add(s));
    if (editar && s === "observacoes") setEditandoObs(true);
    if (editar && s === "anexos") setGerindoAnexos(true);
    requestAnimationFrame(() => refs.current[s]?.scrollIntoView?.({ block: "start", behavior: "smooth" }));
  }, []);
  registrarAbrirSecao(abrirSecao);
  useEffect(() => { setAbertas(new Set()); setEditandoObs(false); setGerindoAnexos(false); }, [d.id]);

  // O lápis: as mesmas travas do Editar (o servidor confere)
  const podeLapis = podeEditar && !d.naoEditar && !d.baixaConciliadaId;
  // A paga ainda corrige a categoria e o centro de custo
  const podeClassificar = podeEditar && !motivoNaoAbrirEditarPagar(d) && !d.baixaConciliadaId;
  // Conciliada com o extrato do banco: só a descrição e os anexos mudam (como no Extrato)
  const podeDescrever = podeLapis || (podeEditar && !!d.baixaConciliadaId);
  async function gravar(campos: Record<string, unknown>, aviso: string): Promise<string | null> {
    try {
      const antes = { descricao: d.descricao, observacao: d.observacao ?? "", categoriaId: d.categoriaId, centroCustoId: d.centroCustoId };
      const res = await gravarConferindoMudanca(`/api/contas-pagar/${d.id}`, { ...campos, antes });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) return j.erro ?? "Não foi possível salvar. Tente de novo.";
      toast(aviso, "sucesso");
      recarregar();
      return null;
    } catch { return "Sem conexão. Tente de novo."; }
  }

  const cad = useCadastro("categorias-financeiras");
  const comRateio = temRateio(d.rateio);
  const [catRascunho, setCatRascunho] = useState("");
  const [centroRascunho, setCentroRascunho] = useState("");
  const [descRascunho, setDescRascunho] = useState("");
  const nomeCategoria = d.categoria ? `${d.categoria.nome}${d.categoria.ativo ? "" : " (inativa)"}` : "—";
  const centrosRateio = comRateio ? [...new Set(d.rateio.flatMap((l) => l.centros.map((c) => c.nome ?? c.centroCustoId)))] : [];
  const nomeCentro = comRateio
    ? (centrosRateio.length === 0 ? "—" : centrosRateio.length === 1 ? centrosRateio[0] : `${centrosRateio.length} informados`)
    : d.centroCusto ? `${d.centroCusto.nome}${d.centroCusto.ativo ? "" : " (inativo)"}` : "—";
  // PR E: o Editar empilhado por cima do detalhe (o mesmo do rodapé e do ⋮)
  const irEditar = () => acoes.abrir("editar");

  const categoria = (
    <EditorInline rotulo="Categoria" dados={{ "data-campo-categoria": "" }}
      valor={comRateio
        ? <button type="button" onClick={() => abrirSecao("categorias")} className="text-acento hover:underline" data-categorias-informadas>{`${d.rateio.length} informadas`}</button>
        : nomeCategoria}
      aoAbrir={() => setCatRascunho(d.categoriaId ?? "")}
      // Com rateio, a categoria muda nas linhas do rateio (no Editar), como o servidor exige
      onLapis={podeClassificar && comRateio ? irEditar : undefined}
      onSalvar={podeClassificar && !comRateio ? () => gravar({ categoriaId: catRascunho || null }, "Categoria alterada.") : undefined}
      campo={<SeletorCategoria tipo="DESPESA" itens={cad.itens as unknown as ItemCadastro[]} valor={catRascunho} vazio="Sem categoria" onChange={setCatRascunho} />} />
  );
  const centro = (
    <EditorInline rotulo="Centro de custo" dados={{ "data-campo-centro": "" }} valor={nomeCentro}
      aoAbrir={() => setCentroRascunho(d.centroCustoId ?? "")}
      onLapis={podeClassificar && comRateio ? irEditar : undefined}
      onSalvar={podeClassificar && !comRateio ? () => gravar({ centroCustoId: centroRascunho || null }, "Centro de custo alterado.") : undefined}
      campo={<SeletorCadastro entidade="centros-custo" valor={centroRascunho} vazio="Sem centro de custo" onChange={setCentroRascunho} nome="centroCustoId" />} />
  );
  const descricao = (
    <EditorInline rotulo="Descrição" dados={{ "data-campo-descricao": "" }} valor={d.descricao}
      aoAbrir={() => setDescRascunho(d.descricao)} podeSalvar={!!descRascunho.trim()}
      onSalvar={podeDescrever ? () => gravar({ descricao: descRascunho.trim() }, "Descrição alterada.") : undefined}
      campo={<Input value={descRascunho} onChange={(e) => setDescRascunho(e.target.value)} maxLength={500} aria-label="Descrição" autoFocus data-input-descricao />} />
  );
  const fornecedor = d.reembolso
    ? <LinkSePode href={`/colaboradores/${d.reembolso.tecnico.id}/editar`} className="text-acento hover:underline" data-favorecido-colaborador={d.reembolso.tecnico.id}>{d.reembolso.tecnico.nome}</LinkSePode>
    : <span data-fornecedor-conta>{d.fornecedor.nome}{d.fornecedor.documento && <span className="block text-xs">{formatarCpfCnpj(d.fornecedor.documento)}</span>}</span>;

  const quadro = useMemo(() => quadroDeValores({
    saldo: ABERTAS.has(d.status) ? d.saldo : 0,
    recebimentos: movimentosDoPagar(d.pagamentos.map((p) => ({ valor: p.valor, jurosMulta: p.jurosMulta, multa: p.multa, desconto: p.desconto, estornadoEm: p.estornadoEm }))),
  }), [d]);
  const linhas = useLinhas(d, acoes);

  const frivo = <CamposDoFrivo d={d} onAlterada={recarregar} />;
  return (
    <>
      {d.aprovacao && <Aprovacao a={d.aprovacao} />}
      {d.reembolso && <Reembolso r={d.reembolso} aberta={ABERTAS.has(d.status)} />}
      {ehParcela ? (
        <>
          <Bloco titulo="Informações sobre a competência" dados={{ "data-bloco": "competencia" }}>
            <p className="text-sm text-ink-muted" data-frase-parcela>
              Esta é a parcela {rotuloNoConjunto(d.parcelaNumero, d.parcelaTotal)}. As outras parcelas do lançamento estão em{" "}
              <button type="button" onClick={() => abrirSecao("parcelas")} className="text-acento hover:underline" data-ver-parcelas>Parcelas</button>.
            </p>
            <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-x-6 gap-y-4">
              <Campo rotulo={d.reembolso ? "Favorecido" : ROT.pessoa}>{fornecedor}</Campo>
              <Campo rotulo="Categoria">{categoria}</Campo>
              <Campo rotulo="Centro de custo">{centro}</Campo>
              <Campo rotulo="Data de competência">{data(d.dataCompetencia)}</Campo>
              <Campo rotulo="Recorrente" dados={{ "data-campo-recorrente": "" }}>{d.recorrenciaId ? "Sim" : "Não"}</Campo>
            </dl>
          </Bloco>
          <Bloco titulo={ROT.secaoMovimento} dados={{ "data-bloco": "movimento" }}>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <dl className="grid grid-cols-1 sm:grid-cols-3 gap-x-6 gap-y-4 flex-1 min-w-0">
                <Campo rotulo="Parcela">{rotuloNoConjunto(d.parcelaNumero, d.parcelaTotal)}</Campo>
                <Campo rotulo="Vencimento">{data(d.dataVencimento)}</Campo>
                <Campo rotulo="Descrição">{descricao}</Campo>
                {frivo}
              </dl>
              <ValorGrande rotulo="Valor da parcela" valor={d.valorTotal} dica={AJUDA} />
            </div>
            <Avisos d={d} />
            <TabelaMovimentos linhas={linhas} rotulos={ROT} />
            <QuadroValores quadro={quadro} rotulos={ROT} />
          </Bloco>
        </>
      ) : (
        <Bloco titulo="Informações de lançamento" dados={{ "data-bloco": "lancamento" }}>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <dl className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-x-6 gap-y-4 flex-1 min-w-0">
              <Campo rotulo={d.reembolso ? "Favorecido" : ROT.pessoa}>{fornecedor}</Campo>
              <Campo rotulo={ROT.tipo} dados={{ "data-campo-tipo": "" }}>{ROTULO_ORIGEM_PAGAR[d.origem] ?? "Lançamento manual"}</Campo>
              <Campo rotulo="Data de competência">{data(d.dataCompetencia)}</Campo>
              <Campo rotulo="Categoria">{categoria}</Campo>
              <Campo rotulo="Centro de custo">{centro}</Campo>
              <Campo rotulo="Código de referência" dica="Um código para achar a conta (o número do pedido ou da nota do fornecedor). Entra na pesquisa da lista." dados={{ "data-campo-codigo": "" }}>
                {d.codigoReferencia || "—"}
              </Campo>
              <Campo rotulo="Vencimento">{data(d.dataVencimento)}</Campo>
              <Campo rotulo="Descrição" className="sm:col-span-2">{descricao}</Campo>
              {frivo}
            </dl>
            <ValorGrande rotulo="Valor total" valor={d.valorTotal} dica={AJUDA} />
          </div>
          <Avisos d={d} />
          <Subtitulo>{ROT.secaoMovimento}</Subtitulo>
          <TabelaMovimentos linhas={linhas} rotulos={ROT} />
          <QuadroValores quadro={quadro} rotulos={ROT} />
        </Bloco>
      )}

      {/* Os blocos que abrem e fecham, na ordem do Conta Azul; depois, os que só o Frivo tem */}
      <div ref={(el) => { refs.current.observacoes = el; }}>
        <Recolhivel titulo="Observações" aberto={abertas.has("observacoes")} onAlternar={() => alternar("observacoes")} dados={{ "data-secao": "observacoes" }}
          acao={podeLapis && !editandoObs ? <button type="button" onClick={() => abrirSecao("observacoes", true)} className={BOTAO_SECAO} data-inserir-observacao>Inserir observação</button> : undefined}>
          {editandoObs
            ? <FormObservacao inicial={d.observacao ?? ""} onCancelar={() => setEditandoObs(false)}
                onSalvar={async (texto) => { const e = await gravar({ observacao: texto.trim() || null }, "Observação salva."); if (!e) setEditandoObs(false); return e; }} />
            : d.observacao ? <p className="text-sm text-ink whitespace-pre-wrap" data-detalhe-obs>{d.observacao}</p>
            : <PrimeiraVez compacto frase="Nenhuma observação." data-sem-observacao />}
        </Recolhivel>
      </div>

      <div ref={(el) => { refs.current.anexos = el; }}>
        <Recolhivel titulo="Anexos" aberto={abertas.has("anexos")} onAlternar={() => alternar("anexos")} dados={{ "data-secao": "anexos" }}
          acao={acoes.podeMexer && !gerindoAnexos ? <button type="button" onClick={() => abrirSecao("anexos", true)} className={BOTAO_SECAO} data-inserir-anexos>Inserir anexos</button> : undefined}>
          {gerindoAnexos ? (
            <div className="space-y-3" data-gerir-anexos>
              <AnexosDaConta contaId={d.id} rota="/api/contas-pagar" />
              {d.anexos.some((a) => a.doLancamento) && (
                <ListaAnexos itens={d.anexos.filter((a) => a.doLancamento).map((a) => ({
                  chave: a.id, nome: a.nome, tamanho: a.tamanho, tipo: a.tipo, href: hrefAnexoPagar(a.contaId, a.id), doLancamento: true,
                }))} />
              )}
              <div className="flex justify-end">
                <Button variant="secondary" onClick={() => { setGerindoAnexos(false); recarregar(); }} data-concluir-anexos>Concluir</Button>
              </div>
            </div>
          ) : d.anexos.length > 0 ? (
            <div data-detalhe-anexos>
              <ListaAnexos itens={d.anexos.map((a) => ({
                chave: a.id, nome: a.nome, tamanho: a.tamanho, tipo: a.tipo, href: hrefAnexoPagar(a.contaId, a.id), doLancamento: a.doLancamento,
              }))} />
            </div>
          ) : <PrimeiraVez compacto frase="Nenhum anexo." data-sem-anexos />}
        </Recolhivel>
      </div>

      <div ref={(el) => { refs.current.categorias = el; }}>
        <Recolhivel titulo="Informações de categoria e centro de custo" aberto={abertas.has("categorias")} onAlternar={() => alternar("categorias")} dados={{ "data-secao": "categorias" }}>
          <TabelaCategorias rateio={d.rateio} nomeCategoria={nomeCategoria} nomeCentro={d.centroCusto?.nome ?? null} valor={d.valorTotal} />
        </Recolhivel>
      </div>

      {/* Do Frivo: sem bloco no Conta Azul, no fim */}
      {d.parcelas.length > 1 && (
        <div ref={(el) => { refs.current.parcelas = el; }}>
          <Recolhivel titulo={`Parcelas · total ${formatarMoeda(d.parcelas.reduce((s, p) => s + p.valorTotal, 0))}`}
            aberto={abertas.has("parcelas")} onAlternar={() => alternar("parcelas")} dados={{ "data-secao": "parcelas" }}>
            <ListaParcelas d={d} onAbrirConta={onAbrirConta} />
          </Recolhivel>
        </div>
      )}
      {d.linhaDigitavel && (
        <Recolhivel titulo="Boleto" aberto={abertas.has("boleto")} onAlternar={() => alternar("boleto")} dados={{ "data-secao": "boleto" }}>
          <div className="space-y-3 text-sm" data-boleto-conta>
            <div>
              <p className="text-xs font-semibold text-ink">Linha digitável</p>
              <div className="flex items-start justify-between gap-3">
                <p className="font-mono text-ink break-all" data-linha-digitavel>{formatarLinhaDigitavel(d.linhaDigitavel)}</p>
                <CopiarCodigo texto={d.linhaDigitavel} rotulo="Copiar linha" />
              </div>
            </div>
            {d.codigoBarrasBoleto && (
              <div>
                <p className="text-xs font-semibold text-ink">Código de barras</p>
                <div className="flex items-start justify-between gap-3">
                  <p className="font-mono text-xs text-ink-muted break-all" data-codigo-barras>{d.codigoBarrasBoleto}</p>
                  <CopiarCodigo texto={d.codigoBarrasBoleto} rotulo="Copiar código" />
                </div>
              </div>
            )}
            <InfoBoleto linha={d.linhaDigitavel} vencimento={d.dataVencimento} />
          </div>
        </Recolhivel>
      )}
      <Recolhivel titulo="Histórico" aberto={abertas.has("historico")} onAlternar={() => alternar("historico")} dados={{ "data-secao": "historico" }}>
        <ol className="space-y-2 text-sm" data-detalhe-historico>
          {d.eventos.map((e) => (
            <li key={e.id} data-evento={e.tipo}>
              <p className="text-ink"><strong className="font-semibold">{ROTULO_EVENTO_CP[e.tipo] ?? e.tipo}</strong>{e.detalhe ? ` — ${e.detalhe}` : ""}</p>
              <p className="text-xs text-ink-subtle">{formatarDataHora(e.criadoEm)}{e.usuario ? ` · ${e.usuario}` : ""}</p>
            </li>
          ))}
        </ol>
      </Recolhivel>
    </>
  );
}

/** CE-19: pausar e retomar a despesa que se repete */
function PausarRepeticao({ regra, onFeito }: { regra: NonNullable<DetalhePagar["recorrencia"]>; onFeito: () => void }) {
  const { pode } = usePermissoes();
  const [ocupado, setOcupado] = useState(false);
  if (!pode("financeiro", "fluxoCaixa") || !["ATIVA", "PAUSADA"].includes(regra.situacao)) return null;
  const pausar = regra.situacao === "ATIVA";
  async function agir() {
    if (!(await confirmar(pausar
      ? { titulo: "Pausar a repetição?", mensagem: "As contas em aberto dos próximos meses são canceladas. A do mês atual continua.", confirmarTexto: "Pausar" }
      : { titulo: "Retomar a repetição?", mensagem: "As contas canceladas pela pausa voltam a ficar em aberto, do mês atual em diante.", confirmarTexto: "Retomar" }))) return;
    setOcupado(true);
    const r = await fetch(`/api/contas-pagar/recorrencias/${regra.id}/acao`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: pausar ? "PAUSAR" : "RETOMAR" }),
    }).catch(() => null);
    const j = await r?.json().catch(() => null);
    setOcupado(false);
    if (!r?.ok) { toast(j?.erro ?? "Não foi possível mudar a repetição. Tente de novo.", "erro"); return; }
    toast(pausar ? "Repetição pausada." : "Repetição retomada.");
    onFeito();
  }
  return (
    <button type="button" onClick={agir} disabled={ocupado} data-repeticao-acao={pausar ? "pausar" : "retomar"}
      className="block text-sm text-acento hover:underline disabled:opacity-50">{pausar ? "Pausar repetição" : "Retomar repetição"}</button>
  );
}

/** O que só o Frivo tem no cabeçalho do lançamento: previsão de pagamento, a repetição e a obra */
function CamposDoFrivo({ d, onAlterada }: { d: DetalhePagar; onAlterada: () => void }) {
  return (
    <>
      <Campo rotulo="Previsão de pagamento" dica="A data em que a empresa pretende pagar. Não muda o vencimento nem a situação." dados={{ "data-campo-previsao": "" }}>
        {data(d.previsaoPagamento)}
      </Campo>
      <Campo rotulo="Forma de pagamento" dados={{ "data-campo-forma": "" }}>{forma(d.formaPagamento)}</Campo>
      <Campo rotulo="Conta de pagamento" dados={{ "data-campo-conta": "" }}>
        {d.contaBancaria ? `${d.contaBancaria.nome}${d.contaBancaria.ativo ? "" : " (inativa)"}` : "—"}
      </Campo>
      {d.banco && <Campo rotulo="Banco do fornecedor" dados={{ "data-campo-banco-fornecedor": "" }}>{d.banco}</Campo>}
      {d.recorrencia && (
        <Campo rotulo="Repetição" dados={{ "data-recorrencia-origem": d.recorrencia.id }}>
          <span className="inline-flex items-center gap-1"><Repeat className="w-3.5 h-3.5" aria-hidden /> {d.recorrencia.texto}{d.recorrencia.situacao === "PAUSADA" ? " · Pausada" : d.recorrencia.situacao === "ENCERRADA" ? " · Encerrada" : ""}</span>
          <PausarRepeticao regra={d.recorrencia} onFeito={onAlterada} />
        </Campo>
      )}
      {d.projeto && <Campo rotulo="Obra"><LinkSePode href={`/projetos/${d.projeto.id}`} className="text-acento hover:underline" data-obra-conta>{d.projeto.numero} — {d.projeto.titulo}</LinkSePode></Campo>}
    </>
  );
}

/** Reembolso de colaborador: o favorecido de verdade e para onde pagar (mascarado para quem não pode ver) */
function Reembolso({ r, aberta }: { r: NonNullable<DetalhePagar["reembolso"]>; /** Paga ou cancelada: não há o que cadastrar para pagar */ aberta: boolean }) {
  return (
    <Bloco dados={{ "data-reembolso-conta": "" }}>
      <p className="text-sm text-ink flex flex-wrap items-center gap-1.5">
        <UserRound className="w-4 h-4 text-acento" aria-hidden />
        <strong className="font-semibold">Favorecido:</strong>
        <LinkSePode href={`/colaboradores/${r.tecnico.id}/editar`} className="text-acento hover:underline">{r.tecnico.nome}</LinkSePode>
        <span className="text-ink-muted">· colaborador</span>
      </p>
      {r.tipo && (r.pendentes || !r.destino ? aberta && (
        <p className="text-sm rounded-lg bg-atencao-claro px-3 py-2 text-atencao-texto" data-dados-pendentes>
          Dados de pagamento pendentes: cadastre o PIX ou a conta na <LinkSePode href={`/colaboradores/${r.tecnico.id}/editar?secao=pagamento`} className="underline font-medium">ficha do colaborador</LinkSePode>.
        </p>
      ) : (
        <p className="text-sm text-ink" data-destino-pagamento>Pagar para: {r.destino}</p>
      ))}
    </Bloco>
  );
}

/** Cancelamento e agendamento: avisos do Frivo dentro do bloco do lançamento */
function Avisos({ d }: { d: DetalhePagar }) {
  return (
    <>
      {d.agendadoEm && ABERTAS.has(d.status) && (
        <p className="text-sm text-ink rounded-lg bg-surface-alt px-3 py-2 flex items-center gap-2" data-detalhe-agendado>
          <Clock className="w-4 h-4 text-acento shrink-0" aria-hidden />
          <span>Pagamento agendado em {formatarDataHora(d.agendadoEm)}{d.agendadoPor ? ` por ${d.agendadoPor}` : ""}.</span>
        </p>
      )}
      {d.status === "CANCELADO" && d.motivoCancelamento && (
        <p className="text-sm text-atrasado-texto" data-detalhe-cancelamento>Cancelada: {d.motivoCancelamento}</p>
      )}
    </>
  );
}

/* ───────── A tabela do pagamento e o "Ações ▾" de cada linha ───────── */

function useLinhas(d: DetalhePagar, acoes: Acoes): LinhaMovimento[] {
  const sv = situacaoNaTela(statusVisualPagar(d.status, d.dataVencimento));
  const nomeConta = d.contaBancaria ? `${d.contaBancaria.nome}${d.contaBancaria.ativo ? "" : " (inativa)"}` : "—";
  const menu = (linha: string, itens: (f: () => void) => ReactNode) => (
    <MenuAcoes rotulo="Ações" semIcones largura="min-w-72" classeGatilho={GATILHO} dadosGatilho={{ "data-acoes-linha": linha }} gatilho={<>Ações <ChevronDown className="w-3.5 h-3.5" /></>}>
      {itens}
    </MenuAcoes>
  );
  const linhas: LinhaMovimento[] = [];

  // Cada pagamento (o estornado fica riscado, sem ações). No pagar, o valor gravado é o dinheiro que saiu: já tem os
  // juros (D11) e não tem o desconto (PR D); a coluna Valor mostra o que abateu a conta, como no receber
  for (const p of d.pagamentos) {
    const estornado = !!p.estornadoEm;
    linhas.push({
      id: p.id, vencimento: data(d.dataVencimento), forma: forma(p.formaPagamento), conta: p.conta ?? "—",
      valor: Math.round((p.valor - p.jurosMulta + p.desconto) * 100) / 100, juros: p.jurosMulta, desconto: p.desconto, riscada: estornado,
      situacao: estornado
        ? { rotulo: "Estornado", classe: "bg-surface-alt text-ink-muted", detalhe: textoDoEstorno({ estornadoEm: p.estornadoEm, estornadoPor: p.estornadoPor, motivoEstorno: p.motivoEstorno }) ?? undefined }
        : { rotulo: "Pago", classe: "bg-ok-claro text-ok-texto", detalhe: `em ${formatarData(p.data)}${p.usuario ? ` · ${p.usuario}` : ""}` },
      dados: { "data-pagamento": p.id, ...(estornado ? { "data-estornado": "" } : {}) },
      acoes: estornado || (!acoes.podeEstornar && !p.temComprovante) ? null : menu(p.id, (f) => (
        <>
          {acoes.podeEstornar && <ItemMenu icone={Undo2} onClick={() => { f(); acoes.abrir("estornar", { pagamentoId: p.id }); }} id="estornar">Estornar pagamento</ItemMenu>}
          {p.temComprovante && (
            <ItemMenu icone={Paperclip} onClick={() => { f(); void baixarComprovante(d.id, p.id).then((e) => { if (e) toast(e, "erro"); }); }} id="comprovante">Baixar comprovante</ItemMenu>
          )}
        </>
      )),
    });
  }

  // O que falta pagar (ou, sem nada pago, a conta inteira): as ações do Conta Azul (p01), na ordem dele
  if (ABERTAS.has(d.status) && d.saldo > 0) {
    linhas.push({
      id: "em-aberto", vencimento: data(d.dataVencimento), forma: forma(d.formaPagamento), conta: nomeConta, valor: d.saldo, juros: 0, desconto: 0,
      situacao: {
        rotulo: sv.label, classe: sv.classe,
        detalhe: [textoVencida(sv), (d.linhaDigitavel || d.formaPagamento === "BOLETO") && textoSemJuros(d.dataVencimento?.slice(0, 10), chaveHojeBR()), d.agendadoEm ? `agendado em ${formatarData(d.agendadoEm)}` : d.valorPago > 0 && "o que falta pagar"].filter(Boolean).join(" · ") || undefined,
        icone: d.agendadoEm ? <Clock className="w-3.5 h-3.5 text-acento" aria-label="Agendado" data-relogio-agendado /> : undefined,
      },
      dados: { "data-linha-aberta": "" },
      acoes: acoes.podeMexer ? menu("em-aberto", (f) => (
        <>
          <ItemMenu icone={DollarSign} onClick={() => { f(); acoes.abrir("pagar"); }} id="pagar">{ROT.informar}</ItemMenu>
          {d.agendadoEm
            ? <ItemMenu icone={CalendarX} onClick={() => { f(); void acoes.agendar("desagendar"); }} id="desagendar">Desmarcar como agendado</ItemMenu>
            : <ItemMenu icone={CalendarCheck} onClick={() => { f(); void acoes.agendar("agendar"); }} id="agendar">Marcar como agendado</ItemMenu>}
          <ItemMenu icone={Pencil} onClick={() => { f(); acoes.abrir("editar"); }} id="editar">Editar</ItemMenu>
        </>
      )) : null,
    });
  }

  // Cancelada: a conta inteira, sem ação (conta lançada não se apaga)
  if (d.status === "CANCELADO") {
    linhas.push({
      id: "cancelada", vencimento: data(d.dataVencimento), forma: forma(d.formaPagamento), conta: nomeConta, valor: d.saldo || d.valorTotal, juros: 0, desconto: 0,
      situacao: { rotulo: sv.label, classe: sv.classe }, acoes: null,
    });
  }
  return linhas;
}

/* ───────── Seções ───────── */

/** "Inserir observação": o campo de observações da conta (o mesmo do Editar), salvo sozinho */
function FormObservacao({ inicial, onSalvar, onCancelar }: { inicial: string; onSalvar: (texto: string) => Promise<string | null>; onCancelar: () => void }) {
  const [texto, setTexto] = useState(inicial);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  return (
    <div className="space-y-2" data-form-observacao>
      <Textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={3} maxLength={2000} aria-label="Observação" autoFocus data-texto-observacao />
      {erro && <p role="alert" className="text-xs text-atrasado-texto">{erro}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onCancelar} disabled={salvando} data-cancelar-observacao>Cancelar</Button>
        <Button loading={salvando} onClick={async () => { setSalvando(true); setErro(null); const e = await onSalvar(texto); setSalvando(false); if (e) setErro(e); }} data-salvar-observacao>Salvar</Button>
      </div>
    </div>
  );
}

/** O que a linha digitável diz (emissor, valor e vencimento do boleto), como na ficha antiga */
function InfoBoleto({ linha, vencimento }: { linha: string; vencimento: string | null }) {
  const leitura = lerBoleto(linha, vencimento ? new Date(vencimento) : new Date());
  if (!leitura.ok) return null;
  const b = leitura.boleto;
  return (
    <p className="text-xs text-ink-muted" data-boleto-info>
      {b.tipo === "bancario" ? `${b.emissor} (${b.banco})` : b.emissor}
      {b.valor != null && ` · ${formatarMoeda(b.valor)}`}
      {b.vencimento && ` · vence ${b.vencimento.split("-").reverse().join("/")}`}
    </p>
  );
}

function ListaParcelas({ d, onAbrirConta }: { d: DetalhePagar; onAbrirConta: (id: string) => void }) {
  return (
    <ul className="divide-y divide-surface-border text-sm border border-surface-border rounded-lg" data-detalhe-parcelas>
      {d.parcelas.map((p) => {
        const svp = situacaoNaTela(statusVisualPagar(p.status, p.dataVencimento));
        const atual = p.id === d.id;
        const linha = (
          <>
            <span className="tabular-nums text-ink-muted w-10 shrink-0">{rotuloNoConjunto(p.parcelaNumero, p.parcelaTotal)}</span>
            <span className="tabular-nums text-ink-muted shrink-0">{data(p.dataVencimento)}</span>
            <span className={cn("text-[11px] font-semibold px-2 py-0.5 rounded-full", svp.classe)}>{svp.label}</span>
            {p.agendadoEm && p.status !== "PAGO_TOTAL" && p.status !== "CANCELADO" && <Clock className="w-3.5 h-3.5 text-acento" aria-label="Agendado" />}
            <span className="ml-auto font-medium text-ink tabular-nums">{formatarMoeda(p.valorTotal)}</span>
          </>
        );
        return (
          <li key={p.id} data-parcela-detalhe={p.parcelaNumero} aria-current={atual ? "true" : undefined}>
            {atual
              ? <div className="flex items-center gap-3 px-3 py-2 bg-primary-50/60">{linha}</div>
              : <button type="button" onClick={() => onAbrirConta(p.id)} className="w-full flex items-center gap-3 px-3 py-2 text-left hover:bg-surface-alt/60" aria-label={`Abrir a parcela ${p.parcelaNumero}`}>{linha}</button>}
          </li>
        );
      })}
    </ul>
  );
}

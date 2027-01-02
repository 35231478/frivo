"use client";

import { rotuloFatura } from "@/lib/faturamento/fatura-detalhe";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Barcode, Ban, CheckCircle2, ChevronDown, Copy, Download, ExternalLink, Eye, FileText, Handshake, Loader2, Mail, MessageSquare,
  Paperclip, Pencil, Receipt, RefreshCw, RotateCcw, Split, StickyNote, Trash2, TrendingDown, Undo2, Unlink,
} from "lucide-react";
import { gravarConferindoMudanca } from "@/lib/ao-mesmo-tempo/gravar";
import { toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ItemMenu, MenuAcoes, SeparadorMenu } from "@/components/ui/menu-acoes";
import { SeletorCadastro, useCadastro } from "@/components/cadastros/seletor-cadastro";
import { SeletorCategoria } from "@/components/financeiro/seletor-categoria";
import { AnexosDaConta, ListaAnexos } from "@/components/financeiro/lancamento/bloco-anexos";
import { FaturasDaVenda } from "@/components/faturamento/faturas-da-venda";
import { useModulos } from "@/components/providers/modulos-provider";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import {
  SEM_PERMISSAO_PERDAS, abrirPdfBoleto, conferirBoletoNoBanco, hrefRecibo, useAcoesContaReceber, type Categoria, type ContaAcoes,
  ItemExcluir,
} from "@/components/financeiro/conta-receber-acoes";
import { NfeDaOrigem } from "@/components/fiscal/emitir-nfe";
import { Bloco, Campo, PainelDetalhe, QuadroValores, Recolhivel, Subtitulo, TabelaMovimentos, ValorGrande, type LinhaMovimento } from "@/components/financeiro/detalhe/painel-detalhe";
import { AvisoMesFechado } from "@/components/financeiro/detalhe/aviso-mes-fechado";
import { AvisoBoletoProblema } from "@/components/financeiro/detalhe/aviso-boleto-problema";
import { EditorInline } from "@/components/financeiro/detalhe/editor-inline";
import { TabelaCategorias } from "@/components/financeiro/detalhe/tabela-categorias";
import { InformacoesDoLancamento, RateioDoLancamento, resumoDoLancamento, type DadosDoLancamento } from "@/components/financeiro/detalhe/blocos-informar";
import { cn, formatarData, formatarDataHora, formatarMoeda, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
import { cobrancaCombinada, situacaoNaTela, statusVisualReceber, textoVencida } from "@/lib/financeiro-status";
import { LABEL_STATUS_NOTA, type StatusNota } from "@/lib/nfse/nota";
import {
  hrefContrato, hrefFatura, hrefObra, hrefOrcamento, hrefOs, ROTULO_EVENTO_CR, ROTULO_ORIGEM, type OrigemConta,
} from "@/lib/financeiro/conta-receber-gestao";
import { ProcurarBoleto, SeloPedido } from "@/components/financeiro/pedido-boleto";
import type { PedidoNaTela } from "@/lib/financeiro/boleto-pedido";
import { ROTULO_BOLETO } from "@/lib/financeiro/boleto-situacao";
import { textoAliquota, type Detalhamento } from "@/lib/financeiro/retencoes";
import { ORIGEM_RECEBIMENTO, motivoNaoEstornar } from "@/lib/financeiro/perda-estorno";
import { numeroNoConjunto, rotuloNoConjunto } from "@/lib/financeiro/parcelas";
import { temRateio, type LinhaRateioView } from "@/lib/financeiro/rateio";
import type { FaturamentoOrigem } from "@/lib/faturamento/fatura";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { hrefAnexoReceber, type AnexoReceberView } from "@/lib/financeiro/anexos-receber";
import type { ItemCadastro } from "@/lib/cadastros/opcoes";
import { rotuloBancoDoBoleto } from "@/lib/bancos/registro";
import { ROTULOS_LANCAMENTO, quadroDeValores, tipoDeReceita, tituloDoDetalhe, type PainelEmpilhado } from "@/lib/financeiro/detalhe-lancamento";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";
import { LinkSePode } from "@/components/ui/link-se-pode";

/** O que GET /api/contas-receber/[id] devolve (datas em texto). */
export interface DetalheConta {
  id: string; numero: string; descricao: string; valor: number; status: string;
  /** Receita avulsa com retenção na fonte: o valor da nota (o valor é o líquido) */
  valorBruto?: number | null;
  dataVencimento: string | null; dataRecebimento: string | null; criadoEm: string;
  formaPagamento: string | null; banco: string | null; observacao: string | null;
  dataCompetencia?: string | null; codigoReferencia?: string | null; nsu?: string | null;
  previsaoRecebimento?: string | null;
  canceladaEm: string | null; motivoCancelamento: string | null;
  categoriaId?: string | null; categoria: string | null; categoriaFinanceira: { nome: string; ativo: boolean } | null;
  centroCusto: { id?: string; nome: string; ativo: boolean } | null; contaBancaria: { nome: string; ativo: boolean } | null;
  rateio?: LinhaRateioView[];
  anexos?: AnexoReceberView[];
  /** O recebimento conciliado com o extrato do banco: só a descrição e os anexos mudam */
  baixaConciliadaId?: string | null;
  cliente: { id: string; nome: string; cpfCnpj: string | null };
  origem: OrigemConta;
  medicaoId?: string | null; orcamentoId?: string | null; contratoId?: string | null;
  medicao: { id: string; numero: string; avulsa?: boolean; rotulo?: string; relatorios: { id: string; numero: string }[] } | null;
  faturamento?: FaturamentoOrigem | null;
  retencoes?: Detalhamento | null;
  orcamento: { id: string; codigo: string; nome: string } | null;
  contrato: { id: string; numero: string } | null;
  projeto?: { id: string; numero: string; titulo: string } | null;
  ordens: { id: string; numero: string }[];
  itens: { descricao: string; quantidade: number; valorUnitario: number; valorTotal: number }[];
  boleto: { status: string; emitidoEm: string | null; vencimento: string | null; linhaDigitavel: string | null; temPdf: boolean; banco?: string | null } | null;
  /** O pedido de boleto que o banco ainda não resolveu */
  pedidoBoleto?: PedidoNaTela | null;
  notas: { id: string; numero: string | null; status: string }[];
  eventos: { id: string; tipo: string; detalhe: string | null; criadoEm: string; usuario: string | null }[];
  valorRecebido?: number; saldo?: number;
  recebimentos?: {
    id: string; valor: number; data: string; formaPagamento: string | null; origem: string; observacao: string | null; contaBancaria: string | null; usuario: string | null;
    jurosMulta?: number; desconto?: number; multa?: number; tarifa?: number;
    estornadoEm?: string | null; motivoEstorno?: string | null; estornadoPor?: string | null;
  }[];
  baixaAntiga?: boolean;
  perda?: { valor: number; em: string | null; motivo: string | null; por: string | null } | null;
  renegociadaEm?: { id: string; numero: string; status: string; valor: number } | null;
  renegociacao?: {
    id: string; numero: string; status: string; total: number; saldo: number; juros: number; multa: number; desconto: number; recebido: number;
    composicao: { principal: number; encargos: number; desconto: number };
    originais: { id: string; numero: string; saldo: number; recebido: number }[];
    motivoNaoDesfazer: string | null;
  } | null;
  parcelaNumero?: number | null; parcelaTotal?: number | null; lancamentoId?: string | null;
  recorrenciaNumero?: number | null; recorrenciaTotal?: number | null;
  contratoParcela?: number | null; contratoParcelaTotal?: number | null;
  lancamento?: { id: string; numero: string; valor: number; medicaoId?: string | null } | null;
  parcelas?: { id: string; numero: string; valor: number; status: string; dataVencimento: string | null; parcelaNumero: number | null; parcelaTotal: number | null; boletoStatus: string | null; valorRecebido: number; saldo: number }[];
  /** PR A: o que as ações precisam quando a conta não está na página da lista */
  clienteId?: string; whatsapp?: string | null; email?: string | null; notificacaoEnviadaEm?: string | null;
  centroCustoId?: string | null; contaBancariaId?: string | null; contaBancariaInativa?: boolean;
  boletoEmitidoEm?: string | null; boletoVencimento?: string | null; boletoLinhaDigitavel?: string | null; boletoCodigoBarras?: string | null; boletoPixCopiaECola?: string | null;
  boletoBanco?: string | null; descontoAntecipado?: number | null; lembreteDiasAntes?: number | null;
  valorPerda?: number | null; recorrenciaId?: string | null; recorrenciaProximas?: number; recorrente?: boolean;
  projetoId?: string | null; projetoMedicaoId?: string | null; projetoMedicaoNumero?: number | null; projetoRetencao?: boolean | null;
  /** "AAAA-MM": o mês fechado em que a conta conta na competência */
  mesFechado?: string | null;
  contexto?: { interAtivo: boolean; remetente: { empresa: string; pix: string | null; emailAtivo?: boolean } | null; contaPadraoId: string | null };
}

/** As ações da conta montadas pelo detalhe (a conta aberta fora da página da lista: link direto, aba Cobrança da OS) */
export function acoesDoDetalhe(d: DetalheConta): ContaAcoes {
  return {
    id: d.id, numero: d.numero, descricao: d.descricao, categoriaId: d.categoriaId ?? null, categoria: d.categoria, valor: d.valor,
    dataVencimento: d.dataVencimento, status: d.status, banco: d.banco,
    clienteId: d.clienteId ?? d.cliente.id, clienteNome: d.cliente.nome, whatsapp: d.whatsapp ?? null, email: d.email ?? null,
    notificacaoEnviadaEm: d.notificacaoEnviadaEm ?? null, formaPagamento: d.formaPagamento, observacao: d.observacao,
    centroCustoId: d.centroCustoId ?? null, centroCustoNome: d.centroCusto?.nome ?? null, contaBancariaId: d.contaBancariaId ?? null, contaBancariaInativa: d.contaBancariaInativa,
    dataCompetencia: d.dataCompetencia ?? null, codigoReferencia: d.codigoReferencia ?? null, nsu: d.nsu ?? null, previsaoRecebimento: d.previsaoRecebimento ?? null,
    medicaoId: d.medicaoId ?? d.medicao?.id ?? null, orcamentoId: d.orcamentoId ?? d.orcamento?.id ?? null, contratoId: d.contratoId ?? d.contrato?.id ?? null,
    medicaoNumero: d.medicao?.numero ?? null, orcamentoCodigo: d.orcamento?.codigo ?? null, contratoNumero: d.contrato?.numero ?? null, medicaoAvulsa: d.medicao?.avulsa ?? null,
    projetoId: d.projetoId ?? d.projeto?.id ?? null, projetoNumero: d.projeto?.numero ?? null,
    projetoMedicaoId: d.projetoMedicaoId ?? null, projetoMedicaoNumero: d.projetoMedicaoNumero ?? null, projetoRetencao: d.projetoRetencao ?? null,
    notas: d.notas.map((n) => ({ status: n.status })),
    interAtivo: d.contexto?.interAtivo ?? false, remetente: d.contexto?.remetente ?? undefined, contaPadraoId: d.contexto?.contaPadraoId ?? null,
    pedidoBoleto: d.pedidoBoleto ?? null,
    boletoStatus: d.boleto?.status ?? null, boletoEmitidoEm: d.boletoEmitidoEm ?? d.boleto?.emitidoEm ?? null, boletoVencimento: d.boletoVencimento ?? d.boleto?.vencimento ?? null,
    boletoLinhaDigitavel: d.boletoLinhaDigitavel ?? d.boleto?.linhaDigitavel ?? null, boletoCodigoBarras: d.boletoCodigoBarras ?? null, boletoPixCopiaECola: d.boletoPixCopiaECola ?? null,
    boletoBanco: d.boletoBanco ?? d.boleto?.banco ?? null, descontoAntecipado: d.descontoAntecipado ?? null,
    valorRecebido: d.valorRecebido ?? 0,
    lancamentoId: d.lancamentoId ?? null, lancamentoNumero: d.lancamento?.numero ?? null, parcelaNumero: d.parcelaNumero ?? null, parcelaTotal: d.parcelaTotal ?? null,
    recorrenciaId: d.recorrenciaId ?? null, recorrenciaNumero: d.recorrenciaNumero ?? null, recorrenciaTotal: d.recorrenciaTotal ?? null, recorrenciaProximas: d.recorrenciaProximas ?? 0,
    contratoParcela: d.contratoParcela ?? null, contratoParcelaTotal: d.contratoParcelaTotal ?? null,
    valorPerda: d.valorPerda ?? d.perda?.valor ?? null,
    renegociacao: !!d.renegociacao, renegociadaEmNumero: d.renegociadaEm?.numero ?? null,
    rateio: temRateio(d.rateio) ? d.rateio! : null,
    valorBruto: d.valorBruto ?? null, mesFechado: d.mesFechado ?? null, baixaConciliadaId: d.baixaConciliadaId ?? null,
  };
}

/** A categoria como os detalhes mostram: a do cadastro, a de antes do cadastro ou o traço */
const nomeDaCategoria = (d: DetalheConta) => (d.categoriaFinanceira ? `${d.categoriaFinanceira.nome}${d.categoriaFinanceira.ativo ? "" : " (inativa)"}` : d.categoria ? `${d.categoria} (sem cadastro)` : "—");
/** Os blocos do "Informar recebimento" */
export function dadosDoLancamento(d: DetalheConta, podeEditar: boolean): DadosDoLancamento {
  return {
    tipo: "receita", id: d.id, pessoa: d.cliente.nome, codigoReferencia: d.codigoReferencia ?? null, competencia: d.dataCompetencia ?? null,
    categoriaId: d.categoriaId ?? null, categoria: nomeDaCategoria(d),
    centroCustoId: d.centroCustoId ?? d.centroCusto?.id ?? null, centroCusto: d.centroCusto ? `${d.centroCusto.nome}${d.centroCusto.ativo ? "" : " (inativo)"}` : null,
    recorrente: !!(d.recorrente || d.recorrenciaNumero), vencimento: d.dataVencimento, parcela: numeroNoConjunto(d),
    descricao: d.descricao, valor: d.valor, rateio: d.rateio ?? null, podeLapis: podeEditar && d.status !== "PARCELADO" && !d.baixaConciliadaId, soDescricao: podeEditar && !!d.baixaConciliadaId,
  };
}

/** As listas que a tela percorre sempre existem (uma resposta antiga ou parcial não quebra o painel) */
const normalizar = (j: DetalheConta): DetalheConta => ({
  ...j, cliente: j.cliente ?? { id: "", nome: "—", cpfCnpj: null },
  ordens: j.ordens ?? [], itens: j.itens ?? [], notas: j.notas ?? [], eventos: j.eventos ?? [],
});

/** Enquanto o detalhe não chega: as ações não aparecem (o hook precisa de uma conta) */
const CONTA_VAZIA: ContaAcoes = {
  id: "", numero: "", descricao: "", valor: 0, dataVencimento: null, status: "CANCELADO", banco: null, clienteId: "", clienteNome: "",
  whatsapp: null, email: null, interAtivo: false, boletoStatus: null, boletoEmitidoEm: null, boletoVencimento: null, boletoLinhaDigitavel: null, boletoCodigoBarras: null,
};

const ROT = ROTULOS_LANCAMENTO.receita;
const ABERTAS = new Set(["PREVISTO", "A_RECEBER", "ATRASADO"]);
const forma = (f: string | null | undefined) => (f ? LABELS_FORMA_PAGAMENTO[f] ?? f : "—");
const data = (d: string | null | undefined) => (d ? formatarData(d) : "—");
/** "venceu há 3 dias · o que falta receber" */
const juntar = (...t: (string | false | null)[]) => t.filter(Boolean).join(" · ") || undefined;
/** Os botões "Ações ▾" e "Outras ações ▾" (gatilho do menu) */
const GATILHO = "inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-sm font-semibold text-acento bg-acento-claro hover:bg-acento-claro/70 whitespace-nowrap";
const GATILHO_RODAPE = "inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-sm font-semibold bg-white border border-surface-border text-ink hover:bg-surface-alt whitespace-nowrap";
const BOTAO_SECAO = "inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold text-white bg-acento hover:bg-acento-hover";

type Secao = "observacoes" | "anexos" | "categorias" | "parcelas" | "renegociacao" | "faturas" | "itens" | "documentos" | "historico" | "nfe";

/**
 * "Detalhes da receita" / "Detalhes da parcela 2/3" — o painel de Contas a receber no desenho do Conta Azul
 * (docs/financeiro/detalhe-do-lancamento.md, "Como ficou (PR A)"). Busca a conta sozinho (GET /api/contas-receber/[id]):
 * abre por cima da lista e também fora dela (aba Cobrança da OS, orçamento, medição, contrato). As ações são as MESMAS
 * do menu ⋮ da lista (useAcoesContaReceber): nenhuma ação nova sem ligação.
 */
export function DetalheContaReceber({ id, onFechar, onAbrirConta, contaDaLista, categorias, onAlterada, fundo, painel, onAbrirPainel, onFecharPainel }: {
  id: string | null; onFechar: () => void;
  /** Abre outra conta no mesmo painel (o lançamento da parcela, a parcela irmã, a renegociação) */
  onAbrirConta: (id: string) => void;
  /** A conta como a lista tem (quando está na página): as ações usam a mesma da linha */
  contaDaLista?: ContaAcoes;
  /** As categorias (a lista já tem; fora dela, o painel busca) */
  categorias?: Categoria[];
  /** Uma ação mudou a conta (além do router.refresh) */
  onAlterada?: () => void;
  /** O que fica por baixo, inerte (seletor CSS) */
  fundo?: string;
  /**
   * PR B: o nível empilhado por cima ("Informar recebimento"), quando quem usa guarda no endereço
   * (useDetalheNaUrl: painel, abrirPainel, fecharPainel). Sem os três, o painel guarda sozinho, sem endereço.
   */
  painel?: PainelEmpilhado | null; onAbrirPainel?: (p: PainelEmpilhado) => void; onFecharPainel?: () => void;
}) {
  const router = useRouter();
  const { pode } = usePermissoes();
  const podeEditar = pode("financeiro", "contasReceber");
  const temNfse = useModulos().tem("fiscal");
  const [d, setD] = useState<DetalheConta | null>(null);
  const [erro, setErro] = useState("");
  const [versao, setVersao] = useState(0);
  const recarregar = useCallback(() => setVersao((v) => v + 1), []);
  const carregado = useRef<string | null>(null);
  // O rodapé ("Outras ações › Adicionar anexos / observação") abre as seções do corpo
  const abrirSecaoRef = useRef<((s: Secao, editar?: boolean) => void) | null>(null);

  useEffect(() => {
    if (!id) { setD(null); setErro(""); carregado.current = null; return; }
    let vivo = true;
    // Trocar de conta limpa a tela; reler a mesma (depois de uma ação) mantém o que está na tela até chegar
    if (carregado.current !== id) { setD(null); setErro(""); }
    fetch(`/api/contas-receber/${id}`)
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!vivo) return;
        if (r.ok) { setD(normalizar(j)); carregado.current = id; } else setErro(r.status === 404 ? "Conta não encontrada ou excluída. Atualize a página." : j.erro ?? "Não foi possível carregar. Tente de novo.");
      })
      .catch(() => vivo && setErro("Sem conexão. Tente de novo."));
    return () => { vivo = false; };
  }, [id, versao]);

  // Fora da lista, as categorias vêm do cadastro (o Editar e o lápis da categoria precisam)
  const cad = useCadastro("categorias-financeiras", categorias as unknown as ItemCadastro[] | undefined);
  const listaCategorias = (categorias ?? (cad.itens as unknown as Categoria[]));

  // A linha da lista não traz a retenção na fonte (trava o valor no Editar) nem o mês fechado: vêm do detalhe
  const conta: ContaAcoes | null = d ? (contaDaLista && contaDaLista.id === d.id ? { ...contaDaLista, valorBruto: d.valorBruto ?? null, centroCustoNome: d.centroCusto?.nome ?? null, mesFechado: d.mesFechado ?? null, baixaConciliadaId: d.baixaConciliadaId ?? null } : acoesDoDetalhe(d)) : null;
  const alterada = useCallback(() => { recarregar(); onAlterada?.(); }, [recarregar, onAlterada]);
  const controle = painel !== undefined && onAbrirPainel && onFecharPainel ? { atual: painel, abrir: onAbrirPainel, fechar: onFecharPainel } : undefined;
  const lancamento = d ? dadosDoLancamento(d, podeEditar) : null;
  const acoes = useAcoesContaReceber({
    conta: conta ?? CONTA_VAZIA, categorias: listaCategorias, onAlterada: alterada, onExcluida: () => { onFechar(); onAlterada?.(); }, painel: controle,
    blocosInformar: lancamento ? {
      resumo: resumoDoLancamento(lancamento),
      antes: <InformacoesDoLancamento d={lancamento} categorias={listaCategorias as unknown as ItemCadastro[]} onGravado={() => { alterada(); router.refresh(); }} />,
      depois: <RateioDoLancamento d={lancamento} />,
    } : undefined,
  });

  const titulo = d ? tituloDoDetalhe("receita", d) : ROT.titulo;
  return (
    <PainelDetalhe aberto={!!id} onFechar={onFechar} titulo={titulo} fundo={fundo} dados={{ "data-detalhes-conta": id ?? "" }}
      documento={d ? <Documento d={d} /> : undefined}
      rodape={d && conta ? <Rodape d={d} acoes={acoes} onFechar={onFechar} onAbrirConta={onAbrirConta} abrirSecao={(s, editar) => abrirSecaoRef.current?.(s, editar)} /> : (
        <Button variant="secondary" onClick={onFechar} data-detalhes-voltar>Voltar</Button>
      )}>
      {erro && <ErroAoCarregar oque="a conta" motivo={erro} onTentar={() => { setErro(""); recarregar(); }} data-erro-detalhe />}
      {!d && !erro && <p className="flex items-center gap-2 text-sm text-ink-muted" data-carregando-detalhe><Loader2 className="w-4 h-4 animate-spin" /> Carregando…</p>}
      {d && <AvisoMesFechado mes={d.mesFechado} />}
      {d && <AvisoBoletoProblema conta={{ status: d.status, boletoStatus: d.boleto?.status, recebimentos: (d.recebimentos ?? []).filter((r) => !r.estornadoEm) }} />}
      {d && conta && (
        <Corpo d={d} conta={conta} acoes={acoes} podeEditar={podeEditar} temNfse={temNfse} categorias={listaCategorias}
          onAbrirConta={onAbrirConta} recarregar={() => { recarregar(); router.refresh(); onAlterada?.(); }} registrarAbrirSecao={(f) => { abrirSecaoRef.current = f; }} />
      )}
      {d && conta && acoes.modais}
    </PainelDetalhe>
  );
}

type Acoes = ReturnType<typeof useAcoesContaReceber>;

/** Ao lado do título: o número da conta e a origem com link (o "Venda: N" do Conta Azul) */
function Documento({ d }: { d: DetalheConta }) {
  const vinculos: { href: string; rotulo: string }[] = [];
  if (d.orcamento) vinculos.push({ href: hrefOrcamento(d.orcamento.id), rotulo: `Orçamento ${d.orcamento.codigo}` });
  // Faturar o mês (PR2): a medição do contrato ou do Faturar o mês também é a fatura (abre o detalhe da fatura)
  if (d.medicao) vinculos.push({ href: hrefFatura(d.medicao.id), rotulo: d.medicao.avulsa ? (d.medicao.rotulo ?? rotuloFatura(d.medicao.numero)) : rotuloFatura(d.medicao.numero) });
  if (d.contrato) vinculos.push({ href: hrefContrato(d.contrato.id), rotulo: `Contrato ${d.contrato.numero}` });
  if (d.projeto) vinculos.push({ href: hrefObra(d.projeto.id), rotulo: `Obra ${d.projeto.numero}` });
  for (const o of d.ordens) vinculos.push({ href: hrefOs(o.id), rotulo: rotuloDaOs(o.numero) });
  return (
    <>
      <span className="font-mono tabular-nums text-ink-muted" data-detalhe-numero>{d.numero}</span>
      {vinculos.length > 0 && (
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1" data-detalhe-origem={d.origem}>
          {vinculos.map((v) => (
            <LinkSePode key={v.href} href={v.href} className="inline-flex items-center gap-1 font-semibold text-acento hover:underline" data-vinculo={v.href}>
              {v.rotulo} <ExternalLink className="w-3 h-3 [[data-sem-link]_&]:hidden" aria-hidden />
            </LinkSePode>
          ))}
          {d.medicao?.relatorios?.map((r) => <span key={r.id} className="text-xs px-2 py-0.5 rounded-full bg-surface-alt text-ink-muted" data-relatorio>Relatório {r.numero}</span>)}
        </span>
      )}
    </>
  );
}

/* ───────── O rodapé: Voltar | Editar ou Outras ações ▾ | a ação principal ───────── */

function Rodape({ d, acoes, onFechar, onAbrirConta, abrirSecao }: {
  d: DetalheConta; acoes: Acoes; onFechar: () => void; onAbrirConta: (id: string) => void;
  abrirSecao: (s: Secao, editar?: boolean) => void;
}) {
  const { regras, abrir } = acoes;
  // O perfil somente leitura (Contador): Voltar, Visualizar lançamento e o recibo; nada que grave
  const grava = !usePermissoes().somenteLeitura;
  const ehParcela = !!d.lancamentoId;
  const aberta = ABERTAS.has(d.status);
  // A ação principal muda com a situação (como no Conta Azul): em aberto, receber; recebida, o recibo. Em perda, o
  // caminho do Frivo para o que o cliente pagou depois (Reverter perda)
  let principal: ReactNode = null;
  if (aberta && !regras.naoReceber) principal = !grava ? null : <Button onClick={() => abrir("receber")} data-detalhes-receber><CheckCircle2 className="w-4 h-4" /> {ROT.informar}</Button>;
  else if (d.status === "RECEBIDO") {
    principal = (
      <a href={hrefRecibo(d.id)} target="_blank" rel="noreferrer" className="btn-primary inline-flex items-center gap-2" data-detalhes-recibo>
        <Receipt className="w-4 h-4" /> Emitir recibo
      </a>
    );
  } else if (d.status === "PERDA" && grava) {
    principal = (
      <Button onClick={() => abrir("reverterPerda")} disabled={!regras.podePerdas} title={regras.podePerdas ? undefined : SEM_PERMISSAO_PERDAS} data-detalhes-reverter>
        <RotateCcw className="w-4 h-4" /> Reverter perda
      </Button>
    );
  }
  return (
    <>
      <Button variant="secondary" onClick={onFechar} data-detalhes-voltar>Voltar</Button>
      <div className="flex flex-wrap items-center justify-end gap-2" data-acoes-detalhes>
        {ehParcela ? (
          <MenuAcoes rotulo="Outras ações" semIcones largura="min-w-64" classeGatilho={GATILHO_RODAPE} dadosGatilho={{ "data-outras-acoes": "" }}
            gatilho={<>Outras ações <ChevronDown className="w-4 h-4" /></>}>
            {(f) => (
              <>
                {grava && (
                  <>
                    <p role="presentation" className="px-3 pt-2 pb-1 text-xs font-semibold text-acento" data-grupo-menu="parcela">Ações da parcela</p>
                    <ItemMenu icone={Paperclip} onClick={() => { f(); abrirSecao("anexos", true); }} id="adicionar-anexos">Adicionar anexos</ItemMenu>
                    {!d.baixaConciliadaId && <ItemMenu icone={StickyNote} onClick={() => { f(); abrirSecao("observacoes", true); }} id="adicionar-observacao">Adicionar observação</ItemMenu>}
                  </>
                )}
                <p role="presentation" className="px-3 pt-3 pb-1 text-xs font-semibold text-acento" data-grupo-menu="outras">Outras ações</p>
                <ItemMenu icone={Eye} onClick={() => { f(); onAbrirConta(d.lancamentoId!); }} id="visualizar-lancamento">Visualizar lançamento</ItemMenu>
                {/* O lançamento parcelado não se edita no Frivo (o servidor recusa: "edite as parcelas"); o que se edita é a parcela */}
                {grava && <ItemMenu icone={Pencil} onClick={() => { f(); abrir("editar"); }} id="editar-parcela">Editar parcela</ItemMenu>}
                {grava && <ItemMenu icone={Copy} href={`/financeiro/contas-receber/nova?clonar=${d.id}`} onClick={f} id="clonar-lancamento">Clonar lançamento</ItemMenu>}
                {grava && <ItemExcluir f={f} regras={regras} abrir={abrir} rotulo="Excluir" />}
              </>
            )}
          </MenuAcoes>
        ) : d.status === "PARCELADO" ? grava && (
          <Button variant="secondary" onClick={() => abrir("excluirLancamento")} data-detalhes-excluir><Trash2 className="w-4 h-4" /> Excluir lançamento</Button>
        ) : grava && (
          <Button variant="secondary" onClick={() => abrir("editar")} data-detalhes-editar><Pencil className="w-4 h-4" /> Editar</Button>
        )}
        {principal}
      </div>
    </>
  );
}

/* ───────── O miolo ───────── */

function Corpo({ d, conta, acoes, podeEditar, temNfse, categorias, onAbrirConta, recarregar, registrarAbrirSecao }: {
  d: DetalheConta; conta: ContaAcoes; acoes: Acoes; podeEditar: boolean; temNfse: boolean; categorias: Categoria[];
  onAbrirConta: (id: string) => void; recarregar: () => void;
  registrarAbrirSecao: (f: (s: Secao, editar?: boolean) => void) => void;
}) {
  const { regras, abrir } = acoes;
  const ehParcela = !!d.lancamentoId;
  const podeNfe = usePermissoes().pode("financeiro", "emitirNfe") && !ehParcela && d.status !== "CANCELADO";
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
  // Trocou de conta no painel: as seções voltam fechadas
  useEffect(() => { setAbertas(new Set()); setEditandoObs(false); setGerindoAnexos(false); }, [d.id]);

  // O lápis: com as mesmas regras do Editar (o lançamento parcelado não se edita; o servidor confere as travas)
  const podeAnexar = podeEditar && d.status !== "PARCELADO";
  // Conciliada com o extrato do banco: só a descrição e os anexos mudam (como no Extrato)
  const podeLapis = podeAnexar && !d.baixaConciliadaId;
  async function gravar(campos: Record<string, unknown>, aviso: string): Promise<string | null> {
    try {
      const antes = { descricao: d.descricao, observacao: d.observacao ?? "", categoriaId: d.categoriaId, centroCustoId: d.centroCustoId };
      const res = await gravarConferindoMudanca(`/api/contas-receber/${d.id}`, { ...campos, antes });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) return j.erro ?? "Não foi possível salvar. Tente de novo.";
      toast(aviso, "sucesso");
      recarregar();
      return null;
    } catch { return "Sem conexão. Tente de novo."; }
  }

  const comRateio = temRateio(d.rateio);
  const [catRascunho, setCatRascunho] = useState("");
  const [centroRascunho, setCentroRascunho] = useState("");
  const [descRascunho, setDescRascunho] = useState("");
  const nomeCategoria = nomeDaCategoria(d);
  const centrosRateio = comRateio ? [...new Set(d.rateio!.flatMap((l) => l.centros.map((c) => c.nome ?? c.centroCustoId)))] : [];
  const nomeCentro = comRateio
    ? (centrosRateio.length === 0 ? "—" : centrosRateio.length === 1 ? centrosRateio[0] : `${centrosRateio.length} informados`)
    : d.centroCusto ? `${d.centroCusto.nome}${d.centroCusto.ativo ? "" : " (inativo)"}` : "—";

  const categoria = (
    <EditorInline rotulo="Categoria" dados={{ "data-campo-categoria": "" }}
      valor={comRateio
        ? <button type="button" onClick={() => abrirSecao("categorias")} className="text-acento hover:underline" data-categorias-informadas>{`${d.rateio!.length} informadas`}</button>
        // D1: sem categoria nenhuma, o campo pede para escolher (no lápis)
        : nomeCategoria === "—" ? <span className="text-atencao-texto font-medium" data-categoria-pendente>Escolha a categoria</span> : nomeCategoria}
      aoAbrir={() => setCatRascunho(d.categoriaId ?? "")}
      // Com rateio, a categoria muda nas linhas do rateio (no Editar), como o servidor exige
      onLapis={podeLapis && comRateio ? () => abrir("editar") : undefined}
      onSalvar={podeLapis && !comRateio ? () => gravar({ categoriaId: catRascunho || null }, "Categoria alterada.") : undefined}
      campo={<SeletorCategoria tipo="RECEITA" itens={categorias as unknown as ItemCadastro[]} valor={catRascunho} vazio="Sem categoria" onChange={setCatRascunho} />} />
  );
  const centro = (
    <EditorInline rotulo="Centro de custo" dados={{ "data-campo-centro": "" }} valor={nomeCentro}
      aoAbrir={() => setCentroRascunho(d.centroCustoId ?? d.centroCusto?.id ?? "")}
      onLapis={podeLapis && comRateio ? () => abrir("editar") : undefined}
      onSalvar={podeLapis && !comRateio ? () => gravar({ centroCustoId: centroRascunho || null }, "Centro de custo alterado.") : undefined}
      campo={<SeletorCadastro entidade="centros-custo" valor={centroRascunho} vazio="Sem centro de custo" onChange={setCentroRascunho} nome="centroCustoId" />} />
  );
  const descricao = (
    <EditorInline rotulo="Descrição" dados={{ "data-campo-descricao": "" }} valor={d.descricao}
      aoAbrir={() => setDescRascunho(d.descricao)} podeSalvar={!!descRascunho.trim()}
      onSalvar={podeAnexar ? () => gravar({ descricao: descRascunho.trim() }, "Descrição alterada.") : undefined}
      campo={<Input value={descRascunho} onChange={(e) => setDescRascunho(e.target.value)} maxLength={500} aria-label="Descrição" autoFocus data-input-descricao />} />
  );
  const cliente = d.cliente.id ? <LinkSePode href={`/clientes/${d.cliente.id}`} className="text-acento hover:underline" data-link-cliente>{d.cliente.nome}</LinkSePode> : d.cliente.nome;

  const quadro = useMemo(() => {
    if (d.status === "PARCELADO") {
      // O lançamento parcelado: o que falta e o que entrou são os das parcelas
      const ps = d.parcelas ?? [];
      const cent = (v: number) => Math.round(v * 100);
      const aberto = ps.reduce((s, p) => s + cent(p.saldo), 0) / 100;
      const recebido = ps.reduce((s, p) => s + cent(p.valorRecebido), 0) / 100;
      return { aberto: { parcelas: aberto, descontos: 0, juros: 0, multas: 0, tarifas: 0, total: aberto }, recebido: { parcelas: recebido, descontos: 0, juros: 0, multas: 0, tarifas: 0, total: recebido } };
    }
    return quadroDeValores(d);
  }, [d]);

  const linhas = useLinhas(d, conta, acoes, onAbrirConta);

  return (
    <>
      {ehParcela ? (
        <>
          <Bloco titulo="Informações sobre a competência" dados={{ "data-bloco": "competencia" }}>
            <p className="text-sm text-ink-muted" data-frase-parcela>
              Esta é a parcela {rotuloNoConjunto(d.parcelaNumero, d.parcelaTotal)}. Para mais detalhes e ações relacionadas à competência,{" "}
              <button type="button" onClick={() => onAbrirConta(d.lancamentoId!)} className="text-acento hover:underline" data-abrir-lancamento>acesse diretamente o lançamento</button>
            </p>
            <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-x-6 gap-y-4">
              <Campo rotulo={ROT.pessoa}>{cliente}</Campo>
              <Campo rotulo="Categoria">{categoria}</Campo>
              <Campo rotulo="Centro de custo">{centro}</Campo>
              <Campo rotulo="Data de competência">{data(d.dataCompetencia)}</Campo>
              <Campo rotulo="Recorrente" dados={{ "data-campo-recorrente": "" }}>{d.recorrente || d.recorrenciaNumero ? "Sim" : "Não"}</Campo>
            </dl>
          </Bloco>
          <Bloco titulo={ROT.secaoMovimento} dados={{ "data-bloco": "movimento" }}>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <dl className="grid grid-cols-1 sm:grid-cols-3 gap-x-6 gap-y-4 flex-1 min-w-0">
                <Campo rotulo="Parcela">{rotuloNoConjunto(d.parcelaNumero, d.parcelaTotal)}</Campo>
                <Campo rotulo="Vencimento">{data(d.dataVencimento)}</Campo>
                <Campo rotulo="Descrição">{descricao}</Campo>
                <CamposDoFrivo d={d} />
              </dl>
              <ValorGrande rotulo="Valor da parcela" valor={d.valor}
                dica={d.lancamento ? `O valor desta parcela. O lançamento ${d.lancamento.numero} soma ${formatarMoeda(d.lancamento.valor)}.` : "O valor desta parcela."} />
            </div>
            <Avisos d={d} onAbrirConta={onAbrirConta} />
            <TabelaMovimentos linhas={linhas} rotulos={ROT} />
            <QuadroValores quadro={quadro} rotulos={ROT} />
          </Bloco>
        </>
      ) : (
        <Bloco titulo="Informações de lançamento" dados={{ "data-bloco": "lancamento" }}>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <dl className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-x-6 gap-y-4 flex-1 min-w-0">
              <Campo rotulo={ROT.pessoa}>{cliente}</Campo>
              <Campo rotulo={ROT.tipo} dados={{ "data-campo-tipo": "" }}>{tipoDeReceita(d)}</Campo>
              <Campo rotulo="Data de competência">{data(d.dataCompetencia)}</Campo>
              <Campo rotulo="Categoria">{categoria}</Campo>
              <Campo rotulo="Centro de custo">{centro}</Campo>
              <Campo rotulo="Código de referência" dica="Um código para achar a conta (o número do pedido, da nota ou do contrato do cliente). Entra na pesquisa da lista." dados={{ "data-campo-codigo": "" }}>
                {d.codigoReferencia || "—"}
              </Campo>
              <Campo rotulo="Vencimento">{data(d.dataVencimento)}</Campo>
              <Campo rotulo="Descrição" className="sm:col-span-2">{descricao}</Campo>
              <CamposDoFrivo d={d} />
            </dl>
            <ValorGrande rotulo="Valor total" valor={d.valor} />
          </div>
          <Avisos d={d} onAbrirConta={onAbrirConta} />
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
          acao={podeAnexar && !gerindoAnexos ? <button type="button" onClick={() => abrirSecao("anexos", true)} className={BOTAO_SECAO} data-inserir-anexos>Inserir anexos</button> : undefined}>
          {gerindoAnexos ? (
            <div className="space-y-3" data-gerir-anexos>
              <AnexosDaConta contaId={d.id} />
              {(d.anexos ?? []).some((a) => a.doLancamento) && (
                <ListaAnexos itens={(d.anexos ?? []).filter((a) => a.doLancamento).map((a) => ({
                  chave: a.id, nome: a.nome, tamanho: a.tamanho, tipo: a.tipo, href: hrefAnexoReceber(a.contaId, a.id), doLancamento: true,
                }))} />
              )}
              <div className="flex justify-end">
                <Button variant="secondary" onClick={() => { setGerindoAnexos(false); recarregar(); }} data-concluir-anexos>Concluir</Button>
              </div>
            </div>
          ) : (d.anexos?.length ?? 0) > 0 ? (
            <div data-detalhe-anexos>
              <ListaAnexos itens={d.anexos!.map((a) => ({
                chave: a.id, nome: a.nome, tamanho: a.tamanho, tipo: a.tipo, href: hrefAnexoReceber(a.contaId, a.id), doLancamento: a.doLancamento,
              }))} />
            </div>
          ) : <PrimeiraVez compacto frase="Nenhum anexo." data-sem-anexos />}
        </Recolhivel>
      </div>

      <div ref={(el) => { refs.current.categorias = el; }}>
        <Recolhivel titulo="Informações de categoria e centro de custo" aberto={abertas.has("categorias")} onAlternar={() => alternar("categorias")} dados={{ "data-secao": "categorias" }}>
          <TabelaCategorias rateio={d.rateio} nomeCategoria={nomeCategoria} nomeCentro={d.centroCusto?.nome ?? null} valor={d.valor} />
        </Recolhivel>
      </div>

      {/* Do Frivo: sem bloco no Conta Azul, no fim */}
      {ehParcela && (d.parcelas?.length ?? 0) > 0 && (
        <Recolhivel titulo={d.lancamento ? `Parcelas de ${d.lancamento.numero} · total ${formatarMoeda(d.lancamento.valor)}` : "Parcelas"}
          aberto={abertas.has("parcelas")} onAlternar={() => alternar("parcelas")} dados={{ "data-secao": "parcelas" }}>
          <ListaParcelas d={d} onAbrirConta={onAbrirConta} />
        </Recolhivel>
      )}
      {d.renegociacao && (
        <Recolhivel titulo={`Renegociação ${d.renegociacao.numero}`} aberto={abertas.has("renegociacao")} onAlternar={() => alternar("renegociacao")} dados={{ "data-secao": "renegociacao" }}>
          <Renegociacao d={d} onAbrirConta={onAbrirConta} />
        </Recolhivel>
      )}
      {d.faturamento && (
        <Recolhivel titulo="Faturas desta venda" aberto={abertas.has("faturas")} onAlternar={() => alternar("faturas")} dados={{ "data-secao": "faturas" }}>
          <FaturasDaVenda faturamento={d.faturamento} atualId={d.medicao?.id} />
        </Recolhivel>
      )}
      {d.itens.length > 0 && (
        <Recolhivel titulo="Itens" aberto={abertas.has("itens")} onAlternar={() => alternar("itens")} dados={{ "data-secao": "itens" }}>
          <ul className="divide-y divide-surface-border text-sm" data-detalhe-itens>
            {d.itens.map((i, k) => (
              <li key={k} className="flex items-start justify-between gap-3 py-1.5">
                <span className="text-ink min-w-0">{i.descricao} <span className="text-ink-subtle">× {i.quantidade.toLocaleString("pt-BR")}</span></span>
                <span className="text-ink font-medium shrink-0">{formatarMoeda(i.valorTotal)}</span>
              </li>
            ))}
          </ul>
        </Recolhivel>
      )}
      {d.pedidoBoleto && <PedidoDoBoleto d={d} podeEditar={podeEditar} abrirBoleto={acoes.abrirBoleto} onAlterada={recarregar} />}
      {(d.boleto || d.notas.length > 0) && (
        <Recolhivel titulo="Boleto e notas fiscais" aberto={abertas.has("documentos")} onAlternar={() => alternar("documentos")} dados={{ "data-secao": "documentos" }}>
          <Documentos d={d} temNfse={temNfse} onAlterada={recarregar} />
        </Recolhivel>
      )}
      {/* A NF-e de produto sai daqui (saiu do menu da linha): só a receita original, a parcela sai pelo lançamento */}
      {podeNfe && (
        <Recolhivel titulo="NF-e de produto" aberto={abertas.has("nfe")} onAlternar={() => alternar("nfe")} dados={{ "data-secao": "nfe" }}>
          {abertas.has("nfe") && <NfeDaOrigem origem={{ tipo: "RECEITA", id: d.id }} />}
        </Recolhivel>
      )}
      <Recolhivel titulo="Histórico" aberto={abertas.has("historico")} onAlternar={() => alternar("historico")} dados={{ "data-secao": "historico" }}>
        <ol className="space-y-2 text-sm" data-detalhe-historico>
          {d.eventos.map((e) => (
            <li key={e.id} data-evento={e.tipo}>
              <p className="text-ink"><strong className="font-semibold">{ROTULO_EVENTO_CR[e.tipo] ?? e.tipo}</strong>{e.detalhe ? ` — ${e.detalhe}` : ""}</p>
              <p className="text-xs text-ink-subtle">{formatarDataHora(e.criadoEm)}{e.usuario ? ` · ${e.usuario}` : ""}</p>
            </li>
          ))}
          {!d.eventos.some((e) => e.tipo === "CRIADA") && (
            <li data-evento="CRIADA">
              <p className="text-ink"><strong className="font-semibold">Criada</strong>{d.origem !== "MANUAL" ? ` — ${ROTULO_ORIGEM[d.origem]}` : ""}</p>
              <p className="text-xs text-ink-subtle">{formatarDataHora(d.criadoEm)}</p>
            </li>
          )}
        </ol>
      </Recolhivel>
    </>
  );
}

/** O que só o Frivo tem no cabeçalho do lançamento: previsão de recebimento, NSU e a repetição */
function CamposDoFrivo({ d }: { d: DetalheConta }) {
  return (
    <>
      <Campo rotulo="Previsão de recebimento" dica="A data em que o cliente disse que paga. Não muda o vencimento nem a situação." dados={{ "data-campo-previsao": "" }}>
        {data(d.previsaoRecebimento)}
      </Campo>
      {d.nsu && <Campo rotulo="NSU">{d.nsu}</Campo>}
      {d.recorrenciaNumero ? <Campo rotulo="Repetição">{rotuloNoConjunto(d.recorrenciaNumero, d.recorrenciaTotal)}</Campo> : null}
      {/* Número da parcela (18/12): a cobrança da competência do contrato; sem fim, só o número */}
      {d.contratoParcela ? <Campo rotulo="Parcela do contrato" dados={{ "data-campo-parcela-contrato": "" }}>{rotuloNoConjunto(d.contratoParcela, d.contratoParcelaTotal)}</Campo> : null}
    </>
  );
}

/** Perda, renegociação, cancelamento e retenções: avisos do Frivo dentro do bloco do lançamento */
function Avisos({ d, onAbrirConta }: { d: DetalheConta; onAbrirConta: (id: string) => void }) {
  return (
    <>
      {d.retencoes && (
        <dl className="rounded-lg bg-surface-alt p-3 text-sm space-y-1" data-detalhe-retencoes>
          <div className="flex justify-between"><dt className="text-ink-muted">Valor da nota</dt><dd>{formatarMoeda(d.retencoes.bruto)}</dd></div>
          {d.retencoes.linhas.map((l) => (
            <div key={l.chave} className="flex justify-between"><dt className="text-ink-muted">{l.rotulo} ({textoAliquota(l)})</dt><dd>− {formatarMoeda(l.valor)}</dd></div>
          ))}
          <div className="flex justify-between font-semibold border-t border-surface-border pt-1"><dt>Líquido</dt><dd>{formatarMoeda(d.retencoes.liquido)}</dd></div>
        </dl>
      )}
      {d.perda && (
        <p className="text-sm text-ink rounded-lg bg-surface-alt px-3 py-2" data-detalhe-perda>
          <strong className="font-semibold">Perda de {formatarMoeda(d.perda.valor)}</strong>
          {d.perda.em ? ` em ${formatarData(d.perda.em)}` : ""}{d.perda.por ? ` por ${d.perda.por}` : ""}
          {d.perda.motivo ? ` — ${d.perda.motivo}` : ""}
          {(d.valorRecebido ?? 0) > 0 && <span className="block text-xs text-ink-muted mt-0.5">Já recebido antes: {formatarMoeda(d.valorRecebido ?? 0)} (continua recebido).</span>}
        </p>
      )}
      {d.renegociadaEm && (
        <p className="text-sm text-ink rounded-lg bg-acento-claro px-3 py-2" data-detalhe-renegociada>
          Saldo renegociado em{" "}
          <button type="button" onClick={() => onAbrirConta(d.renegociadaEm!.id)} className="font-semibold text-acento hover:underline" data-abrir-renegociacao>{d.renegociadaEm.numero}</button>
          {(d.valorRecebido ?? 0) > 0 && <span className="block text-xs text-ink-muted mt-0.5">Já recebido antes: {formatarMoeda(d.valorRecebido ?? 0)} (continua recebido).</span>}
        </p>
      )}
      {d.status === "CANCELADO" && d.motivoCancelamento && (
        <p className="text-sm text-atrasado-texto" data-detalhe-cancelamento>Cancelada{d.canceladaEm ? ` em ${formatarData(d.canceladaEm)}` : ""}: {d.motivoCancelamento}</p>
      )}
    </>
  );
}

/* ───────── A tabela do recebimento e o "Ações ▾" de cada linha ───────── */

function useLinhas(d: DetalheConta, conta: ContaAcoes, acoes: Acoes, onAbrirConta: (id: string) => void): LinhaMovimento[] {
  const { regras, abrir, reabrir, abrirBoleto, baixarPdfBoleto, conferirNoBanco } = acoes;
  const sv = situacaoNaTela(statusVisualReceber(d.status, d.dataVencimento, undefined, cobrancaCombinada(d)));
  const nomeConta = d.contaBancaria ? `${d.contaBancaria.nome}${d.contaBancaria.ativo ? "" : " (inativa)"}` : d.banco ?? "—";
  const temBoleto = !!d.boleto && d.boleto.status !== "CANCELADO";
  // O ícone do boleto (como no Conta Azul): abre a cobrança (linha digitável, PDF, enviar, conferir)
  const icone = temBoleto ? (
    <button type="button" onClick={() => abrir("boletoEmitido")} aria-label="Ver o boleto" title={`Boleto ${ROTULO_BOLETO[d.boleto!.status as keyof typeof ROTULO_BOLETO] ?? d.boleto!.status}`}
      className="p-1.5 rounded-lg text-acento hover:bg-acento-claro" data-icone-boleto>
      <Barcode className="w-4 h-4" />
    </button>
  ) : null;
  const menu = (linha: string, itens: (f: () => void) => ReactNode) => (
    <MenuAcoes rotulo="Ações" semIcones largura="min-w-72" classeGatilho={GATILHO} dadosGatilho={{ "data-acoes-linha": linha }} gatilho={<>Ações <ChevronDown className="w-3.5 h-3.5" /></>}>
      {itens}
    </MenuAcoes>
  );
  // A parcela tem o Clonar nas Outras ações do rodapé; a conta avulsa, aqui (como no detalhe da despesa)
  const clonar = (f: () => void) => !(d.lancamentoId && (d.parcelaTotal ?? 0) > 1) && (
    <ItemMenu icone={Copy} href={`/financeiro/contas-receber/nova?clonar=${d.id}`} onClick={f} id="clonar-lancamento">Clonar lançamento</ItemMenu>
  );
  const linhas: LinhaMovimento[] = [];

  // O lançamento parcelado: uma linha por parcela (o dinheiro e as ações estão nelas)
  if (d.status === "PARCELADO") {
    for (const p of d.parcelas ?? []) {
      const svp = situacaoNaTela(statusVisualReceber(p.status, p.dataVencimento, undefined, cobrancaCombinada(d)));
      linhas.push({
        id: `parcela-${p.id}`, vencimento: data(p.dataVencimento), forma: forma(d.formaPagamento), conta: nomeConta,
        valor: p.valor, juros: 0, desconto: 0, situacao: { rotulo: svp.label, classe: svp.classe, detalhe: juntar(`Parcela ${rotuloNoConjunto(p.parcelaNumero, p.parcelaTotal)}`, textoVencida(svp)) },
        dados: { "data-linha-parcela": p.id },
        acoes: menu(`parcela-${p.id}`, (f) => (
          <ItemMenu icone={Eye} onClick={() => { f(); onAbrirConta(p.id); }} id="ver-parcela">Ver detalhes da parcela</ItemMenu>
        )),
      });
    }
    return linhas;
  }

  // Cada recebimento (o estornado fica riscado, sem ações)
  for (const r of d.recebimentos ?? []) {
    const estornado = !!r.estornadoEm;
    const naoEstornar = motivoNaoEstornar(conta, { estornadoEm: r.estornadoEm ?? null, origem: r.origem });
    linhas.push({
      id: r.id, vencimento: data(d.dataVencimento), forma: forma(r.formaPagamento), conta: r.contaBancaria ?? "—",
      valor: r.valor, juros: r.jurosMulta ?? 0, desconto: Math.round(((r.desconto ?? 0) + (r.tarifa ?? 0)) * 100) / 100, riscada: estornado,
      situacao: estornado
        ? { rotulo: "Estornado", classe: "bg-surface-alt text-ink-muted", detalhe: `em ${formatarData(r.estornadoEm!)}${r.estornadoPor ? ` por ${r.estornadoPor}` : ""}${r.motivoEstorno ? ` — ${r.motivoEstorno}` : ""}` }
        : { rotulo: "Recebido", classe: "bg-ok-claro text-ok-texto", detalhe: `em ${formatarData(r.data)} · ${ORIGEM_RECEBIMENTO[r.origem] ?? r.origem}${r.usuario ? ` · ${r.usuario}` : ""}` },
      boleto: r.origem === "BOLETO" ? icone : null,
      dados: { "data-recebimento": r.id, ...(estornado ? { "data-estornado": "" } : {}) },
      acoes: estornado ? null : menu(r.id, (f) => (
        <>
          {temBoleto && <ItemMenu icone={FileText} onClick={() => { f(); abrir("boletoEmitido"); }} id="acessar-cobranca">Acessar cobrança</ItemMenu>}
          <ItemMenu icone={Undo2} onClick={() => { f(); abrir("estornar", { recebimentoId: r.id }); }} desabilitado={!!naoEstornar} motivo={naoEstornar} id="estornar">Estornar recebimento</ItemMenu>
          <ItemMenu icone={Receipt} href={hrefRecibo(d.id)} novaAba desabilitado={!!regras.naoRecibo} motivo={regras.naoRecibo} id="recibo">Emitir recibo</ItemMenu>
          {d.status === "RECEBIDO" && clonar(f)}
        </>
      )),
    });
  }
  // Recebida antes do histórico de recebimentos: uma linha só, com o valor da conta
  if (d.baixaAntiga) {
    const naoEstornar = motivoNaoEstornar(conta);
    linhas.push({
      id: "baixa-antiga", vencimento: data(d.dataVencimento), forma: forma(d.formaPagamento), conta: nomeConta, valor: d.valor, juros: 0, desconto: 0,
      situacao: { rotulo: "Recebido", classe: "bg-ok-claro text-ok-texto", detalhe: d.dataRecebimento ? `em ${formatarData(d.dataRecebimento)} · baixa antiga` : "baixa antiga" },
      boleto: icone,
      acoes: menu("baixa-antiga", (f) => (
        <>
          {temBoleto && <ItemMenu icone={FileText} onClick={() => { f(); abrir("boletoEmitido"); }} id="acessar-cobranca">Acessar cobrança</ItemMenu>}
          <ItemMenu icone={Undo2} onClick={() => { f(); abrir("estornar"); }} desabilitado={!!naoEstornar} motivo={naoEstornar} id="estornar">Estornar recebimento</ItemMenu>
          <ItemMenu icone={Receipt} href={hrefRecibo(d.id)} novaAba desabilitado={!!regras.naoRecibo} motivo={regras.naoRecibo} id="recibo">Emitir recibo</ItemMenu>
        </>
      )),
    });
  }

  // O que falta receber (ou, sem nada recebido, a conta inteira): as ações do Conta Azul na ordem dele, depois as do Frivo
  if (ABERTAS.has(d.status) && (d.saldo ?? d.valor) > 0) {
    const emitido = regras.boletoEmitido;
    linhas.push({
      id: "em-aberto", vencimento: data(d.dataVencimento), forma: forma(d.formaPagamento), conta: nomeConta, valor: d.saldo ?? d.valor, juros: 0, desconto: 0,
      situacao: { rotulo: sv.label, classe: sv.classe, detalhe: juntar(textoVencida(sv), (d.valorRecebido ?? 0) > 0 && "o que falta receber") },
      boleto: emitido ? icone : null, dados: { "data-linha-aberta": "" },
      acoes: menu("em-aberto", (f) => (
        <>
          <ItemMenu icone={FileText} onClick={() => { f(); abrirBoleto(); }} id="cobranca">{emitido ? "Acessar cobrança" : "Gerar cobrança"}</ItemMenu>
          <ItemMenu icone={CheckCircle2} onClick={() => { f(); abrir("receber"); }} desabilitado={!!regras.naoReceber} motivo={regras.naoReceber} id="receber">Informar recebimento</ItemMenu>
          <ItemMenu icone={Pencil} onClick={() => { f(); abrir("editar"); }} id="editar">Editar</ItemMenu>
          <ItemMenu icone={TrendingDown} onClick={() => { f(); abrir("perda"); }} desabilitado={!!regras.naoPerda} motivo={regras.naoPerda} id="perda">Marcar como perda</ItemMenu>
          <ItemMenu icone={Handshake} onClick={() => { f(); abrir("renegociar"); }} desabilitado={!!regras.naoRenegociar} motivo={regras.naoRenegociar} id="renegociar">Renegociar</ItemMenu>
          <SeparadorMenu />
          {emitido && <ItemMenu icone={Download} onClick={() => { f(); void baixarPdfBoleto(); }} id="boleto-pdf">Download do boleto</ItemMenu>}
          {emitido && <ItemMenu icone={RefreshCw} onClick={() => { f(); void conferirNoBanco(); }} id="boleto-conferir">Conferir boleto no banco</ItemMenu>}
          {conta.whatsapp && <ItemMenu icone={MessageSquare} onClick={() => { f(); abrir("whatsapp"); }} id="cobrar-whatsapp">Enviar cobrança por WhatsApp</ItemMenu>}
          {conta.email && <ItemMenu icone={Mail} onClick={() => { f(); abrir("email"); }} id="cobrar-email">Enviar cobrança por e-mail</ItemMenu>}
          <ItemMenu icone={Split} onClick={() => { f(); abrir("parcelar"); }} desabilitado={!!regras.naoParcelar} motivo={regras.naoParcelar} id="parcelar">Parcelar</ItemMenu>
          {regras.podeDesfazer && (
            <ItemMenu icone={Unlink} onClick={() => { f(); abrir("desfazerReneg"); }} desabilitado={!regras.podePerdas} motivo={regras.podePerdas ? null : SEM_PERMISSAO_PERDAS} id="desfazer-renegociacao">Desfazer renegociação</ItemMenu>
          )}
          <ItemMenu icone={Ban} onClick={() => { f(); abrir("cancelar"); }} desabilitado={!!regras.naoCancelar} motivo={regras.naoCancelar} perigo id="cancelar">Cancelar cobrança</ItemMenu>
          {clonar(f)}
          <ItemExcluir f={f} regras={regras} abrir={abrir} rotulo="Excluir" />
        </>
      )),
    });
  }

  // Em perda: o saldo dado como perdido; o caminho de volta é o Reverter perda
  if (d.status === "PERDA") {
    linhas.push({
      id: "perda", vencimento: data(d.dataVencimento), forma: forma(d.formaPagamento), conta: nomeConta, valor: d.perda?.valor ?? d.valorPerda ?? 0, juros: 0, desconto: 0,
      situacao: { rotulo: sv.label, classe: sv.classe, detalhe: d.perda?.em ? `em ${formatarData(d.perda.em)}` : undefined },
      acoes: menu("perda", (f) => (
        <ItemMenu icone={RotateCcw} onClick={() => { f(); abrir("reverterPerda"); }} desabilitado={!regras.podePerdas} motivo={regras.podePerdas ? null : SEM_PERMISSAO_PERDAS} id="reverter-perda">Reverter perda</ItemMenu>
      )),
    });
  }
  // Renegociada: o saldo foi para a renegociação (abre nela)
  if (d.status === "RENEGOCIADO") {
    linhas.push({
      id: "renegociada", vencimento: data(d.dataVencimento), forma: forma(d.formaPagamento), conta: nomeConta,
      valor: Math.max(0, Math.round((d.valor - (d.valorRecebido ?? 0)) * 100) / 100), juros: 0, desconto: 0,
      situacao: { rotulo: sv.label, classe: sv.classe, detalhe: d.renegociadaEm ? `em ${d.renegociadaEm.numero}` : undefined },
      acoes: d.renegociadaEm ? menu("renegociada", (f) => (
        <ItemMenu icone={Eye} onClick={() => { f(); onAbrirConta(d.renegociadaEm!.id); }} id="ver-renegociacao">Ver renegociação</ItemMenu>
      )) : null,
    });
  }
  // Cancelada: a conta inteira, com o Excluir (quando a regra deixa)
  if (d.status === "CANCELADO") {
    linhas.push({
      id: "cancelada", vencimento: data(d.dataVencimento), forma: forma(d.formaPagamento), conta: nomeConta, valor: d.valor, juros: 0, desconto: 0,
      situacao: { rotulo: sv.label, classe: sv.classe, detalhe: d.canceladaEm ? `em ${formatarData(d.canceladaEm)}` : undefined },
      acoes: menu("cancelada", (f) => (<>
        <ItemMenu icone={RotateCcw} onClick={() => { f(); void reabrir(); }} id="reabrir">Reabrir lançamento</ItemMenu>
        <ItemExcluir f={f} regras={regras} abrir={abrir} rotulo="Excluir" />
      </>)),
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

function ListaParcelas({ d, onAbrirConta }: { d: DetalheConta; onAbrirConta: (id: string) => void }) {
  return (
    <ul className="divide-y divide-surface-border text-sm border border-surface-border rounded-lg" data-detalhe-parcelas>
      {d.parcelas!.map((p) => {
        const svp = situacaoNaTela(statusVisualReceber(p.status, p.dataVencimento, undefined, cobrancaCombinada(d)));
        const atual = p.id === d.id;
        const linha = (
          <>
            <span className="tabular-nums text-ink-muted w-10 shrink-0">{rotuloNoConjunto(p.parcelaNumero, p.parcelaTotal)}</span>
            <span className="tabular-nums text-ink-muted shrink-0">{data(p.dataVencimento)}</span>
            <span className={cn("text-[11px] font-semibold px-2 py-0.5 rounded-full", svp.classe)}>{svp.label}</span>
            <span className="ml-auto font-medium text-ink tabular-nums">{formatarMoeda(p.valor)}</span>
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

function Renegociacao({ d, onAbrirConta }: { d: DetalheConta; onAbrirConta: (id: string) => void }) {
  const r = d.renegociacao!;
  return (
    <div className="space-y-2 text-sm" data-detalhe-renegociacao>
      <p className="text-ink-muted">
        De:{" "}
        {r.originais.map((o, k) => (
          <span key={o.id}>
            {k > 0 && ", "}
            <button type="button" onClick={() => onAbrirConta(o.id)} className="text-acento hover:underline" data-abrir-original={o.id}>{o.numero}</button>
            {" "}<span className="tabular-nums">({formatarMoeda(o.saldo)})</span>
          </span>
        ))}
      </p>
      <dl className="bg-surface-alt rounded-lg p-3 space-y-0.5" data-composicao-renegociacao>
        <div className="flex justify-between"><dt className="text-ink-muted">Saldo renegociado</dt><dd className="tabular-nums">{formatarMoeda(r.saldo)}</dd></div>
        {r.juros > 0 && <div className="flex justify-between"><dt className="text-ink-muted">+ Juros</dt><dd className="tabular-nums">{formatarMoeda(r.juros)}</dd></div>}
        {r.multa > 0 && <div className="flex justify-between"><dt className="text-ink-muted">+ Multa</dt><dd className="tabular-nums">{formatarMoeda(r.multa)}</dd></div>}
        {r.desconto > 0 && <div className="flex justify-between"><dt className="text-ink-muted">− Desconto</dt><dd className="tabular-nums">{formatarMoeda(r.desconto)}</dd></div>}
        <div className="flex justify-between font-semibold border-t border-surface-border pt-1"><dt>Total</dt><dd className="tabular-nums">{formatarMoeda(r.total)}</dd></div>
      </dl>
      {r.recebido > 0 && (
        <p className="text-xs text-ink-muted" data-recebido-renegociacao>
          Recebido na renegociação: {formatarMoeda(r.recebido)}
          {r.composicao.encargos > 0 && ` · ${formatarMoeda(r.composicao.encargos)} de juros/multa (receita financeira)`}
        </p>
      )}
      {r.status === "CANCELADO" && <p className="text-xs text-atrasado-texto">Renegociação desfeita.</p>}
    </div>
  );
}

/** O pedido que o banco não confirmou, recusou ou tem em dobro: a situação e o botão que resolve */
function PedidoDoBoleto({ d, podeEditar, abrirBoleto, onAlterada }: { d: DetalheConta; podeEditar: boolean; abrirBoleto: () => void; onAlterada: () => void }) {
  const p = d.pedidoBoleto!;
  return (
    <div className="card p-4 flex flex-wrap items-center justify-between gap-3 text-sm" data-detalhe-pedido={p.situacao}>
      <div className="min-w-0 flex-1 basis-64 space-y-1">
        <p className="flex flex-wrap items-center gap-2 text-ink font-medium">Boleto <SeloPedido pedido={p} /></p>
        <p className="text-ink-muted break-words">{p.texto}</p>
      </div>
      {podeEditar && p.botao === "PROCURAR" && <ProcurarBoleto contaId={d.id} onFim={onAlterada} />}
      {podeEditar && p.botao === "EMITIR" && <Button onClick={abrirBoleto} data-emitir-de-novo><FileText className="w-4 h-4" /> Emitir de novo</Button>}
    </div>
  );
}

/** Boleto (situação, conferir no banco, PDF) e as NFS-e da conta */
function Documentos({ d, temNfse, onAlterada }: { d: DetalheConta; temNfse: boolean; onAlterada: () => void }) {
  const [baixando, setBaixando] = useState(false);
  const [conferindo, setConferindo] = useState(false);
  return (
    <div className="space-y-2 text-sm">
      {d.boleto && (
        <div className="flex flex-wrap items-center justify-between gap-2" data-detalhe-boleto={d.boleto.status}>
          <span className="text-ink">Boleto {rotuloBancoDoBoleto(d.boleto.banco)} · {ROTULO_BOLETO[d.boleto.status as keyof typeof ROTULO_BOLETO] ?? d.boleto.status}{d.boleto.vencimento ? ` · vence ${formatarData(d.boleto.vencimento)}` : ""}</span>
          <div className="flex flex-wrap gap-2">
            {d.boleto.status === "EMITIDO" && (
              <Button variant="secondary" loading={conferindo} onClick={async () => { setConferindo(true); try { if (await conferirBoletoNoBanco(d.id)) onAlterada(); } finally { setConferindo(false); } }} data-detalhe-conferir-boleto>
                <RefreshCw className="w-4 h-4" /> Conferir boleto no banco
              </Button>
            )}
            {d.boleto.temPdf && d.boleto.status !== "CANCELADO" && (
              <Button variant="secondary" loading={baixando} onClick={async () => { setBaixando(true); try { await abrirPdfBoleto(d.id); } finally { setBaixando(false); } }} data-detalhe-pdf-boleto>
                <Download className="w-4 h-4" /> Boleto (PDF)
              </Button>
            )}
          </div>
          {d.boleto.linhaDigitavel && <p className="w-full font-mono text-xs text-ink-muted break-all">{d.boleto.linhaDigitavel}</p>}
        </div>
      )}
      {d.notas.map((n) => temNfse ? (
        // auditoria 05/12, F11: a central abre no mês atual; a nota pode ser de outro mês
        <Link key={n.id} href={`/financeiro/notas-fiscais?q=${encodeURIComponent(n.numero ?? d.numero)}&periodo=todos`} className="flex items-center justify-between gap-2 text-acento hover:underline" data-detalhe-nota={n.status}>
          <span>NFS-e {n.numero ?? "(sem número)"} · {LABEL_STATUS_NOTA[n.status as StatusNota] ?? n.status}</span><ExternalLink className="w-3.5 h-3.5" aria-hidden />
        </Link>
      ) : (
        <p key={n.id} className="text-ink" data-detalhe-nota={n.status}>NFS-e {n.numero ?? "(sem número)"} · {LABEL_STATUS_NOTA[n.status as StatusNota] ?? n.status}</p>
      ))}
    </div>
  );
}

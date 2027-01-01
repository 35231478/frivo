"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { Ban, CheckCircle2, Copy, Download, FileText, History, Mail, MessageCircle, MoreHorizontal, PackageCheck, Pencil, RotateCcw, Unlink } from "lucide-react";
import { ExcluirRegistro, ItemExcluirRegistro } from "@/components/exclusao/excluir-registro";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { Button } from "@/components/ui/button";
import { OutrasAcoes, RodapeAcoes } from "@/components/ui/rodape-acoes";
import { RodapeTelaCheia, useTelaCheia } from "@/components/ui/tela-cheia";
import { Bloco, Campo, ValorGrande } from "@/components/financeiro/detalhe/painel-detalhe";
import { Modal } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import { confirmar, toast } from "@/components/ui/avisos";
import { EditorPedido } from "@/components/compras/editor-pedido";
import { naoEnviaPor, useEnviarPedido } from "@/components/compras/enviar-pedido";
import { ReceberCompra, RecebimentosDoPedido } from "@/components/compras/receber-compra";
import { VincularNota } from "@/components/compras/vincular-nota";
import { AnexosDaConta, ListaAnexos } from "@/components/financeiro/lancamento/bloco-anexos";
import { comoComprou, textoConversao } from "@/lib/compras/item-medida";
import { LABEL_MOVIMENTO, LABEL_TIPO_COMPRA } from "@/lib/compras/movimento";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";
import { cn, formatarData, formatarDataHora, formatarMoeda, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
import {
  CLASSE_STATUS_PEDIDO, LABEL_STATUS_PEDIDO, MOTIVO_SEM_NF_MAX, MOTIVO_SEM_NF_MIN, ROTULO_EVENTO_PEDIDO,
  motivoSemNfValido, pedidoEncerrado, totalEstimadoPedido,
  type CanalEnvioPedido, type PedidoTela,
} from "@/lib/compras/pedido";
import { PrimeiraVez } from "@/components/ui/sem-dado";
import { LinkSePode } from "@/components/ui/link-se-pode";

/** O preço pago no que já chegou, pela NF ou pelo recebimento sem NF */
/** Por unidade da compra, como foi combinado (o preço do rolo) */
const estimado = (i: PedidoTela["itens"][number]) => (i.medida ? i.medida.valor : i.valorEstimado);
const pago = (i: PedidoTela["itens"][number]) => { const v = i.valorPago ?? i.valorReal; return v != null && i.medida ? v * i.medida.fator : v; };
const qtd = (n: number) => String(Math.round(n * 1000) / 1000).replace(".", ",");

/** "OS 2026-0012" / "Orçamento ORC-2026-0003" / "Avulso — Reposição de estoque", com link */
export function OrigemPedido({ pedido, className }: { pedido: Pick<PedidoTela, "origem" | "motivo">; className?: string }) {
  const { origem } = pedido;
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-x-1", className)} data-origem-pedido={origem.tipo}>
      {origem.os ? (
        <>OS <LinkSePode href={`/ordens/${origem.os.id}?aba=materiais`} className="font-mono font-semibold text-acento hover:underline">{origem.os.numero}</LinkSePode>
          {origem.orcamento && <span className="text-ink-muted"> (orçamento <LinkSePode href={`/orcamentos/${origem.orcamento.id}`} className="font-mono hover:underline">{origem.orcamento.codigo}</LinkSePode>)</span>}
        </>
      ) : origem.orcamento ? (
        <>Orçamento <LinkSePode href={`/orcamentos/${origem.orcamento.id}`} className="font-mono font-semibold text-acento hover:underline">{origem.orcamento.codigo}</LinkSePode></>
      ) : origem.obra ? (
        <>Obra <LinkSePode href={`/projetos/${origem.obra.id}?aba=materiais`} className="font-mono font-semibold text-acento hover:underline">{origem.obra.numero}</LinkSePode></>
      ) : (
        <>Avulso{pedido.motivo ? <span className="text-ink-muted"> — {pedido.motivo}</span> : null}</>
      )}
    </span>
  );
}

export function StatusPedidoBadge({ status, desde }: { status: PedidoTela["status"]; desde?: string | null }) {
  return (
    <span className="inline-flex items-center gap-1.5 flex-wrap">
      <span className={CLASSE_STATUS_PEDIDO[status]} data-status-pedido={status}>{LABEL_STATUS_PEDIDO[status]}</span>
      {desde && <span className="text-[11px] text-ink-muted whitespace-nowrap" data-status-desde>desde {formatarData(desde)}</span>}
    </span>
  );
}

/** Um dado do pedido: na página, rótulo em cima do valor; dentro da OS e do orçamento, na mesma linha */
function Dado({ rotulo, naPagina, largo, dados, children }: { rotulo: string; naPagina: boolean; largo?: boolean; dados?: Record<`data-${string}`, string>; children: ReactNode }) {
  if (naPagina) return <Campo rotulo={rotulo} className={largo ? "sm:col-span-2 lg:col-span-4" : undefined}><span {...dados}>{children}</span></Campo>;
  return <div className={largo ? "sm:col-span-2 lg:col-span-3" : undefined}><dt className="text-ink-muted inline">{rotulo}:</dt> <dd className="inline text-ink" {...dados}>{children}</dd></div>;
}

/** Uma parte do pedido: na página, um cartão branco com o título; no painel da OS e do orçamento, a seção de sempre */
function Parte({ titulo, icone: Icone, naPagina, dados, children }: { titulo: string; icone?: typeof Mail; naPagina: boolean; dados: Record<`data-${string}`, string>; children: ReactNode }) {
  if (naPagina) return <Bloco titulo={titulo} dados={dados}>{children}</Bloco>;
  return (
    <section {...dados}>
      <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-muted flex items-center gap-1.5 mb-2">{Icone && <Icone className="w-3.5 h-3.5" />} {titulo}</h4>
      {children}
    </section>
  );
}

/**
 * O pedido inteiro num painel — na página do pedido e aberto inline na OS/orçamento: situação e origem,
 * Baixar PDF / E-mail / WhatsApp ao fornecedor (cada um no histórico; o envio passa "Solicitado" a "Em cotação"),
 * edição inline até concluir/cancelar, itens e histórico. Na página (tela cheia), segue o detalhe do lançamento: os blocos
 * na mesma ordem e as ações no rodapé (docs/financeiro/regua-das-telas.md).
 */
export function PedidoPainel({ inicial, onMudou, compacto, semNumero, abrirReceber }: {
  inicial: PedidoTela;
  /** Aberto pelo Receber da lista de Compras */
  abrirReceber?: boolean;
  /** Avisa quem lista os pedidos (status/itens mudaram) */
  onMudou?: (p: PedidoTela) => void;
  /** Dentro da OS/orçamento: sem repetir número/origem no topo */
  compacto?: boolean;
  /** Na página do pedido o número já está no título */
  semNumero?: boolean;
}) {
  const router = useRouter();
  const [pedido, setPedido] = useState(inicial);
  const [editando, setEditando] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [recebendo, setRecebendo] = useState(!!abrirReceber && !!inicial.podeReceber && !!inicial.fornecedor);
  const encerrado = pedidoEncerrado(pedido.status);
  // A NF vira link só para quem abre a nota (Estoque › Visualizar, com o Estoque ligado); os outros veem o número
  // em texto (varredura 16/12, ES-06)
  const { pode } = usePermissoes();
  const modulos = useModulos();
  const veNota = modulos.tem("estoque") && pode("estoque", "visualizar");
  const c = pedido.compra;
  const veValores = pedido.veValores !== false;
  // Na página da compra, Editar abre a tela cheia; dentro da OS e do orçamento, continua no próprio painel
  const editarEmTelaCheia = !compacto && !!c?.podeAlterar;
  const naPagina = useTelaCheia() !== null && !compacto;

  async function recarregar() {
    const r = await fetch(`/api/pedidos-compra/${pedido.id}`, { cache: "no-store" });
    if (!r.ok) return;
    const p: PedidoTela | null = await r.json().catch(() => null);
    if (!p?.id) return;
    setPedido(p);
    router.refresh();
    onMudou?.(p);
  }

  const { enviar, ocupado: enviando } = useEnviarPedido(recarregar);

  async function desvincular(nota: PedidoTela["notas"][number]) {
    if (!(await confirmar({
      titulo: `Desvincular a NF ${nota.numero}?`,
      mensagem: nota.soDocumenta ? "A nota volta a ficar por lançar. O estoque e as contas a pagar da compra não mudam." : `${pedido.numero} volta a esperar estes itens; o valor desta NF sai deles (histórico). A nota não muda.`,
      confirmarTexto: "Desvincular", cancelarTexto: "Voltar", perigo: true,
    }))) return;
    setOcupado(`NF-${nota.notaId}`);
    try {
      const res = await fetch(`/api/compras/notas/${nota.notaId}/vinculos?pedidoId=${encodeURIComponent(pedido.id)}`, { method: "DELETE" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { toast(d.erro ?? "Não foi possível desvincular. Tente de novo.", "erro"); return; }
      toast(`NF ${nota.numero} desvinculada.`);
      await recarregar();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setOcupado(null); }
  }

  // Decisão D20: "Concluir sem NF" (compra de balcão), com o motivo no histórico
  const [concluindo, setConcluindo] = useState(false);
  const [motivoSemNf, setMotivoSemNf] = useState("");
  const fecharConcluir = () => { setConcluindo(false); setMotivoSemNf(""); };
  async function concluirSemNf() {
    if (!motivoSemNfValido(motivoSemNf)) return;
    setOcupado("CONCLUIR_SEM_NF");
    try {
      const res = await fetch(`/api/pedidos-compra/${pedido.id}/concluir-sem-nf`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ motivo: motivoSemNf.trim() }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { toast(d.erro ?? "Não foi possível concluir. Tente de novo.", "erro"); return; }
      fecharConcluir();
      toast("Pedido concluído sem NF.");
      await recarregar();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setOcupado(null); }
  }

  // CE-03: o encerrado por engano reabre na situação em que estava
  async function reabrir() {
    if (pedido.naoReabrir) { await confirmar({ titulo: "Não dá para reabrir o pedido", mensagem: pedido.naoReabrir, confirmarTexto: "Fechar", soAviso: true }); return; }
    if (!(await confirmar({ titulo: `Reabrir ${pedido.numero}?`, mensagem: "O pedido volta a aceitar edição, envio e NF.", confirmarTexto: "Reabrir", cancelarTexto: "Voltar" }))) return;
    setOcupado("REABRIR");
    try {
      const res = await fetch(`/api/pedidos-compra/${pedido.id}/reabrir`, { method: "POST" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { toast(d.erro ?? "Não foi possível reabrir. Tente de novo.", "erro"); return; }
      toast("Pedido reaberto.");
      await recarregar();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setOcupado(null); }
  }

  // ES-08 (varredura 16/12): cancelar pede o motivo, como a contagem e a nota; vai para o histórico do pedido
  const [cancelando, setCancelando] = useState(false);
  const [motivoCancelar, setMotivoCancelar] = useState("");
  const [erroCancelar, setErroCancelar] = useState("");
  const abrirCancelar = () => { setMotivoCancelar(""); setErroCancelar(""); setCancelando(true); };
  async function cancelar(e: React.FormEvent) {
    e.preventDefault();
    if (motivoCancelar.trim().length < 3) { setErroCancelar("Informe o motivo."); return; }
    setOcupado("CANCELAR");
    try {
      const res = await fetch(`/api/pedidos-compra/${pedido.id}/cancelar`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ motivo: motivoCancelar.trim() }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setErroCancelar(d.erro ?? "Não foi possível cancelar. Tente de novo."); return; }
      setCancelando(false);
      toast("Pedido cancelado.");
      await recarregar();
    } catch { setErroCancelar("Sem conexão. Tente de novo."); } finally { setOcupado(null); }
  }

  const botaoEnvio = (canal: CanalEnvioPedido, rotulo: string, Icone: typeof Mail, attr: string) => {
    const falta = naoEnviaPor(canal, pedido);
    return (
      <Button variant={canal === "BAIXAR" ? "outline" : "secondary"} size="sm" onClick={() => enviar(pedido, canal)} disabled={!!falta || !!ocupado || !!enviando}
        loading={enviando === canal} title={falta ?? undefined} {...{ [attr]: "" }}>
        <Icone className="w-4 h-4" /> {rotulo}
      </Button>
    );
  };
  const total = totalEstimadoPedido(pedido.itens);
  const resumo = c?.resumo ?? (c && { totalItens: c.totalItens, custos: c.custos, daNota: 0, total: c.total });
  /** As parcelas do que ainda não chegou: as mesmas da previsão no fluxo de caixa */
  const previstas = c?.previstas ?? (c && !c.recebidaEm && c.gerarFinanceiro ? c.parcelas : []);
  /** O mesmo envio, como item dos três pontos (celular) */
  const itemEnvio = (canal: CanalEnvioPedido, rotulo: string, Icone: typeof Mail, fechar: () => void) => {
    const falta = naoEnviaPor(canal, pedido);
    return <ItemMenu id={`enviar-${canal.toLowerCase()}`} icone={Icone} desabilitado={!!falta} motivo={falta} onClick={() => { fechar(); void enviar(pedido, canal); }}>{rotulo}</ItemMenu>;
  };
  // Celular: um botão principal. Receber, quando o pedido já tem fornecedor; antes disso, Editar (é lá que ele é escolhido)
  const receberPrimeiro = pedido.podeReceber && !!pedido.fornecedor;
  const podeEditarAgora = editarEmTelaCheia || pedido.podeEditar;
  const hrefEditar = `/compras/pedidos/${pedido.id}/editar`;
  const abrirEdicao = editarEmTelaCheia ? { href: hrefEditar } : { onClick: () => setEditando(true) };

  const itensDoMenu = (fechar: () => void) => (
    <>
      {pedido.podeEnviar && <>
        {itemEnvio("BAIXAR", "Baixar PDF", Download, fechar)}
        {itemEnvio("EMAIL", "Enviar por e-mail", Mail, fechar)}
        {itemEnvio("WHATSAPP", "Enviar por WhatsApp", MessageCircle, fechar)}
      </>}
      {pedido.podeReceber && !receberPrimeiro && <ItemMenu id="receber" icone={PackageCheck} desabilitado motivo="Escolha o fornecedor (Editar) antes de receber.">Receber</ItemMenu>}
      {pedido.podeEditar && pedido.podeConcluirSemNf && <ItemMenu id="concluir-sem-nf" icone={CheckCircle2} onClick={() => { fechar(); setConcluindo(true); }}>Concluir sem NF</ItemMenu>}
      {pedido.podeReabrir && podeEditarAgora && <ItemMenu id="reabrir" icone={RotateCcw} onClick={() => { fechar(); void reabrir(); }}>Reabrir</ItemMenu>}
      {pedido.podeDuplicar && <ItemMenu id="clonar" icone={Copy} href={`/compras/pedidos/novo?duplicar=${pedido.id}`}>Clonar</ItemMenu>}
      {pedido.podeEditar && <ItemMenu id="cancelar" icone={Ban} onClick={() => { fechar(); abrirCancelar(); }}>Cancelar</ItemMenu>}
      <ItemExcluirRegistro tipo="pedido-compra" id={pedido.id} nome={pedido.numero} permitido={!!pedido.podeExcluir} voltarPara="/compras/pedidos" fechar={fechar} />
    </>
  );
  const editar = !podeEditarAgora ? null : editarEmTelaCheia
    ? <Link href={hrefEditar} className={receberPrimeiro ? "btn-secondary" : "btn-primary"} data-editar-pedido>Editar</Link>
    : <Button variant={receberPrimeiro ? "secondary" : undefined} onClick={() => setEditando(true)} disabled={!!ocupado} data-editar-pedido>Editar</Button>;

  const fornecedor = (
    <Dado rotulo="Fornecedor" naPagina={naPagina} largo={!naPagina} dados={{ "data-fornecedor": "" }}>{pedido.fornecedor ? [pedido.fornecedor.nome, pedido.fornecedor.email, pedido.fornecedor.telefone].filter(Boolean).join(" · ") : "A definir"}</Dado>
  );
  const dadosDoPedido = (
    <dl className={cn("grid sm:grid-cols-2 gap-x-6 text-sm", naPagina ? "grid-cols-2 lg:grid-cols-4 gap-y-4" : "grid-cols-1 lg:grid-cols-3 gap-y-2")} data-dados-pedido>
      {naPagina && <>
        {fornecedor}
        <Dado rotulo="Situação" naPagina><StatusPedidoBadge status={pedido.status} desde={pedido.statusEm} /></Dado>
        <Dado rotulo="Origem" naPagina><OrigemPedido pedido={pedido} /></Dado>
      </>}
      <Dado rotulo="Solicitado por" naPagina={naPagina}>{pedido.solicitante.nome} · {formatarData(pedido.criadoEm)}</Dado>
      <Dado rotulo="Comprador" naPagina={naPagina} dados={{ "data-comprador": "" }}>{pedido.comprador?.nome ?? "—"}</Dado>
      <Dado rotulo={c ? "Data prevista" : "Prazo necessário"} naPagina={naPagina}>{pedido.prazoNecessario ? formatarData(pedido.prazoNecessario) : "—"}</Dado>
      {!naPagina && fornecedor}
      {c && (
        <>
          <Dado rotulo="Tipo de compra" naPagina={naPagina}>{LABEL_TIPO_COMPRA[c.tipoCompra]}</Dado>
          <Dado rotulo="Tipo de movimento" naPagina={naPagina} dados={{ "data-movimento": c.movimento }}>{LABEL_MOVIMENTO[c.movimento]}</Dado>
          <Dado rotulo="Data da compra" naPagina={naPagina}>{c.dataCompra ? formatarData(c.dataCompra) : "—"}</Dado>
          {c.recebidaEm && <Dado rotulo="Recebimento" naPagina={naPagina} dados={{ "data-recebida-em": "" }}>{formatarData(c.recebidaEm.data)} às {c.recebidaEm.hora}</Dado>}
          {c.codigoReferencia && <Dado rotulo="Código de referência" naPagina={naPagina}>{c.codigoReferencia}</Dado>}
          {c.categoria && <Dado rotulo="Categoria" naPagina={naPagina}>{c.categoria.nome}</Dado>}
          {c.centroCusto && <Dado rotulo="Centro de custo" naPagina={naPagina}>{c.centroCusto.nome}</Dado>}
          {c.formaPagamento && <Dado rotulo="Forma de pagamento" naPagina={naPagina}>{LABELS_FORMA_PAGAMENTO[c.formaPagamento] ?? c.formaPagamento}</Dado>}
          {c.conta && <Dado rotulo="Conta de pagamento" naPagina={naPagina}>{c.conta.nome}</Dado>}
          {c.recorrencia && <Dado rotulo="Pedido recorrente" naPagina={naPagina}><Link href="/compras/pedidos?mov=recorrente" className="text-acento hover:underline">{c.recorrencia.nome}</Link></Dado>}
          <div className="contents" data-natureza-operacao><Dado rotulo="Natureza da operação" naPagina={naPagina} largo>Atualiza o estoque: {c.tipoCompra === "PRODUTO" && modulos.tem("estoque") ? "sim" : "não"} · Gera financeiro: {c.gerarFinanceiro && modulos.tem("financeiro") ? "sim" : "não"}</Dado></div>
        </>
      )}
      {pedido.observacao && <Dado rotulo="Observação" naPagina={naPagina} largo><span className="whitespace-pre-wrap">{pedido.observacao}</span></Dado>}
    </dl>
  );
  const itensDoPedido = (
    <div className="overflow-x-auto border border-surface-border rounded-lg">
      <table className="w-full text-sm" data-itens-pedido>
        <thead className="bg-surface-alt border-b border-surface-border">
          <tr>
            <th className="text-left px-3 py-2 font-semibold text-ink-muted text-xs uppercase">Produto / descrição</th>
            <th className="text-right px-3 py-2 font-semibold text-ink-muted text-xs uppercase">Qtd</th>
            {veValores && <>
              <th className="text-right px-3 py-2 font-semibold text-ink-muted text-xs uppercase hidden sm:table-cell">Estimado</th>
              <th className="text-right px-3 py-2 font-semibold text-ink-muted text-xs uppercase hidden sm:table-cell">Preço pago</th>
            </>}
          </tr>
        </thead>
        <tbody>
          {pedido.itens.map((i) => (
            <tr key={i.id} className="border-b border-surface-border last:border-0">
              <td className="px-3 py-2 text-ink">
                {i.descricao}
                {i.produtoNome && i.produtoNome !== i.descricao && <span className="block text-[11px] text-ink-muted">{i.produtoNome}</span>}
                {veValores && <span className="sm:hidden block text-[11px] text-ink-muted">
                  Estimado {estimado(i) != null ? formatarMoeda(estimado(i)!) : "—"}{pago(i) != null ? ` · Pago ${formatarMoeda(pago(i)!)}` : ""}
                </span>}
              </td>
              <td className="px-3 py-2 text-right text-ink-muted whitespace-nowrap tabular-nums">
                {qtd(comoComprou(i).quantidade)} {comoComprou(i).unidade}
                {i.medida && <span className="block text-[11px]" data-medida-item={i.id}>{textoConversao(i.medida.unidade, i.medida.fator, i.unidade)} · {qtd(i.quantidade)} {i.unidade}</span>}
                {i.recebido > 0 && (
                  <span className={cn("block text-[11px] font-semibold", i.recebido >= i.quantidade ? "text-success-700" : "text-acento")} data-recebido-item={i.id}>
                    recebido {qtd(i.recebido)}{i.recebido < i.quantidade ? ` de ${qtd(i.quantidade)}` : ""}{i.medida ? ` ${i.unidade}` : ""}
                  </span>
                )}
              </td>
              {veValores && <>
                <td className="px-3 py-2 text-right text-ink-muted tabular-nums hidden sm:table-cell">{estimado(i) != null ? formatarMoeda(estimado(i)!) : "—"}</td>
                <td className="px-3 py-2 text-right font-semibold text-ink tabular-nums hidden sm:table-cell">{pago(i) != null ? formatarMoeda(pago(i)!) : "—"}</td>
              </>}
            </tr>
          ))}
        </tbody>
        {resumo && resumo.total > 0 && resumo.total !== total ? (
          <tfoot className="text-sm">
            {/* No celular a tabela tem 2 colunas: o rótulo e o valor, sem célula a mais */}
            {([["Itens", resumo.totalItens], ["Desconto", -resumo.custos.desconto], ["Frete", resumo.custos.frete], ["Seguro", resumo.custos.seguro], ["Impostos", resumo.custos.impostos], ["Outros custos", resumo.custos.outrasDespesas], ["Frete, impostos e desconto da nota", resumo.daNota]] as [string, number][])
              .filter(([, v]) => v !== 0).map(([r, v]) => (
                <tr key={r}><td className="hidden sm:table-cell" colSpan={2} /><td className="px-3 py-1 text-right text-xs text-ink-muted">{r}</td><td className="px-3 py-1 text-right text-ink-muted tabular-nums">{v < 0 ? `− ${formatarMoeda(-v)}` : formatarMoeda(v)}</td></tr>
              ))}
            <tr className="border-t border-surface-border">
              <td className="hidden sm:table-cell" colSpan={2} />
              <td className="px-3 py-2 text-right text-xs font-semibold text-ink-muted">Total da compra</td>
              <td className="px-3 py-2 text-right font-bold text-ink tabular-nums" data-total-compra={resumo.total}>{formatarMoeda(resumo.total)}</td>
            </tr>
          </tfoot>
        ) : total > 0 && (
          <tfoot>
            <tr className="border-t border-surface-border">
              <td className="px-3 py-2 text-right text-xs font-semibold text-ink-muted">Total estimado</td>
              {/* No celular a tabela tem 2 colunas: célula a mais deixava o cabeçalho mais curto que o total */}
              <td className="hidden sm:table-cell" colSpan={2} />
              <td className="px-3 py-2 text-right font-bold text-ink tabular-nums" data-total-estimado>{formatarMoeda(total)}</td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );

  return (
    <div className="space-y-4" data-painel-pedido={pedido.id}>
      {naPagina ? (
        <RodapeTelaCheia>
          <RodapeAcoes dados={{ "data-acoes-pedido-rodape": "" }}>
            {!editando && <>
              {(pedido.podeEnviar || podeEditarAgora || pedido.podeDuplicar || pedido.podeExcluir) && <OutrasAcoes ocupado={!!enviando}>{itensDoMenu}</OutrasAcoes>}
              {editar}
              {receberPrimeiro && <Button onClick={() => setRecebendo(true)} disabled={!!ocupado} data-receber-pedido>Receber</Button>}
              {pedido.podeReabrir && !podeEditarAgora && <Button onClick={reabrir} disabled={!!ocupado} loading={ocupado === "REABRIR"} data-reabrir-pedido>Reabrir</Button>}
            </>}
          </RodapeAcoes>
        </RodapeTelaCheia>
      ) : (
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          {!compacto && !semNumero && <p className="font-mono text-lg font-bold text-acento">{pedido.numero}</p>}
          <StatusPedidoBadge status={pedido.status} desde={pedido.statusEm} />
          {!compacto && <p className="text-sm text-ink"><span className="text-ink-muted">Origem:</span> <OrigemPedido pedido={pedido} /></p>}
        </div>
        {!editando && (
          <div className="lg:hidden flex items-center gap-2" data-acoes-pedido-celular={receberPrimeiro ? "receber" : podeEditarAgora ? "editar" : "reabrir"}>
            {receberPrimeiro ? (
              <Button className="flex-1" onClick={() => setRecebendo(true)} disabled={!!ocupado}><PackageCheck className="w-4 h-4" aria-hidden /> Receber</Button>
            ) : podeEditarAgora ? (
              editarEmTelaCheia
                ? <Link href={hrefEditar} className="btn-primary flex-1 inline-flex items-center justify-center gap-1.5"><Pencil className="w-4 h-4" aria-hidden /> Editar</Link>
                : <Button className="flex-1" onClick={() => setEditando(true)} disabled={!!ocupado}><Pencil className="w-4 h-4" aria-hidden /> Editar</Button>
            ) : pedido.podeReabrir ? (
              <Button variant="outline" className="flex-1" onClick={reabrir} disabled={!!ocupado} loading={ocupado === "REABRIR"}><RotateCcw className="w-4 h-4" aria-hidden /> Reabrir</Button>
            ) : null}
            {(pedido.podeEnviar || podeEditarAgora || pedido.podeDuplicar || pedido.podeExcluir) && (
              <MenuAcoes rotulo="Mais opções" ocupado={!!enviando} dadosGatilho={{ "data-mais-acoes": "" }}
                classeGatilho="inline-flex items-center justify-center min-h-11 min-w-11 rounded-lg border border-surface-border bg-white text-ink" gatilho={<MoreHorizontal className="w-4 h-4" aria-hidden />}>
                {(fechar) => (
                  <>
                    {pedido.podeReceber && !receberPrimeiro && <ItemMenu id="receber" icone={PackageCheck} desabilitado motivo="Escolha o fornecedor (Editar) antes de receber.">Receber</ItemMenu>}
                    {receberPrimeiro && podeEditarAgora && <ItemMenu id="editar" icone={Pencil} {...("href" in abrirEdicao ? abrirEdicao : { onClick: () => { fechar(); abrirEdicao.onClick(); } })}>Editar</ItemMenu>}
                    {pedido.podeEnviar && <>
                      {itemEnvio("WHATSAPP", "WhatsApp", MessageCircle, fechar)}
                      {itemEnvio("EMAIL", "E-mail", Mail, fechar)}
                      {itemEnvio("BAIXAR", "Baixar PDF", Download, fechar)}
                    </>}
                    {pedido.podeReabrir && podeEditarAgora && <ItemMenu id="reabrir" icone={RotateCcw} onClick={() => { fechar(); void reabrir(); }}>Reabrir</ItemMenu>}
                    {pedido.podeEditar && pedido.podeConcluirSemNf && <ItemMenu id="concluir-sem-nf" icone={CheckCircle2} onClick={() => { fechar(); setConcluindo(true); }}>Concluir sem NF</ItemMenu>}
                    {pedido.podeDuplicar && <ItemMenu id="clonar" icone={Copy} href={`/compras/pedidos/novo?duplicar=${pedido.id}`}>Clonar</ItemMenu>}
                    {pedido.podeEditar && <ItemMenu id="cancelar" icone={Ban} onClick={() => { fechar(); abrirCancelar(); }}>Cancelar</ItemMenu>}
                    {!compacto && <ItemExcluirRegistro tipo="pedido-compra" id={pedido.id} nome={pedido.numero} permitido={!!pedido.podeExcluir} voltarPara="/compras/pedidos" fechar={fechar} />}
                  </>
                )}
              </MenuAcoes>
            )}
          </div>
        )}
        <div className="max-lg:hidden flex flex-wrap gap-2" data-acoes-pedido>
          {pedido.podeReceber && !editando && (
            <Button size="sm" onClick={() => setRecebendo(true)} disabled={!!ocupado || !pedido.fornecedor}
              title={pedido.fornecedor ? undefined : "Escolha o fornecedor (Editar) antes de receber."} data-receber-pedido>
              <PackageCheck className="w-4 h-4" /> Receber
            </Button>
          )}
          {pedido.podeEnviar && (
            <>
              {botaoEnvio("BAIXAR", "Baixar PDF", Download, "data-baixar-pc")}
              {botaoEnvio("EMAIL", "E-mail", Mail, "data-enviar-email-pc")}
              {botaoEnvio("WHATSAPP", "WhatsApp", MessageCircle, "data-enviar-whatsapp-pc")}
            </>
          )}
          {editarEmTelaCheia && (
            <Link href={`/compras/pedidos/${pedido.id}/editar`} data-editar-pedido
              className="inline-flex items-center gap-1.5 text-sm border border-surface-border rounded-lg px-3 py-1.5 bg-white text-ink hover:bg-surface-alt"><Pencil className="w-4 h-4" aria-hidden /> Editar</Link>
          )}
          {pedido.podeEditar && !editando && (
            <>
              {!editarEmTelaCheia && <Button variant="secondary" size="sm" onClick={() => setEditando(true)} disabled={!!ocupado} data-editar-pedido><Pencil className="w-4 h-4" /> Editar</Button>}
              {pedido.podeConcluirSemNf && (
                <Button variant="secondary" size="sm" onClick={() => setConcluindo(true)} disabled={!!ocupado} data-concluir-sem-nf>
                  <CheckCircle2 className="w-4 h-4" /> Concluir sem NF
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={abrirCancelar} disabled={!!ocupado} data-cancelar-pedido><Ban className="w-4 h-4" /> Cancelar</Button>
            </>
          )}
          {pedido.podeReabrir && (
            <Button variant="secondary" size="sm" onClick={reabrir} disabled={!!ocupado} loading={ocupado === "REABRIR"} data-reabrir-pedido><RotateCcw className="w-4 h-4" /> Reabrir</Button>
          )}
          {pedido.podeDuplicar && !editando && (
            <Link href={`/compras/pedidos/novo?duplicar=${pedido.id}`} data-duplicar-pedido
              className="inline-flex items-center gap-1.5 text-sm border border-surface-border rounded-lg px-3 py-1.5 bg-white text-ink hover:bg-surface-alt"><Copy className="w-4 h-4" aria-hidden /> Clonar</Link>
          )}
          {!editando && !compacto && <ExcluirRegistro tipo="pedido-compra" id={pedido.id} nome={pedido.numero} permitido={!!pedido.podeExcluir} variante="botao" voltarPara="/compras/pedidos" className="min-h-0 py-1.5" />}
        </div>
      </div>
      )}
      {pedido.podeEnviar && !encerrado && !pedido.fornecedor && (
        <p className="text-xs text-atencao-texto bg-atencao-claro border border-atencao/30 rounded-lg px-3 py-2" data-aviso-sem-fornecedor>
          Sem fornecedor: dá para baixar o PDF. Para enviar por e-mail ou WhatsApp, edite o pedido e escolha um.
        </p>
      )}

      {editando ? (
        <div className="border border-acento/30 bg-acento-claro/30 rounded-lg p-3 sm:p-4">
          <EditorPedido
            pedido={pedido}
            onCancelar={() => setEditando(false)}
            onSalvo={(p) => {
              setEditando(false);
              const { mudancas, ...resto } = p;
              setPedido(resto);
              router.refresh();
              onMudou?.(resto);
              toast(mudancas?.length ? "Pedido atualizado." : "Nada mudou.", mudancas?.length ? "sucesso" : "info");
            }}
          />
        </div>
      ) : (
        <>
          {naPagina ? (
            <Bloco titulo="Informações da compra">
              {dadosDoPedido}
              {veValores && !!(resumo?.total || total) && <ValorGrande rotulo={resumo?.total ? "Total da compra" : "Total estimado"} valor={resumo?.total || total} />}
            </Bloco>
          ) : dadosDoPedido}

          {naPagina ? <Bloco titulo="Itens da compra">{itensDoPedido}</Bloco> : itensDoPedido}
          {previstas.length > 0 && !encerrado && (
            <p className="text-sm text-ink" data-parcelas-previstas><span className="text-ink-muted">{pedido.status === "PARCIAL" ? "Pagamento previsto do restante:" : "Pagamento previsto:"}</span> {previstas.map((p) => `${formatarData(p.vencimento)} · ${formatarMoeda(p.valor)}`).join("; ")}</p>
          )}
        </>
      )}

      <RecebimentosDoPedido noCartao={naPagina} pedidoId={pedido.id} recebimentos={pedido.recebimentos ?? []} podeDevolver={!!pedido.podeDevolver} onMudou={recarregar} />

      {pedido.notas.length > 0 && (
        <Parte titulo="Notas de compra" icone={FileText} naPagina={naPagina} dados={{ "data-notas-pedido": "" }}>
          <ul className="space-y-2">
            {pedido.notas.map((n) => (
              <li key={n.notaId} className="border border-surface-border rounded-lg px-3 py-2 flex flex-col sm:flex-row sm:items-start justify-between gap-2" data-nota-pedido={n.notaId}>
                <div className="min-w-0 text-sm">
                  <p className="text-ink">
                    {veNota
                      ? <Link href={`/estoque/notas/${n.notaId}`} className="font-semibold text-primary-700 hover:underline" data-link-nota>NF {n.numero}</Link>
                      : <span className="font-semibold">NF {n.numero}</span>}
                    <span className="text-ink-muted"> · {n.emitente} · {formatarData(n.dataEmissao)}</span>
                    {n.automatico && <span className="ml-1.5 badge-base bg-primary-50 text-primary-700" data-nota-automatica>vinculada sozinha</span>}
                  </p>
                  <p className="text-xs text-ink-muted">{n.soDocumenta ? "Vinculada à compra já lançada" : n.itens.map((it) => `${it.descricao}: ${qtd(it.quantidade)} ${it.unidade}`).join(" · ")}</p>
                </div>
                {pedido.podeDesvincular && (
                  <Button variant="ghost" size="sm" onClick={() => desvincular(n)} disabled={!!ocupado} loading={ocupado === `NF-${n.notaId}`} className="shrink-0 self-start" data-desvincular-nota={n.notaId}>
                    <Unlink className="w-4 h-4" /> Desvincular
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Parte>
      )}

      {pedido.notas.length === 0 && pedido.podeDesvincular && (!encerrado || pedido.podeVincularNaLancada) && !editando && !compacto && pedido.fornecedor && c && (
        naPagina
          ? <Bloco titulo="Notas de compra" dados={{ "data-notas-pedido": "" }}><VincularNota pedidoId={pedido.id} valorCompra={pedido.podeVincularNaLancada ? c.resumo?.total ?? c.total : undefined} onFeito={() => void recarregar()} disabled={!!ocupado} /></Bloco>
          : <VincularNota pedidoId={pedido.id} valorCompra={pedido.podeVincularNaLancada ? c.resumo?.total ?? c.total : undefined} onFeito={() => void recarregar()} disabled={!!ocupado} />
      )}

      {c && !compacto && !editando && (
        <Parte titulo="Anexos" naPagina={naPagina} dados={{ "data-anexos-pedido": "" }}>
          {pedido.podeEditar || c.podeAlterar ? <AnexosDaConta contaId={pedido.id} rota="/api/pedidos-compra" />
            : c.anexos.length ? <ListaAnexos itens={c.anexos.map((a) => ({ chave: a.id, nome: a.nome, tamanho: a.tamanho, tipo: a.tipo, href: `/api/pedidos-compra/${pedido.id}/anexos/${a.id}` }))} /> : <p className="text-sm text-ink-muted">Nenhum anexo.</p>}
        </Parte>
      )}

      <Parte titulo="Histórico" icone={History} naPagina={naPagina} dados={{ "data-historico-pedido": "" }}>
        {pedido.eventos.length === 0 ? (
          <PrimeiraVez compacto frase="Nenhum registro." />
        ) : (
          <ol className="space-y-2 border-l-2 border-surface-border pl-3">
            {pedido.eventos.map((e) => (
              <li key={e.id} className="text-sm" data-evento={e.tipo}>
                <p className="text-ink"><span className="font-medium">{ROTULO_EVENTO_PEDIDO[e.tipo] ?? e.tipo}</span>
                  <span className="text-xs text-ink-muted"> · {formatarDataHora(e.criadoEm)}{e.usuarioNome ? ` · ${e.usuarioNome}` : ""}</span></p>
                {e.detalhe && <p className="text-xs text-ink-muted whitespace-pre-line">{e.detalhe}</p>}
              </li>
            ))}
          </ol>
        )}
      </Parte>

      {recebendo && (
        <ReceberCompra pedido={pedido} aberto onFechar={() => setRecebendo(false)} onFeito={() => { setRecebendo(false); void recarregar(); }} />
      )}

      <Modal aberto={cancelando} onFechar={() => setCancelando(false)} titulo={`Cancelar o pedido ${pedido.numero}`} tamanho="sm">
        <form onSubmit={cancelar} className="p-5 space-y-3" noValidate data-form-cancelar-pedido>
          <p className="text-sm text-ink-muted">O pedido fica no histórico como cancelado e sem edição nem envio. Reabrir desfaz.</p>
          <Input value={motivoCancelar} onChange={(e) => { setMotivoCancelar(e.target.value); setErroCancelar(""); }} placeholder="Motivo"
            maxLength={500} aria-label="Motivo" error={!!erroCancelar} data-motivo-cancelar-pedido />
          {erroCancelar && <p role="alert" className="text-sm text-atrasado">{erroCancelar}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCancelando(false)}>Voltar</Button>
            <Button type="submit" variant="danger" loading={ocupado === "CANCELAR"} data-confirmar-cancelar-pedido>Cancelar pedido</Button>
          </div>
        </form>
      </Modal>

      <Modal aberto={concluindo} onFechar={fecharConcluir} titulo={`Concluir ${pedido.numero} sem NF`} tamanho="sm">
        <div className="p-5 space-y-4" data-modal-concluir-sem-nf>
          <p className="text-sm text-ink-muted">
            Para compra de balcão ou NF que não vai chegar. O motivo e quem concluiu ficam no histórico.
          </p>
          <FormField label="Motivo" required hint={`De ${MOTIVO_SEM_NF_MIN} a ${MOTIVO_SEM_NF_MAX} caracteres.`}>
            <Textarea value={motivoSemNf} onChange={(e) => setMotivoSemNf(e.target.value)} rows={3} maxLength={MOTIVO_SEM_NF_MAX}
              placeholder="Ex.: compra no balcão, paga no cartão" data-motivo-sem-nf />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={fecharConcluir}>Voltar</Button>
            <Button type="button" onClick={concluirSemNf} loading={ocupado === "CONCLUIR_SEM_NF"}
              disabled={!motivoSemNfValido(motivoSemNf) || !!ocupado} data-confirmar-concluir-sem-nf>
              Concluir sem NF
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

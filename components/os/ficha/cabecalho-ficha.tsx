"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { Archive, Ban, ChevronDown, ChevronLeft, ExternalLink, FileBarChart, FileDown, FileText, Lock, MoreHorizontal, Copy, PenLine, Pencil, Printer, Receipt, RotateCcw, Send, Share2, SlidersHorizontal, UserRound, X, ShoppingCart, UserX } from "lucide-react";
import { cn, formatarDataHora, LABELS_STATUS_OS } from "@/lib/utils";
import { faturadaPorInteiro } from "@/lib/os/painel-conferir";
import { ROTULO_ESTAGIO } from "@/lib/os/status";
import type { CentralOs } from "@/lib/os/central";
import { estadoDoAceite } from "@/lib/os/aceite";
import { prazoEfetivo } from "@/lib/os/prazo-execucao";
import { motivoDaTrava, situacaoDaOs } from "@/lib/edicao-contexto";
import { entradaDaSituacao, fraseDaSituacao, type TomSituacao } from "@/lib/os/ficha/situacao";
import { comQuemEsta, passosDaTrilha, ROTULO_ETAPA_TRILHA, type SituacaoConferir } from "@/lib/os/conferencia";
import { tudoFaturado } from "@/lib/faturamento/fatura";
import { proximaAcao, type DestinoAcao, type ProximaAcao } from "@/lib/os/ficha/proxima-acao";
import { destinoDaPendencia } from "@/lib/os/abas";
import { useAgoraNoNavegador } from "@/lib/ui/use-agora";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";
import { Button } from "@/components/ui/button";
import { MenuAcoes, SeparadorMenu } from "@/components/ui/menu-acoes";
import { EditarOs } from "@/components/os/central/editar-os";
import { OsInativarBotao } from "@/components/os/os-inativar";
import { BotaoFaturar } from "@/components/faturamento/botao-faturar";
import { textoDoUltimoPedido, type ControleAceite } from "@/components/os/os-aceite";
import { AvisoStatusManual, PainelAjusteStatus } from "@/components/os/ficha/status-manual";
import { usePainelOs } from "@/components/os/ficha/painel-os";
import { ReabrirOs } from "@/components/os/reabrir-os";
import { CompartilharOs } from "@/components/os/ficha/compartilhar-os";
import { ArquivarAtividades } from "@/components/os/ficha/arquivar-atividades";
import { MarcaRegistroDepois } from "@/components/os/ficha/dados-ficha";
import { LinhaGarantiaOs, SeloGarantiaOs } from "@/components/os/ficha/garantia-os";

/**
 * O TOPO DA OS na ficha do atendimento (docs/os-redesenho, parte 1): responde em 3 segundos em que pé está a OS
 * (uma frase), e o que fazer agora (um botão, o de quem está olhando). O resto fica no menu "Mais" e em
 * "Também falta". Saíram daqui: os 4 cartões de número, a barra de etapas com texto, a linha "Status automático…
 * ajustar à mão" (foi para o "Mais") e a faixa de cancelada (a frase diz). O inventário de cada botão está em
 * docs/os-redesenho/diagnostico.md.
 *
 * OS bem igual ao Field (docs/os-field/igual-ao-field.md, parte 1): uma linha só, como no Field. O lápis num círculo
 * (edita a OS; saiu do Mais), "OS" e o número e o "Atualizado em"; à direita, Compartilhar, Exportar em PDF, Mais
 * opções e o X do painel. Embaixo, as abas (quem monta a tela passa). A prioridade, o cliente e o local saíram do topo
 * (estão em Dados do cliente e em Mais informações, na Geral). A frase da situação, a trilha, a próxima ação e o
 * "Também falta" (do Frivo) viraram a faixa da Geral (FaixaSituacao, abaixo).
 * O botão "Conversa e histórico" saiu: a conversa e o histórico são as abas Comentários e Histórico. Pedir a
 * confirmação do cliente, copiar o link e colher a assinatura foram do Mais para o Compartilhar, junto com os
 * relatórios. No celular, os três botões ficam só com o ícone.
 */

/** A cor do ponto da frase */
const PONTO: Record<TomSituacao, string> = {
  previsto: "bg-previsto", acento: "bg-acento", vivo: "bg-ok", atencao: "bg-atencao", ok: "bg-ok", atrasado: "bg-atrasado",
};

/** O que o topo e a faixa da Geral calculam juntos: a frase da situação, a trilha e a próxima ação */
function useSituacaoDaOs(os: any, central: CentralOs) {
  const { pode } = usePermissoes();
  const modulos = useModulos();
  const relogio = useAgoraNoNavegador();
  const temFinanceiro = modulos.tem("financeiro");
  const podeEditar = pode("ordens", "editar");

  const { status, prazoOs } = central;
  const cancelada = status.exibido === "CANCELADA";
  const fechada = motivoDaTrava(situacaoDaOs({ aceite: os.aceite, faturada: !!os.fatura, notaEmitida: !!os.notaEmitida }));
  const aceite = estadoDoAceite(os.status, os.aceite);

  // A frase da situação (lib/os/ficha/situacao): o "há quanto tempo" só no navegador
  const situacao = fraseDaSituacao(entradaDaSituacao(os, {
    estagio: status.exibido, manual: status.manual, rotuloManual: LABELS_STATUS_OS[os.status] ?? ROTULO_ESTAGIO[status.exibido],
    prazo: prazoOs, diaPrazo: prazoEfetivo(os) ?? null, aceite, pagamento: central.pagamento,
    verFinanceiro: pode("financeiro", "visualizar"), temFinanceiro, atividades: central.atividades,
  }), relogio === null ? null : new Date(relogio));
  // A trilha (parte 5a): com a etapa "A conferir" ligada, o passo Conferida entre Concluída e Faturada
  const conferencia: { ligada: boolean; espera: boolean; situacao: SituacaoConferir; conferentes: string[] } | null = os.conferencia ?? null;
  const trilha = passosDaTrilha(status.exibido, !!conferencia?.ligada, conferencia?.situacao ?? "NAO_SE_APLICA");
  const passoAtual = trilha ? Math.max(0, trilha.findIndex((x) => x.estado === "atual")) : 0;
  const etapaAtual = trilha ? (status.exibido === "FATURADA" ? "FATURADA" : trilha[passoAtual]?.etapa ?? status.exibido) : null;
  const tituloTrilha = trilha ? trilha.map((x) => ROTULO_ETAPA_TRILHA[x.etapa]).join(" › ") : "";

  // A próxima ação (lib/os/ficha/proxima-acao): o momento E o que quem olha pode fazer
  const { acao, tambem, aguardando } = proximaAcao({
    estagio: status.exibido, falta: central.falta, contrato: !!os.contrato, nadaACobrar: !!os.nadaACobrar, jaFaturada: tudoFaturado(os.faturamento) || faturadaPorInteiro(os),
    adicionaisAAvaliar: (os.servicosAdicionais ?? []).filter((s: any) => s.statusCobranca === "A_AVALIAR").length,
  }, {
    editar: podeEditar, concluir: pode("ordens", "concluir"),
    faturar: temFinanceiro && pode("financeiro", "medicoes"), cobrar: temFinanceiro && pode("financeiro", "contasReceber"),
    conferir: pode("ordens", "conferirMateriais"),
  });
  const comQuem = aguardando === "conferir" ? comQuemEsta(conferencia?.conferentes ?? [], "conferir") : null;

  return { pode, temFinanceiro, podeEditar, status, prazoOs, cancelada, fechada, situacao, conferencia, trilha, passoAtual, etapaAtual, tituloTrilha, acao, tambem, aguardando, comQuem };
}

export function CabecalhoFicha({ os, central, onIr, abas, onAtualizado, gerarMedicao, nfse, pedidoAceite, solicitarCompra, pedidoDeEdicao = 0 }: {
  os: any;
  /** Pedir material para a OS (a aba Movimentações, com o pedido aberto); null = sem permissão */
  solicitarCompra?: (() => void) | null;
  central: CentralOs;
  /** Levar ao painel, a uma aba ou a um bloco da tela */
  onIr: (destino: DestinoAcao) => void;
  /** A barra de abas da OS, embaixo do topo (presa com ele ao rolar) */
  abas?: ReactNode;
  onAtualizado: (os: any) => void;
  /** OS de contrato concluída: gerar a medição (a página faz a chamada) */
  gerarMedicao: { pode: boolean; carregando: boolean; executar: () => void };
  /** Emitir a NFS-e (abre na aba Financeiro) */
  nfse: { pode: boolean; abrir: () => void };
  /** O aceite do cliente (components/os/os-aceite): enviar, copiar o link e colher a assinatura ficam no botão ou no Compartilhar */
  pedidoAceite?: ControleAceite;
  /** Cada vez que sobe, abre "Editar a OS" (o lápis do local vazio, na Geral) */
  pedidoDeEdicao?: number;
}) {
  const { pode, temFinanceiro, podeEditar, status, cancelada, fechada, acao } = useSituacaoDaOs(os, central);
  const [editando, setEditando] = useState(false);
  useEffect(() => { if (pedidoDeEdicao > 0) setEditando(true); }, [pedidoDeEdicao]);
  const [ajustando, setAjustando] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [compartilhando, setCompartilhando] = useState(false);
  const [arquivando, setArquivando] = useState(false);
  const [reabrindo, setReabrindo] = useState(false);

  // O "Mais opções", na ordem do Field (parte 6): Imprimir, Faturar, Arquivar atividades e Abrir relatório; depois de
  // uma linha, o que é do Frivo: Gerar medição, Emitir NFS-e, Ajustar a situação à mão e Cancelar a OS
  const podeVerFatura = pode("financeiro", "visualizar") && temFinanceiro;
  const ultimaFatura = os.faturamento?.faturas?.length ? os.faturamento.faturas[os.faturamento.faturas.length - 1] : os.fatura ?? null;
  const saldoAFaturar = !os.contrato && os.faturamento && os.faturamento.saldo > 0 && os.faturamento.faturas.length > 0 && temFinanceiro && pode("financeiro", "medicoes") && os.status === "CONCLUIDA";
  // Faturar (o "Exportar para o sistema financeiro" do Field): a OS avulsa concluída, sem fatura ainda, leva à Cobrança
  const podeFaturar = !os.contrato && !os.nadaACobrar && temFinanceiro && pode("financeiro", "medicoes") && os.status === "CONCLUIDA"
    && !os.fatura && !(os.faturamento?.faturas?.length);
  const atividadesDaOs: { id: string; titulo: string; status: string; arquivadaEm?: string | null }[] = os.atividades ?? [];
  const concluidaTravada = os.status === "CONCLUIDA" && !pode("ordens", "reabrir");
  const itensMais = {
    faturar: podeFaturar,
    arquivar: podeEditar && !cancelada && atividadesDaOs.length > 0,
    // Decisão de 22/12: a situação da OS concluída só muda com "Reabrir OS" (o servidor confere)
    ajustar: podeEditar && !cancelada && !concluidaTravada,
    // REABRIR OS (19/12): a OS concluída volta, com motivo (lib/os/reabrir.ts); só quem tem "Reabrir OS"
    reabrir: os.status === "CONCLUIDA" && pode("ordens", "reabrir"),
    gerarMedicao: gerarMedicao.pode && acao?.tipo !== "gerar-medicao",
    nfse: nfse.pode,
    saldo: !!saldoAFaturar,
    fatura: !!(ultimaFatura && podeVerFatura),
    cancelar: !cancelada && !concluidaTravada && pode("ordens", "excluir"),
  };
  // CE-18: Duplicar abre a OS nova com cliente, local, tipo, serviço, prioridade e equipamentos; data e técnico não vêm
  const primeira = (os.atividades ?? []).find((a: any) => !a.arquivadaEm);
  const equipamentosDaOs = [...new Set((os.atividades ?? []).flatMap((a: any) => (a.equipamentos ?? []).map((e: any) => e.equipamentoId)))].slice(0, 60) as string[];
  const hrefDuplicar = `/ordens/nova?${new URLSearchParams({
    clienteId: os.clienteId, ...(os.unidadeId && { unidadeId: os.unidadeId }), ...(os.descricao && { descricao: String(os.descricao).slice(0, 1500) }), prioridade: os.prioridade,
    ...((primeira?.tipoOs?.id ?? os.tipoOsId) && { tipoOsId: primeira?.tipoOs?.id ?? os.tipoOsId }), ...(equipamentosDaOs.length && { equipamentoIds: equipamentosDaOs.join(",") }),
  })}`;
  const atualizadoEm = os.atualizadoEm ? formatarDataHora(os.atualizadoEm) : null;
  // No painel por cima da lista (parte 1b), o X fecha: no celular no lugar da seta de voltar, no computador no canto
  const painel = usePainelOs();

  return (
    <>
      <header data-cabecalho-os className="md:sticky md:-top-6 z-20 -mx-4 sm:-mx-6 -mt-4 sm:-mt-6 px-4 sm:px-6 pt-5 pb-4 bg-surface-page border-b border-surface-border">
        {/* Linha 1: número, prioridade e "Atualizado em"; à direita, Compartilhar, Exportar em PDF e Mais opções.
            Linha 2: cliente e local */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2 min-w-0">
            {painel ? (
              <button type="button" onClick={painel.fechar} aria-label="Fechar a OS" title="Fechar" data-fechar-painel-os="celular"
                className="md:hidden mt-0.5 p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-white">
                <X className="w-5 h-5" aria-hidden />
              </button>
            ) : (
              <Link href="/ordens" aria-label="Voltar para a lista de OS" className="mt-0.5 p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-white">
                <ChevronLeft className="w-5 h-5" />
              </Link>
            )}
            {/* Como no Field: o lápis num círculo edita a OS; ao lado, "OS" e o número e o "Atualizado em" */}
            {podeEditar && !cancelada && (
              <button type="button" onClick={() => { if (!fechada) setEditando(true); }} disabled={!!fechada} title={fechada || "Editar a OS"}
                aria-label="Editar a OS" data-editar-os-abrir={fechada ? undefined : ""} data-editar-os-travado={fechada ? "" : undefined}
                className="shrink-0 w-9 h-9 rounded-full bg-acento-claro text-acento inline-flex items-center justify-center hover:bg-frivo-100 disabled:opacity-60 disabled:cursor-not-allowed">
                {fechada ? <Lock className="w-4 h-4" aria-hidden /> : <Pencil className="w-4 h-4" aria-hidden />}
              </button>
            )}
            <div className="min-w-0 flex items-center gap-x-2.5 gap-y-0.5 flex-wrap self-center">
              {/* "OS-1910" cabe numa linha em 360; só o número comprido do chamado quebra */}
              <h1 className={cn("font-display text-xl max-[380px]:text-lg sm:text-[22px] font-bold text-ink tracking-tight tabular-nums", tituloDaOs(os.chamadoNumero ?? os.numero).length <= 8 && "whitespace-nowrap")}>{tituloDaOs(os.chamadoNumero ?? os.numero)}</h1>
              {/* Lote 8: "Em garantia" de cara, ao lado do número */}
              <span className="hidden sm:inline-flex empty:hidden"><SeloGarantiaOs garantia={os.garantia} /></span>
              {atualizadoEm && <span className="hidden sm:inline text-xs text-ink-muted" data-atualizado-em>Atualizado em {atualizadoEm}</span>}
            </div>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0" data-acoes-topo>
            {/* Como no Field: a janela "Compartilhar OS" (Link da OS e Link de Assinatura) */}
            <button type="button" onClick={() => setCompartilhando(true)} className="btn-secondary inline-flex items-center gap-1.5 px-2.5 sm:px-4" data-compartilhar-os aria-label="Compartilhar">
              <Share2 className="w-4 h-4" aria-hidden /> <span className="hidden sm:inline">Compartilhar</span>
            </button>
            {/* OP M3 (18/12, Edione): um botão só para PDF e impressão; o relatório tem "Imprimir / PDF" na barra */}
            <a href={`/ordens/${os.id}/relatorio`} target="_blank" rel="noopener" className="btn-secondary inline-flex items-center gap-1.5 px-2.5 sm:px-4"
              data-exportar-pdf aria-label="Exportar em PDF ou imprimir" title="Abre o relatório da OS para salvar em PDF ou imprimir">
              <FileDown className="w-4 h-4" aria-hidden /> <span className="hidden sm:inline">Exportar em PDF</span>
            </a>
            <MenuAcoes rotulo="Mais opções" largura="w-64" classeGatilho="btn-secondary inline-flex items-center gap-1.5 px-2.5 sm:px-4" dadosGatilho={{ "data-mais-acoes": "" }}
              gatilho={<><MoreHorizontal className="w-4 h-4" aria-hidden /> <span className="hidden sm:inline">Mais opções</span></>}>
              {(fechar) => {
                const frivo = itensMais.gerarMedicao || itensMais.nfse || itensMais.reabrir || itensMais.ajustar || itensMais.cancelar;
                return (
                  <>
                    {itensMais.faturar && <ItemMenu icone={Receipt} onClick={() => { fechar(); onIr({ tipo: "aba", aba: "financeiro" }); }} dados={{ "data-mais-faturar": "" }} dica="na aba Cobrança">Faturar</ItemMenu>}
                    {itensMais.saldo && <ItemMenu icone={Receipt} onClick={() => { fechar(); onIr({ tipo: "aba", aba: "financeiro" }); }} dados={{ "data-mais-faturar-saldo": "" }}>Faturar o saldo</ItemMenu>}
                    {itensMais.fatura && <LinkMenu href={`/financeiro/faturas/${ultimaFatura.id}`} icone={Receipt} mesmaAba dados={{ "data-abrir-fatura": ultimaFatura.id }}>Ver a fatura</LinkMenu>}
                    {/* A ordem do Field: Imprimir, Arquivar atividades e Abrir relatório */}
                    <LinkMenu href={`/ordens/${os.id}/relatorio?imprimir=1`} icone={Printer} dados={{ "data-mais-imprimir": "" }}>Imprimir</LinkMenu>
                    {itensMais.arquivar && <ItemMenu icone={Archive} onClick={() => { fechar(); setArquivando(true); }} dados={{ "data-mais-arquivar-atividades": "" }}>Arquivar atividades</ItemMenu>}
                    <LinkMenu href={`/ordens/${os.id}/relatorio`} icone={ExternalLink} dados={{ "data-mais-abrir-relatorio": "" }}>Abrir relatório</LinkMenu>
                    {pode("ordens", "criar") && <LinkMenu href={hrefDuplicar} icone={Copy} mesmaAba dados={{ "data-mais-duplicar": "" }}>Clonar OS</LinkMenu>}
                    {/* 24/12: no celular, "Movimentações" fica no fim da faixa de abas */}
                    {solicitarCompra && !cancelada && <ItemMenu soCelular icone={ShoppingCart} onClick={() => { fechar(); solicitarCompra(); }} dados={{ "data-mais-solicitar-compra": "" }}>Solicitar compra</ItemMenu>}
                    {frivo && <SeparadorMenu />}
                    {itensMais.gerarMedicao && <ItemMenu icone={FileBarChart} onClick={() => { fechar(); gerarMedicao.executar(); }} dados={{ "data-mais-gerar-medicao": "" }}>Faturar</ItemMenu>}
                    {itensMais.nfse && <ItemMenu icone={Send} onClick={() => { fechar(); nfse.abrir(); }} dados={{ "data-acao": "emitir-nfse-os" }}>Emitir NFS-e</ItemMenu>}
                    {itensMais.reabrir && (
                      <ItemMenu icone={RotateCcw} onClick={() => { fechar(); setReabrindo(true); }} dados={{ "data-mais-reabrir": "" }} dica="pede o motivo">Reabrir</ItemMenu>
                    )}
                    {itensMais.ajustar && (
                      <ItemMenu icone={SlidersHorizontal} onClick={() => { fechar(); setAjustando(true); }} dados={{ "data-ajustar-status": "" }}
                        dica={status.manual ? "em ajuste manual" : `automático: ${ROTULO_ESTAGIO[status.automatico]}`}>
                        Ajustar a situação à mão
                      </ItemMenu>
                    )}
                    {itensMais.cancelar && <ItemMenu icone={Ban} perigo onClick={() => { fechar(); setCancelando(true); }} dados={{ "data-mais-cancelar": "" }}>Cancelar a OS</ItemMenu>}
                  </>
                );
              }}
            </MenuAcoes>
            {painel && (
              <button type="button" onClick={painel.fechar} aria-label="Fechar a OS" title="Fechar" data-fechar-painel-os="tela"
                className="hidden md:inline-flex ml-1 p-2 rounded-lg text-ink-muted hover:text-ink hover:bg-white">
                <X className="w-5 h-5" aria-hidden />
              </button>
            )}
          </div>
        </div>
        {/* No celular, o selo tem a linha dele: ao lado do número passaria por baixo dos botões */}
        <div className="sm:hidden mt-2 empty:hidden" data-selo-garantia-celular><SeloGarantiaOs garantia={os.garantia} /></div>
        <MarcaRegistroDepois marca={os.registroDepois} />
        {abas && <div className="mt-3 -mb-4">{abas}</div>}
      </header>

      <div data-cabecalho-os-andamento className="space-y-3 empty:hidden">
        <LinhaGarantiaOs osId={os.id} garantia={os.garantia} abertaEm={os.criadoEm} podeEditar={podeEditar && !cancelada} />
        {status.divergente && <AvisoStatusManual os={os} automatico={status.automatico} onAtualizado={onAtualizado} podeEditar={podeEditar && !concluidaTravada} />}
        {ajustando && <PainelAjusteStatus os={os} manual={status.manual} onAtualizado={onAtualizado} onFechar={() => setAjustando(false)} />}
      </div>
      <EditarOs trocaCliente os={os} aberto={editando} onFechar={() => setEditando(false)} onAtualizado={onAtualizado} />
      <CompartilharOs osId={os.id} aberto={compartilhando} onFechar={() => setCompartilhando(false)} podeEnviar={podeEditar}
        pedidoAceite={pedidoAceite} onRelatorios={() => onIr({ tipo: "aba", aba: "relatorios" })} />
      <ReabrirOs osId={os.id} aberto={reabrindo} onFechar={() => setReabrindo(false)}
        onReaberto={(r) => onAtualizado({ ...(r.status && { status: r.status }), statusManual: false })} />
      {arquivando && <ArquivarAtividades osId={os.id} atividades={atividadesDaOs} onFechar={() => setArquivando(false)} />}
      {cancelando && (
        <OsInativarBotao osId={os.id} numero={os.chamadoNumero ?? os.numero} status={os.status} variante="oculto" abrirAoMontar
          onFechar={() => setCancelando(false)}
          onAlterado={(novo) => { setCancelando(false); onAtualizado({ status: novo, statusManual: false }); }} />
      )}
    </>
  );
}

/**
 * A FAIXA DA SITUAÇÃO (do Frivo): a frase da situação, a trilha, a próxima ação e o "Também falta". O Field não tem;
 * fica no alto da Geral, à esquerda, no espaço que o Field deixa livre acima do Resumo da OS
 * (docs/os-field/igual-ao-field.md). Só na Geral.
 */
export function FaixaSituacao({ os, central, onIr, gerarMedicao, pedidoAceite }: {
  os: any; central: CentralOs; onIr: (destino: DestinoAcao) => void;
  gerarMedicao: { pode: boolean; carregando: boolean; executar: () => void };
  pedidoAceite?: ControleAceite;
}) {
  const { status, situacao, conferencia, trilha, passoAtual, etapaAtual, tituloTrilha, acao, tambem, aguardando, comQuem } = useSituacaoDaOs(os, central);
  const vivo = situacao.tom === "vivo";
  // O nome da etapa só quando a frase ao lado ainda não disse ("Concluída · … 4 de 6", e não "Concluída" duas vezes)
  const rotuloEtapa = etapaAtual ? ROTULO_ETAPA_TRILHA[etapaAtual] : ROTULO_ESTAGIO[status.exibido];
  const etapaNaFrase = [situacao.principal, ...situacao.detalhes].join(" ").toLowerCase().includes(rotuloEtapa.toLowerCase());
  return (
    <section data-faixa-situacao aria-label="Situação da OS"
      className="bg-white rounded-card border border-surface-border shadow-card px-4 py-3">
      <div className="flex items-center justify-between gap-x-4 gap-y-3 flex-wrap">
        <div className="flex items-center gap-x-3 gap-y-1.5 flex-wrap min-w-0">
          <p className="flex items-center gap-2 flex-wrap text-sm text-ink" data-frase-situacao data-status-os={status.exibido} data-tom={situacao.tom}
            {...(vivo ? { "data-andamento-ao-vivo": "" } : {})}>
            <span className={cn("w-2 h-2 shrink-0 rounded-full", PONTO[situacao.tom], vivo && "ponto-pulsando")} aria-hidden data-ponto-estado data-pulsa={vivo || undefined} />
            {/* O "·" fica no fim de cada parte: no celular, a frase que quebra não começa a linha com ele */}
            <span><strong className="font-semibold" data-frase-principal>{situacao.principal}</strong>{(situacao.detalhes.length > 0 || situacao.atraso) && " · "}</span>
            {situacao.detalhes.map((d, i) => (
              <span key={i} className="text-ink-muted" {...(status.manual && i === situacao.detalhes.length - 1 ? { "data-status-manual": "" } : {})}>{d}{(i < situacao.detalhes.length - 1 || situacao.atraso) && " · "}</span>
            ))}
            {situacao.atraso && <span className="font-semibold text-atrasado-texto" data-atraso-os>{situacao.atraso}</span>}
          </p>
          {trilha && (
            <span className="inline-flex items-center gap-2" data-trilha-os title={tituloTrilha}>
              <span className="flex items-center gap-[3px]" aria-hidden>
                {trilha.map((x) => (
                  <i key={x.etapa} data-etapa={x.etapa} data-estado={x.estado}
                    className={cn("block w-4 h-1 rounded-full", x.estado === "futuro" ? "bg-surface-border" : "bg-acento", x.estado === "atual" && "ring-2 ring-acento-claro")} />
                ))}
              </span>
              <span className="text-xs text-ink-muted hidden sm:inline">{status.exibido === "FATURADA" ? `${trilha.length} de ${trilha.length}` : `${passoAtual + 1} de ${trilha.length}`}{!etapaNaFrase && ` · ${rotuloEtapa}`}</span>
            </span>
          )}
        </div>
        {(acao || comQuem || tambem.length > 0) && (
          <div className="flex flex-col items-stretch sm:items-end gap-1 w-full sm:w-auto" data-proxima-acao={acao?.tipo ?? ""}>
            {acao && <BotaoDaAcao acao={acao} os={os} onIr={onIr} gerarMedicao={gerarMedicao} pedidoAceite={pedidoAceite} />}
            {comQuem && (
              <span className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-lg border border-surface-border bg-white px-3 py-1.5 text-sm text-ink-muted"
                data-com-quem-esta={aguardando ?? ""} title={conferencia?.espera ? "Faturar vem depois da conferência" : undefined}>
                <UserRound className="w-4 h-4 shrink-0" aria-hidden /> {comQuem}
              </span>
            )}
            {tambem.length > 0 && <TambemFalta itens={tambem} pedidoAceite={pedidoAceite} onIr={(p) => onIr(destinoDoTambemFalta(p))} />}
          </div>
        )}
      </div>
      {/* Um envio da confirmação do cliente que falhou: o motivo fica perto do botão */}
      {pedidoAceite?.erro && <p role="alert" className="mt-2 text-sm text-atrasado-texto break-all" data-erro-aceite-os>{pedidoAceite.erro}</p>}
    </section>
  );
}

/** Um item do menu que abre uma página (o relatório numa aba nova, como no Field; a fatura na mesma) */
function LinkMenu({ href, icone: Icone, children, dados, mesmaAba }: { href: string; icone: typeof Pencil; children: ReactNode; dados?: Record<`data-${string}`, string>; mesmaAba?: boolean }) {
  const alvo = mesmaAba ? {} : { target: "_blank", rel: "noopener" };
  return (
    <Link href={href} role="menuitem" {...alvo} {...dados} className="flex items-center gap-2 px-3 py-2 max-lg:min-h-11 text-sm text-ink hover:bg-surface-page">
      <Icone className="w-4 h-4 text-ink-muted" aria-hidden /> {children}
    </Link>
  );
}

function ItemMenu({ children, icone: Icone, onClick, desabilitado, titulo, perigo, dica, dados, soCelular }: {
  /** Atalho que no computador já está à vista em outro lugar */
  soCelular?: boolean;
  children: React.ReactNode; icone: typeof Pencil; onClick?: () => void; desabilitado?: boolean; titulo?: string; perigo?: boolean; dica?: string;
  dados?: Record<`data-${string}`, string>;
}) {
  return (
    <button type="button" role="menuitem" onClick={onClick} disabled={desabilitado} title={titulo} {...dados}
      className={cn(soCelular && "lg:hidden", "w-full flex items-start gap-2 px-3 py-2 max-lg:min-h-11 max-lg:items-center text-sm text-left hover:bg-surface-page disabled:opacity-60 disabled:cursor-not-allowed", perigo ? "text-atrasado-texto" : "text-ink")}>
      <Icone className={cn("w-4 h-4 mt-0.5 shrink-0", perigo ? "text-atrasado-texto" : "text-ink-muted")} aria-hidden />
      <span className="min-w-0">{children}{dica && <span className="block text-xs text-ink-muted">{dica}</span>}</span>
    </button>
  );
}

/** O botão da próxima ação: faturar e reabrir usam os botões de sempre (com a confirmação deles); o resto leva ao lugar */
function BotaoDaAcao({ acao, os, onIr, gerarMedicao, pedidoAceite }: {
  acao: ProximaAcao; os: any; onIr: (d: DestinoAcao) => void; gerarMedicao: { carregando: boolean; executar: () => void };
  pedidoAceite?: ControleAceite;
}) {
  const { pode } = usePermissoes();
  // Pedir a confirmação: o clique envia ao cliente (e-mail e WhatsApp); a seta tem copiar o link e colher a assinatura
  if (acao.tipo === "pedir-aceite" && pedidoAceite?.pedir) {
    return (
      <div className="inline-flex items-stretch self-stretch sm:self-auto" data-acao-principal="pedir-aceite">
        <Button type="button" onClick={() => void pedidoAceite.enviar()} loading={pedidoAceite.enviando} className="rounded-r-none flex-1" data-enviar-aceite>
          <Send className="w-4 h-4" aria-hidden /> {acao.rotulo}
        </Button>
        <MenuAcoes rotulo="Outras formas de pedir a confirmação" largura="w-72" dadosGatilho={{ "data-mais-aceite": "" }}
          classeGatilho="inline-flex items-center px-2.5 rounded-r-lg rounded-l-none bg-acento text-white hover:bg-acento-hover border-l border-white/30"
          gatilho={<ChevronDown className="w-4 h-4" aria-hidden />}>
          {(fechar) => <AcoesDoAceite controle={pedidoAceite} fechar={fechar} />}
        </MenuAcoes>
      </div>
    );
  }
  if (acao.tipo === "faturar") {
    return (
      <div className="max-sm:[&>button]:w-full" data-acao-principal="faturar">
        <BotaoFaturar url={`/api/ordens/${os.id}/faturar`} origem="OS" fatura={os.fatura ?? null} faturamento={os.faturamento ?? null} compacto
          podeFaturar={os.status === "CONCLUIDA" && pode("financeiro", "medicoes")} podeVer={pode("financeiro", "visualizar")} />
      </div>
    );
  }
  if (acao.tipo === "reabrir") {
    return <div data-acao-principal="reabrir"><OsInativarBotao osId={os.id} numero={os.chamadoNumero ?? os.numero} status={os.status} /></div>;
  }
  if (acao.tipo === "gerar-medicao") {
    return (
      <Button type="button" onClick={gerarMedicao.executar} loading={gerarMedicao.carregando} data-acao-principal="gerar-medicao">
        <FileBarChart className="w-4 h-4" aria-hidden /> Faturar
      </Button>
    );
  }
  return (
    <Button type="button" onClick={() => onIr(acao.destino)} data-acao-principal={acao.tipo}>{acao.rotulo}</Button>
  );
}

/** As três formas de pedir a confirmação do cliente (na seta do botão ou no Mais) e quando foi o último pedido */
function AcoesDoAceite({ controle, fechar }: { controle: ControleAceite; fechar: () => void }) {
  const ultimo = textoDoUltimoPedido(controle.aceite);
  return (
    <>
      <ItemMenu icone={Send} onClick={() => { fechar(); void controle.enviar(); }} dados={{ "data-mais-enviar-aceite": "" }}
        dica={ultimo ?? "por e-mail e WhatsApp, com o link"}>
        {controle.semRegistro ? "Pedir a confirmação do cliente" : "Enviar ao cliente para confirmar"}
      </ItemMenu>
      {!controle.semRegistro && (
        <>
          <ItemMenu icone={Copy} onClick={() => { fechar(); void controle.copiar(); }} dados={{ "data-mais-copiar-aceite": "" }}>Copiar o link da confirmação</ItemMenu>
          <ItemMenu icone={PenLine} onClick={() => { fechar(); controle.colher(); }} dados={{ "data-mais-colher-aceite": "" }}>Colher a assinatura na hora</ItemMenu>
          {/* 24/12: não havia ninguém do cliente para assinar (o encarregado, no celular) */}
          <ItemMenu soCelular icone={UserX} onClick={() => { fechar(); controle.abrirAusente(); }} dados={{ "data-mais-cliente-ausente": "" }} dica="registra sem assinatura">Cliente ausente</ItemMenu>
        </>
      )}
    </>
  );
}

/** "Também falta (n)": as outras pendências, um clique de distância. Cada uma leva ao seu lugar (lib/os/abas): uma aba,
 *  o atendimento, "Prazos e etapas" ou um bloco do atendimento */
const destinoDoTambemFalta = (p: { chave: string; aba: string }): DestinoAcao => destinoDaPendencia(p);

function TambemFalta({ itens, onIr, pedidoAceite }: { itens: { chave: string; texto: string; aba: string; nivel: string }[]; onIr: (p: { chave: string; aba: string }) => void; pedidoAceite?: ControleAceite }) {
  const [aberto, setAberto] = useState(false);
  return (
    <div className="relative text-right" data-tambem-falta={itens.length}>
      <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} data-abrir-tambem-falta
        className="inline-flex items-center gap-1 max-lg:min-h-11 text-xs font-semibold text-ink-muted hover:text-ink">
        Também falta ({itens.length}) <ChevronDown className={cn("w-3.5 h-3.5 transition-transform", aberto && "rotate-180")} aria-hidden />
      </button>
      {aberto && (
        <ul className="absolute right-0 top-full mt-1 z-30 w-72 bg-white border border-surface-border rounded-lg shadow-card-hover py-1 text-left">
          {itens.map((p) => p.chave === "aceite" && pedidoAceite?.pedir ? (
            // a confirmação do cliente não tem mais faixa na tela: as ações vêm aqui mesmo
            <li key={p.chave} className="px-3 py-2" data-tambem-falta-item={p.chave}>
              <p className="text-sm text-ink">{p.texto}</p>
              <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs font-semibold">
                <button type="button" className="text-acento hover:underline" onClick={() => { setAberto(false); void pedidoAceite.enviar(); }} data-tambem-enviar-aceite>Enviar ao cliente</button>
                {!pedidoAceite.semRegistro && <button type="button" className="text-acento hover:underline" onClick={() => { setAberto(false); void pedidoAceite.copiar(); }} data-tambem-copiar-aceite>Copiar link</button>}
                {!pedidoAceite.semRegistro && <button type="button" className="text-acento hover:underline" onClick={() => { setAberto(false); pedidoAceite.colher(); }} data-tambem-colher-aceite>Colher assinatura</button>}
              </span>
            </li>
          ) : (
            <li key={p.chave}>
              <button type="button" onClick={() => { setAberto(false); onIr(p); }} data-tambem-falta-item={p.chave}
                className={cn("w-full px-3 py-2 text-sm text-left hover:bg-surface-page", p.nivel === "alerta" ? "text-atrasado-texto" : "text-ink")}>
                {p.texto}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** "OS 1220", como no Field; o número que já vem com "OS-" fica como está */
export function tituloDaOs(numero: string): string {
  return /^os\b/i.test(numero) ? numero : `OS ${numero}`;
}

"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { LinkSePode } from "@/components/ui/link-se-pode";
import { useRouter } from "next/navigation";
import { Ban, Download, ExternalLink, MoreHorizontal, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import { MotivoFalha } from "@/components/fiscal/motivo-falha";
import { BlocoNota, CampoNota, OPCOES_PESSOA, OPCOES_RECOLHIMENTO, OpcoesNota, TEXTO_RETENCOES_NA_FATURA, TEXTO_RETIDOS, TEXTO_SEM_RETIDOS, TotaisDaNota } from "@/components/fiscal/nota-layout";
import { StatusPill } from "@/components/ui/status-pill";
import { RodapeTelaCheia, SairDaTela, TelaCheia, useTelaCheia } from "@/components/ui/tela-cheia";
import { confirmar, toast } from "@/components/ui/avisos";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { abreTela } from "@/lib/navegacao/abre-tela";
import { tipoDePessoa, totaisDaNota } from "@/lib/nfse/totais-nota";
import { descricaoLc116 } from "@/lib/nfse/lc116";
import { rotuloLc116 } from "@/lib/nfse/servico";
import { formatarDocumento } from "@/lib/documento";
import { LABEL_AMBIENTE } from "@/lib/nfse/regras";
import { acoesDaNota, acoesDeLeitura, MSG_EXCLUIR_IMPORTADA, MSG_EXCLUIR_NOTA, notaComFalha, ORIGEM_IMPORTADA, TOM_STATUS_NOTA } from "@/lib/nfse/central";
import { abrirCancelamentoNfse, CancelarNfse } from "@/components/fiscal/cancelar-nfse";
import { MSG_CANCELAR, pedidoEmAndamento, rotuloDoPedido } from "@/lib/nfse/cancelamento";
import type { DetalheNota } from "@/lib/nfse/central-server";
import { aguardandoResposta } from "@/lib/nfse/nota";
import { cn, formatarData, formatarDataHora, formatarMoeda } from "@/lib/utils";

/**
 * Reconsultar e excluir uma nota: as mesmas chamadas na lista e na tela da nota. `ocupado` = o id da nota em andamento.
 * `aoExcluir`: o que vem depois de excluir (a lista recarrega; a tela da nota volta para ela).
 */
export function useAcoesNota({ aoExcluir, origemDaNota }: { aoExcluir?: () => void; /** Na tela de uma nota só; na lista, a origem vai em cada clique */ origemDaNota?: string } = {}) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState<string | null>(null);

  const reconsultar = useCallback(async (id: string) => {
    setOcupado(id);
    try {
      const r = await fetch(`/api/fiscal/notas/${id}/consultar`, { method: "POST" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível consultar o PlugNotas. Tente de novo.", "erro"); return; }
      toast(d.status === "CONCLUIDO" ? "Nota emitida." : d.status === "REJEITADO" ? "A prefeitura rejeitou a nota." : "Situação consultada no PlugNotas.", d.status === "REJEITADO" ? "erro" : "sucesso");
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setOcupado(null); }
  }, [router]);

  // "Excluir nota com falha" (lib/nfse/excluir-nota-server): confirma, exclui e recarrega a lista
  const excluir = useCallback(async (id: string, origem = origemDaNota) => {
    const t = origem === ORIGEM_IMPORTADA ? MSG_EXCLUIR_IMPORTADA : MSG_EXCLUIR_NOTA;
    if (!(await confirmar({ titulo: t.titulo, mensagem: t.pergunta, confirmarTexto: MSG_EXCLUIR_NOTA.confirmar, perigo: true }))) return;
    setOcupado(id);
    try {
      const r = await fetch(`/api/fiscal/notas/${id}`, { method: "DELETE" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível excluir a nota. Tente de novo.", "erro"); return; }
      toast(t.feito);
      if (aoExcluir) aoExcluir(); else router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setOcupado(null); }
  }, [router, aoExcluir, origemDaNota]);

  return { reconsultar, excluir, ocupado };
}

export function SeloAmbiente({ a }: { a: string }) {
  if (!a) return <span className="text-ink-subtle">—</span>;
  return <StatusPill tom={a === "PRODUCAO" ? "ok-solido" : "acento"} tamanho="sm" data-ambiente={a}>{a === "PRODUCAO" ? "Produção" : "Homologação"}</StatusPill>;
}

/** A prefeitura fora do ar deixa a nota em transmissão por horas: a tela diz o que esperar (rotina em vercel.json) */
export const TEXTO_SEM_RESPOSTA = "A prefeitura ainda não respondeu. O Frivo consulta todo dia: não emita outra nota no lugar desta.";

/** A nota em tela própria, como no Conta Azul: os blocos, os totais à direita e as ações no rodapé */
export function TelaNota({ nota }: { nota: DetalheNota }) {
  return (
    <TelaCheia titulo={`Nota fiscal de serviço${nota.numero ? ` · NFS-e ${nota.numero}` : ""}`} lista="/financeiro/notas-fiscais">
      <CorpoNota n={nota} />
    </TelaCheia>
  );
}

/** Uma ação do rodapé da nota: botão no computador; no celular, a primeira é botão e as outras ficam em Outras ações */
interface AcaoDoRodape {
  id: string; rotulo: string; icone: typeof Ban;
  href?: string; novaAba?: boolean; onClick?: () => void;
  ocupado?: boolean; gira?: boolean; perigo?: boolean;
}

function BotaoDaNota({ acao: x, soComputador }: { acao: AcaoDoRodape; soComputador: boolean }) {
  const classe = cn(x.perigo ? "btn-danger" : "btn-secondary", "items-center gap-1.5 text-sm whitespace-nowrap", soComputador ? "hidden sm:inline-flex" : "inline-flex");
  const conteudo = <><x.icone className={cn("w-4 h-4", x.gira && "animate-spin")} /> {x.rotulo}</>;
  if (!x.href) return <button type="button" onClick={x.onClick} disabled={x.ocupado} className={classe} data-gaveta={x.id}>{conteudo}</button>;
  // O arquivo da nota vem pela API: link comum (o Link do Next tentaria trocar de tela)
  if (x.href.startsWith("/api/")) return <a href={x.href} target={x.novaAba ? "_blank" : undefined} rel="noreferrer" className={classe} data-gaveta={x.id}>{conteudo}</a>;
  return <Link prefetch={false} href={x.href} className={classe} data-gaveta={x.id}>{conteudo}</Link>;
}

function CorpoNota({ n }: { n: DetalheNota }) {
  const tela = useTelaCheia();
  const router = useRouter();
  const voltar = useCallback(() => (tela ? tela.voltar({ salvo: true }) : router.push("/financeiro/notas-fiscais")), [tela, router]);
  const { reconsultar, excluir, ocupado } = useAcoesNota({ aoExcluir: voltar, origemDaNota: n.origem });
  const { somenteLeitura, pode, permissoes, role } = usePermissoes();
  // Quem não abre a tela de destino não vê o botão (o mesmo cuidado do LinkSePode)
  const abre = (href: string) => !permissoes || abreTela(href, { permissoes, role, somenteLeitura });
  const a = somenteLeitura ? acoesDeLeitura(acoesDaNota(n)) : acoesDaNota(n);
  const t = n.tomador;
  const desc = descricaoLc116(n.codigoLc116);
  const arquivo = (tipo: "pdf" | "xml") => `/api/fiscal/notas/${n.id}/arquivo?tipo=${tipo}`;
  const andando = ocupado === n.id;
  const cancelando = pedidoEmAndamento(n.cancelamentoStatus);
  const todas: (AcaoDoRodape | false | null | undefined | "")[] = [
    a.reconsultar && { id: "reconsultar", rotulo: "Reconsultar situação", icone: RefreshCw, onClick: () => reconsultar(n.id), ocupado: andando, gira: andando },
    a.reemitir && abre(a.reemitir) && { id: "reemitir", rotulo: "Corrigir e reemitir", icone: RotateCcw, href: a.reemitir },
    a.pdf && { id: "pdf", rotulo: "PDF", icone: Download, href: arquivo("pdf"), novaAba: true },
    a.xml && { id: "xml", rotulo: "XML", icone: Download, href: arquivo("xml") },
    a.origem && abre(a.origem) && { id: "origem", rotulo: "Abrir origem", icone: ExternalLink, href: a.origem },
    a.excluir && { id: "excluir", rotulo: "Excluir", icone: Trash2, onClick: () => excluir(n.id), ocupado: andando, perigo: true },
    a.cancelar && pode("financeiro", "cancelarNfse") && { id: "cancelar", rotulo: cancelando ? MSG_CANCELAR.ver : MSG_CANCELAR.menu, icone: Ban, onClick: () => abrirCancelamentoNfse(n.id), perigo: !cancelando },
  ];
  const acoes = todas.filter((x): x is AcaoDoRodape => !!x);
  return (
    <div className="space-y-4 text-sm" data-gaveta-nota={n.id}>
      <div className="flex flex-wrap items-center gap-2">
        <StatusPill tom={TOM_STATUS_NOTA[n.status] ?? "previsto"} data-gaveta-situacao={n.status}>{n.statusLabel}</StatusPill>
        <SeloAmbiente a={n.ambiente} />
        {rotuloDoPedido(n.status, n.cancelamentoStatus) && <span className="text-xs text-atencao-texto" data-gaveta-pedido-cancelamento>{rotuloDoPedido(n.status, n.cancelamentoStatus)}</span>}
      </div>
      {n.vendaMantida && <div role="alert" className="bg-atrasado-claro text-atrasado-texto rounded-lg px-3 py-2" data-gaveta-venda-mantida>{n.vendaMantida}</div>}
      {notaComFalha(n.status) && n.motivo && (
        <MotivoFalha motivo={n.motivo} clienteId={n.clienteId} servicoId={n.servicoId} dados={{ "data-gaveta-motivo": "" }}
          titulo={n.status === "INTERROMPIDO" ? "O envio da NFS-e foi interrompido" : "Motivo da rejeição"} />
      )}

      {aguardandoResposta(n.status) && (
        <p className="rounded-lg bg-atencao-claro px-3 py-2 text-sm text-atencao-texto" data-gaveta-sem-resposta>{TEXTO_SEM_RESPOSTA}</p>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_19rem] items-start">
        <div className="space-y-4 min-w-0">
          <BlocoNota titulo="Informações da nota fiscal" data-bloco-nota="nota">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <CampoNota rotulo="Número da NFS-e" data-gaveta-numero>{n.numero}</CampoNota>
              <CampoNota rotulo="Data de emissão">{n.autorizadaEm ? formatarData(n.autorizadaEm) : null}</CampoNota>
              <CampoNota rotulo="RPS" data-gaveta-rps>{n.rpsNumero ? `${n.rpsNumero}${n.rpsSerie ? ` · série ${n.rpsSerie}` : ""}` : null}</CampoNota>
              <CampoNota rotulo="Código de verificação">{n.codigoVerificacao}</CampoNota>
              <CampoNota rotulo="Protocolo">{n.protocolo}</CampoNota>
              <CampoNota rotulo="Ambiente">{LABEL_AMBIENTE[n.ambiente as keyof typeof LABEL_AMBIENTE] ?? n.ambiente}</CampoNota>
              <CampoNota rotulo="Enviada em" className="sm:col-span-2">{formatarDataHora(n.criadoEm)}{n.emitidaPor ? ` por ${n.emitidaPor}` : ""}</CampoNota>
              <CampoNota rotulo="Conta a receber">
                {n.contaReceber && <Link prefetch={false} href={`/financeiro/contas-receber?q=${encodeURIComponent(n.contaReceber.numero)}&periodo=todos`} className="text-acento hover:underline">{n.contaReceber.numero}</Link>}
              </CampoNota>
            </div>
          </BlocoNota>

          <BlocoNota titulo="Informações do cliente" data-bloco-nota="cliente">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <OpcoesNota rotulo="Tipo de pessoa" opcoes={OPCOES_PESSOA} valor={tipoDePessoa(n.tomadorCpfCnpj)} />
              <CampoNota rotulo={tipoDePessoa(n.tomadorCpfCnpj) === "FISICA" ? "CPF" : "CNPJ"}>{formatarDocumento(n.tomadorCpfCnpj)}</CampoNota>
              <CampoNota rotulo="Cliente" className="sm:col-span-2">{n.tomadorNome}</CampoNota>
              <CampoNota rotulo="CEP">{t?.cep}</CampoNota>
              <CampoNota rotulo="Endereço" className="sm:col-span-2">{t?.endereco}</CampoNota>
              <CampoNota rotulo="Número">{t?.numero}</CampoNota>
              <CampoNota rotulo="Complemento">{t?.complemento}</CampoNota>
              <CampoNota rotulo="Bairro">{t?.bairro}</CampoNota>
              <CampoNota rotulo="Cidade">{t?.cidade ? `${t.cidade}${t.estado ? ` (${t.estado})` : ""}` : null}</CampoNota>
              <CampoNota rotulo="E-mail">{t?.email}</CampoNota>
            </div>
          </BlocoNota>

          <BlocoNota titulo="Informações do serviço" data-bloco-nota="servico">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <CampoNota rotulo="Código do serviço prestado" data-codigo-servico>{n.codigoTributacao ?? n.codigoLc116}{desc ? ` | ${desc}` : ""}</CampoNota>
                {n.codigoLc116 && <p className="text-xs text-ink-muted mt-1">LC 116 {rotuloLc116(n.codigoLc116)} · código municipal {n.codigoTributacao ?? "—"}</p>}
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs text-ink-muted mb-1">Descrição do serviço</p>
                <p className="whitespace-pre-wrap rounded-lg border border-surface-border bg-surface-alt/60 px-3 py-2 text-ink" data-gaveta-discriminacao>{n.discriminacao}</p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs text-ink-muted mb-1">Itens desta nota</p>
                <ul className="divide-y divide-surface-border rounded-lg border border-surface-border">
                  {n.itens.map((i, k) => (
                    <li key={k} className="flex justify-between gap-3 px-3 py-1.5">
                      <span className="text-ink">{i.descricao}{i.quantidade !== 1 ? <span className="text-ink-muted"> · {i.quantidade.toLocaleString("pt-BR")}×</span> : null}</span>
                      <span className="tabular-nums text-ink whitespace-nowrap">{formatarMoeda(i.valorTotal)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </BlocoNota>

          <BlocoNota titulo="ISS – Imposto sobre serviço" data-bloco-nota="iss">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <CampoNota rotulo="ISS (%)" data-gaveta-iss>{n.aliquotaIss != null ? `${n.aliquotaIss.toLocaleString("pt-BR")}%` : null}</CampoNota>
              <CampoNota rotulo="Desconto incondicionado">{formatarMoeda(n.valorDesconto)}</CampoNota>
              <OpcoesNota rotulo="Responsável pelo recolhimento do ISS" opcoes={OPCOES_RECOLHIMENTO} valor={n.issRetido ? "CLIENTE" : "EMPRESA"} data-recolhimento={n.issRetido ? "CLIENTE" : "EMPRESA"} />
            </div>
          </BlocoNota>

          <BlocoNota titulo="Impostos retidos" data-bloco-nota="retidos">
            {n.retencoes && n.retencoes.length > 0 && (
              <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 mb-3" data-retidos>
                {n.retencoes.map((r) => <CampoNota key={r.chave} rotulo={`${r.rotulo} (R$)`} data-retido={r.chave}>{formatarMoeda(r.valor)}</CampoNota>)}
              </div>
            )}
            <p className="text-ink-muted">
              {!n.retencoes ? TEXTO_RETENCOES_NA_FATURA : n.retencoes.length ? TEXTO_RETIDOS : TEXTO_SEM_RETIDOS}{" "}
              {a?.origem && <LinkSePode prefetch={false} href={a.origem} className="text-acento hover:underline">Abrir a origem</LinkSePode>}
            </p>
          </BlocoNota>

          <BlocoNota titulo="Histórico" data-bloco-nota="historico">
            <ol className="space-y-2 border-l-2 border-surface-border pl-3" data-gaveta-historico>
              {n.eventos.map((e, k) => (
                <li key={k}>
                  <p className="text-xs text-ink-muted">{formatarDataHora(e.criadoEm)} · {e.usuario ?? "Sistema"}</p>
                  <p className="text-ink">{e.mensagem ?? e.status ?? e.tipo}</p>
                </li>
              ))}
            </ol>
          </BlocoNota>
        </div>

        <aside className="lg:sticky lg:top-0">
          <TotaisDaNota semRetencoes={!n.retencoes} t={totaisDaNota({ valorServicos: n.valorServicos, valorDesconto: n.valorDesconto, aliquotaIss: n.aliquotaIss, issRetido: n.issRetido, retencoes: n.retencoes ?? undefined })} />
        </aside>
      </div>

      <RodapeTelaCheia>
        <div className="flex items-center justify-between gap-2" data-gaveta-acoes>
          <SairDaTela rotulo="Voltar" aoSairFora={voltar} />
          {/* No celular cabe uma ação ao lado do Voltar: a primeira. As outras vão para Outras ações */}
          <div className="flex items-center gap-2 min-w-0">
            {acoes.map((x, i) => <BotaoDaNota key={x.id} acao={x} soComputador={i > 0} />)}
            {acoes.length > 1 && (
              <div className="sm:hidden shrink-0" data-nota-mais-acoes>
                <MenuAcoes largura="min-w-56" classeGatilho="btn-secondary inline-flex items-center gap-1.5 text-sm whitespace-nowrap"
                  gatilho={<><MoreHorizontal className="w-4 h-4" aria-hidden /> Outras ações</>}>
                  {(fechar) => acoes.slice(1).map((x) => (
                    <ItemMenu key={x.id} id={x.id} icone={x.icone} href={x.href} novaAba={x.novaAba} perigo={x.perigo} desabilitado={x.ocupado}
                      onClick={x.onClick ? () => { fechar(); x.onClick?.(); } : fechar}>{x.rotulo}</ItemMenu>
                  ))}
                </MenuAcoes>
              </div>
            )}
          </div>
        </div>
      </RodapeTelaCheia>
      <CancelarNfse />
    </div>
  );
}

"use client";

import { servicosVendidos } from "@/lib/servicos/tipo";
import { useRouter } from "next/navigation";
import { MotivoFalha } from "@/components/fiscal/motivo-falha";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Ban, ChevronDown, Download, ExternalLink, FileText, Info, Loader2, Mail, RefreshCw, Save, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { SeletorCadastro } from "@/components/cadastros/seletor-cadastro";
import { CompletarCliente } from "@/components/clientes/completar-cliente";
import { cn, formatarData, formatarDataHora, formatarMoeda } from "@/lib/utils";
import { formatarDocumento } from "@/lib/documento";
import { aguardandoResposta, MAX_DISCRIMINACAO, tomadorDoExterior, type Pendencia } from "@/lib/nfse/nota";
import { EVENTO_EMITIR_NOTA } from "@/lib/faturamento/fatura-detalhe";
import { fraseIncidencia } from "@/lib/fiscal/iss-municipio";
import { descricaoLc116 } from "@/lib/nfse/lc116";
import { rotuloLc116 } from "@/lib/nfse/servico";
import { tipoDePessoa, totaisDaNota } from "@/lib/nfse/totais-nota";
import { toast } from "@/components/ui/avisos";
import { abrirCancelamentoNfse, CancelarNfse } from "@/components/fiscal/cancelar-nfse";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { MSG_CANCELAR, pedidoEmAndamento } from "@/lib/nfse/cancelamento";
import { EmailsInput } from "@/components/ui/emails-input";
import { MSG_EXCLUIR_PRONTA } from "@/lib/nfse/central";
import { fraseRascunho, MAX_TEXTO_RASCUNHO, type Rascunho } from "@/lib/nfse/rascunho";
import { BlocoNota, CampoNota, OPCAO_ESTRANGEIRA, OPCOES_PESSOA, OPCOES_RECOLHIMENTO, OpcoesNota, TotaisDaNota } from "@/components/fiscal/nota-layout";
import { CamposRps, erroDoRps, rpsInicial, rpsParaEnviar } from "@/components/fiscal/campos-rps";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";
import { LinkSePode } from "@/components/ui/link-se-pode";
import { numeroFatura } from "@/lib/faturamento/fatura";

/**
 * NFS-e da medição (ou da OS concluída, pela medição dela): as notas emitidas, com status, nº,
 * código de verificação, PDF/XML e o motivo da rejeição; e o botão "Emitir NFS-e" (Financeiro ›
 * Fiscal), que abre a pré-validação e a prévia das notas (uma por código de serviço).
 * Enquanto alguma nota processa, a tela consulta sozinha o PlugNotas.
 */

interface Evento { tipo: string; status: string | null; mensagem: string | null; criadoEm: string; usuario: { nome: string } | null }
interface Nota {
  id: string; status: string; statusLabel: string; ambiente: string; codigoLc116: string | null; codigoTributacao: string | null;
  aliquotaIss: number | null; issRetido: boolean; valorServicos: number; valorDesconto: number; discriminacao: string;
  protocolo: string | null; numero: string | null; codigoVerificacao: string | null; autorizadaEm: string | null; motivo: string | null; clienteId?: string | null; servicoId?: string | null; cancelamentoStatus?: string | null;
  criadoEm: string; medicao: { id: string; numero: string; rotulo?: string } | null; contaReceber: { id: string; numero: string } | null;
  emitidaPor: { nome: string } | null; itens: { descricao: string; valorTotal: number }[]; eventos: Evento[];
}
interface Grupo {
  chave: string; rotulo: string; codigoLc116: string; codigoTributacao: string; aliquota: number; retido: boolean;
  valorServicos: number; valorDesconto: number; discriminacao: string;
  /** IR, PIS, COFINS, CSLL e INSS retidos nesta nota (a parte dela nos valores da fatura) */
  retencoes?: { chave: string; rotulo: string; aliquota: number; valor: number }[];
  /** ISS por município: "Cidade/UF" da regra que valeu (null = a do cadastro do serviço) */
  municipio?: string | null;
  /** Onde o serviço foi prestado (local da OS, dos equipamentos, do orçamento, do contrato ou do cliente) */
  locais?: string[];
  /** 17/12, item 2: onde o ISS é devido (vai explícito na nota) */
  incidencia?: { tipo: "PRESTADOR" | "LOCAL"; cidade: string; uf: string; motivo?: "servico" | "cidade" | null } | null;
  /** CNAE do serviço (o da empresa quando o serviço não tem) */
  cnae?: string | null;
  /** NBS dos serviços da nota (lib/nfse/nbs): o que está definido, se vai na nota e se falta */
  nbs?: { codigos: { codigo: string; descricao: string | null }[]; envio: "DESLIGADO" | "SEM_IBSCBS" | "LIGADO"; falta: boolean; href: string };
  itens: { id: string; descricao: string; quantidade: number; valorTotal: number; desconto: number }[];
}
interface Previa {
  medicao: { id: string; numero: string; status: string; rotulo?: string; clienteId?: string | null }; ambiente: string; ambienteLabel: string;
  tomador: {
    id: string; nome: string; cpfCnpj: string | null; tipoPessoa?: string | null; email?: string | null; cep?: string | null; endereco?: string | null; numero?: string | null;
    complemento?: string | null; bairro?: string | null; cidade?: string | null; estado?: string | null;
    /** Frente F, item 3b: os e-mails sugeridos para receber a nota (não vão ao PlugNotas) */
    emails?: string[];
  };
  pendencias: Pendencia[]; grupos: Grupo[];
  itensSemServico: { id: string; descricao: string; valorTotal: number }[]; jaEmNota: number; produtos: { quantidade: number; valor: number };
}

const TOM: Record<string, TomStatus> = {
  ENVIANDO: "atencao", PROCESSANDO: "atencao", CONCLUIDO: "ok", REJEITADO: "atrasado", CANCELADO: "previsto", INTERROMPIDO: "atrasado",
};
/** Deduções: preparadas e desligadas até a validação com o contador (lib/nfse/campos-desligados) */
const TEXTO_DESLIGADO = "Desligado: falta validar com o contador.";
/** A NBS na nota (lib/nfse/nbs): com o envio desligado, ou em nota sem IBS/CBS, o código não vai */
const TEXTO_NBS = { DESLIGADO: "Envio desligado: a nota sai sem a NBS.", SEM_IBSCBS: "Nota sem IBS e CBS: a NBS não é enviada.", LIGADO: "Vai na nota do Padrão Nacional." } as const;
const TEXTO_NBS_FALTA = "Falta a NBS. No Padrão Nacional, a nota não é enviada sem ela.";
const TEXTO_CSRF = "No Padrão Nacional, PIS, COFINS e CSLL saem somados como CSRF.";
const TEXTO_SEM_SERVICO = "Itens sem o serviço do catálogo (de onde vêm o código e o ISS): escolha o serviço de cada um.";
const TEXTO_SEM_SERVICO_VER = "Itens sem o serviço do catálogo (de onde vêm o código e o ISS):";
/** A tela consulta a cada 6 s, por até ~3 min; depois, só no botão */
const INTERVALO_MS = 6_000;
const MAX_RODADAS = 30;

/** A NBS da nota: o código, se ele vai no envio e, faltando, o aviso antes de enviar com o atalho para definir */
function CampoNbsDaNota({ nbs }: { nbs: Grupo["nbs"] }) {
  const envio = nbs?.envio ?? "DESLIGADO";
  const falta = envio === "LIGADO" && !!nbs?.falta;
  return (
    <div data-campo-nbs-nota={falta ? "FALTA" : envio}>
      <CampoNota rotulo="NBS" obrigatorio={envio === "LIGADO"}>{nbs?.codigos.length ? nbs.codigos.map((c) => <span key={c.codigo} className="block" title={c.descricao ?? undefined}>{c.codigo}{c.descricao ? ` | ${c.descricao}` : ""}</span>) : null}</CampoNota>
      <p className={cn("text-xs mt-1", falta ? "text-atencao-texto" : "text-ink-muted")}>
        {falta ? TEXTO_NBS_FALTA : TEXTO_NBS[envio]}
        {falta && nbs && <> <LinkSePode semAcesso={null} href={nbs.href} target="_blank" rel="noreferrer" className="text-acento hover:underline">Definir NBS do item</LinkSePode></>}
      </p>
    </div>
  );
}

const codigoNota = (n: Pick<Nota, "codigoTributacao" | "codigoLc116">) =>
  `Código ${n.codigoTributacao ?? n.codigoLc116 ?? "—"}${n.codigoTributacao && n.codigoLc116 && n.codigoTributacao !== n.codigoLc116 ? ` (LC 116 ${n.codigoLc116})` : ""}`;

export function NotasFiscais({ medicaoId, osId, origem, avulsa, abrirEmissao, onAbriu, secundario, motivoTravado, configurarEm, recarregarQuando }: {
  /** A empresa ainda não configurou a emissão: o endereço de Dados fiscais, no lugar de "Nenhuma nota emitida." */
  configurarEm?: string | null;
  medicaoId?: string; osId?: string; origem: "OS" | "MEDICAO";
  /** OS avulsa (sem contrato): a nota sai da fatura ("Faturar"), não de uma medição */
  avulsa?: boolean;
  /** Abre a emissão ao carregar (botão "Emitir NFS-e" do cabeçalho da OS; "Corrigir e reemitir" da central) */
  abrirEmissao?: boolean; onAbriu?: () => void;
  /** No detalhe da fatura o destaque é do próximo passo (lib/faturamento/fatura-detalhe): o "Emitir NFS-e" fica secundário */
  secundario?: boolean;
  /** Fatura que ainda espera a aprovação ou o pedido (motivoNaoEmitirNota): o "Emitir NFS-e" fica travado, com o motivo */
  motivoTravado?: string | null;
  /** A situação da origem: mudou (ex.: fatura cancelada), o quadro busca de novo. Sem isso, o "Emitir NFS-e" ficava na fatura cancelada */
  recarregarQuando?: string;
}) {
  const router = useRouter();
  const { pode } = usePermissoes();
  const [dados, setDados] = useState<{ medicaoId: string | null; podeEmitir: boolean; medicaoCancelada?: boolean; notaExcluida?: boolean; notas: Nota[] } | null>(null);
  const [erro, setErro] = useState("");
  const [emitindo, setEmitindo] = useState(false);
  const [atualizando, setAtualizando] = useState<string | null>(null);
  const [rodadas, setRodadas] = useState(0);
  const [enviarEmail, setEnviarEmail] = useState<string | null>(null);
  const query = medicaoId ? `medicaoId=${encodeURIComponent(medicaoId)}` : `osId=${encodeURIComponent(osId ?? "")}`;

  const carregar = useCallback(async () => {
    try {
      const r = await fetch(`/api/fiscal/notas?${query}`, { cache: "no-store" });
      const d = await r.json().catch(() => null);
      if (!r.ok || !Array.isArray(d?.notas)) { setErro(d?.erro ?? "Não foi possível carregar as notas. Tente de novo."); return; }
      setDados(d); setErro("");
    } catch { setErro("Sem conexão. Tente de novo."); }
  }, [query]);
  useEffect(() => { void carregar(); }, [carregar, recarregarQuando]);
  // A situação de alguma nota mudou depois de aberta a tela (autorizada, rejeitada, emitida): a situação, a linha do tempo e
  // o próximo passo da fatura são do servidor e só acompanham se a página for relida
  const situacaoDasNotas = dados ? dados.notas.map((n) => `${n.id}:${n.status}`).join("|") : null;
  const situacaoAnterior = useRef<string | null>(null);
  useEffect(() => {
    if (situacaoDasNotas === null) return;
    if (situacaoAnterior.current !== null && situacaoAnterior.current !== situacaoDasNotas) router.refresh();
    situacaoAnterior.current = situacaoDasNotas;
  }, [situacaoDasNotas, router]);

  // Uma vez por pedido: recarregar as notas (ex.: depois de emitir) não reabre a emissão
  const abriu = useRef(false);
  useEffect(() => {
    if (!abrirEmissao) { abriu.current = false; return; }
    if (!abriu.current && dados?.podeEmitir && dados.medicaoId && !dados.medicaoCancelada && !motivoTravado) { abriu.current = true; setEmitindo(true); onAbriu?.(); }
  }, [abrirEmissao, dados, onAbriu, motivoTravado]);

  // O "Emitir nota" do próximo passo da fatura (MedicaoAcoes) abre a mesma emissão, quantas vezes for clicado; clicado
  // antes de as notas carregarem, o pedido espera e abre quando o quadro souber que pode emitir
  const [pedidoAbrir, setPedidoAbrir] = useState(false);
  useEffect(() => {
    const pedir = () => setPedidoAbrir(true);
    window.addEventListener(EVENTO_EMITIR_NOTA, pedir);
    return () => window.removeEventListener(EVENTO_EMITIR_NOTA, pedir);
  }, []);
  useEffect(() => {
    if (!pedidoAbrir || !dados) return;
    setPedidoAbrir(false);
    if (dados.podeEmitir && dados.medicaoId && !dados.medicaoCancelada && !motivoTravado) setEmitindo(true);
  }, [pedidoAbrir, dados, motivoTravado]);

  const consultar = useCallback(async (id: string, manual = false) => {
    if (manual) setAtualizando(id);
    try {
      const r = await fetch(`/api/fiscal/notas/${id}/consultar`, { method: "POST" });
      if (!r.ok && manual) setErro((await r.json().catch(() => null))?.erro ?? "Não foi possível consultar o PlugNotas. Tente de novo.");
    } catch { if (manual) setErro("Sem conexão. Tente de novo."); } finally {
      if (manual) { setAtualizando(null); setRodadas(0); }
      await carregar();
    }
  }, [carregar]);

  // Enquanto alguma nota espera a prefeitura, consulta sozinha (no servidor há um intervalo mínimo por nota)
  const pendentes = (dados?.notas ?? []).filter((n) => aguardandoResposta(n.status)).map((n) => n.id);
  const chavePendentes = pendentes.join(",");
  useEffect(() => {
    if (!chavePendentes || rodadas >= MAX_RODADAS) return;
    const t = setTimeout(async () => {
      for (const id of chavePendentes.split(",")) await consultar(id);
      setRodadas((n) => n + 1);
    }, INTERVALO_MS);
    return () => clearTimeout(t);
  }, [chavePendentes, rodadas, consultar]);

  if (!dados) {
    return erro
      ? <ErroAoCarregar compacto oque="as notas" motivo={erro} onTentar={() => { setErro(""); void carregar(); }} />
      : <p className="text-sm text-ink-muted flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Carregando notas…</p>;
  }

  return (
    <section className="space-y-3" data-nfse-notas>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="section-title flex items-center gap-2"><FileText className="w-4 h-4 text-acento" /> Notas fiscais (NFS-e)</h3>
        {dados.podeEmitir && dados.medicaoId && !dados.medicaoCancelada && (
          <Button size="sm" variant={secundario ? "secondary" : "primary"} disabled={!!motivoTravado} title={motivoTravado ?? undefined}
            onClick={() => setEmitindo(true)} data-acao="emitir-nfse" data-nfse-travada={motivoTravado ? "" : undefined}><Send className="w-4 h-4" /> Emitir NFS-e</Button>
        )}
      </div>
      {motivoTravado && dados.podeEmitir && dados.medicaoId && !dados.medicaoCancelada && (
        <p className="text-xs text-ink-muted" data-motivo-nfse>{motivoTravado}</p>
      )}
      {erro && <p role="alert" className="text-sm text-atrasado-texto bg-atrasado-claro rounded-lg px-3 py-2">{erro}</p>}

      {!dados.medicaoId && (
        <p className="text-sm text-ink-muted bg-surface-page rounded-lg px-3 py-2.5" data-sem-medicao>
          {avulsa
            ? "A NFS-e sai da fatura, depois de faturar a OS."
            : "A NFS-e sai da fatura. Fature esta OS e aprove a fatura para emitir a nota."}
        </p>
      )}
      {dados.medicaoId && dados.notas.length === 0 && (configurarEm && dados.podeEmitir
        ? <PrimeiraVez compacto frase="Emissão de NFS-e não configurada." acao={<Link href={configurarEm} className="btn-secondary text-sm" data-configurar-nfse>Configurar emissão</Link>} />
        : <PrimeiraVez compacto frase="Nenhuma nota emitida." />)}
      {dados.notaExcluida && <p className="text-xs text-ink-muted" data-nota-excluida>{MSG_EXCLUIR_PRONTA.naFatura}</p>}
      {pendentes.length > 0 && rodadas >= MAX_RODADAS && (
        <p className="text-xs text-atencao-texto bg-atencao-claro rounded-lg px-3 py-2">A prefeitura ainda está processando. Use “Atualizar situação” daqui a pouco.</p>
      )}

      <ul className="space-y-2.5">
        {dados.notas.map((n) => (
          <li key={n.id} className="rounded-lg border border-surface-border p-3 sm:p-4 space-y-2" data-nota={n.id} data-status={n.status}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-medium text-ink flex flex-wrap items-center gap-2">
                  {codigoNota(n)}
                  <StatusPill tom={TOM[n.status] ?? "previsto"} tamanho="sm">
                    {aguardandoResposta(n.status) && <Loader2 className="w-3 h-3 animate-spin" />}{n.statusLabel}
                  </StatusPill>
                  {n.ambiente === "HOMOLOGACAO" && <StatusPill tom="acento" tamanho="sm" data-homologacao="">Homologação</StatusPill>}
                </p>
                <p className="text-xs text-ink-muted mt-0.5">
                  {n.medicao && origem === "OS" ? <>{n.medicao.rotulo ?? `Fatura ${numeroFatura(n.medicao.numero)}`} · </> : null}
                  Enviada em {formatarDataHora(n.criadoEm)}{n.emitidaPor ? ` por ${n.emitidaPor.nome}` : ""}
                </p>
              </div>
              <div className="text-right">
                <p className="font-semibold text-ink tabular-nums">{formatarMoeda(n.valorServicos - n.valorDesconto)}</p>
                {n.valorDesconto > 0 && <p className="text-[11px] text-ink-muted">serviços {formatarMoeda(n.valorServicos)} − desconto {formatarMoeda(n.valorDesconto)}</p>}
              </div>
            </div>

            {n.status === "CONCLUIDO" && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm" data-autorizada>
                <span>NFS-e nº <strong className="font-mono">{n.numero ?? "—"}</strong></span>
                {n.codigoVerificacao && <span className="text-ink-muted">Código de verificação <span className="font-mono text-ink">{n.codigoVerificacao}</span></span>}
                <span className="flex flex-wrap justify-end gap-2 ml-auto">
                  <a href={`/api/fiscal/notas/${n.id}/arquivo?tipo=pdf`} target="_blank" rel="noreferrer" className="btn-secondary inline-flex items-center gap-1.5 text-sm" data-baixar="pdf"><Download className="w-4 h-4" /> PDF</a>
                  <a href={`/api/fiscal/notas/${n.id}/arquivo?tipo=xml`} className="btn-secondary inline-flex items-center gap-1.5 text-sm" data-baixar="xml"><Download className="w-4 h-4" /> XML</a>
                  {dados.podeEmitir && (
                    <Button variant="secondary" size="sm" onClick={() => setEnviarEmail(n.id)} data-acao="enviar-email-nota"><Mail className="w-4 h-4" /> Enviar por e-mail</Button>
                  )}
                  {/* A mesma janela da central de notas: "só a nota" ou "a nota e a venda" */}
                  {pode("financeiro", "cancelarNfse") && (
                    <Button variant="secondary" size="sm" onClick={() => abrirCancelamentoNfse(n.id)} data-acao="cancelar-nota"><Ban className="w-4 h-4" /> {pedidoEmAndamento(n.cancelamentoStatus) ? MSG_CANCELAR.ver : MSG_CANCELAR.menu}</Button>
                  )}
                </span>
              </div>
            )}
            {n.motivo && n.status === "ENVIANDO" && (
              <div className="text-sm rounded-lg px-3 py-2 flex gap-2 bg-atencao-claro text-atencao-texto" data-motivo>
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <p>{n.motivo}</p>
              </div>
            )}
            {n.motivo && (n.status === "REJEITADO" || n.status === "INTERROMPIDO") && (
              <MotivoFalha motivo={n.motivo} clienteId={n.clienteId} servicoId={n.servicoId} dados={{ "data-motivo": "" }}
                titulo={n.status === "INTERROMPIDO" ? "O envio da NFS-e foi interrompido" : "A prefeitura recusou a nota"}
                dica={dados.podeEmitir && !dados.medicaoCancelada ? "Corrija e use “Emitir NFS-e” de novo: estes serviços voltaram a ficar livres." : null} />
            )}

            <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
              {n.contaReceber && <a href={`/financeiro/contas-receber?q=${encodeURIComponent(n.contaReceber.numero)}&periodo=todos`} className="inline-flex items-center gap-1 text-acento hover:underline">Conta a receber {n.contaReceber.numero} <ExternalLink className="w-3 h-3" /></a>}
              {n.protocolo && <span>Protocolo {n.protocolo}</span>}
              {aguardandoResposta(n.status) && (
                <button type="button" onClick={() => consultar(n.id, true)} disabled={atualizando === n.id} className="inline-flex items-center gap-1 text-acento hover:underline disabled:opacity-60" data-acao="atualizar-status">
                  <RefreshCw className={cn("w-3 h-3", atualizando === n.id && "animate-spin")} /> Atualizar situação
                </button>
              )}
              <details className="w-full" data-historico>
                <summary className="cursor-pointer inline-flex items-center gap-1 select-none"><ChevronDown className="w-3 h-3" /> Itens e histórico</summary>
                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  <ul className="space-y-1">
                    {n.itens.map((i, k) => <li key={k} className="flex justify-between gap-2"><span className="text-ink">{i.descricao}</span><span className="tabular-nums">{formatarMoeda(i.valorTotal)}</span></li>)}
                  </ul>
                  <ol className="space-y-1">
                    {n.eventos.map((e, k) => (
                      <li key={k}><span className="text-ink">{formatarDataHora(e.criadoEm)}</span>{e.usuario ? ` · ${e.usuario.nome}` : ""} — {e.mensagem ?? e.status ?? e.tipo}</li>
                    ))}
                  </ol>
                </div>
              </details>
            </div>
          </li>
        ))}
      </ul>

      {emitindo && dados.medicaoId && (
        <EmitirNfseModal
          medicaoId={dados.medicaoId} origem={origem} ordemServicoId={origem === "OS" ? osId : undefined}
          onFechar={() => setEmitindo(false)}
          onEmitido={() => { setEmitindo(false); setRodadas(0); void carregar(); }}
        />
      )}
      {pode("financeiro", "cancelarNfse") && dados.notas.some((n) => n.status === "CONCLUIDO") && <CancelarNfse onMudou={() => { void carregar(); router.refresh(); }} />}
      {enviarEmail && <EnviarNotaPorEmailModal notaId={enviarEmail} onFechar={() => setEnviarEmail(null)} />}
    </section>
  );
}

/* ───────── Enviar por e-mail: a nota autorizada, com o PDF e o XML (Frente F, item 3b) ───────── */
export function EnviarNotaPorEmailModal({ notaId, onFechar }: { notaId: string; onFechar: () => void }) {
  const [emails, setEmails] = useState<string[] | null>(null);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  useEffect(() => {
    let vivo = true;
    fetch(`/api/fiscal/notas/${encodeURIComponent(notaId)}/enviar-email`, { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json().catch(() => null);
        if (!vivo) return;
        if (!r.ok) { setErro(d?.erro ?? "Não foi possível carregar os e-mails. Tente de novo."); setEmails([]); return; }
        setEmails(Array.isArray(d?.emails) ? d.emails : []);
      })
      .catch(() => { if (vivo) { setErro("Sem conexão. Tente de novo."); setEmails([]); } });
    return () => { vivo = false; };
  }, [notaId]);

  async function enviar() {
    if (!emails?.length) return;
    setEnviando(true); setErro("");
    try {
      const r = await fetch(`/api/fiscal/notas/${encodeURIComponent(notaId)}/enviar-email`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ emails }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) { setErro(d?.erro ?? "Não foi possível enviar o e-mail. Tente de novo."); return; }
      toast(`Nota enviada para ${emails.length === 1 ? emails[0] : `${emails.length} e-mails`}.`);
      onFechar();
    } catch { setErro("Sem conexão: o e-mail não saiu. Tente de novo."); } finally { setEnviando(false); }
  }

  return (
    <Modal aberto onFechar={onFechar} titulo="Enviar a nota por e-mail" tamanho="md">
      <div className="space-y-4" data-enviar-email-nota>
        {emails === null ? (
          <p className="text-sm text-ink-muted flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Carregando os e-mails…</p>
        ) : (
          <div>
            <span className="block text-xs text-ink-muted mb-1">Para (o PDF e o XML vão em anexo)</span>
            <EmailsInput value={emails} onChange={setEmails} placeholder="email@cliente.com" />
          </div>
        )}
        {erro && <p className="text-sm text-atrasado-texto" data-erro-envio-email>{erro}</p>}
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button onClick={enviar} loading={enviando} disabled={!emails?.length} data-acao="confirmar-envio-email"><Mail className="w-4 h-4" /> Enviar</Button>
        </div>
      </div>
    </Modal>
  );
}

/* ───────── Emitir: pré-validação + prévia das notas ───────── */
export function EmitirNfseModal({ medicaoId, origem, ordemServicoId, onFechar, onEmitido, somenteVer = false, onEmitir }: {
  medicaoId: string; origem: "OS" | "MEDICAO"; ordemServicoId?: string; onFechar: () => void; onEmitido: () => void;
  /** "Visualizar NFS-e" da linha pronta para envio: a nota como vai sair, sem nada editável e sem enviar */
  somenteVer?: boolean;
  /** Na visualização, o botão que passa para a emissão */
  onEmitir?: () => void;
}) {
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [vinculando, setVinculando] = useState<string | null>(null);
  const [disc, setDisc] = useState<Record<string, string>>({});
  const discRef = useRef(disc);
  discRef.current = disc;
  // Frente F, item 3b: o rascunho salvo (só guarda; nada vai à prefeitura até o "Emitir")
  const [rascunho, setRascunho] = useState<Rascunho | null>(null);
  const [salvandoRascunho, setSalvandoRascunho] = useState(false);
  const semeado = useRef(false);
  // Os e-mails que vão receber a nota (guardados nela para o "Enviar por e-mail"; não vão ao PlugNotas)
  const [emails, setEmails] = useState<string[]>([]);
  const [rps, setRps] = useState(rpsInicial);
  // Envio recusado: o que falta aparece no topo, e a janela volta para lá (o navegador seguraria a rolagem onde estava)
  const topo = useRef<HTMLDivElement>(null);
  const [recusas, setRecusas] = useState(0);
  useEffect(() => { if (recusas) topo.current?.scrollIntoView?.({ block: "start" }); }, [recusas]);

  const carregar = useCallback(async () => {
    try {
      const r = await fetch(`/api/fiscal/notas?medicaoId=${encodeURIComponent(medicaoId)}&previa=1`, { cache: "no-store" });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d?.previa) { setErro(d?.erro ?? "Não foi possível preparar a emissão. Tente de novo."); return; }
      setPrevia(d.previa); setErro("");
      setRascunho(d.rascunho ?? null);
      // Ao abrir, o texto do rascunho entra no lugar do sugerido (uma vez: recarregar não apaga o que foi digitado)
      if (!semeado.current) {
        semeado.current = true;
        if (d.rascunho?.discriminacoes) setDisc(d.rascunho.discriminacoes);
        setEmails(d.rascunho?.emails?.length ? d.rascunho.emails : (d.previa.tomador?.emails ?? []));
      }
    } catch { setErro("Sem conexão. Tente de novo."); }
  }, [medicaoId]);
  useEffect(() => { void carregar(); }, [carregar]);

  async function vincular(itemId: string, servicoId: string) {
    if (!servicoId) return;
    setVinculando(itemId); setErro("");
    try {
      const r = await fetch("/api/fiscal/notas/vincular-servico", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ medicaoId, itemId, servicoId }),
      });
      if (!r.ok) setErro((await r.json().catch(() => null))?.erro ?? "Não foi possível ligar o serviço. Tente de novo.");
      await carregar();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setVinculando(null); }
  }

  async function salvarRascunho() {
    if (!previa) return;
    setSalvandoRascunho(true); setErro("");
    try {
      const discriminacoes = Object.fromEntries(previa.grupos.map((g) => [g.chave, discRef.current[g.chave] ?? g.discriminacao]));
      const r = await fetch("/api/fiscal/notas/rascunho", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ medicaoId, discriminacoes, emails }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) { setErro(d?.erro ?? "Não foi possível salvar o rascunho. Tente de novo."); return; }
      setRascunho(d.rascunho ?? null);
      toast("Rascunho salvo. A nota só vai à prefeitura no Emitir.");
    } catch { setErro("Sem conexão: o rascunho não foi salvo. Tente de novo."); } finally { setSalvandoRascunho(false); }
  }

  async function descartarRascunho() {
    setSalvandoRascunho(true); setErro("");
    try {
      const r = await fetch(`/api/fiscal/notas/rascunho?medicaoId=${encodeURIComponent(medicaoId)}`, { method: "DELETE" });
      if (!r.ok) { setErro((await r.json().catch(() => null))?.erro ?? "Não foi possível descartar o rascunho. Tente de novo."); return; }
      setRascunho(null); setDisc({}); setEmails(previa?.tomador.emails ?? []);
      toast("Rascunho descartado: voltou o texto sugerido.");
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvandoRascunho(false); }
  }

  async function emitir() {
    if (!previa) return;
    setEnviando(true); setErro("");
    try {
      const discriminacoes = Object.fromEntries(previa.grupos.map((g) => [g.chave, discRef.current[g.chave] ?? g.discriminacao]));
      const r = await fetch("/api/fiscal/notas", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ medicaoId, origem, ordemServicoId: ordemServicoId ?? null, discriminacoes, emails, rps: rpsParaEnviar(rps) }),
      });
      const d = await r.json().catch(() => null);
      if (r.ok) { onEmitido(); return; }
      setErro(d?.erro ?? "Não foi possível emitir. Tente de novo.");
      if (d?.pendencias) setPrevia((p) => (p ? { ...p, pendencias: d.pendencias } : p));
      setRecusas((r) => r + 1);
    } catch { setErro("Sem conexão. Tente de novo."); setRecusas((r) => r + 1); } finally { setEnviando(false); }
  }

  const n = previa?.grupos.length ?? 0;
  const textoDe = (g: Grupo) => disc[g.chave] ?? g.discriminacao;
  const discInvalida = previa?.grupos.some((g) => { const t = textoDe(g).trim(); return !t || t.length > MAX_DISCRIMINACAO; }) ?? false;
  const bloqueado = !previa || previa.pendencias.length > 0 || n === 0 || discInvalida || !!erroDoRps(rps);
  const rascunhoInvalido = previa?.grupos.some((g) => textoDe(g).length > MAX_TEXTO_RASCUNHO) ?? false;

  const ref = previa ? (previa.medicao.rotulo ?? `Fatura ${numeroFatura(previa.medicao.numero)}`) : "";
  const t = previa?.tomador;
  // Cliente do exterior: o documento de lá aparece como foi cadastrado, sem máscara de CPF
  const exterior = !!t && tomadorDoExterior(t);
  const pessoa = exterior ? "ESTRANGEIRA" : t?.cpfCnpj ? tipoDePessoa(t.cpfCnpj) : t?.tipoPessoa === "FISICA" ? "FISICA" : "JURIDICA";
  const acao = somenteVer ? "Visualizar NFS-e" : "Emitir NFS-e";
  return (
    <Modal aberto onFechar={onFechar} titulo={previa ? `${acao} — ${ref.replace(/^\w/, (l) => l.toLowerCase())}` : acao} tamanho="2xl">
      {!previa ? (
        erro ? <ErroAoCarregar oque="os dados da emissão" motivo={erro} onTentar={() => { setErro(""); void carregar(); }} />
          : <p className="text-sm text-ink-muted flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Conferindo os dados…</p>
      ) : (
        <div ref={topo} className="space-y-4" data-emitir-nfse={somenteVer ? undefined : ""} data-ver-nfse={somenteVer ? "" : undefined}>
          {/* Frente F, item 3a: o erro do envio no topo da janela, com o atalho para onde se corrige */}
          {erro && <MotivoFalha motivo={erro} clienteId={previa.medicao.clienteId} dados={{ "data-erro-emissao": "" }} />}
          <p className={cn("text-sm rounded-lg px-3 py-2 flex gap-2", previa.ambiente === "HOMOLOGACAO" ? "bg-acento-claro text-acento" : "bg-atencao-claro text-atencao-texto")} data-ambiente={previa.ambiente}>
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
            {previa.ambiente === "HOMOLOGACAO"
              ? <span><strong>{previa.ambienteLabel}</strong>: nota de teste, sem valor fiscal.</span>
              : <span><strong>{previa.ambienteLabel}</strong>: nota com valor fiscal.</span>}
          </p>

          {previa.pendencias.length > 0 && (
            <div className="rounded-lg border border-atrasado/20 bg-atrasado-claro/50 p-3 space-y-2" data-pendencias>
              <p className="text-sm font-semibold text-atrasado-texto">Antes de emitir, falta corrigir:</p>
              <ul className="space-y-1.5 text-sm">
                {previa.pendencias.filter((p) => p.area !== "item").map((p, i) => (
                  <li key={i} className="flex flex-wrap items-baseline gap-x-2" data-pendencia={p.area}>
                    <span className="text-atrasado-texto">• {p.texto}</span>
                    {/* Do exterior: o cadastro está certo, e a fatura que registra a nota é esta */}
                    {exterior && p.area === "tomador" ? null : p.area === "tomador" && t ? <CompletarCliente clienteId={t.id} aoSalvar={() => void carregar()} className="text-xs text-acento hover:underline" />
                      : p.link && <LinkSePode semAcesso={null} href={p.link} target="_blank" rel="noreferrer" className="text-xs text-acento hover:underline inline-flex items-center gap-1">{p.rotuloLink ?? "Corrigir"} <ExternalLink className="w-3 h-3" /></LinkSePode>}
                  </li>
                ))}
              </ul>
              {previa.itensSemServico.length > 0 && (
                <div className="space-y-2 pt-1" data-itens-sem-servico>
                  <p className="text-sm text-atrasado-texto">{somenteVer ? TEXTO_SEM_SERVICO_VER : TEXTO_SEM_SERVICO}</p>
                  {previa.itensSemServico.map((it) => (
                    <div key={it.id} className="grid sm:grid-cols-[1fr_16rem] gap-2 items-center" data-item-sem-servico={it.id}>
                      <span className="text-sm text-ink">{it.descricao} <span className="text-ink-muted">· {formatarMoeda(it.valorTotal)}</span></span>
                      {!somenteVer && <SeletorCadastro entidade="servicos" filtrar={servicosVendidos} semCriar valor="" placeholder="Escolha o serviço…" disabled={vinculando === it.id} onChange={(id) => vincular(it.id, id)} />}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {n > 1 && (
            <p className="text-sm text-atencao-texto bg-atencao-claro rounded-lg px-3 py-2" data-varias-notas>
              Vão sair <strong>{n} notas</strong>, uma por código de serviço e regra de ISS, como a prefeitura exige.
            </p>
          )}
          {n === 0 && previa.pendencias.length === 0 && <p className="text-sm text-ink-muted">Os serviços desta fatura já estão em notas.</p>}

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_19rem] items-start">
            <div className="space-y-4 min-w-0">
              <BlocoNota titulo="Informações da nota fiscal" data-bloco-nota="nota">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <CampoNota rotulo="Referência">{ref}</CampoNota>
                  <CampoNota rotulo="Ambiente">{previa.ambienteLabel}</CampoNota>
                  <CampoNota rotulo="Data de emissão">{formatarData(new Date())}</CampoNota>
                  <CampoNota rotulo="Notas a emitir">{n}</CampoNota>
                </div>
                <CamposRps valor={rps} onChange={setRps} somenteVer={somenteVer} />
              </BlocoNota>

              {t && (
                <BlocoNota titulo="Informações do cliente" data-bloco-nota="cliente">
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-tomador>
                    <OpcoesNota rotulo="Tipo de pessoa" opcoes={exterior ? OPCAO_ESTRANGEIRA : OPCOES_PESSOA} valor={pessoa} data-tipo-pessoa />
                    <CampoNota rotulo={exterior ? "Documento" : pessoa === "FISICA" ? "CPF" : "CNPJ"} obrigatorio>{(exterior ? t.cpfCnpj : formatarDocumento(t.cpfCnpj ?? "")) || "—"}</CampoNota>
                    <CampoNota rotulo="Cliente" className="sm:col-span-2" obrigatorio data-tomador-nome>{t.nome}</CampoNota>
                    <CampoNota rotulo="CEP" obrigatorio>{t.cep}</CampoNota>
                    <CampoNota rotulo="Endereço" className="sm:col-span-2" obrigatorio>{t.endereco}</CampoNota>
                    <CampoNota rotulo="Número" obrigatorio>{t.numero}</CampoNota>
                    <CampoNota rotulo="Complemento">{t.complemento}</CampoNota>
                    <CampoNota rotulo="Bairro" obrigatorio>{t.bairro}</CampoNota>
                    <CampoNota rotulo="Cidade" obrigatorio>{t.cidade ? `${t.cidade}${t.estado ? ` (${t.estado})` : ""}` : null}</CampoNota>
                    <CampoNota rotulo="E-mail na nota" data-email-nota>{t.email}</CampoNota>
                    <div className="sm:col-span-2 lg:col-span-4" data-emails-nota>
                      <span className="block text-xs text-ink-muted mb-1">E-mails que recebem o PDF e o XML</span>
                      {somenteVer ? <p className="text-sm text-ink">{emails.join(", ") || "—"}</p> : <EmailsInput value={emails} onChange={setEmails} placeholder="email@cliente.com" />}
                      <p className="text-xs text-ink-muted mt-1">Recebem em “Enviar por e-mail”, com a nota autorizada. À prefeitura vai só o “E-mail na nota”.</p>
                    </div>
                  </div>
                </BlocoNota>
              )}

              {previa.grupos.map((g, i) => {
                const texto = textoDe(g);
                const desc = descricaoLc116(g.codigoLc116);
                return (
                  <div key={g.chave} className="space-y-4" data-grupo={g.codigoTributacao}>
                    <BlocoNota titulo="Informações do serviço" data-bloco-nota="servico"
                      extra={n > 1 ? <span className="rounded-full bg-acento-claro text-acento text-xs font-medium px-2.5 py-0.5" data-nota-de>Nota {i + 1} de {n}</span> : undefined}>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="sm:col-span-2">
                          <CampoNota rotulo="Código do serviço prestado" obrigatorio data-codigo-servico>{g.codigoTributacao}{desc ? ` | ${desc}` : ""}</CampoNota>
                          <p className="text-xs text-ink-muted mt-1">{codigoNota(g)} · LC 116 {rotuloLc116(g.codigoLc116)}</p>
                        </div>
                        <label className="block sm:col-span-2">
                          <span className="block text-xs text-ink-muted mb-1">Descrição do serviço (vai impressa na nota; “|” quebra a linha)</span>
                          <textarea readOnly={somenteVer}
                            value={texto} onChange={(e) => setDisc((d) => ({ ...d, [g.chave]: e.target.value }))} rows={4}
                            className="w-full rounded-lg border border-surface-border px-3 py-2 text-sm focus:outline-none focus:border-acento focus:ring-4 focus:ring-acento/15"
                            data-discriminacao={g.chave}
                          />
                          <span className={cn("block text-right text-xs", texto.trim().length > MAX_DISCRIMINACAO || !texto.trim() ? "text-atrasado-texto" : "text-ink-subtle")}>
                            {texto.trim().length} / {MAX_DISCRIMINACAO}
                          </span>
                        </label>
                        <div className="sm:col-span-2" data-itens-nota>
                          <p className="text-xs text-ink-muted mb-1">Itens desta nota</p>
                          <ul className="divide-y divide-surface-border rounded-lg border border-surface-border text-sm">
                            {g.itens.map((it) => (
                              <li key={it.id} className="flex justify-between gap-2 px-3 py-1.5"><span>{it.descricao}</span><span className="tabular-nums text-ink-muted">{formatarMoeda(it.valorTotal)}</span></li>
                            ))}
                          </ul>
                        </div>
                        <CampoNota rotulo="CNAE" data-cnae>{g.cnae}</CampoNota>
                        <CampoNbsDaNota nbs={g.nbs} />
                        <div data-local-prestacao>
                          <CampoNota rotulo="Município de prestação do serviço" obrigatorio>{g.locais?.length ? g.locais.join(", ") : null}</CampoNota>
                          {!!g.locais?.length && (g.incidencia || !g.municipio) && (
                            <p className="text-xs text-ink-muted mt-1" data-local-dica>{g.incidencia ? "Vai na nota como informação" : "ISS do cadastro do serviço"}</p>
                          )}
                        </div>
                      </div>
                    </BlocoNota>

                    <BlocoNota titulo="ISS – Imposto sobre serviço" data-bloco-nota="iss">
                      {/* A última coluna tem a largura do botão: dividida em quatro iguais, "Meu cliente" passava por baixo dos Totais */}
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(3,minmax(0,1fr))_auto]">
                        <CampoNota rotulo="ISS (%)" obrigatorio data-iss-aliquota>{`${String(g.aliquota).replace(".", ",")}%`}</CampoNota>
                        <CampoNota rotulo="Desconto incondicionado">{formatarMoeda(g.valorDesconto)}</CampoNota>
                        <div data-campo-desligado="deducoes">
                          <CampoNota rotulo="Deduções">{formatarMoeda(0)}</CampoNota>
                          <p className="text-xs text-ink-muted mt-1">{TEXTO_DESLIGADO}</p>
                        </div>
                        <OpcoesNota rotulo="Responsável pelo recolhimento do ISS" opcoes={OPCOES_RECOLHIMENTO} valor={g.retido ? "CLIENTE" : "EMPRESA"}
                          data-recolhimento={g.retido ? "CLIENTE" : "EMPRESA"} />
                        {g.incidencia && (
                          <div className="sm:col-span-2 lg:col-span-4" data-incidencia={g.incidencia.tipo}>
                            <CampoNota rotulo="Município de incidência do ISS">{`${g.incidencia.cidade} (${g.incidencia.uf})`}</CampoNota>
                            <p className="text-xs text-ink-muted mt-1">{fraseIncidencia({ ...g.incidencia, motivo: g.incidencia.motivo ?? undefined })}{g.municipio ? "" : " · ISS do cadastro do serviço"}</p>
                          </div>
                        )}
                      </div>
                    </BlocoNota>

                    <BlocoNota titulo="Impostos retidos" data-bloco-nota="retidos">
                      {g.retencoes?.length ? (
                        <div data-retencoes-nota>
                          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            {g.retencoes.map((r) => (
                              <CampoNota key={r.chave} rotulo={r.rotulo} data-retencao-nota={r.chave}>
                                <span className="flex justify-between gap-2"><span>{`${String(r.aliquota).replace(".", ",")}%`}</span><span className="tabular-nums">{formatarMoeda(r.valor)}</span></span>
                              </CampoNota>
                            ))}
                          </div>
                          {g.retencoes.some((r) => ["pis", "cofins", "csll"].includes(r.chave)) && <p className="text-xs text-ink-muted mt-2">{TEXTO_CSRF}</p>}
                        </div>
                      ) : <p className="text-sm text-ink-muted" data-sem-retencoes-nota>Nenhum imposto federal retido nesta nota.</p>}
                    </BlocoNota>
                  </div>
                );
              })}
              {(previa.produtos.quantidade > 0 || previa.jaEmNota > 0) && (
                <ul className="text-xs text-ink-muted space-y-0.5">
                  {previa.produtos.quantidade > 0 && <li>Produtos ({formatarMoeda(previa.produtos.valor)}) não entram na NFS-e.</li>}
                  {previa.jaEmNota > 0 && <li>{previa.jaEmNota} {previa.jaEmNota === 1 ? "item já está" : "itens já estão"} em nota emitida ou em processamento.</li>}
                </ul>
              )}
            </div>

            {n > 0 && (
              <aside className="space-y-4 lg:sticky lg:top-20" data-totais-notas>
                {previa.grupos.map((g, i) => (
                  <TotaisDaNota key={g.chave} titulo={n > 1 ? `Totais da nota ${i + 1} de ${n}` : undefined}
                    t={totaisDaNota({ valorServicos: g.valorServicos, valorDesconto: g.valorDesconto, aliquotaIss: g.aliquota, issRetido: g.retido, retencoes: g.retencoes })} />
                ))}
              </aside>
            )}
          </div>
          {rascunho && (
            <p className="text-xs text-ink-muted flex flex-wrap items-center gap-x-2" data-rascunho-salvo>
              <span>{fraseRascunho(rascunho)}</span>
              {!somenteVer && <button type="button" onClick={descartarRascunho} disabled={salvandoRascunho} className="text-acento hover:underline disabled:opacity-50" data-acao="descartar-rascunho">
                Descartar rascunho
              </button>}
            </p>
          )}
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
            <Button variant="secondary" onClick={onFechar}>{somenteVer ? "Fechar" : "Cancelar"}</Button>
            {somenteVer && onEmitir && <Button onClick={onEmitir} data-acao="ir-emitir"><Send className="w-4 h-4" /> Emitir NFS-e</Button>}
            {!somenteVer && n > 0 && (
              <Button variant="secondary" onClick={salvarRascunho} loading={salvandoRascunho} disabled={rascunhoInvalido} data-acao="salvar-rascunho">
                <Save className="w-4 h-4" /> Salvar rascunho
              </Button>
            )}
            {!somenteVer && <Button onClick={emitir} loading={enviando} disabled={bloqueado} data-acao="confirmar-emissao">
              <Send className="w-4 h-4" /> {n > 1 ? `Emitir ${n} notas` : "Emitir a nota"}{previa.ambiente === "HOMOLOGACAO" ? " (homologação)" : ""}
            </Button>}
          </div>
        </div>
      )}
    </Modal>
  );
}

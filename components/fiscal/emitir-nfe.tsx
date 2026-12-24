"use client";

/**
 * NF-e de produto (PR3): a emissão de UMA nota a partir da receita ou do orçamento aprovado (só homologação, pelo
 * sandbox do PlugNotas). O servidor refaz itens, tributação e totais; a tela escolhe natureza e série, os produtos
 * (só na receita sem orçamento), frete, desconto, transportadora e o texto complementar, e mostra o que falta corrigir
 * com o atalho para corrigir. Depois de enviada, acompanha a situação (consulta) e, com falha, envia de novo com o
 * mesmo número.
 */
import { aVista } from "@/components/ui/a-vista";
import { clienteDaPendencia, CompletarCliente } from "@/components/clientes/completar-cliente";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Ban, CheckCircle2, ChevronDown, FilePenLine, Loader2, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { LINHAS_TECLADO, linhaDoTeclado } from "@/components/ui/linhas-teclado";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { InputNumero } from "@/components/ui/input-numero";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { SeletorCadastro } from "@/components/cadastros/seletor-cadastro";
import { toast } from "@/components/ui/avisos";
import { formatarMoeda } from "@/lib/utils";
import { formatarNumeroNfe, formatarSerieNfe } from "@/lib/nfe/serie-nfe";
import { aguardandoNfe, LABEL_STATUS_NFE, MODALIDADES_FRETE, rotuloNumeroNfe, type StatusNfe } from "@/lib/nfe/nota-nfe";
import type { Pendencia } from "@/lib/nfse/nota";
import { CancelarNfe, CartaCorrecaoNfe, SituacaoEventosNfe } from "@/components/fiscal/eventos-nfe";
import { BotoesArquivosNfe } from "@/components/fiscal/arquivos-nfe-ui";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";
import { numeroDigitado } from "@/lib/forms/erros";
import { LinkSePode } from "@/components/ui/link-se-pode";
import { EVENTO_EMITIR_NOTA } from "@/lib/faturamento/fatura-detalhe";

export type OrigemNfeTela = { tipo: "RECEITA" | "ORCAMENTO"; id: string };

interface ItemProposta {
  produtoId: string | null; descricao: string; quantidade: number; valorUnitario: number; valorTotal: number;
  ncm: string | null; cfop: string | null; csosn: string | null; regra: string | null; pendencia: Pendencia | null;
}
interface Proposta {
  origem: { rotulo: string; link: string; linhasDaOrigem: boolean; valorReceita: number | null };
  notaExistente: NotaNfeTela | null;
  destinatario: { id: string; nome: string; cpfCnpj: string; uf: string; email: string | null; indicadorIe: number; orgaoPublico: boolean };
  naturezas: { id: string; nome: string; tipo: string }[];
  naturezaId: string | null;
  series: { id: string; serie: number; proximoNumero: number; padrao: boolean }[];
  serieId: string | null;
  itens: ItemProposta[];
  valores: { valorProdutos: number; valorFrete: number; valorDesconto: number; valorTotal: number };
  pendencias: Pendencia[];
  avisos: string[];
  informacoesComplementares: string | null;
  /** O peso dos produtos (cadastro × quantidade); null = falta o de algum */
  pesos?: { pesoLiquido: number | null; pesoBruto: number | null };
}
export interface CceTela { id: string; sequencia: number; correcao: string; status: string; motivo: string | null; criadoEm: string }
export interface NotaNfeTela {
  id: string; status: string; serie: number; numero: number; chave: string | null; protocolo: string | null; motivo: string | null;
  autorizadaEm: string | null; valorTotal: number | string; destNome: string; tentativa: number;
  /** PR5: os arquivos só existem com o id do PlugNotas */
  plugnotasId?: string | null;
  /** PR4: o cancelamento (PENDENTE, CONCLUIDO, REJEITADO) e as cartas de correção, a última primeiro */
  cancelamentoStatus?: string | null; cancelamentoJustificativa?: string | null; cancelamentoMotivo?: string | null; canceladaEm?: string | null;
  correcoes?: CceTela[];
  /** O que aconteceu com a venda no "cancelar a nota e a venda" (o último registro) */
  eventos?: { status: string | null; mensagem: string | null }[];
}

/** Algo da nota ainda está com a SEFAZ: a emissão, o cancelamento ou a carta de correção */
export const notaEmAndamento = (n: NotaNfeTela) =>
  aguardandoNfe(n.status) || n.cancelamentoStatus === "PENDENTE" || !!n.correcoes?.some((c) => c.status === "PENDENTE");
interface Linha { chave: number; produtoId: string; quantidade: number | null; valorUnitario: number | null }
interface Transporte {
  modalidadeFrete: number; transpNome: string; transpCpfCnpj: string; transpInscricaoEstadual: string; transpEndereco: string;
  transpCidade: string; transpUf: string; volumesQuantidade: string; volumesEspecie: string; pesoLiquido: string; pesoBruto: string;
}
const TRANSPORTE_VAZIO: Transporte = {
  modalidadeFrete: 9, transpNome: "", transpCpfCnpj: "", transpInscricaoEstadual: "", transpEndereco: "", transpCidade: "", transpUf: "",
  volumesQuantidade: "", volumesEspecie: "", pesoLiquido: "", pesoBruto: "",
};
const LABEL_IE: Record<number, string> = { 1: "Contribuinte do ICMS", 2: "Isento de IE", 9: "Não contribuinte" };

const numeroOuNulo = (t: string) => (t.trim() === "" ? null : numeroDigitado(t) ?? NaN);

/** Pílula da situação da NF-e (mesmas cores da central de notas) */
export function SituacaoNfe({ status }: { status: string }) {
  const tom = status === "CONCLUIDO" ? "bg-ok-claro text-ok-texto" : status === "REJEITADO" || status === "DENEGADO" ? "bg-atrasado-claro text-atrasado-texto"
    : status === "CANCELADO" ? "bg-surface-alt text-ink-muted" : "bg-atencao-claro text-atencao-texto";
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${tom}`} data-situacao-nfe={status}>{LABEL_STATUS_NFE[status as StatusNfe] ?? status}</span>;
}

export async function lerJson(res: Response) { return res.json().catch(() => ({})); }

/**
 * Acompanha uma nota enviada: consulta enquanto está em transmissão (a cada 4 s, até 8 vezes; depois só no botão) e
 * envia de novo a que voltou com falha.
 */
export function useNotaNfe(inicial: NotaNfeTela | null, aoMudar?: (n: NotaNfeTela) => void) {
  const [nota, setNota] = useState<NotaNfeTela | null>(inicial);
  const [consultando, setConsultando] = useState(false);
  const [reenviando, setReenviando] = useState(false);
  const [pendencias, setPendencias] = useState<Pendencia[]>([]);
  const tentativas = useRef(0);
  const aoMudarRef = useRef(aoMudar);
  aoMudarRef.current = aoMudar;
  const idAtual = useRef<string | null>(null);
  useEffect(() => {
    setNota(inicial);
    // outra nota: recomeça a contagem das consultas automáticas (a mesma nota atualizada segue contando)
    if (inicial?.id !== idAtual.current) { idAtual.current = inicial?.id ?? null; tentativas.current = 0; }
  }, [inicial]);

  const atualizar = useCallback((n: NotaNfeTela) => { setNota(n); aoMudarRef.current?.(n); }, []);
  const consultar = useCallback(async (silencioso = false) => {
    if (!nota) return;
    setConsultando(true);
    try {
      const res = await fetch(`/api/fiscal/nfe/${nota.id}`);
      const d = await lerJson(res);
      if (!res.ok) { if (!silencioso) toast(d.erro ?? "Não foi possível consultar a nota. Tente de novo.", "erro"); return; }
      atualizar(d.nota);
    } catch { if (!silencioso) toast("Sem conexão. Tente de novo.", "erro"); } finally { setConsultando(false); }
  }, [nota, atualizar]);

  useEffect(() => {
    if (!nota || !notaEmAndamento(nota) || tentativas.current >= 8) return;
    const t = setTimeout(() => { tentativas.current += 1; void consultar(true); }, 4000);
    return () => clearTimeout(t);
  }, [nota, consultar]);

  const reenviar = useCallback(async () => {
    if (!nota) return;
    setReenviando(true); setPendencias([]);
    try {
      const res = await fetch(`/api/fiscal/nfe/${nota.id}/reenviar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const d = await lerJson(res);
      if (!res.ok) { setPendencias(d.pendencias ?? []); toast(d.erro ?? "Não foi possível enviar de novo. Tente de novo.", "erro"); return; }
      tentativas.current = 0;
      atualizar(d.nota);
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setReenviando(false); }
  }, [nota, atualizar]);

  // depois de cancelar ou corrigir: a nota nova e a contagem das consultas automáticas recomeça
  const trocar = useCallback((n: NotaNfeTela) => { tentativas.current = 0; atualizar(n); }, [atualizar]);
  return { nota, consultando, reenviando, pendencias, consultar: () => consultar(false), reenviar, trocar };
}

/** O resultado de uma nota: situação, número, chave ou motivo da falha, e as ações que cabem */
export function ResultadoNfe({ nota, consultando, reenviando, pendencias, consultar, reenviar, trocar }: ReturnType<typeof useNotaNfe> & { nota: NotaNfeTela }) {
  const [evento, setEvento] = useState<"cancelar" | "corrigir" | null>(null);
  const { pode, somenteLeitura } = usePermissoes();
  const podeEnviar = pode("financeiro", "emitirNfe") && !somenteLeitura;
  return (
    <div className="space-y-3" data-resultado-nfe={nota.status}>
      <div className="flex flex-wrap items-center gap-2">
        <SituacaoNfe status={nota.status} />
        <span className="text-sm text-ink">{rotuloNumeroNfe(nota.serie, nota.numero)}</span>
        <span className="text-sm text-ink-muted">· {formatarMoeda(Number(nota.valorTotal))}</span>
      </div>
      {nota.status === "CONCLUIDO" && nota.chave && (
        <p className="text-xs text-ink-muted break-all" data-chave-nfe>Chave de acesso: {nota.chave.replace(/(\d{4})(?=\d)/g, "$1 ")}</p>
      )}
      {aguardandoNfe(nota.status) && (
        <p className="text-sm text-ink-muted flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" />Aguardando a SEFAZ (homologação).</p>
      )}
      {(nota.status === "REJEITADO" || nota.status === "DENEGADO") && nota.motivo && (
        <div role="alert" className="bg-atrasado-claro text-atrasado-texto text-sm rounded-lg px-3 py-2" data-motivo-nfe>{nota.motivo}</div>
      )}
      <SituacaoEventosNfe nota={nota} />
      <BotoesArquivosNfe nota={nota} podeEnviar={podeEnviar} />
      <ListaPendencias pendencias={pendencias} />
      <div className="flex flex-wrap gap-2">
        {notaEmAndamento(nota) && (
          <Button variant="outline" size="sm" onClick={consultar} loading={consultando} data-acao="consultar-nfe"><RefreshCw className="w-4 h-4" />Atualizar situação</Button>
        )}
        {nota.status === "REJEITADO" && (
          <Button size="sm" onClick={reenviar} loading={reenviando} data-acao="reenviar-nfe">Enviar de novo</Button>
        )}
        {nota.status === "CONCLUIDO" && nota.cancelamentoStatus !== "PENDENTE" && (
          <>
            <Button variant="outline" size="sm" onClick={() => setEvento("corrigir")} data-acao="abrir-cce"><FilePenLine className="w-4 h-4" />Carta de correção</Button>
            <Button variant="outline" size="sm" onClick={() => setEvento("cancelar")} data-acao="abrir-cancelar-nfe"><Ban className="w-4 h-4" />Cancelar NF-e</Button>
          </>
        )}
      </div>
      <CancelarNfe nota={nota} aberto={evento === "cancelar"} onFechar={() => setEvento(null)} onPronto={(n, fechar) => { if (fechar) setEvento(null); trocar(n); }} />
      <CartaCorrecaoNfe nota={nota} aberto={evento === "corrigir"} onFechar={() => setEvento(null)} onPronto={(n, fechar) => { if (fechar) setEvento(null); trocar(n); }} />
    </div>
  );
}

/** `aoCompletar`: a pendência do cadastro do cliente se resolve aqui mesmo, e a conferência se refaz */
export function ListaPendencias({ pendencias, aoCompletar }: { pendencias: Pendencia[]; aoCompletar?: () => void }) {
  if (!pendencias.length) return null;
  return (
    <div className="bg-atencao-claro rounded-lg px-3 py-2 space-y-1.5" data-pendencias-nfe>
      <p className="text-sm font-semibold text-atencao-texto flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" />Corrija antes de emitir</p>
      <ul className="space-y-1">
        {pendencias.map((p, i) => (
          <li key={i} className="text-sm text-atencao-texto">
            {p.texto}
            {clienteDaPendencia(p) && aoCompletar ? <> <CompletarCliente clienteId={clienteDaPendencia(p)!} aoSalvar={aoCompletar} className="underline font-semibold" /></>
              : p.link && <> <LinkSePode semAcesso={null} href={p.link} target="_blank" className="underline font-semibold whitespace-nowrap">{p.rotuloLink ?? "Corrigir"}</LinkSePode></>}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function EmitirNfe({ origem, aberto, onFechar, onEmitida }: {
  origem: OrigemNfeTela; aberto: boolean; onFechar: () => void;
  /** A nota foi enviada (ou mudou de situação) */
  onEmitida?: (n: NotaNfeTela) => void;
}) {
  const [proposta, setProposta] = useState<Proposta | null>(null);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [emitindo, setEmitindo] = useState(false);
  const [naturezaId, setNaturezaId] = useState<string | null>(null);
  const [serieId, setSerieId] = useState<string | null>(null);
  const [linhas, setLinhas] = useState<Linha[]>([{ chave: 1, produtoId: "", quantidade: 1, valorUnitario: null }]);
  const [frete, setFrete] = useState<number | null>(null);
  const [desconto, setDesconto] = useState<number | null>(null);
  const [transporte, setTransporte] = useState<Transporte>(TRANSPORTE_VAZIO);
  const [verTransporte, setVerTransporte] = useState(false);
  /** null = a pessoa não editou: o texto acompanha a natureza escolhida (o servidor o monta de novo) */
  const [info, setInfo] = useState<string | null>(null);
  const [enviada, setEnviada] = useState<NotaNfeTela | null>(null);
  const [versao, setVersao] = useState(0);
  const seq = useRef(1);
  const pedido = useRef(0);
  /** A 1ª proposta desta abertura (as sugestões da venda entram uma vez) */
  const primeira = useRef(true);
  /** O peso digitado na nota vale; até lá, acompanha o dos produtos */
  const pesoDigitado = useRef(false);

  const entrada = useCallback(() => ({
    origem, naturezaId, serieId,
    // os produtos informados só valem na receita sem orçamento (no orçamento, o servidor usa os dele)
    linhas: origem.tipo === "RECEITA" && proposta?.origem.linhasDaOrigem !== true
      ? linhas.filter((l) => l.produtoId && (l.quantidade ?? 0) > 0 && (l.valorUnitario ?? 0) > 0).map(({ produtoId, quantidade, valorUnitario }) => ({ produtoId, quantidade, valorUnitario }))
      : undefined,
    // Sem mexer, vale o frete da venda
    valorFrete: frete ?? undefined, valorDesconto: desconto ?? 0,
    transporte: {
      modalidadeFrete: transporte.modalidadeFrete, transpNome: transporte.transpNome, transpCpfCnpj: transporte.transpCpfCnpj,
      transpInscricaoEstadual: transporte.transpInscricaoEstadual, transpEndereco: transporte.transpEndereco, transpCidade: transporte.transpCidade,
      transpUf: transporte.transpUf, volumesQuantidade: numeroOuNulo(transporte.volumesQuantidade), volumesEspecie: transporte.volumesEspecie,
      pesoLiquido: numeroOuNulo(transporte.pesoLiquido), pesoBruto: numeroOuNulo(transporte.pesoBruto),
    },
    informacoesComplementares: info,
  }), [origem, naturezaId, serieId, linhas, frete, desconto, transporte, info, proposta?.origem.linhasDaOrigem]);

  // Abre do zero a cada vez
  useEffect(() => {
    if (!aberto) return;
    primeira.current = true; pesoDigitado.current = false;
    setProposta(null); setErro(""); setEnviada(null); setNaturezaId(null); setSerieId(null); setFrete(null); setDesconto(null);
    setTransporte(TRANSPORTE_VAZIO); setVerTransporte(false); setInfo(null);
    setLinhas([{ chave: ++seq.current, produtoId: "", quantidade: 1, valorUnitario: null }]);
  }, [aberto, origem.tipo, origem.id]);

  // A proposta acompanha o que muda (o servidor refaz tributação e totais), com um respiro para a digitação
  useEffect(() => {
    if (!aberto || enviada) return;
    const n = ++pedido.current;
    const t = setTimeout(async () => {
      setCarregando(true);
      try {
        // A 1ª proposta vai sem desconto: volta o da venda, e o campo abre preenchido
        const corpo = { ...entrada(), ...(primeira.current && { valorDesconto: undefined }) };
        const res = await fetch("/api/fiscal/nfe/proposta", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
        const d = await lerJson(res);
        if (n !== pedido.current) return;
        if (!res.ok || !d?.origem) { setErro(d.erro ?? "Não foi possível montar a nota. Tente de novo."); return; }
        setErro("");
        setProposta(d);
        setNaturezaId((v) => v ?? d.naturezaId);
        setSerieId((v) => v ?? d.serieId);
        if (!pesoDigitado.current && d.pesos) {
          const emCampo = (v: number | null) => (v == null ? "" : String(v).replace(".", ","));
          const pesoLiquido = emCampo(d.pesos.pesoLiquido), pesoBruto = emCampo(d.pesos.pesoBruto);
          setTransporte((t) => (t.pesoLiquido === pesoLiquido && t.pesoBruto === pesoBruto ? t : { ...t, pesoLiquido, pesoBruto }));
          if (pesoLiquido || pesoBruto) setVerTransporte(true);
        }
        // O frete digitado na venda já vem na nota, por conta do emitente até a pessoa mudar
        if (primeira.current && d.valores?.valorFrete > 0) {
          setFrete(d.valores.valorFrete);
          setTransporte((t) => (t.modalidadeFrete === 9 ? { ...t, modalidadeFrete: 0 } : t));
          setVerTransporte(true);
        }
        if (primeira.current && d.valores?.valorDesconto > 0) setDesconto(d.valores.valorDesconto);
        primeira.current = false;
      } catch { if (n === pedido.current) setErro("Sem conexão. Tente de novo."); } finally { if (n === pedido.current) setCarregando(false); }
    }, proposta ? 450 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, enviada, naturezaId, serieId, linhas, frete, desconto, transporte, versao]);

  async function emitir() {
    setEmitindo(true);
    try {
      const res = await fetch("/api/fiscal/nfe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(entrada()) });
      const d = await lerJson(res);
      if (!res.ok) {
        if (d.pendencias?.length && proposta) setProposta({ ...proposta, pendencias: d.pendencias });
        toast(d.erro ?? "Não foi possível emitir a nota. Tente de novo.", "erro");
        return;
      }
      setEnviada(d.nota);
      onEmitida?.(d.nota);
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setEmitindo(false); }
  }

  const acompanhada = useMemo<NotaNfeTela | null>(() => {
    if (enviada) return enviada;
    return proposta?.notaExistente ?? null;
  }, [enviada, proposta]);
  const acompanhamento = useNotaNfe(acompanhada, (n) => { setEnviada(n); onEmitida?.(n); });
  const serie = proposta?.series.find((s) => s.id === serieId);
  const editaLinhas = origem.tipo === "RECEITA" && proposta?.origem.linhasDaOrigem === false;
  const podeEmitir = !!proposta && !proposta.pendencias.length && !carregando && !!proposta.itens.length;
  const tp = (k: keyof Transporte) => (e: React.ChangeEvent<HTMLInputElement>) => {
    if (k === "pesoLiquido" || k === "pesoBruto") pesoDigitado.current = true;
    setTransporte((t) => ({ ...t, [k]: e.target.value }));
  };

  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Emitir NF-e de produto" tamanho="lg">
      <div className="space-y-4" data-emitir-nfe={origem.tipo}>
        {!proposta && !erro && <p className="text-sm text-ink-muted flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" />Montando a nota…</p>}
        {erro && <div ref={aVista} role="alert" className="bg-atrasado-claro text-atrasado-texto text-sm rounded-lg px-3 py-2" data-erro-nfe>{erro}</div>}

        {proposta && acompanhamento.nota && (
          <>
            <p className="text-sm text-ink-muted">{proposta.origem.rotulo} · {proposta.destinatario.nome}</p>
            <ResultadoNfe {...acompanhamento} nota={acompanhamento.nota} />
            <div className="flex justify-end"><Button variant="outline" onClick={onFechar}>Fechar</Button></div>
          </>
        )}

        {proposta && !acompanhamento.nota && (
          <>
            <p className="text-xs font-semibold text-atencao-texto bg-atencao-claro rounded-lg px-3 py-1.5 w-fit" data-homologacao>Homologação: nota de teste, sem valor fiscal</p>

            <section className="rounded-lg border border-line px-3 py-2 text-sm" data-destinatario-nfe>
              <p className="font-semibold text-ink">{proposta.destinatario.nome}</p>
              <p className="text-ink-muted">
                {proposta.destinatario.cpfCnpj || "sem CPF/CNPJ"} · {proposta.destinatario.uf || "sem UF"} · {proposta.destinatario.orgaoPublico ? "Órgão público" : LABEL_IE[proposta.destinatario.indicadorIe]}
              </p>
              {proposta.destinatario.email && <p className="text-ink-muted">E-mail de faturamento: {proposta.destinatario.email}</p>}
            </section>

            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Natureza da operação">
                <Select value={naturezaId ?? ""} onChange={(e) => setNaturezaId(e.target.value || null)} data-campo="natureza">
                  {proposta.naturezas.map((n) => <option key={n.id} value={n.id}>{n.nome}</option>)}
                </Select>
              </FormField>
              <FormField label="Série" hint={serie ? `Próximo número: ${formatarNumeroNfe(serie.proximoNumero)}` : undefined}>
                <Select value={serieId ?? ""} onChange={(e) => setSerieId(e.target.value || null)} data-campo="serie">
                  {!proposta.series.length && <option value="">Nenhuma série ativa</option>}
                  {proposta.series.map((s) => <option key={s.id} value={s.id}>Série {formatarSerieNfe(s.serie)}{s.padrao ? " (padrão)" : ""}</option>)}
                </Select>
              </FormField>
            </div>

            <section className="space-y-2" data-itens-nfe {...LINHAS_TECLADO}>
              <h3 className="text-sm font-semibold text-ink">Produtos</h3>
              {editaLinhas && (
                <div className="space-y-2">
                  {linhas.map((l, i) => (
                    <div key={l.chave} className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[1fr_6rem_8rem_auto] items-end" data-linha-nfe={i} {...linhaDoTeclado(!!l.produtoId)}>
                      <FormField label="Produto" rotuloOculto={i > 0}>
                        <SeletorCadastro entidade="produtos" semCriar valor={l.produtoId} placeholder="Escolha o produto"
                          onChange={(v, item) => setLinhas((ls) => ls.map((x) => x.chave === l.chave
                            ? { ...x, produtoId: v, valorUnitario: x.valorUnitario ?? (item?.valorPadrao != null ? Number(item.valorPadrao) : null) } : x))} />
                      </FormField>
                      <Button variant="ghost" size="sm" className="sm:order-last" aria-label="Tirar o produto" disabled={linhas.length === 1}
                        onClick={() => setLinhas((ls) => ls.filter((x) => x.chave !== l.chave))}><Trash2 className="w-4 h-4" /></Button>
                      <FormField label="Qtd." rotuloOculto={i > 0}>
                        <InputNumero valor={l.quantidade} data-campo="quantidade"
                          onChange={(v) => setLinhas((ls) => ls.map((x) => x.chave === l.chave ? { ...x, quantidade: v } : x))} />
                      </FormField>
                      <FormField label="Preço unitário" rotuloOculto={i > 0}>
                        <InputDinheiro valor={l.valorUnitario} onChange={(v) => setLinhas((ls) => ls.map((x) => x.chave === l.chave ? { ...x, valorUnitario: v } : x))} />
                      </FormField>
                    </div>
                  ))}
                  <Button variant="outline" size="sm" onClick={() => setLinhas((ls) => [...ls, { chave: ++seq.current, produtoId: "", quantidade: 1, valorUnitario: null }])} data-acao="mais-produto" data-nova-linha>
                    <Plus className="w-4 h-4" />Adicionar produto
                  </Button>
                </div>
              )}
              {proposta.itens.length > 0 && (
                <ul className="divide-y divide-line rounded-lg border border-line text-sm">
                  {proposta.itens.map((it, i) => (
                    <li key={i} className="px-3 py-2 flex flex-wrap items-start justify-between gap-x-3 gap-y-1" data-item-nfe={i}>
                      <div className="min-w-0">
                        <p className="text-ink">{it.descricao}</p>
                        <p className="text-xs text-ink-muted">
                          {it.quantidade.toLocaleString("pt-BR")} × {formatarMoeda(it.valorUnitario)}
                          {it.cfop && <> · NCM {it.ncm} · CFOP {it.cfop} · CSOSN {it.csosn}</>}
                        </p>
                      </div>
                      <span className="text-ink font-semibold">{formatarMoeda(it.valorTotal)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <div className="grid gap-3 grid-cols-2">
              <FormField label="Frete"><InputDinheiro valor={frete} onChange={(v) => setFrete(v ?? 0)} data-campo="frete" /></FormField>
              <FormField label="Desconto"><InputDinheiro valor={desconto} onChange={setDesconto} data-campo="desconto" /></FormField>
            </div>

            <section className="rounded-lg border border-line">
              <button type="button" className="w-full flex items-center justify-between px-3 py-2 text-sm font-semibold text-ink" aria-expanded={verTransporte}
                onClick={() => setVerTransporte((v) => !v)} data-acao="ver-transporte">
                Transportadora e volumes (opcional)<ChevronDown className={`w-4 h-4 transition-transform ${verTransporte ? "rotate-180" : ""}`} />
              </button>
              {verTransporte && (
                <div className="grid gap-3 sm:grid-cols-2 px-3 pb-3" data-transporte-nfe>
                  <FormField label="Quem paga o frete" className="sm:col-span-2">
                    <Select value={String(transporte.modalidadeFrete)} onChange={(e) => setTransporte((t) => ({ ...t, modalidadeFrete: Number(e.target.value) }))} data-campo="modalidade-frete">
                      {MODALIDADES_FRETE.map((m) => <option key={m.codigo} value={m.codigo}>{m.label}</option>)}
                    </Select>
                  </FormField>
                  <FormField label="Transportadora"><Input value={transporte.transpNome} onChange={tp("transpNome")} maxLength={120} /></FormField>
                  <FormField label="CPF/CNPJ"><Input value={transporte.transpCpfCnpj} onChange={tp("transpCpfCnpj")} inputMode="numeric" maxLength={18} /></FormField>
                  <FormField label="Inscrição estadual"><Input value={transporte.transpInscricaoEstadual} onChange={tp("transpInscricaoEstadual")} maxLength={20} /></FormField>
                  <FormField label="Endereço"><Input value={transporte.transpEndereco} onChange={tp("transpEndereco")} maxLength={120} /></FormField>
                  <FormField label="Cidade"><Input value={transporte.transpCidade} onChange={tp("transpCidade")} maxLength={60} /></FormField>
                  <FormField label="UF"><Input value={transporte.transpUf} onChange={tp("transpUf")} maxLength={2} /></FormField>
                  <FormField label="Volumes"><Input value={transporte.volumesQuantidade} onChange={tp("volumesQuantidade")} inputMode="numeric" /></FormField>
                  <FormField label="Espécie"><Input value={transporte.volumesEspecie} onChange={tp("volumesEspecie")} placeholder="Caixa" maxLength={60} /></FormField>
                  <FormField label="Peso líquido (kg)"><Input value={transporte.pesoLiquido} onChange={tp("pesoLiquido")} inputMode="decimal" /></FormField>
                  <FormField label="Peso bruto (kg)"><Input value={transporte.pesoBruto} onChange={tp("pesoBruto")} inputMode="decimal" /></FormField>
                </div>
              )}
            </section>

            <FormField label="Informações complementares" dica="Acompanha a natureza até ser editado. A observação da regra fiscal entra na nota mesmo com o campo apagado.">
              <Textarea rows={2} value={info ?? proposta.informacoesComplementares ?? ""} onChange={(e) => setInfo(e.target.value)} maxLength={2000} data-campo="informacoes" />
            </FormField>

            <dl className="rounded-lg bg-surface-alt px-3 py-2 text-sm grid grid-cols-2 gap-y-1" data-totais-nfe>
              <dt className="text-ink-muted">Produtos</dt><dd className="text-right">{formatarMoeda(proposta.valores.valorProdutos)}</dd>
              {proposta.valores.valorFrete > 0 && <><dt className="text-ink-muted">Frete</dt><dd className="text-right">{formatarMoeda(proposta.valores.valorFrete)}</dd></>}
              {proposta.valores.valorDesconto > 0 && <><dt className="text-ink-muted">Desconto</dt><dd className="text-right">− {formatarMoeda(proposta.valores.valorDesconto)}</dd></>}
              <dt className="font-semibold text-ink">Total da nota</dt><dd className="text-right font-semibold text-ink" data-total-nfe>{formatarMoeda(proposta.valores.valorTotal)}</dd>
            </dl>

            {proposta.avisos.map((a) => <p key={a} className="text-sm text-atencao-texto" data-aviso-nfe>{a}</p>)}
            <ListaPendencias aoCompletar={() => setVersao((v) => v + 1)} pendencias={proposta.pendencias} />

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" onClick={onFechar}>Cancelar</Button>
              <Button onClick={emitir} loading={emitindo} disabled={!podeEmitir} data-acao="emitir-nfe">
                <CheckCircle2 className="w-4 h-4" />Emitir NF-e{serie ? ` nº ${formatarNumeroNfe(serie.proximoNumero)}` : ""}
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

/**
 * As NF-e de uma origem (na aba Cobrança do orçamento e no detalhe da receita): a situação da última, o botão de emitir quando ainda não há
 * nota e o histórico das canceladas.
 */
export function NfeDaOrigem({ origem, abrirEmissao = false, daFatura = false }: {
  origem: OrigemNfeTela;
  /** Abre a emissão ao carregar, uma vez ("Salvar e emitir nota fiscal") */
  abrirEmissao?: boolean;
  /** Na fatura da venda de produtos: o "Emitir nota" do próximo passo abre esta emissão, e a nota emitida relê a fatura */
  daFatura?: boolean;
}) {
  const router = useRouter();
  const [notas, setNotas] = useState<NotaNfeTela[] | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [aberto, setAberto] = useState(false);
  const carregar = useCallback(async () => {
    try {
      setFalhou(false);
      const res = await fetch(`/api/fiscal/nfe?origem=${origem.tipo}&id=${encodeURIComponent(origem.id)}`);
      const d = await lerJson(res);
      if (res.ok) setNotas(d.notas); else setFalhou(true);
    } catch { setFalhou(true); }
  }, [origem.tipo, origem.id]);
  useEffect(() => { void carregar(); }, [carregar]);

  const atual = notas?.find((n) => n.status !== "CANCELADO") ?? null;
  const canceladas = notas?.filter((n) => n.status === "CANCELADO") ?? [];
  const abriu = useRef(false);
  useEffect(() => {
    if (!abrirEmissao || abriu.current || !notas) return;
    abriu.current = true;
    if (!atual) setAberto(true);
  }, [abrirEmissao, notas, atual]);
  const [pedido, setPedido] = useState(false);
  useEffect(() => {
    if (!daFatura) return;
    const pedir = () => setPedido(true);
    window.addEventListener(EVENTO_EMITIR_NOTA, pedir);
    return () => window.removeEventListener(EVENTO_EMITIR_NOTA, pedir);
  }, [daFatura]);
  useEffect(() => {
    if (!pedido || !notas) return;
    setPedido(false);
    if (!atual) setAberto(true);
  }, [pedido, notas, atual]);
  // A situação, a linha do tempo e o próximo passo da fatura são do servidor: a nota que muda relê a página
  const situacao = notas ? notas.map((n) => `${n.id}:${n.status}`).join("|") : null;
  const anterior = useRef<string | null>(null);
  useEffect(() => {
    if (!daFatura || situacao === null) return;
    if (anterior.current !== null && anterior.current !== situacao) router.refresh();
    anterior.current = situacao;
  }, [daFatura, situacao, router]);
  const acompanhamento = useNotaNfe(atual, () => void carregar());
  return (
    <div className="space-y-3" data-nfe-origem={origem.tipo}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {origem.tipo === "ORCAMENTO" ? <h3 className="font-semibold text-ink">NF-e de produto</h3> : <span />}
        {notas && !atual && <Button size="sm" onClick={() => setAberto(true)} data-acao="abrir-emitir-nfe">Emitir NF-e</Button>}
      </div>
      {falhou && <ErroAoCarregar compacto oque="as NF-e" onTentar={() => void carregar()} />}
      {notas === null && !falhou && <p className="text-sm text-ink-muted">Carregando…</p>}
      {notas && !atual && !canceladas.length && <PrimeiraVez compacto frase={origem.tipo === "ORCAMENTO" ? "Nenhuma NF-e emitida para os produtos deste orçamento." : "Nenhuma NF-e emitida."} data-nfe-vazio />}
      {acompanhamento.nota && <ResultadoNfe {...acompanhamento} nota={acompanhamento.nota} />}
      {canceladas.length > 0 && (
        <ul className="space-y-1.5 border-t border-surface-border pt-3" data-nfe-canceladas>
          {canceladas.map((n) => (
            <li key={n.id} className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2"><SituacaoNfe status={n.status} /><span className="text-sm text-ink">{rotuloNumeroNfe(n.serie, n.numero)}</span></div>
              <SituacaoEventosNfe nota={n} />
              <BotoesArquivosNfe nota={n} podeEnviar={false} />
            </li>
          ))}
        </ul>
      )}
      <EmitirNfe origem={origem} aberto={aberto} onFechar={() => { setAberto(false); void carregar(); }} />
    </div>
  );
}

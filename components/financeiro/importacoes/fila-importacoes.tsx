"use client";

/**
 * IMPORTAÇÕES (21/12, paridade com o Conta Azul) — a fila única dos documentos de despesa e de receita: a lista à
 * esquerda (agrupada por quando chegou), o arquivo no centro e, ao lado, o lançamento a confirmar (o que foi lido, a
 * regra que casou e os campos para conferir antes de virar conta). O arquivo com vários lançamentos (um PDF com cinco
 * notas) lista cada um com a página dele, e a prévia abre nela. "Transformar em" troca o lado: receita ou despesa.
 * Seleção em lote: Criar lançamentos e Descartar (Restaurar, nos descartados). No celular: a lista; o documento abre
 * por cima, com Voltar.
 */
import { useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowDown, ArrowLeft, ArrowLeftRight, ArrowUp, Ban, ChevronDown, Download, FileText, Loader2, Paperclip, RotateCcw, ScanText, SquareSplitHorizontal, CheckCircle2, Upload, Wand2 } from "lucide-react";
import { CabecalhoLista } from "@/components/listagem/cabecalho-lista";
import { AbasSituacao } from "@/components/listagem/abas-situacao";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { InputData } from "@/components/ui/input-data";
import { Select } from "@/components/ui/select";
import { StatusPill } from "@/components/ui/status-pill";
import { confirmar, toast } from "@/components/ui/avisos";
import { SeletorCategoria } from "@/components/financeiro/seletor-categoria";
import { cn, formatarCpfCnpj, formatarData, formatarDataHora, formatarMoeda } from "@/lib/utils";
import { ABAS_FILA, LABEL_ORIGEM_FILA, MAX_ARQUIVOS_POR_ENVIO, TIPOS_FILTRO_FILA, agruparPorData, motivoNaoLancar, textoCriadas, textoDuplicada, tipoParaFiltro, type AbaFila, type MaisCamposLancamento, type OrigemFila } from "@/lib/importacoes/fila";
import { LABEL_LADO, MSG_SEM_RECEITA, outroLado, type LadoLancamento } from "@/lib/importacoes/lancamentos";
import { guardarRascunho, hrefFormularioCompleto } from "@/components/financeiro/lancamento/importado";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { ClienteCombobox } from "@/components/ui/cliente-combobox";
import type { DetalheFila, ItemFila, LancamentoFila, TelaFila } from "@/lib/importacoes/servidor";
import type { TelaCaixaEmail } from "@/lib/importacoes/email-server";
import { BotaoCaixaEmail } from "@/components/financeiro/importacoes/caixa-email";
import { AnexarEmConta } from "@/components/financeiro/importacoes/anexar-em-conta";
import { Automacoes } from "@/components/financeiro/conciliacao/janelas";
import { SeletorCadastro } from "@/components/cadastros/seletor-cadastro";
import { Modal } from "@/components/ui/modal";
import { LABELS_FORMA_PAGAMENTO } from "@/lib/utils";

/** O rótulo dos botões do documento: escondido no celular e na coluna estreita (tela larga, documento ao lado do lançamento) */
const SO_TEXTO_LARGO = "hidden sm:inline xl:hidden 2xl:inline";
const hrefDoc = (aba: AbaFila, id?: string | null, item?: string | null) => `/financeiro/importacoes?aba=${aba}${id ? `&doc=${id}` : ""}${item ? `&item=${item}` : ""}`;
const plural = (n: number, um: string, varios: string) => (n === 1 ? `1 ${um}` : `${n} ${varios}`);

/** O valor com a seta do lado (como na lista do Conta Azul): para cima entra, para baixo sai */
function Valor({ valor, lado }: { valor: number; lado: LadoLancamento | null }) {
  const Seta = lado === "RECEITA" ? ArrowUp : ArrowDown;
  return (
    <span className="inline-flex items-center gap-0.5 tabular-nums">
      {lado && <Seta className={cn("w-3.5 h-3.5", lado === "RECEITA" ? "text-ok" : "text-atrasado")} aria-label={LABEL_LADO[lado]} />}{formatarMoeda(valor)}
    </span>
  );
}

async function postar(url: string, corpo?: unknown) {
  const r = await fetch(url, { method: "POST", ...(corpo !== undefined ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) } : {}) });
  const d = await r.json().catch(() => ({}));
  return { ok: r.ok, d };
}

/* ───────── Enviar ───────── */

/**
 * Envia os arquivos para a fila e lê cada um (uma leitura por pedido). Devolve o id do primeiro recebido (ou repetido),
 * para a tela abrir nele.
 */
export async function enviarParaFila(arquivos: File[], aoLer?: (feitos: number, total: number) => void): Promise<string | null> {
  if (!arquivos.length) return null;
  if (arquivos.length > MAX_ARQUIVOS_POR_ENVIO) { toast(`Envie até ${MAX_ARQUIVOS_POR_ENVIO} arquivos por vez.`, "erro"); return null; }
  const form = new FormData();
  for (const a of arquivos) form.append("arquivo", a);
  let d: { recebidos?: { id: string }[]; repetidos?: { id: string }[]; recusados?: { nome: string; erro: string }[]; erro?: string };
  try {
    const r = await fetch("/api/contas-pagar/importacoes", { method: "POST", body: form });
    d = await r.json().catch(() => ({}));
    if (!r.ok) { toast(d.erro ?? "Não foi possível enviar os arquivos.", "erro"); return null; }
  } catch {
    toast("Sem conexão. Tente novamente.", "erro");
    return null;
  }
  const recebidos = d.recebidos ?? [];
  let lidos = 0;
  for (const [i, r] of recebidos.entries()) {
    aoLer?.(i, recebidos.length);
    const l = await postar(`/api/contas-pagar/importacoes/${r.id}/ler`).catch(() => ({ ok: false, d: {} }));
    if (l.ok && l.d.lido) lidos++;
  }
  const partes = [
    recebidos.length ? `${plural(recebidos.length, "documento recebido", "documentos recebidos")}${recebidos.length > lidos ? `, ${plural(recebidos.length - lidos, "para preencher à mão", "para preencher à mão")}` : ""}.` : "",
    d.repetidos?.length ? `${plural(d.repetidos.length, "já estava na fila", "já estavam na fila")}.` : "",
    d.recusados?.length ? `Não entrou: ${d.recusados.map((x) => `${x.nome} (${x.erro})`).join("; ")}` : "",
  ].filter(Boolean);
  toast(partes.join(" ") || "Nenhum arquivo entrou.", d.recusados?.length && !recebidos.length ? "erro" : undefined);
  return recebidos[0]?.id ?? d.repetidos?.[0]?.id ?? null;
}

function useEnvio(aba: AbaFila) {
  const router = useRouter();
  const [progresso, setProgresso] = useState<string | null>(null);
  async function enviar(arquivos: File[]) {
    if (!arquivos.length || progresso) return;
    setProgresso("Enviando…");
    try {
      const primeiro = await enviarParaFila(arquivos, (feitos, total) => setProgresso(total > 1 ? `Lendo ${feitos + 1} de ${total}…` : "Lendo…"));
      if (primeiro) router.push(hrefDoc(aba === "pendentes" ? aba : "pendentes", primeiro));
      router.refresh();
    } finally {
      setProgresso(null);
    }
  }
  return { enviar, progresso };
}

function BotaoEnviar({ aba }: { aba: AbaFila }) {
  const campo = useRef<HTMLInputElement>(null);
  const { enviar, progresso } = useEnvio(aba);
  return (
    <>
      <button type="button" className="btn-primary shrink-0 h-9 py-0" onClick={() => campo.current?.click()} disabled={!!progresso} data-enviar-documentos>
        {progresso ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Upload className="w-4 h-4" aria-hidden />}
        <span className="hidden sm:inline">{progresso ?? "Enviar documentos"}</span><span className="sm:hidden">{progresso ? "Lendo…" : "Enviar"}</span>
      </button>
      <input ref={campo} type="file" multiple hidden accept=".xml,.pdf,image/jpeg,image/png,image/webp,application/pdf,text/xml,application/xml"
        onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ""; void enviar(fs); }} data-campo-arquivos />
    </>
  );
}

/** A área de soltar arquivos (o "Clique aqui ou arraste arquivos para importar" do Conta Azul) */
function Soltar({ aba, grande }: { aba: AbaFila; grande?: boolean }) {
  const campo = useRef<HTMLInputElement>(null);
  const { enviar, progresso } = useEnvio(aba);
  const [sobre, setSobre] = useState(false);
  const soltar = (e: DragEvent) => { e.preventDefault(); setSobre(false); void enviar([...e.dataTransfer.files]); };
  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setSobre(true); }} onDragLeave={() => setSobre(false)} onDrop={soltar}
      className={cn("rounded-lg border-2 border-dashed text-center transition-colors", sobre ? "border-brand-500 bg-brand-50" : "border-surface-border bg-surface", grande ? "px-4 py-10" : "px-3 py-3")}
      data-soltar-arquivos
    >
      <button type="button" onClick={() => campo.current?.click()} disabled={!!progresso} className="inline-flex items-center gap-2 text-sm font-medium text-brand-700 hover:underline">
        {progresso ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Upload className="w-4 h-4" aria-hidden />}
        {progresso ?? "Escolha ou arraste os arquivos"}
      </button>
      {grande && <p className="mt-1 text-xs text-ink-muted">XML da nota, PDF ou foto do documento, até {MAX_ARQUIVOS_POR_ENVIO} por vez.</p>}
      <input ref={campo} type="file" multiple hidden accept=".xml,.pdf,image/jpeg,image/png,image/webp,application/pdf,text/xml,application/xml"
        onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ""; void enviar(fs); }} />
    </div>
  );
}

/* ───────── A tela ───────── */

type Resultados = { ok: boolean; lado?: LadoLancamento; erro?: string }[];

export function FilaImportacoes({ tela, podeLancar, podeReceita = false, abertoNoCelular, ajuda, caixaEmail }: {
  tela: TelaFila; podeLancar: boolean;
  /** Também pode criar conta a receber */
  podeReceita?: boolean;
  abertoNoCelular: boolean; ajuda?: ReactNode;
  /** A caixa de e-mail de entrada (só quando o servidor tem o recebimento configurado) */
  caixaEmail?: TelaCaixaEmail | null;
}) {
  const router = useRouter();
  const { aba, contagem, itens, selecionado } = tela;
  const [marcados, setMarcados] = useState<string[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [tipo, setTipo] = useState("");
  const [regras, setRegras] = useState(false);
  const tipos = useMemo(() => TIPOS_FILTRO_FILA.filter((t) => itens.some((i) => tipoParaFiltro(i.tipoDocumento) === t.id)), [itens]);
  // O filtro só vale enquanto o tipo existe na aba (lançar o último boleto não deixa a lista vazia)
  const tipoVale = tipos.some((t) => t.id === tipo) ? tipo : "";
  const mostrados = useMemo(() => (tipoVale ? itens.filter((i) => tipoParaFiltro(i.tipoDocumento) === tipoVale) : itens), [itens, tipoVale]);
  const grupos = useMemo(() => agruparPorData(mostrados), [mostrados]);
  const visiveis = mostrados.map((i) => i.id);
  const todos = marcados.length > 0 && visiveis.every((id) => marcados.includes(id));
  const marcar = (id: string) => setMarcados((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));

  async function emLote(acao: "lancar" | "descartar" | "restaurar") {
    if (!marcados.length) return;
    if (acao === "descartar" && !(await confirmar({ titulo: "Descartar documentos", mensagem: `Descartar ${plural(marcados.length, "documento", "documentos")}? Eles ficam em Descartados e podem voltar.`, confirmarTexto: "Descartar", perigo: true }))) return;
    setOcupado(true);
    try {
      const { ok, d } = await postar("/api/contas-pagar/importacoes/lote", { acao, ids: marcados });
      if (!ok) { toast(d.erro ?? "Não foi possível agora.", "erro"); return; }
      if (acao === "lancar") {
        const res = (d.resultados ?? []) as Resultados;
        toast(textoCriadas(res), res.some((x) => x.ok) ? undefined : "erro");
      } else {
        toast(acao === "descartar" ? `${plural(d.alterados ?? 0, "documento descartado", "documentos descartados")}.` : `${plural(d.alterados ?? 0, "documento voltou", "documentos voltaram")} para Pendentes.`);
      }
      setMarcados([]);
      router.refresh();
    } finally {
      setOcupado(false);
    }
  }

  const trocarAba = (a: AbaFila) => { setMarcados([]); setTipo(""); router.push(hrefDoc(a)); };

  return (
    <div className="space-y-4" data-fila-importacoes>
      <CabecalhoLista titulo="Importações" ajuda={ajuda} total={contagem.pendentes} novo={podeLancar ? <><button type="button" className="btn-secondary h-9 px-3 py-0" onClick={() => setRegras(true)} aria-label="Automações" title="Automações" data-abrir-automacoes><Wand2 className="w-4 h-4" aria-hidden /><span className="hidden sm:inline">Automações</span></button>{caixaEmail?.ligado && <BotaoCaixaEmail inicial={caixaEmail} />}<BotaoEnviar aba={aba} /></> : null} />
      <AbasSituacao rotulo="Situação dos documentos" abas={ABAS_FILA.map((a) => ({ id: a.id, label: a.rotulo }))} valor={aba} onChange={trocarAba} contagem={contagem} />

      {!itens.length ? (
        <div className="card p-6 space-y-4" data-fila-vazia>
          <p className="text-sm text-ink-muted text-center">
            {aba === "pendentes" ? "Nenhum documento pendente. Envie o PDF, a foto ou o XML e confira antes de lançar." : aba === "lancados" ? "Nenhum documento lançado ainda." : "Nenhum documento descartado."}
          </p>
          {podeLancar && aba === "pendentes" && <Soltar aba={aba} grande />}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[300px_minmax(0,1fr)] items-start">
          {/* A lista: no celular some quando um documento está aberto */}
          <section className={cn("card p-3 space-y-3", abertoNoCelular && "hidden lg:block")} aria-label="Documentos" data-lista-fila>
            {podeLancar && aba === "pendentes" && <Soltar aba={aba} />}
            {podeLancar && aba !== "lancados" && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-surface-border px-2 py-1.5 text-sm" data-barra-lote>
                <input type="checkbox" aria-label="Marcar todos" checked={todos} onChange={() => setMarcados(todos ? [] : visiveis)} />
                <span className="text-ink-muted flex-1 whitespace-nowrap">{marcados.length ? `${marcados.length} marcado${marcados.length > 1 ? "s" : ""}` : "Todos"}</span>
                {aba === "pendentes" ? (
                  <>
                    <button type="button" className="btn-secondary h-8 py-0 px-2.5 text-xs whitespace-nowrap" disabled={!marcados.length || ocupado} onClick={() => emLote("lancar")} data-lote-lancar>Criar lançamentos</button>
                    <button type="button" className="btn-ghost h-8 py-0 px-2 text-xs whitespace-nowrap" disabled={!marcados.length || ocupado} onClick={() => emLote("descartar")} data-lote-descartar>Descartar</button>
                  </>
                ) : (
                  <button type="button" className="btn-secondary h-8 py-0 text-xs" disabled={!marcados.length || ocupado} onClick={() => emLote("restaurar")} data-lote-restaurar>Restaurar</button>
                )}
              </div>
            )}
            {tipos.length > 1 && (
              <Select className="h-9 py-0 text-ink" value={tipoVale} onChange={(e) => { setTipo(e.target.value); setMarcados([]); }} aria-label="Tipo de documento" data-filtro-tipo>
                <option value="">Todos os tipos</option>
                {tipos.map((t) => <option key={t.id} value={t.id}>{t.rotulo}</option>)}
              </Select>
            )}
            {grupos.map((g) => (
              <div key={g.grupo} className="space-y-1.5">
                <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-ink-muted">{g.grupo}</h2>
                {g.itens.map((i) => <LinhaFila key={i.id} i={i} aba={aba} aberto={selecionado?.id === i.id} marcado={marcados.includes(i.id)} onMarcar={podeLancar && aba !== "lancados" ? () => marcar(i.id) : undefined} />)}
              </div>
            ))}
          </section>

          {selecionado ? (
            <div className={cn("grid grid-cols-1 gap-4 min-w-0 items-start xl:grid-cols-2", !abertoNoCelular && "hidden lg:grid")}>
              <Link href={hrefDoc(aba)} className="lg:hidden inline-flex items-center gap-1 text-sm text-brand-700" data-voltar-fila><ArrowLeft className="w-4 h-4" aria-hidden />Voltar à lista</Link>
              <DocumentoAberto key={`${selecionado.id}/${selecionado.lancamentoId}/${selecionado.lado}`} d={selecionado} aba={aba} podeLancar={podeLancar} podeReceita={podeReceita} />
            </div>
          ) : null}
        </div>
      )}
      {regras && (
        <Modal aberto onFechar={() => setRegras(false)} titulo="Automações" tamanho="lg">
          <Automacoes aberto deDocumentos onFechar={() => setRegras(false)} />
        </Modal>
      )}
    </div>
  );
}

function LinhaFila({ i, aba, aberto, marcado, onMarcar }: { i: ItemFila; aba: AbaFila; aberto: boolean; marcado: boolean; onMarcar?: () => void }) {
  return (
    <div className={cn("flex items-start gap-2 rounded-md border px-2.5 py-2", aberto ? "border-brand-500 bg-brand-50" : "border-surface-border bg-surface hover:bg-surface-alt")} data-item-fila={i.id}>
      {onMarcar && <input type="checkbox" className="mt-1" aria-label={`Marcar ${i.titulo}`} checked={marcado} onChange={onMarcar} />}
      <Link href={hrefDoc(aba, i.id)} className="min-w-0 flex-1" scroll={false}>
        <span className="block truncate text-sm font-medium text-ink">{i.titulo}</span>
        <span className="flex flex-wrap items-center gap-x-2 text-xs text-ink-muted">
          <span>{formatarData(i.criadoEm)}</span>
          {i.valor != null && <Valor valor={i.valor} lado={i.lado} />}
          {i.lancamentos > 1 && <span data-qtd-lancamentos>{i.lancamentos} lançamentos{i.situacao === "PENDENTE" && i.pendentes < i.lancamentos ? `, ${plural(i.pendentes, "pendente", "pendentes")}` : ""}</span>}
          {!i.lido && i.situacao === "PENDENTE" && <span className="text-atencao-texto">Preencher à mão</span>}
        </span>
      </Link>
    </div>
  );
}

/* ───────── O documento aberto ───────── */

function Previa({ d }: { d: DetalheFila }) {
  const url = `/api/contas-pagar/importacoes/${d.id}/arquivo`;
  // A prévia abre na página do lançamento (a chave remonta o visor: só trocar o #page não o move)
  if (d.tipo === "application/pdf") return <iframe key={d.pagina ?? 0} src={d.pagina ? `${url}#page=${d.pagina}` : url} title={d.nome} className="h-[480px] xl:h-[620px] w-full rounded-md border border-surface-border bg-white" data-previa-pdf />;
  if (d.tipo.startsWith("image/")) return <img src={url} alt={d.nome} className="max-h-[480px] w-full rounded-md border border-surface-border bg-white object-contain" data-previa-imagem />;
  const l = d.leitura;
  return (
    <div className="rounded-md border border-surface-border bg-surface-alt p-4 text-sm space-y-1" data-previa-xml>
      <p className="font-medium text-ink">XML da {l?.tipo === "NFSE" ? "NFS-e" : "NF-e"}{l?.numeroDocumento ? ` ${l.numeroDocumento}` : ""}</p>
      {l?.fornecedorNome && <p>{l.fornecedorNome}{l.fornecedorDocumento ? ` · ${formatarCpfCnpj(l.fornecedorDocumento)}` : ""}</p>}
      {l?.chaveNfe && <p className="font-mono text-xs break-all text-ink-muted">Chave {l.chaveNfe.replace(/(\d{4})/g, "$1 ").trim()}</p>}
    </div>
  );
}

/**
 * Os lançamentos de um arquivo com mais de um: cada linha abre o dela (e a página na prévia). Os marcados viram contas de
 * uma vez, trocam de lado ou são descartados.
 */
function LancamentosDoArquivo({ d, aba, podeLancar, podeReceita }: { d: DetalheFila; aba: AbaFila; podeLancar: boolean; podeReceita: boolean }) {
  const router = useRouter();
  const ids = (s: LancamentoFila["situacao"]) => d.lancamentos.flatMap((l) => (l.id && l.situacao === s ? [l.id] : []));
  const pendentes = ids("PENDENTE");
  // Pendentes primeiro; num arquivo sem nenhum, os descartados podem voltar
  const marcaveis = pendentes.length ? pendentes : ids("DESCARTADO");
  const [marcados, setMarcados] = useState<string[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const vale = marcados.filter((id) => marcaveis.includes(id));
  const todos = marcaveis.length > 0 && vale.length === marcaveis.length;

  async function acao(corpo: { acao: "lancar" | "descartar" | "restaurar" } | { acao: "transformar"; lado: LadoLancamento }) {
    if (corpo.acao === "descartar" && !(await confirmar({ titulo: "Descartar lançamentos", mensagem: `Descartar ${plural(vale.length, "lançamento", "lançamentos")} deste arquivo?`, confirmarTexto: "Descartar", perigo: true }))) return;
    if (corpo.acao === "lancar" && !(await confirmar({ titulo: "Criar lançamentos", mensagem: `Criar ${plural(vale.length, "conta", "contas")} com os dados lidos do arquivo?`, confirmarTexto: "Criar lançamentos" }))) return;
    setOcupado(true);
    try {
      const { ok, d: r } = await postar(`/api/contas-pagar/importacoes/${d.id}/lancamentos`, { ...corpo, ids: vale });
      if (!ok) { toast(r.erro ?? "Não foi possível agora.", "erro"); return; }
      if (corpo.acao === "lancar") {
        const res = (r.resultados ?? []) as Resultados;
        toast(textoCriadas(res), res.some((x) => x.ok) ? undefined : "erro");
        // Saiu tudo: a fila; sobrou algum: o mesmo arquivo, no próximo
        router.push(res.every((x) => x.ok) && vale.length === pendentes.length ? hrefDoc(aba) : hrefDoc(aba, d.id));
      } else {
        const n = r.alterados ?? 0;
        toast(corpo.acao === "transformar" ? `${plural(n, "lançamento virou", "lançamentos viraram")} ${LABEL_LADO[corpo.lado].toLowerCase()}.`
          : corpo.acao === "descartar" ? `${plural(n, "lançamento descartado", "lançamentos descartados")}.` : `${plural(n, "lançamento voltou", "lançamentos voltaram")} para Pendentes.`);
        if (corpo.acao === "descartar" && vale.length === pendentes.length) router.push(hrefDoc(aba));
      }
      setMarcados([]);
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setOcupado(false); }
  }

  return (
    <div className="space-y-2" data-lancamentos-do-arquivo>
      <h2 className="font-semibold text-ink">{d.lancamentos.length} lançamentos neste arquivo</h2>
      {podeLancar && marcaveis.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm" data-barra-lancamentos>
          <label className="inline-flex min-h-[36px] flex-1 items-center gap-2 whitespace-nowrap text-ink-muted">
            <input type="checkbox" checked={todos} onChange={() => setMarcados(todos ? [] : marcaveis)} />{vale.length ? plural(vale.length, "selecionado", "selecionados") : "Todos"}
          </label>
          {pendentes.length ? (
            <>
              {!vale.length ? <button type="button" className="btn-ghost h-9 px-2 py-0 text-xs" disabled data-transformar-em>Transformar em <ChevronDown className="w-4 h-4" aria-hidden /></button> : <MenuAcoes rotulo="Transformar em" ocupado={ocupado} dadosGatilho={{ "data-transformar-em": "" }}
                classeGatilho="btn-ghost h-9 px-2 py-0 text-xs" gatilho={<>Transformar em <ChevronDown className="w-4 h-4" aria-hidden /></>}>
                {(fechar) => (
                  <>
                    <ItemMenu id="em-receita" icone={ArrowUp} desabilitado={!podeReceita} motivo={podeReceita ? null : MSG_SEM_RECEITA} onClick={() => { fechar(); void acao({ acao: "transformar", lado: "RECEITA" }); }}>Receita</ItemMenu>
                    <ItemMenu id="em-despesa" icone={ArrowDown} onClick={() => { fechar(); void acao({ acao: "transformar", lado: "DESPESA" }); }}>Despesa</ItemMenu>
                  </>
                )}
              </MenuAcoes>}
              <button type="button" className="btn-ghost h-9 px-2 py-0 text-xs" disabled={!vale.length || ocupado} onClick={() => acao({ acao: "descartar" })} data-descartar-lancamentos>Descartar</button>
              <button type="button" className="btn-secondary h-9 px-3 py-0 text-xs" disabled={!vale.length || ocupado} onClick={() => acao({ acao: "lancar" })} data-criar-lancamentos>Criar lançamentos</button>
            </>
          ) : (
            <button type="button" className="btn-secondary h-9 px-3 py-0 text-xs" disabled={!vale.length || ocupado} onClick={() => acao({ acao: "restaurar" })} data-restaurar-lancamentos>Restaurar</button>
          )}
        </div>
      )}
      <ul className="divide-y divide-surface-border rounded-md border border-surface-border">
        {d.lancamentos.map((l, k) => (
          <li key={l.id ?? k} className={cn("flex items-start gap-2 px-2.5 py-2", l.id === d.lancamentoId ? "bg-brand-50" : "hover:bg-surface-alt")} data-lancamento={l.id ?? ""}>
            {podeLancar && l.id && marcaveis.includes(l.id) && (
              <input type="checkbox" className="mt-1" aria-label={`Marcar ${l.titulo}`} checked={vale.includes(l.id)} onChange={() => setMarcados(vale.includes(l.id!) ? vale.filter((x) => x !== l.id) : [...vale, l.id!])} />
            )}
            <Link href={hrefDoc(aba, d.id, l.id)} scroll={false} className="flex min-w-0 flex-1 items-start gap-3" aria-current={l.id === d.lancamentoId ? "true" : undefined}>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-ink">{l.titulo}</span>
                <span className="block text-xs text-ink-muted">{[l.pagina && `Página ${l.pagina}`, l.numero && `Nº ${l.numero}`, l.vencimento && `vence em ${formatarData(l.vencimento)}`].filter(Boolean).join(" · ") || "Sem página"}</span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-0.5 text-sm font-medium text-ink">
                {l.valor != null ? <Valor valor={l.valor} lado={l.lado} /> : <span className="text-xs text-atencao-texto">Sem valor</span>}
                {l.situacao === "LANCADO" && <StatusPill tom="ok" tamanho="sm">{l.conta?.numero ?? "Lançado"}</StatusPill>}
                {l.situacao === "DESCARTADO" && <StatusPill tom="previsto" tamanho="sm">Descartado</StatusPill>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function DocumentoAberto({ d, aba, podeLancar, podeReceita }: { d: DetalheFila; aba: AbaFila; podeLancar: boolean; podeReceita: boolean }) {
  const router = useRouter();
  const [f, setF] = useState(d.dados);
  const [mais, setMais] = useState<MaisCamposLancamento>({});
  const [maisAberto, setMaisAberto] = useState(false);
  const [anexando, setAnexando] = useState(false);
  const [ocupado, setOcupado] = useState<null | "lancar" | "ler" | "descartar" | "restaurar" | "transformar">(null);
  const pendente = d.situacao === "PENDENTE";
  const receita = d.lado === "RECEITA";
  const nomeDoLado = LABEL_LADO[d.lado].toLowerCase();
  const varios = d.lancamentos.length > 1;
  const bloqueio = (receita && !podeReceita ? MSG_SEM_RECEITA : null) ?? motivoNaoLancar({ situacao: d.situacao, lado: d.lado, ...f });
  // Depois de criar ou descartar: o próximo pendente do mesmo arquivo; sem nenhum, a fila
  const seguinte = hrefDoc(aba, d.lancamentos.some((x) => x.situacao === "PENDENTE" && x.id !== d.lancamentoId) ? d.id : null);
  const upd = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

  async function lancar() {
    const duplicada = d.duplicadas.length ? textoDuplicada(d.duplicadas[0]) : d.receitasDuplicadas[0];
    if (duplicada && !(await confirmar({ titulo: `Criar ${nomeDoLado}`, mensagem: `${duplicada} Criar a ${nomeDoLado} mesmo assim?`, confirmarTexto: `Criar ${nomeDoLado}` }))) return;
    setOcupado("lancar");
    try {
      const { ok, d: r } = await postar(`/api/contas-pagar/importacoes/${d.id}/lancar`, { descricao: f.descricao, valor: f.valor, vencimento: f.vencimento, categoriaId: f.categoriaId || null, ...mais, ...(receita && { clienteId: f.clienteId ?? null }), ...(d.lancamentoId && { lancamentoId: d.lancamentoId }) });
      if (!ok) { toast(r.erro ?? `Não foi possível criar a ${nomeDoLado}.`, "erro"); return; }
      toast(`Conta ${r.numero} criada, com o arquivo anexado.`);
      router.push(seguinte);
      router.refresh();
    } finally {
      setOcupado(null);
    }
  }
  async function transformar() {
    const lado = outroLado(d.lado);
    setOcupado("transformar");
    try {
      const { ok, d: r } = await postar(`/api/contas-pagar/importacoes/${d.id}/lancamentos`, { acao: "transformar", lado, ids: d.lancamentoId ? [d.lancamentoId] : [] });
      if (!ok) { toast(r.erro ?? "Não foi possível agora.", "erro"); return; }
      toast(`O lançamento virou ${LABEL_LADO[lado].toLowerCase()}.`);
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally {
      setOcupado(null);
    }
  }
  /** Parcelar, ratear ou repetir: o formulário completo, com o que já está na tela */
  function abrirCompleto() {
    guardarRascunho(d.id, d.lancamentoId, { ...f, ...mais });
    router.push(hrefFormularioCompleto(d.lado, d.id, d.lancamentoId));
  }
  async function simples(acao: "ler" | "descartar" | "restaurar") {
    setOcupado(acao);
    try {
      const { ok, d: r } = acao === "ler"
        ? await postar(`/api/contas-pagar/importacoes/${d.id}/ler`)
        : await postar("/api/contas-pagar/importacoes/lote", { acao, ids: [d.id] });
      if (!ok) { toast(r.erro ?? "Não foi possível agora.", "erro"); return; }
      if (acao === "ler") toast(r.lido ? "Documento lido. Confira os campos." : r.erro ?? "Não foi possível ler. Preencha à mão.", r.lido ? undefined : "erro");
      else toast(acao === "descartar" ? "Documento descartado." : "Documento voltou para Pendentes.");
      if (acao !== "ler") router.push(hrefDoc(aba));
      router.refresh();
    } finally {
      setOcupado(null);
    }
  }

  return (
    <>
      <section className="card p-4 space-y-3" data-documento-aberto={d.id}>
        <div className="flex flex-wrap items-start gap-2">
          <FileText className="mt-0.5 w-5 h-5 text-brand-700" aria-hidden />
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-semibold text-ink">{d.nome}</h2>
            <p className="text-xs text-ink-muted">{LABEL_ORIGEM_FILA[d.origem as OrigemFila] ?? "Recebido"}{d.remetente ? ` (${d.remetente})` : ""} em {formatarDataHora(d.criadoEm)}</p>
          </div>
          <a href={`/api/contas-pagar/importacoes/${d.id}/arquivo?baixar=1`} className="btn-ghost h-8 px-2 py-0 text-xs" aria-label="Baixar" title="Baixar" data-baixar-documento><Download className="w-4 h-4" aria-hidden /><span className={SO_TEXTO_LARGO}>Baixar</span></a>
          {podeLancar && pendente && (
            <button type="button" className="btn-ghost h-8 px-2 py-0 text-xs text-atrasado-texto" disabled={!!ocupado} onClick={() => simples("descartar")} aria-label="Descartar" title="Descartar" data-descartar-documento><Ban className="w-4 h-4" aria-hidden /><span className={SO_TEXTO_LARGO}>Descartar</span></button>
          )}
          {podeLancar && d.situacao === "DESCARTADO" && (
            <button type="button" className="btn-secondary h-8 py-0 text-xs" disabled={!!ocupado} onClick={() => simples("restaurar")} data-restaurar-documento><RotateCcw className="w-4 h-4" aria-hidden />Restaurar</button>
          )}
        </div>
        <Previa d={d} />
      </section>

      <section className="card p-4 space-y-4" data-confirmar-lancamento={d.lado}>
        {varios && <LancamentosDoArquivo d={d} aba={aba} podeLancar={podeLancar} podeReceita={podeReceita} />}
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-semibold text-ink flex-1">{pendente ? `Confira a ${nomeDoLado}` : LABEL_LADO[d.lado]}{varios && d.pagina ? ` da página ${d.pagina}` : ""}</h2>
          {pendente && podeLancar && (receita || podeReceita) && (
            <button type="button" className="btn-ghost h-9 px-2 py-0 text-xs" disabled={!!ocupado} onClick={transformar} data-transformar={outroLado(d.lado)}>
              {ocupado === "transformar" ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <ArrowLeftRight className="w-4 h-4" aria-hidden />}Transformar em {LABEL_LADO[outroLado(d.lado)].toLowerCase()}
            </button>
          )}
          {d.situacao === "LANCADO" && d.conta && (
            <Link href={d.conta.lado === "RECEITA" ? `/financeiro/contas-receber?conta=${d.conta.id}` : `/financeiro/contas-pagar/${d.conta.id}`} className="text-sm text-brand-700 hover:underline" data-conta-lancada>Conta {d.conta.numero}</Link>
          )}
          {d.situacao === "DESCARTADO" && <StatusPill tom="previsto">Descartado</StatusPill>}
        </div>

        {d.leituraErro && pendente && (
          <div className="flex flex-wrap items-start gap-2 rounded-md bg-atencao-claro p-3 text-sm text-atencao-texto" role="status" data-erro-leitura>
            <AlertTriangle className="mt-0.5 w-4 h-4 shrink-0" aria-hidden />
            <span className="flex-1">{d.leituraErro}</span>
            {podeLancar && (
              <button type="button" className="btn-ghost h-7 py-0 text-xs" disabled={!!ocupado} onClick={() => simples("ler")} data-ler-de-novo>
                {ocupado === "ler" ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden /> : <ScanText className="w-3.5 h-3.5" aria-hidden />}Ler de novo
              </button>
            )}
          </div>
        )}

        <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
          <div><dt className="text-xs text-ink-muted">{receita ? "Cliente no documento" : "Fornecedor"}</dt><dd className="text-ink" data-fornecedor-lido>
            {d.fornecedor ? d.fornecedor.nome : d.contraparte.nome ? `${d.contraparte.nome}${d.contraparte.documento ? ` (${formatarCpfCnpj(d.contraparte.documento)})` : ""}${receita ? "" : " · novo no cadastro"}` : "Não lido"}
          </dd></div>
          <div><dt className="text-xs text-ink-muted">Documento</dt><dd className="text-ink">
            {d.leitura ? [d.documento.numero ? `Nº ${d.documento.numero}` : null, d.documento.emissao ? `emitido em ${formatarData(d.documento.emissao)}` : null].filter(Boolean).join(", ") || "Sem número" : "Não lido"}
          </dd></div>
        </dl>

        {d.regra && (
          <p className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-0.5 text-xs text-brand-800" data-regra-aplicada>
            <Wand2 className="w-3.5 h-3.5" aria-hidden />Regra de automação: {d.regra.texto}
          </p>
        )}
        {pendente && [...d.duplicadas.map(textoDuplicada), ...d.receitasDuplicadas].map((x, k) => (
          <p key={k} className="flex items-start gap-2 text-sm text-atencao-texto" data-duplicada><AlertTriangle className="mt-0.5 w-4 h-4 shrink-0" aria-hidden />{x}</p>
        ))}
        {d.avisos.map((a, k) => <p key={k} className="flex items-start gap-2 text-sm text-atencao-texto"><AlertTriangle className="mt-0.5 w-4 h-4 shrink-0" aria-hidden />{a}</p>)}

        <div className="grid gap-3 sm:grid-cols-2">
          {receita && (
            <FormField label="Cliente" className="sm:col-span-2">
              <ClienteCombobox value={f.clienteId ?? ""} onChange={(v) => upd("clienteId", v || null)} disabled={!pendente || !podeLancar} soDoTipo nome="clienteId" />
            </FormField>
          )}
          <FormField label="Descrição" className="sm:col-span-2">
            <Input value={f.descricao} onChange={(e) => upd("descricao", e.target.value)} disabled={!pendente || !podeLancar} maxLength={500} data-campo-descricao />
          </FormField>
          <FormField label="Valor">
            <InputDinheiro valor={f.valor} onChange={(v) => upd("valor", v)} disabled={!pendente || !podeLancar} data-campo-valor />
          </FormField>
          <FormField label="Vencimento">
            <InputData value={f.vencimento ?? ""} onChange={(v) => upd("vencimento", v || null)} disabled={!pendente || !podeLancar} aria-label="Vencimento" />
          </FormField>
          <FormField label="Categoria" className="sm:col-span-2">
            <SeletorCategoria tipo={d.lado} valor={f.categoriaId} onChange={(v) => upd("categoriaId", v || null)} placeholder="Selecione…" vazio="Sem categoria" disabled={!pendente || !podeLancar} nome="categoriaId" />
            {pendente && d.categoriaDe && f.categoriaId === d.dados.categoriaId && (
              <p className="mt-1 text-xs text-ink-muted" data-categoria-sugerida>{d.categoriaDe === "regra" ? "Sugerida pela regra de automação." : receita ? "Sugerida pela última receita do cliente." : "Sugerida pela última despesa do fornecedor."}</p>
            )}
          </FormField>
        </div>

        {pendente && podeLancar && (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-x-4">
              <button type="button" onClick={() => setMaisAberto((v) => !v)} aria-expanded={maisAberto} className="inline-flex min-h-[36px] items-center gap-1 text-sm font-medium text-brand-700" data-mais-campos>
                <ChevronDown className={cn("w-4 h-4 transition-transform", maisAberto && "rotate-180")} aria-hidden />Mais campos
              </button>
              {(!receita || podeReceita) && (
                <button type="button" onClick={abrirCompleto} className="inline-flex min-h-[36px] items-center gap-1 text-sm font-medium text-brand-700" data-formulario-completo>
                  <SquareSplitHorizontal className="w-4 h-4" aria-hidden />Parcelar, ratear ou repetir
                </button>
              )}
            </div>
            {maisAberto && (
              <div className="mt-2 grid gap-3 sm:grid-cols-2" data-campos-extras>
                <FormField label="Competência">
                  <InputData value={(mais.competencia !== undefined ? mais.competencia : d.padroes.competencia ?? f.vencimento) ?? ""} onChange={(v) => setMais((m) => ({ ...m, competencia: v || null }))} aria-label="Competência" />
                </FormField>
                <FormField label="Forma de pagamento">
                  <Select value={mais.formaPagamento ?? ""} onChange={(e) => setMais((m) => ({ ...m, formaPagamento: (e.target.value || null) as MaisCamposLancamento["formaPagamento"] }))} data-campo-forma>
                    <option value="">Não informada</option>
                    {Object.entries(LABELS_FORMA_PAGAMENTO).map(([k, r]) => <option key={k} value={k}>{r}</option>)}
                  </Select>
                </FormField>
                <FormField label="Centro de custo">
                  <SeletorCadastro entidade="centros-custo" valor={mais.centroCustoId !== undefined ? mais.centroCustoId : d.padroes.centroCustoId} vazio="Sem centro de custo" onChange={(v) => setMais((m) => ({ ...m, centroCustoId: v || null }))} nome="centroCustoId" />
                </FormField>
                <FormField label="Conta">
                  <SeletorCadastro entidade="contas-bancarias" valor={mais.contaBancariaId !== undefined ? mais.contaBancariaId : d.padroes.contaBancariaId} vazio="Sem conta" onChange={(v) => setMais((m) => ({ ...m, contaBancariaId: v || null }))} nome="contaBancariaId" />
                </FormField>
              </div>
            )}
          </div>
        )}

        {pendente && podeLancar && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-surface-border pt-3">
            {bloqueio && <span className="text-sm text-ink-muted flex-1" data-motivo-lancar>{bloqueio}</span>}
            {!receita && <button type="button" className="btn-secondary max-sm:w-full" disabled={!!ocupado} onClick={() => setAnexando(true)} data-anexar-em-conta><Paperclip className="w-4 h-4" aria-hidden />Anexar a uma conta</button>}
            <button type="button" className="btn-primary max-sm:w-full" disabled={!!bloqueio || !!ocupado} onClick={lancar} title={bloqueio ?? undefined} data-criar-despesa>
              {ocupado === "lancar" ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <CheckCircle2 className="w-4 h-4" aria-hidden />}Criar {nomeDoLado}
            </button>
          </div>
        )}
      </section>
      {anexando && (
        <AnexarEmConta docId={d.id} lancamentoId={d.lancamentoId} aoFechar={() => setAnexando(false)}
          aoAnexar={(numero) => { setAnexando(false); toast(`Arquivo anexado à conta ${numero}.`); router.push(seguinte); router.refresh(); }} />
      )}
    </>
  );
}

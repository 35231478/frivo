"use client";

/**
 * IMPORTAÇÕES (21/12; auditoria de 23/12, linhas 252 a 259) — a fila única dos documentos, como no Conta Azul: as abas
 * Pendentes, Lançados, Descartados, Automações e Integrações; a lista dos arquivos à esquerda (agrupada por quando chegou,
 * com o filtro por tipo de documento) e o arquivo aberto com os lançamentos dele (documento-aberto.tsx). Um arquivo pode
 * trazer vários lançamentos. No celular: a lista; o documento abre por cima, com Voltar.
 */
import { useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowLeft, ArrowUp, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { CabecalhoLista } from "@/components/listagem/cabecalho-lista";
import { AbasSituacao } from "@/components/listagem/abas-situacao";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/avisos";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { ABAS_FILA, MAX_ARQUIVOS_POR_ENVIO, agruparPorData, type AbaFila } from "@/lib/importacoes/fila";
import { FILTROS_TIPO, TELAS_AJUSTE, type FiltroTipo, type TelaAjuste } from "@/lib/importacoes/tipos-lancamento";
import type { ItemFila, TelaFila } from "@/lib/importacoes/servidor";
import type { TelaCaixaEmail } from "@/lib/importacoes/email-server";
import { Automacoes } from "@/components/financeiro/conciliacao/configurar-conciliacao";
import { Integracoes } from "@/components/financeiro/importacoes/integracoes";
import { DocumentoAberto, MenuTransformar, acaoEmLote, plural, postar, type AcaoLote } from "@/components/financeiro/importacoes/documento-aberto";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { ImportarDadosClient } from "@/components/config/importar-dados-client";
import { Drawer } from "@/components/ui/drawer";
import { useModulos } from "@/components/providers/modulos-provider";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { ehPlanilha } from "@/lib/importacoes/fila";
import { planilhasDaCentral } from "@/lib/importacao/central";

const hrefDoc = (aba: AbaFila | TelaAjuste, id?: string | null, tipo?: FiltroTipo | null) => `/financeiro/importacoes?aba=${aba}${tipo ? `&tipo=${tipo}` : ""}${id ? `&doc=${id}` : ""}`;
const ABAS_DA_TELA = [...ABAS_FILA.map((a) => ({ id: a.id as AbaFila | TelaAjuste, label: a.rotulo as string })), ...TELAS_AJUSTE.map((t) => ({ id: t.id as AbaFila | TelaAjuste, label: t.rotulo as string }))];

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
    if (!r.ok) { toast(d.erro ?? "Não foi possível enviar os arquivos. Tente de novo.", "erro"); return null; }
  } catch {
    toast("Sem conexão. Tente de novo.", "erro");
    return null;
  }
  const recebidos = d.recebidos ?? [];
  let lidos = 0, varios = 0, sozinhos = 0;
  for (const [i, r] of recebidos.entries()) {
    aoLer?.(i, recebidos.length);
    const l = await postar(`/api/contas-pagar/importacoes/${r.id}/ler`);
    if (l.ok && l.d.lido) { lidos++; varios += l.d.lancamentos ?? 0; sozinhos += l.d.gravados ?? 0; }
  }
  const partes = [
    recebidos.length ? `${plural(recebidos.length, "documento recebido", "documentos recebidos")}${recebidos.length > lidos ? `, ${plural(recebidos.length - lidos, "para preencher à mão", "para preencher à mão")}` : ""}.` : "",
    varios ? `${varios} lançamentos no mesmo arquivo.` : "",
    sozinhos ? `${plural(sozinhos, "conta criada sozinha", "contas criadas sozinhas")} pela regra.` : "",
    d.repetidos?.length ? `${plural(d.repetidos.length, "já estava na fila", "já estavam na fila")}.` : "",
    d.recusados?.length ? `Não entrou: ${d.recusados.map((x) => `${x.nome} (${x.erro})`).join("; ")}` : "",
  ].filter(Boolean);
  toast(partes.join(" ") || "Nenhum arquivo entrou.", d.recusados?.length && !recebidos.length ? "erro" : undefined);
  return recebidos[0]?.id ?? d.repetidos?.[0]?.id ?? null;
}

/** `aoPlanilha`: a planilha solta aqui não é documento; abre o Por planilha, e os outros arquivos seguem para a fila */
function useEnvio(aba: AbaFila, aoPlanilha?: () => void) {
  const router = useRouter();
  const [progresso, setProgresso] = useState<string | null>(null);
  async function enviar(todos: File[]) {
    if (!todos.length || progresso) return;
    const arquivos = aoPlanilha ? todos.filter((a) => !ehPlanilha(a.name)) : todos;
    if (aoPlanilha && arquivos.length < todos.length) { toast("Planilha não entra como documento. Escolha o cadastro dela."); aoPlanilha(); }
    if (!arquivos.length) return;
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

/** A área de soltar arquivos (o "Escolha ou arraste arquivos para importar" do Conta Azul) */
function Soltar({ aba, grande, aoPlanilha }: { aba: AbaFila; grande?: boolean; aoPlanilha?: () => void }) {
  const campo = useRef<HTMLInputElement>(null);
  const { enviar, progresso } = useEnvio(aba, aoPlanilha);
  const [sobre, setSobre] = useState(false);
  const soltar = (e: DragEvent) => { e.preventDefault(); setSobre(false); void enviar([...e.dataTransfer.files]); };
  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setSobre(true); }} onDragLeave={() => setSobre(false)} onDrop={soltar}
      className={cn("rounded-lg border-2 border-dashed text-center transition-colors", sobre ? "border-primary-500 bg-primary-50" : "border-surface-border bg-surface", grande ? "px-4 py-10" : "px-3 py-3")}
      data-soltar-arquivos
    >
      <button type="button" onClick={() => campo.current?.click()} disabled={!!progresso} className="inline-flex items-center gap-2 text-sm font-medium text-primary-700 hover:underline">
        {progresso ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Upload className="w-4 h-4" aria-hidden />}
        {progresso ?? "Escolha ou arraste arquivos para importar"}
      </button>
      {grande && <p className="mt-1 text-xs text-ink-muted">PDF, foto ou XML da nota, até {MAX_ARQUIVOS_POR_ENVIO} por vez.</p>}
      <input ref={campo} type="file" multiple hidden accept=".xml,.pdf,image/jpeg,image/png,image/webp,application/pdf,text/xml,application/xml"
        onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ""; void enviar(fs); }} />
    </div>
  );
}

/* ───────── A tela ───────── */

export function FilaImportacoes({ tela, ajuste = null, podeLancar, podeReceber = false, abertoNoCelular, ajuda, caixaEmail = null, whatsapp = false, contaPadraoId = null, podePlanilha = false }: {
  tela: TelaFila;
  /** Automações ou Integrações abertas no lugar da fila */
  ajuste?: TelaAjuste | null;
  podeLancar: boolean;
  /** Pode criar receita (Contas a receber) */
  podeReceber?: boolean;
  abertoNoCelular: boolean; ajuda?: ReactNode;
  /** A caixa de e-mail de entrada (a aba Integrações) */
  caixaEmail?: TelaCaixaEmail | null;
  /** O WhatsApp da empresa está ligado */
  whatsapp?: boolean;
  /** A conta que o formulário da despesa e da receita já traz */
  contaPadraoId?: string | null;
  /** Mostra "Por planilha" (o Contador só vê). Cada planilha segue a permissão do seu cadastro */
  podePlanilha?: boolean;
}) {
  const router = useRouter();
  const { aba, contagem, itens, selecionado, lancamentos, filtro } = tela;
  const [marcados, setMarcados] = useState<string[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [criando, setCriando] = useState<string | null>(null);
  const [planilhas, setPlanilhas] = useState(false);
  const { pode } = usePermissoes();
  const modulos = useModulos();
  const aoPlanilha = podePlanilha && planilhasDaCentral(pode, modulos.tem).length > 0 ? () => setPlanilhas(true) : undefined;
  const grupos = useMemo(() => agruparPorData(itens), [itens]);
  const visiveis = itens.map((i) => i.id);
  // O item aberto é o do arquivo, mesmo quando o endereço traz outro lançamento dele
  const itemAberto = itens.find((i) => lancamentos.some((l) => i.ids.includes(l.id)))?.id ?? null;
  const comFormulario = !!criando && lancamentos.some((l) => l.id === criando && l.situacao === "PENDENTE");
  const vivos = marcados.filter((id) => visiveis.includes(id));
  const todos = vivos.length > 0 && vivos.length === visiveis.length;
  const marcar = (id: string) => setMarcados((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));

  async function emLote(acao: AcaoLote, para?: "RECEITA" | "DESPESA") {
    setOcupado(true);
    try {
      // Marcar o arquivo é marcar os lançamentos dele que estão nesta aba
      const ids = itens.filter((i) => vivos.includes(i.id)).flatMap((i) => i.ids);
      if (!(await acaoEmLote(acao, ids, para))) return;
      setMarcados([]);
      router.refresh();
    } finally {
      setOcupado(false);
    }
  }

  const ir = (a: AbaFila | TelaAjuste, tipo?: FiltroTipo | null) => { setMarcados([]); setCriando(null); router.push(hrefDoc(a, null, tipo)); };
  const fila = !itens.length && !filtro;

  return (
    <div className="space-y-4" data-fila-importacoes>
      <CabecalhoLista titulo="Importações" ajuda={ajuda} total={contagem.pendentes} novo={podeLancar ? <BotaoEnviar aba={aba} /> : null}
        maisAcoes={aoPlanilha && <button type="button" className="btn-secondary shrink-0 h-9 py-0" onClick={aoPlanilha} data-por-planilha><FileSpreadsheet className="w-4 h-4" aria-hidden /> Por planilha</button>} />
      <Drawer aberto={planilhas} onFechar={() => setPlanilhas(false)} titulo="Importar por planilha" tamanho="media"><ImportarDadosClient /></Drawer>
      <AbasSituacao rotulo="Situação dos documentos" abas={podeLancar ? ABAS_DA_TELA : ABAS_DA_TELA.slice(0, ABAS_FILA.length)} valor={ajuste ?? aba} onChange={ir} contagem={contagem} className="overflow-x-auto sm:w-fit" />

      {ajuste === "automacoes" ? <div className="card-padded" data-automacoes-documento><Automacoes aberto escopo="documento" /></div>
        : ajuste === "integracoes" ? <Integracoes caixaEmail={caixaEmail} whatsapp={whatsapp} />
        : fila ? (
        <div className="card p-6 space-y-4" data-fila-vazia>
          <PrimeiraVez
            frase={aba === "pendentes" ? "Nenhum documento pendente." : aba === "lancados" ? "Nenhum documento lançado." : "Nenhum documento descartado."}
            texto={aba === "pendentes" ? "Envie o PDF, a foto ou o XML e confira antes de lançar." : undefined}
          />
          {podeLancar && aba === "pendentes" && <Soltar aba={aba} grande aoPlanilha={aoPlanilha} />}
        </div>
      ) : (
        <div className={cn("grid gap-4 items-start", !comFormulario && "lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[300px_minmax(0,1fr)]")}>
          {/* A lista: some no celular com um documento aberto e, em qualquer tela, com o formulário ao lado do arquivo */}
          <section className={cn("card p-3 space-y-3 min-w-0", abertoNoCelular && "hidden lg:block", comFormulario && "hidden lg:hidden")} aria-label="Documentos" data-lista-fila>
            {podeLancar && aba === "pendentes" && <Soltar aba={aba} aoPlanilha={aoPlanilha} />}
            <Select value={filtro ?? ""} onChange={(e) => ir(aba, (e.target.value || null) as FiltroTipo | null)} aria-label="Filtrar por tipo de documento" data-filtro-tipo>
              <option value="">Todos os tipos de documento</option>
              {FILTROS_TIPO.map((f) => <option key={f.id} value={f.id}>{f.rotulo}</option>)}
            </Select>
            {podeLancar && aba !== "lancados" && (
              <div className="space-y-2 rounded-md border border-surface-border px-1.5 py-1.5 text-sm" data-barra-lote>
                <label className="flex items-center gap-2 text-ink-muted">
                  <input type="checkbox" aria-label="Marcar todos" checked={todos} onChange={() => setMarcados(todos ? [] : visiveis)} />
                  {plural(vivos.length, "registro selecionado", "registros selecionados")}
                </label>
                <div className="flex flex-wrap gap-1">
                  {aba === "pendentes" ? (
                    <>
                      <button type="button" className="btn-secondary h-8 py-0 px-2 text-xs whitespace-nowrap" disabled={!vivos.length || ocupado} onClick={() => emLote("lancar")} data-lote-lancar>Criar</button>
                      <MenuTransformar desabilitado={!vivos.length || ocupado} podeReceber={podeReceber} onEscolher={(t) => emLote("transformar", t)} />
                      <button type="button" className="btn-ghost h-8 py-0 px-2 text-xs whitespace-nowrap" disabled={!vivos.length || ocupado} onClick={() => emLote("descartar")} data-lote-descartar>Descartar</button>
                    </>
                  ) : (
                    <button type="button" className="btn-secondary h-8 py-0 text-xs" disabled={!vivos.length || ocupado} onClick={() => emLote("restaurar")} data-lote-restaurar>Restaurar</button>
                  )}
                </div>
              </div>
            )}
            {!itens.length && <SemResultado compacto frase="Nenhum documento deste tipo." onLimpar={() => ir(aba, null)} data-filtro-vazio />}
            {grupos.map((g) => (
              <div key={g.grupo} className="space-y-1.5">
                <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-ink-muted">{g.grupo}</h2>
                {g.itens.map((i) => <LinhaFila key={i.id} i={i} href={hrefDoc(aba, i.id, filtro)} aberto={itemAberto === i.id} marcado={vivos.includes(i.id)} onMarcar={podeLancar && aba !== "lancados" ? () => marcar(i.id) : undefined} />)}
              </div>
            ))}
          </section>

          {selecionado ? (
            <div className={cn("grid gap-4 min-w-0 items-start", comFormulario ? "lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]" : "xl:grid-cols-2", !abertoNoCelular && !comFormulario && "hidden lg:grid")}>
              <Link href={hrefDoc(aba, null, filtro)} className={cn("lg:hidden inline-flex items-center gap-1 text-sm text-primary-700", comFormulario && "hidden")} data-voltar-fila><ArrowLeft className="w-4 h-4" aria-hidden />Voltar à lista</Link>
              <DocumentoAberto key={itemAberto ?? selecionado.id} lancamentos={lancamentos} podeLancar={podeLancar} podeReceber={podeReceber} contaPadraoId={contaPadraoId} voltar={hrefDoc(aba, null, filtro)} criando={criando} onCriar={setCriando} />
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

function LinhaFila({ i, href, aberto, marcado, onMarcar }: { i: ItemFila; href: string; aberto: boolean; marcado: boolean; onMarcar?: () => void }) {
  return (
    <div className={cn("flex items-start gap-2 rounded-md border px-2.5 py-2", aberto ? "border-primary-500 bg-primary-50" : "border-surface-border bg-surface hover:bg-surface-alt")} data-item-fila={i.id}>
      {onMarcar && <input type="checkbox" className="mt-1" aria-label={`Marcar ${i.titulo}`} checked={marcado} onChange={onMarcar} />}
      <Link href={href} className="min-w-0 flex-1" scroll={false}>
        <span className="block truncate text-sm font-medium text-ink">{i.titulo}</span>
        <span className="flex flex-wrap items-center gap-x-2 text-xs text-ink-muted">
          <span>{formatarData(i.criadoEm)}</span>
          {i.ids.length > 1 && <span data-varios-lancamentos>{i.ids.length} lançamentos</span>}
          {i.ids.length === 1 && i.lido && (i.tipoLancamento === "RECEITA" ? <span className="inline-flex items-center gap-0.5 text-ok-texto"><ArrowUp className="w-3 h-3" aria-hidden />Receita</span> : <span className="inline-flex items-center gap-0.5"><ArrowDown className="w-3 h-3" aria-hidden />Despesa</span>)}
          {i.valor != null && <span className="tabular-nums">{formatarMoeda(i.valor)}</span>}
          {!i.lido && i.situacao === "PENDENTE" && <span className="text-atencao-texto">Preencher à mão</span>}
        </span>
      </Link>
    </div>
  );
}

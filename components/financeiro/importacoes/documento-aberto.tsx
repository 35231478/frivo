"use client";

/**
 * IMPORTAÇÕES › o arquivo aberto (auditoria de 23/12, linhas 255 a 259), como no Conta Azul: "Arquivo recebido" com a prévia
 * e, embaixo ou ao lado, os lançamentos que saíram dele. Cada um: Criar (o formulário inteiro ao lado do arquivo),
 * Anexar ao que o Frivo encontrou, Pesquisar lançamento, Transformar em receita ou despesa e Descartar. Com os marcados, o
 * mesmo em lote. "Criar" no lote usa o que foi lido, sem abrir o formulário.
 */
import { avisoVencimentoSemBanco } from "@/lib/financeiro/vencimento-banco";
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowDown, ArrowDownUp, ArrowUp, Ban, ChevronDown, Download, FileText, Loader2, Paperclip, Pencil, RotateCcw, ScanText, Search, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { confirmar, toast } from "@/components/ui/avisos";
import { useCadastro } from "@/components/cadastros/seletor-cadastro";
import { BuscarParaDocumento, SituacaoDoLancamento } from "@/components/financeiro/importacoes/buscar-lancamento";
import { FormularioDocumento } from "@/components/financeiro/importacoes/formulario-documento";
import { cn, formatarCpfCnpj, formatarData, formatarDataHora, formatarMoeda } from "@/lib/utils";
import { LABEL_ORIGEM_FILA, MSG_SEM_CLIENTE, textoDuplicada, type OrigemFila } from "@/lib/importacoes/fila";
import { ROTULO_LANCAMENTO, contraparteDaLeitura, type TipoLancamentoFila } from "@/lib/importacoes/tipos-lancamento";
import { enderecoComDetalhe, enderecoComPainel } from "@/lib/financeiro/detalhe-lancamento";
import type { DetalheFila } from "@/lib/importacoes/servidor";
import type { LancamentoParecido } from "@/lib/importacoes/parecidos-server";

const GATILHO = "inline-flex h-8 items-center gap-1 rounded-lg border border-surface-border bg-white px-2 text-xs font-medium text-ink whitespace-nowrap hover:bg-surface-alt disabled:opacity-50";
export const outroTipo = (t: TipoLancamentoFila): TipoLancamentoFila => (t === "RECEITA" ? "DESPESA" : "RECEITA");
export const plural = (n: number, um: string, varios: string) => (n === 1 ? `1 ${um}` : `${n} ${varios}`);
const SEM_RECEBER = "Sem permissão de Contas a receber. Fale com o administrador.";

export async function postar(url: string, corpo?: unknown) {
  const r = await fetch(url, { method: "POST", ...(corpo !== undefined ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) } : {}) }).catch(() => null);
  const d = r ? await r.json().catch(() => ({})) : { erro: "Sem conexão. Tente de novo." };
  return { ok: !!r?.ok, d };
}

export type AcaoLote = "lancar" | "descartar" | "restaurar" | "transformar";
const perguntarParecidos = (n: number) => confirmar({ titulo: "Criar", mensagem: `Já existe conta parecida para ${plural(n, "lançamento", "lançamentos")}. Criar mesmo assim?`, confirmarTexto: "Criar" });
/**
 * As ações em lote da fila, com a pergunta e o aviso; true = mudou alguma coisa. `mesmoAssim`: a pessoa já confirmou que
 * existe conta parecida; sem isso, o servidor separa os parecidos e a pergunta vem depois.
 */
export async function acaoEmLote(acao: AcaoLote, ids: string[], para?: TipoLancamentoFila, mesmoAssim = false): Promise<boolean> {
  if (!ids.length) return false;
  if (acao === "descartar" && !(await confirmar({ titulo: "Descartar", mensagem: `Descartar ${plural(ids.length, "lançamento", "lançamentos")}? Ficam em Descartados e podem voltar.`, confirmarTexto: "Descartar", perigo: true }))) return false;
  const { ok, d } = await postar("/api/contas-pagar/importacoes/lote", { acao, ids, ...(para && { para }), ...(mesmoAssim && { mesmoAssim }) });
  if (!ok) { toast(d.erro ?? "Não foi possível concluir. Tente de novo.", "erro"); return false; }
  const n = d.alterados ?? 0;
  if (acao === "lancar") {
    let res = (d.resultados ?? []) as { id: string; ok: boolean; erro?: string; parecido?: boolean }[];
    const parecidos = res.filter((x) => x.parecido).map((x) => x.id);
    if (parecidos.length && (await perguntarParecidos(parecidos.length))) {
      const de = await postar("/api/contas-pagar/importacoes/lote", { acao, ids: parecidos, mesmoAssim: true });
      const segunda = (de.ok ? de.d.resultados ?? [] : parecidos.map((id) => ({ id, ok: false, erro: de.d.erro ?? "Não foi possível concluir. Tente de novo." }))) as typeof res;
      res = [...res.filter((x) => !x.parecido), ...segunda];
    }
    const certos = res.filter((x) => x.ok).length, errados = res.filter((x) => !x.ok);
    toast(`${plural(certos, "conta criada", "contas criadas")}.${errados.length ? ` ${plural(errados.length, "ficou", "ficaram")} em Pendentes: ${[...new Set(errados.map((x) => x.erro))].join(" ")}` : ""}`, errados.length && !certos ? "erro" : undefined);
  } else if (acao === "transformar") toast(`${plural(n, "lançamento virou", "lançamentos viraram")} ${ROTULO_LANCAMENTO[para!].toLowerCase()}.`);
  else toast(acao === "descartar" ? `${plural(n, "lançamento descartado", "lançamentos descartados")}.` : `${plural(n, "lançamento voltou", "lançamentos voltaram")} para Pendentes.`);
  return true;
}

/** Transformar em ▾: receita ou despesa, para os marcados */
export function MenuTransformar({ desabilitado, podeReceber, onEscolher }: { desabilitado: boolean; podeReceber: boolean; onEscolher: (t: TipoLancamentoFila) => void }) {
  if (desabilitado) return <button type="button" className={GATILHO} disabled data-transformar>Transformar em<ChevronDown className="w-3.5 h-3.5" aria-hidden /></button>;
  return (
    <MenuAcoes rotulo="Transformar em" largura="min-w-44" classeGatilho={GATILHO} dadosGatilho={{ "data-transformar": "" }} gatilho={<>Transformar em<ChevronDown className="w-3.5 h-3.5" aria-hidden /></>}>
      {(fechar) => (
        <>
          <ItemMenu id="transformar-despesa" icone={ArrowDown} onClick={() => { fechar(); onEscolher("DESPESA"); }}>Despesa</ItemMenu>
          <ItemMenu id="transformar-receita" icone={ArrowUp} desabilitado={!podeReceber} motivo={podeReceber ? null : SEM_RECEBER} onClick={() => { fechar(); onEscolher("RECEITA"); }}>Receita</ItemMenu>
        </>
      )}
    </MenuAcoes>
  );
}

/** `pagina`: a prévia do PDF abre nela (a chave remonta o visor: só trocar o #page não o move) */
function Previa({ d, pagina }: { d: DetalheFila; pagina: number | null }) {
  const url = `/api/contas-pagar/importacoes/${d.id}/arquivo`;
  if (d.tipo === "application/pdf") return <iframe key={pagina ?? 0} src={pagina ? `${url}#page=${pagina}` : url} title={d.nome} className="h-[45vh] w-full xl:h-[620px] rounded-md border border-surface-border bg-white" data-previa-pdf />;
  if (d.tipo.startsWith("image/")) return <img src={url} alt={d.nome} className="max-h-[45vh] w-full xl:max-h-[620px] rounded-md border border-surface-border bg-white object-contain" data-previa-imagem />;
  const l = d.leitura;
  return (
    <div className="rounded-md border border-surface-border bg-surface-alt p-4 text-sm space-y-1" data-previa-xml>
      <p className="font-medium text-ink">XML da {l?.tipo === "NFSE" ? "NFS-e" : "NF-e"}{l?.numeroDocumento ? ` ${l.numeroDocumento}` : ""}</p>
      {l?.fornecedorNome && <p>{l.fornecedorNome}{l.fornecedorDocumento ? ` · ${formatarCpfCnpj(l.fornecedorDocumento)}` : ""}</p>}
      {l?.destinatarioNome && <p className="text-ink-muted">Para {l.destinatarioNome}{l.destinatarioDocumento ? ` · ${formatarCpfCnpj(l.destinatarioDocumento)}` : ""}</p>}
      {l?.chaveNfe && <p className="font-mono text-xs break-all text-ink-muted">Chave {l.chaveNfe.replace(/(\d{4})/g, "$1 ").trim()}</p>}
    </div>
  );
}

const hrefDaConta = (tipo: TipoLancamentoFila, id: string) => enderecoComDetalhe(tipo === "RECEITA" ? "/financeiro/contas-receber" : "/financeiro/contas-pagar", id);

export function DocumentoAberto({ lancamentos, podeLancar, podeReceber, contaPadraoId, voltar, criando, onCriar }: {
  lancamentos: DetalheFila[]; podeLancar: boolean; podeReceber: boolean; contaPadraoId: string | null;
  /** O endereço da lista (depois de resolver o último lançamento do arquivo) */
  voltar: string;
  /** O lançamento com o formulário aberto: a lista sai, para o arquivo e o formulário caberem lado a lado */
  criando: string | null;
  onCriar: (id: string | null) => void;
}) {
  const router = useRouter();
  const arquivo = lancamentos[0];
  const [ocupado, setOcupado] = useState(false);
  const [marcados, setMarcados] = useState<string[]>([]);
  const [buscando, setBuscando] = useState<DetalheFila | null>(null);
  const [pagina, setPagina] = useState<number | null>(null);
  const secaoDoArquivo = useRef<HTMLElement>(null);
  const pendentes = lancamentos.filter((l) => l.situacao === "PENDENTE").map((l) => l.id);
  const descartados = lancamentos.filter((l) => l.situacao === "DESCARTADO").map((l) => l.id);
  const vivos = marcados.filter((id) => pendentes.includes(id));
  const noFormulario = lancamentos.find((l) => l.id === criando && l.situacao === "PENDENTE") ?? null;

  /** A prévia na página do lançamento; no celular, ela fica acima dos cartões */
  function verPagina(n: number) {
    setPagina(n);
    secaoDoArquivo.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
  }
  /** Resolveu o último do arquivo: volta para a lista. Se ainda há lançamento, a tela só se atualiza */
  function resolvidos(ids: string[]) {
    setMarcados([]);
    if (pendentes.every((id) => ids.includes(id))) router.push(voltar);
    router.refresh();
  }
  async function lote(acao: AcaoLote, ids: string[], para?: TipoLancamentoFila) {
    setOcupado(true);
    try {
      if (!(await acaoEmLote(acao, ids, para))) return;
      if (acao === "descartar") resolvidos(ids);
      else { setMarcados([]); if (acao === "restaurar") router.push(voltar); router.refresh(); }
    } finally { setOcupado(false); }
  }
  async function ler() {
    setOcupado(true);
    try {
      const { ok, d } = await postar(`/api/contas-pagar/importacoes/${arquivo.id}/ler`);
      if (!ok) { toast(d.erro ?? "Não foi possível ler o documento. Tente de novo.", "erro"); return; }
      toast(d.lido ? (d.lancamentos ? `${d.lancamentos} lançamentos lidos. Confira.` : "Documento lido. Confira os campos.") : d.erro ?? "Não foi possível ler o documento. Preencha os campos.", d.lido ? undefined : "erro");
      router.refresh();
    } finally { setOcupado(false); }
  }
  async function anexar(doc: DetalheFila, l: LancamentoParecido, editar = false, usarValor = false) {
    setOcupado(true);
    try {
      const { ok, d } = await postar(`/api/contas-pagar/importacoes/${doc.id}/anexar`, { contaId: l.id, tipo: l.tipo, ...(usarValor && { usarValor }) });
      if (!ok) { toast(d.erro ?? "Não foi possível anexar. Tente de novo.", "erro"); return; }
      if (d.motivoValor) toast(`Boleto na conta ${l.numero}. O valor não mudou: ${d.motivoValor}`, "info");
      else if (d.valor != null) toast(`Boleto na conta ${l.numero}, agora de ${formatarMoeda(d.valor)}.`);
      else toast(d.boleto ? `Arquivo e boleto na conta ${l.numero}.` : `Arquivo anexado na conta ${l.numero}.`);
      setBuscando(null);
      if (editar) { router.push(enderecoComPainel(hrefDaConta(l.tipo, l.id), l.tipo === "RECEITA" ? "receber" : "pagar")); router.refresh(); return; }
      resolvidos([doc.id]);
    } finally { setOcupado(false); }
  }

  return (
    <>
      <section ref={secaoDoArquivo} className={cn("card p-4 space-y-3 min-w-0", noFormulario && "xl:sticky xl:top-4")} data-documento-aberto={arquivo.id}>
        <div className="flex flex-wrap items-start gap-2">
          <FileText className="mt-0.5 w-5 h-5 shrink-0 text-primary-700" aria-hidden />
          <div className="min-w-0 flex-1">
            <h2 className="text-xs font-medium text-ink-muted">Arquivo recebido</h2>
            <p className="truncate font-semibold text-ink" title={arquivo.nome}>{arquivo.nome}</p>
            <p className="text-xs text-ink-muted">{LABEL_ORIGEM_FILA[arquivo.origem as OrigemFila] ?? "Recebido"}{arquivo.remetente ? ` (${arquivo.remetente})` : ""} em {formatarDataHora(arquivo.criadoEm)}</p>
          </div>
          <a href={`/api/contas-pagar/importacoes/${arquivo.id}/arquivo?baixar=1`} className="btn-ghost h-8 px-2 py-0 text-xs" aria-label="Baixar" title="Baixar" data-baixar-documento><Download className="w-4 h-4" aria-hidden /></a>
          {podeLancar && !noFormulario && pendentes.length > 0 && (
            <button type="button" className="btn-ghost h-8 px-2 py-0 text-xs text-atrasado-texto" disabled={ocupado} onClick={() => lote("descartar", pendentes)} data-descartar-documento><Ban className="w-4 h-4" aria-hidden />Descartar</button>
          )}
          {podeLancar && descartados.length > 0 && !pendentes.length && (
            <button type="button" className="btn-secondary h-8 py-0 text-xs" disabled={ocupado} onClick={() => lote("restaurar", descartados)} data-restaurar-documento><RotateCcw className="w-4 h-4" aria-hidden />Restaurar</button>
          )}
        </div>
        <Previa d={arquivo} pagina={noFormulario?.leitura?.pagina ?? pagina} />
      </section>

      {noFormulario ? (
        <div className="min-w-0" data-formulario-documento={noFormulario.id}>
          <FormularioDocumento key={`${noFormulario.id}-${noFormulario.tipoLancamento}`} d={noFormulario} contaPadraoId={contaPadraoId} onVoltar={() => onCriar(null)} onCriada={() => { onCriar(null); resolvidos([noFormulario.id]); }} />
        </div>
      ) : (
        <section className="min-w-0 space-y-3" data-confirmar-lancamento>
          <h2 className="font-semibold text-ink">{pendentes.length ? (lancamentos.length > 1 ? `Confirme os ${lancamentos.length} lançamentos deste arquivo` : "Confirme o lançamento deste arquivo") : lancamentos.length > 1 ? "Lançamentos deste arquivo" : "Lançamento"}</h2>
          {arquivo.leituraErro && arquivo.situacao === "PENDENTE" && (
            <div className="flex flex-wrap items-start gap-2 rounded-md bg-atencao-claro p-3 text-sm text-atencao-texto" role="status" data-erro-leitura>
              <AlertTriangle className="mt-0.5 w-4 h-4 shrink-0" aria-hidden />
              <span className="flex-1">{arquivo.leituraErro}</span>
              {podeLancar && (
                <button type="button" className="btn-ghost h-7 py-0 text-xs" disabled={ocupado} onClick={ler} data-ler-de-novo>
                  {ocupado ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden /> : <ScanText className="w-3.5 h-3.5" aria-hidden />}Ler de novo
                </button>
              )}
            </div>
          )}
          {podeLancar && pendentes.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-md border border-surface-border bg-white px-3 py-2 text-sm" data-barra-lancamentos>
              <label className="flex basis-full items-center gap-2 whitespace-nowrap text-ink-muted 2xl:flex-1 2xl:basis-auto">
                <input type="checkbox" aria-label="Marcar todos os lançamentos" checked={vivos.length === pendentes.length} onChange={() => setMarcados(vivos.length === pendentes.length ? [] : pendentes)} />
                {plural(vivos.length, "lançamento selecionado", "lançamentos selecionados")}
              </label>
              <button type="button" className={GATILHO} disabled={!vivos.length || ocupado} onClick={async () => {
                // Sem abrir o formulário, o aviso de "já existe" precisa aparecer aqui
                const parecidos = lancamentos.filter((l) => vivos.includes(l.id) && l.encontrados.length).length;
                if (parecidos && !(await perguntarParecidos(parecidos))) return;
                setOcupado(true);
                try { if (await acaoEmLote("lancar", vivos, undefined, parecidos > 0)) { setMarcados([]); router.refresh(); } } finally { setOcupado(false); }
              }} data-lancar-marcados>Criar</button>
              <MenuTransformar desabilitado={!vivos.length || ocupado} podeReceber={podeReceber} onEscolher={(t) => lote("transformar", vivos, t)} />
              <button type="button" className={cn(GATILHO, "text-atrasado-texto")} disabled={!vivos.length || ocupado} onClick={() => lote("descartar", vivos)} data-descartar-marcados>Descartar</button>
            </div>
          )}
          {lancamentos.map((l) => (
            <CartaoLancamento key={l.id} d={l} onVerPagina={arquivo.tipo === "application/pdf" && lancamentos.length > 1 ? verPagina : null} podeLancar={podeLancar} podeReceber={podeReceber} ocupado={ocupado} marcado={vivos.includes(l.id)}
              onMarcar={() => setMarcados((m) => (m.includes(l.id) ? m.filter((x) => x !== l.id) : [...m, l.id]))}
              onCriar={() => onCriar(l.id)} onBuscar={() => setBuscando(l)} onAnexar={(p, editar, usarValor) => anexar(l, p, editar, usarValor)} onLote={(acao, para) => lote(acao, [l.id], para)} />
          ))}
        </section>
      )}
      {buscando && <BuscarParaDocumento inicial={{ tipo: buscando.tipoLancamento, valor: buscando.dados.valor, titulo: buscando.dados.descricao || buscando.nome }}
        podeReceber={podeReceber} ocupado={ocupado} onFechar={() => setBuscando(null)} onAnexar={(p) => anexar(buscando, p)} />}
    </>
  );
}

function CartaoLancamento({ d, onVerPagina, podeLancar, podeReceber, ocupado, marcado, onMarcar, onCriar, onBuscar, onAnexar, onLote }: {
  d: DetalheFila; onVerPagina: ((pagina: number) => void) | null; podeLancar: boolean; podeReceber: boolean; ocupado: boolean; marcado: boolean;
  onMarcar: () => void; onCriar: () => void; onBuscar: () => void; onAnexar: (l: LancamentoParecido, editar?: boolean, usarValor?: boolean) => void; onLote: (acao: AcaoLote, para?: TipoLancamentoFila) => void;
}) {
  const categorias = useCadastro("categorias-financeiras");
  const receita = d.tipoLancamento === "RECEITA", pendente = d.situacao === "PENDENTE", l = d.leitura;
  const lido = l ? contraparteDaLeitura(l, d.tipoLancamento) : null;
  const cadastro = d.cliente ?? d.fornecedor;
  const semReceber = receita && !podeReceber;
  const categoria = categorias.itens.find((c) => c.id === d.dados.categoriaId)?.nome;
  const fatos: [string, string][] = [
    [receita ? "Cliente" : "Fornecedor", cadastro?.nome ?? (lido?.nome ? `${lido.nome}${lido.documento ? ` (${formatarCpfCnpj(lido.documento)})` : ""} · novo no cadastro` : "Não lido")],
    ["Documento", l ? [l.numeroDocumento ? `Nº ${l.numeroDocumento}` : null, l.dataEmissao ? `emitido em ${formatarData(l.dataEmissao)}` : null].filter(Boolean).join(", ") || "Sem número" : "Não lido"],
    ["Vencimento", d.dados.vencimento ? [formatarData(d.dados.vencimento), pendente && !receita ? avisoVencimentoSemBanco(d.dados.vencimento) : null].filter(Boolean).join(". ") : "Não lido"],
    ["Categoria", categoria ?? (d.dados.categoriaId ? "…" : "Sem categoria")],
  ];
  return (
    <article className={cn("card p-4 space-y-3", marcado && "border-primary-500")} data-lancamento-fila={d.id} data-tipo={d.tipoLancamento}>
      <div className="flex items-start gap-2.5">
        {pendente && podeLancar && <input type="checkbox" className="mt-1" aria-label={`Marcar ${d.dados.descricao || d.nome}`} checked={marcado} onChange={onMarcar} />}
        <span className={cn("mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full", receita ? "bg-ok-claro text-ok-texto" : "bg-atrasado-claro text-atrasado-texto")} title={ROTULO_LANCAMENTO[d.tipoLancamento]}>
          {receita ? <ArrowUp className="w-3.5 h-3.5" aria-hidden /> : <ArrowDown className="w-3.5 h-3.5" aria-hidden />}<span className="sr-only">{ROTULO_LANCAMENTO[d.tipoLancamento]}</span>
        </span>
        <div className="min-w-0 flex-1">
          <p className="break-words text-sm font-medium text-ink" data-descricao-lancamento>{d.dados.descricao || "Sem descrição"}</p>
          {onVerPagina && l?.pagina && <button type="button" className="mt-0.5 text-xs text-primary-700 hover:underline" title="Ver no arquivo" onClick={() => onVerPagina(l.pagina!)} data-ver-pagina={l.pagina}>Página {l.pagina}</button>}
          {!pendente && <p className="mt-0.5 text-xs text-ink-muted" data-gravado-por>{d.situacao === "DESCARTADO" ? "Descartado" : d.gravadoPorRegra ? `Criado pela regra ${d.gravadoPorRegra}` : d.anexado ? "Anexado a uma conta que já existia" : "Conta criada"}</p>}
        </div>
        <p className="whitespace-nowrap font-semibold tabular-nums text-ink" data-valor-lancamento>{d.dados.valor != null ? formatarMoeda(d.dados.valor) : "Sem valor"}</p>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        {fatos.map(([rotulo, valor]) => <div key={rotulo} className="min-w-0"><dt className="text-xs text-ink-muted">{rotulo}</dt><dd className="break-words text-ink" {...(rotulo === "Fornecedor" || rotulo === "Cliente" ? { "data-fornecedor-lido": "" } : {})}>{valor}</dd></div>)}
      </dl>
      {d.regra && pendente && (
        <p className="inline-flex items-center gap-1.5 rounded-full bg-primary-50 px-2.5 py-0.5 text-xs text-primary-800" data-regra-aplicada><Wand2 className="w-3.5 h-3.5" aria-hidden />Regra de automação: {d.regra.texto}</p>
      )}
      {d.duplicadas.map((x, k) => <Aviso key={k} marca="duplicada">{textoDuplicada(x)}</Aviso>)}
      {pendente && d.avisos.map((a, k) => <Aviso key={k}>{a}</Aviso>)}

      {pendente && d.encontrados.length > 0 && (
        <div className="rounded-md border border-acento/30 bg-acento-claro p-3 space-y-2" data-encontramos>
          <p className="text-sm font-medium text-ink">{d.encontrados.length > 1 ? "Encontramos lançamentos parecidos" : "Encontramos um lançamento parecido"}</p>
          {d.encontrados.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm" data-encontrado={p.id}>
              <div className="min-w-0 flex-1 basis-48">
                <Link href={hrefDaConta(p.tipo, p.id)} target="_blank" className="block truncate font-medium text-ink hover:underline">{p.descricao}</Link>
                <span className="flex flex-wrap items-center gap-x-2 text-xs text-ink-muted"><span>{p.numero}</span>{p.vencimento && <span>vence {formatarData(p.vencimento)}</span>}<span className="tabular-nums">{formatarMoeda(p.valor)}</span><SituacaoDoLancamento l={p} /></span>
                {p.diferenca != null && <span className="block text-xs text-atencao-texto" data-valor-diferente>O boleto tem {formatarMoeda(Math.abs(p.diferenca))} a {p.diferenca > 0 ? "mais" : "menos"}</span>}
              </div>
              {podeLancar && (
                <span className="flex flex-wrap gap-2">
                  {p.diferenca != null && <button type="button" className={GATILHO} disabled={ocupado} onClick={() => onAnexar(p, false, true)} data-usar-valor={p.id}><Paperclip className="w-3.5 h-3.5" aria-hidden />Anexar com o valor do boleto</button>}
                  <button type="button" className={GATILHO} disabled={ocupado || semReceber} onClick={() => onAnexar(p)} data-anexar={p.id}><Paperclip className="w-3.5 h-3.5" aria-hidden />Anexar</button>
                  {p.emAberto > 0 && p.diferenca == null && <button type="button" className={GATILHO} disabled={ocupado || semReceber} onClick={() => onAnexar(p, true)} data-anexar-editar={p.id}><Pencil className="w-3.5 h-3.5" aria-hidden />Anexar e informar {receita ? "recebimento" : "pagamento"}</button>}
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {pendente && podeLancar && (
        <div className="flex flex-wrap items-center gap-2 border-t border-surface-border pt-3">
          {d.bloqueio && d.bloqueio !== MSG_SEM_CLIENTE && <span className="basis-full text-xs text-ink-muted" data-motivo-lancar>{d.bloqueio} Complete no formulário.</span>}
          <Button size="sm" disabled={ocupado || semReceber} title={semReceber ? SEM_RECEBER : undefined} onClick={onCriar} data-criar-despesa>Criar {receita ? "receita" : "despesa"}</Button>
          <Button size="sm" variant="outline" disabled={ocupado || semReceber} title={semReceber ? SEM_RECEBER : undefined} onClick={onBuscar} data-buscar><Search className="w-4 h-4" aria-hidden /><span>Pesquisar<span className="hidden sm:inline"> lançamento</span></span></Button>
          <span className="ml-auto">
            <MenuAcoes rotulo="Ações do lançamento" largura="min-w-56" classeGatilho={GATILHO} gatilho={<>Ações<ChevronDown className="w-3.5 h-3.5" aria-hidden /></>} dadosGatilho={{ "data-acoes-lancamento": d.id }}>
              {(fechar) => (
                <>
                  <ItemMenu id="transformar" icone={ArrowDownUp} desabilitado={!receita && !podeReceber} motivo={!receita && !podeReceber ? SEM_RECEBER : null} onClick={() => { fechar(); onLote("transformar", outroTipo(d.tipoLancamento)); }}>Transformar em {ROTULO_LANCAMENTO[outroTipo(d.tipoLancamento)].toLowerCase()}</ItemMenu>
                  <ItemMenu id="descartar" icone={Ban} perigo onClick={() => { fechar(); onLote("descartar"); }}>Descartar</ItemMenu>
                </>
              )}
            </MenuAcoes>
          </span>
        </div>
      )}
      {d.situacao === "LANCADO" && (d.conta
        ? <Link href={hrefDaConta(d.conta.tipo ?? "DESPESA", d.conta.id)} className="inline-block text-sm text-primary-700 hover:underline" data-conta-lancada>Conta {d.conta.numero}</Link>
        : <p className="flex flex-wrap items-center gap-2 text-sm text-ink-muted" data-conta-excluida>A conta foi excluída depois.{podeLancar && <button type="button" className={GATILHO} disabled={ocupado} onClick={() => onLote("restaurar")} data-voltar-pendentes><RotateCcw className="w-3.5 h-3.5" aria-hidden />Voltar para Pendentes</button>}</p>)}
    </article>
  );
}

const Aviso = ({ children, marca }: { children: React.ReactNode; marca?: string }) => (
  <p className="flex items-start gap-2 text-sm text-atencao-texto" {...(marca && { [`data-${marca}`]: "" })}><AlertTriangle className="mt-0.5 w-4 h-4 shrink-0" aria-hidden />{children}</p>
);

"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, Printer, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { Dica } from "@/components/ui/dica";
import { neutro } from "@/lib/ui/tokens";
import { ALVO_TOQUE } from "@/lib/listas/alvo-toque";
import { cn, formatarMoeda } from "@/lib/utils";
import { retangulosEan13 } from "@/lib/produtos/ean";
import {
  CAMPOS_ETIQUETA, CHAVES_TAMANHO_ETIQUETA, etiquetasPorFolha, hrefImpressaoGuardada, MAX_COPIAS_ETIQUETA, modeloDosDados, MODELOS_ETIQUETA, quantasDoProduto, ROTULO_CAMPO_ETIQUETA,
  TAMANHOS_ETIQUETA_PRODUTO, type CampoEtiqueta, type ConfigEtiqueta, type DadosEtiqueta, type TamanhoEtiquetaProduto,
} from "@/lib/produtos/etiqueta";
import { confirmar, toast } from "@/components/ui/avisos";

export interface EtiquetaProduto {
  id: string; nome: string; codigo: string | number | null; preco: number | null; unidade: string;
  local: string | null; gtin: string | null; ean13: string | null;
}

export interface ImpressaoGuardada { id: string; nome: string; quando: string; autor: string | null; produtos: number; apaga: boolean }
const AJUDA = "A prévia mostra o tamanho real. Na folha A4, imprimir em 100%, sem ajustar à página. O código de barras sai no produto com EAN-13 válido.";

/** O EAN-13 vai de 80% a 200% do tamanho de referência (37,3 mm): fica em até 5,6 cm (150%), no meio da faixa */
const LARGURA_MAX_EAN_CM = 5.6;

/** O código de barras EAN-13 em SVG (95 módulos + margem), com os números embaixo */
function CodigoBarras({ ean, alturaCm }: { ean: string; alturaCm: number }) {
  return (
    <div style={{ maxWidth: `${LARGURA_MAX_EAN_CM}cm` }}>
      <svg viewBox="-9 0 113 23" preserveAspectRatio="none" style={{ width: "100%", height: `${alturaCm - 0.3}cm`, display: "block" }} aria-label={`Código de barras ${ean}`} data-ean={ean}>
        {retangulosEan13(ean).map((r) => <rect key={r.x} x={r.x} y={0} width={r.w} height={23} fill="currentColor" />)}
      </svg>
      {/* Fora do desenho: dentro dele os números esticavam junto com as barras */}
      <div style={{ height: "0.3cm", lineHeight: "0.32cm", fontSize: 9, textAlign: "center", letterSpacing: "0.08em", fontVariantNumeric: "tabular-nums" }}>{ean}</div>
    </div>
  );
}

/** A etiqueta em tamanho real (na folha, na prévia e no modelo do formato) */
function Etiqueta({ e, w, h, dados, empresa, solta = true }: { e: EtiquetaProduto; w: number; h: number; dados: DadosEtiqueta; empresa: string; /** Avulsa: com a borda de recorte */ solta?: boolean }) {
  const fonte = w <= 5 ? 8 : w <= 7 ? 9.5 : h < 4 ? 10.5 : 12;
  return (
    <div className="etiqueta-produto" data-etiqueta-produto={e.id}
      style={{
        width: `${w}cm`, height: `${h}cm`, border: solta ? `1px solid ${neutro.borda}` : undefined, borderRadius: 4, padding: solta ? "0.15cm 0.2cm" : "0.2cm 0.35cm",
        display: "flex", flexDirection: "column", justifyContent: "space-between", overflow: "hidden", breakInside: "avoid", boxSizing: "border-box",
        fontSize: fonte, lineHeight: 1.2, background: neutro.superficie, color: neutro.texto,
      }}>
      {/* Sempre a altura do nome em duas linhas: o preço e o código de barras ficam no mesmo lugar em todas as etiquetas */}
      <div style={{ minWidth: 0, minHeight: dados.empresa && empresa ? "4.4em" : "3.45em" }}>
        {dados.empresa && empresa && <div style={{ fontSize: fonte * 0.8, color: neutro.secundario, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{empresa}</div>}
        <div style={{ fontWeight: 700, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{e.nome}</div>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 4, color: neutro.secundario, fontSize: fonte * 0.85 }}>
          <span>{dados.codigo && e.codigo != null ? `Cód. ${e.codigo}` : ""}{dados.unidade ? `${dados.codigo && e.codigo != null ? " · " : ""}${e.unidade}` : ""}</span>
          {dados.local && e.local && <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{e.local}</span>}
        </div>
      </div>
      {dados.preco && <div style={{ fontWeight: 800, fontSize: fonte * 1.5 }} data-preco-etiqueta>{e.preco != null ? formatarMoeda(e.preco) : "—"}</div>}
      {dados.barras && (e.ean13
        ? <CodigoBarras ean={e.ean13} alturaCm={Math.min(1.4, h * 0.34)} />
        : e.gtin ? <div style={{ fontVariantNumeric: "tabular-nums", fontSize: fonte * 0.85 }}>{e.gtin}</div> : null)}
    </div>
  );
}

const MODELO: EtiquetaProduto = { id: "modelo", nome: "Filtro de ar 9.000 BTU", codigo: "FIL-09", preco: 49.9, unidade: "un", local: null, gtin: "7891234567895", ean13: "7891234567895" };

/** As impressões guardadas: abrir de novo ou apagar */
function Guardadas({ itens, atual }: { itens: ImpressaoGuardada[]; atual?: string }) {
  const router = useRouter();
  async function apagar(g: ImpressaoGuardada) {
    if (!(await confirmar({ titulo: "Excluir impressão", mensagem: `Excluir “${g.nome}” das impressões guardadas? Os produtos não mudam.`, confirmarTexto: "Excluir", perigo: true }))) return;
    const r = await fetch(`/api/etiquetas-produto/${g.id}`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) { toast("Não foi possível excluir a impressão.", "erro"); return; }
    toast("Impressão excluída.");
    router.refresh();
  }
  if (!itens.length) return null;
  return (
    <section className="bg-white rounded-card border border-surface-border" data-impressoes-guardadas>
      <h2 className="px-4 py-3 text-sm font-medium text-ink border-b border-surface-linha">Impressões guardadas</h2>
      <ul className="divide-y divide-surface-linha max-h-72 overflow-y-auto">
        {itens.map((g) => (
          <li key={g.id} className="flex items-center gap-3 px-4 py-2" data-impressao={g.id}>
            <div className="min-w-0 flex-1">
              <Link href={hrefImpressaoGuardada(g.id)} className="text-sm text-acento hover:underline block truncate" aria-current={g.nome === atual ? "true" : undefined}>{g.nome}</Link>
              <p className="text-xs text-ink-muted">{g.quando} · {g.produtos} {g.produtos === 1 ? "produto" : "produtos"}{g.autor ? ` · ${g.autor}` : ""}</p>
            </div>
            {g.apaga && <button type="button" onClick={() => void apagar(g)} className={cn(ALVO_TOQUE, "p-2 text-ink-muted hover:text-atrasado")} aria-label={`Excluir a impressão ${g.nome}`}><Trash2 className="w-4 h-4" aria-hidden /></button>}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function EtiquetasProdutoClient({ etiquetas, empresa, voltar, inicial = null, nomeInicial = "", guardadas = [] }: {
  etiquetas: EtiquetaProduto[]; empresa: string; voltar: string;
  /** A impressão guardada que foi aberta */
  inicial?: ConfigEtiqueta | null; nomeInicial?: string; guardadas?: ImpressaoGuardada[];
}) {
  const router = useRouter();
  const [tamanho, setTamanho] = useState<TamanhoEtiquetaProduto>(inicial?.tamanho ?? "a4-21");
  // Como no Conta Azul: a mesma quantidade para todos ou uma para cada produto
  const [porProduto, setPorProduto] = useState(inicial?.porProduto ?? false);
  const [copias, setCopias] = useState(String(inicial?.copias ?? 1));
  const [quantidades, setQuantidades] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(inicial?.quantidades ?? {}).map(([k, v]) => [k, String(v)])));
  const [dados, setDados] = useState<DadosEtiqueta>(inicial?.dados ?? { ...MODELOS_ETIQUETA[2].dados });
  const [nome, setNome] = useState(nomeInicial);
  const [guardando, setGuardando] = useState(false);
  const toggle = (k: CampoEtiqueta) => setDados((d) => ({ ...d, [k]: !d[k] }));
  const t = TAMANHOS_ETIQUETA_PRODUTO[tamanho];
  const conta = { porProduto, copias: Number(copias), quantidades: Object.fromEntries(Object.entries(quantidades).map(([k, v]) => [k, Number(v)])) };
  const folha = etiquetas.flatMap((e) => Array.from({ length: quantasDoProduto(conta, e.id) }, (_, i) => ({ ...e, chave: `${e.id}-${i}` })));
  const porFolha = etiquetasPorFolha(tamanho);
  const paginas = porFolha ? Array.from({ length: Math.ceil(folha.length / porFolha) }, (_, i) => folha.slice(i * porFolha, (i + 1) * porFolha)) : [];
  const modelo = modeloDosDados(dados);

  async function guardar() {
    if (!nome.trim()) { toast("Informar o nome da impressão.", "erro"); return; }
    setGuardando(true);
    const config: ConfigEtiqueta = {
      ids: etiquetas.map((e) => e.id), tamanho, dados, porProduto, copias: quantasDoProduto({ ...conta, porProduto: false }, ""),
      quantidades: porProduto ? Object.fromEntries(etiquetas.map((e) => [e.id, quantasDoProduto(conta, e.id)])) : {},
    };
    try {
      const r = await fetch("/api/etiquetas-produto", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome, config }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) { toast(d?.erro ?? "Não foi possível guardar a impressão.", "erro"); return; }
      toast("Impressão guardada.");
      router.refresh();
    } catch { toast("Sem conexão: a impressão não foi guardada.", "erro"); } finally { setGuardando(false); }
  }

  if (!etiquetas.length) {
    return (
      <div className="max-w-xl mx-auto py-8 px-4 space-y-6" data-sem-etiquetas>
        <div className="text-center">
          <p className="text-ink-muted">Nenhum produto selecionado para a etiqueta.</p>
          <Link href={voltar} className="text-primary-600 hover:underline text-sm mt-2 inline-block">Voltar para produtos</Link>
        </div>
        <Guardadas itens={guardadas} />
      </div>
    );
  }

  return (
    <div className="space-y-5 print:space-y-0" data-etiquetas-produto>
      <div className="print:hidden space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Link href={voltar} aria-label="Voltar para produtos" className={cn(ALVO_TOQUE, "p-2 -ml-2 rounded-lg text-ink-muted hover:text-primary-600 hover:bg-surface-alt shrink-0")}>
              <ChevronLeft className="w-5 h-5" aria-hidden />
            </Link>
            <div className="min-w-0">
              <h1 className="page-title flex items-center gap-1.5">Etiquetas de produto <Dica texto={AJUDA} rotulo="Etiquetas de produto" lado="direita" /></h1>
              <p className="text-sm text-ink-muted" data-total-etiquetas>
                {etiquetas.length} {etiquetas.length === 1 ? "produto" : "produtos"} · {folha.length} {folha.length === 1 ? "etiqueta" : "etiquetas"}{porFolha ? ` · ${paginas.length} ${paginas.length === 1 ? "folha" : "folhas"} A4` : ""}
              </p>
            </div>
          </div>
          <Button onClick={() => window.print()} className="w-full sm:w-auto" data-imprimir><Printer className="w-4 h-4" aria-hidden /> Imprimir</Button>
        </div>

        <div className="bg-white rounded-card border border-surface-border p-4 sm:p-6 space-y-5" data-opcoes-etiqueta>
          <fieldset>
            <legend className="block text-sm font-medium text-ink mb-1.5">Formato</legend>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3" role="radiogroup" aria-label="Formato da etiqueta">
              {MODELOS_ETIQUETA.map((m) => (
                <button key={m.id} type="button" role="radio" aria-checked={modelo === m.id} onClick={() => setDados({ ...m.dados })} data-modelo-etiqueta={m.id}
                  className={cn("rounded-lg border p-3 text-left max-sm:flex max-sm:items-center max-sm:justify-between max-sm:gap-3", modelo === m.id ? "border-acento ring-1 ring-acento" : "border-surface-border hover:border-ink-subtle")}>
                  <span className="flex justify-center items-center rounded bg-surface-page py-3 max-sm:p-2 max-sm:order-2 max-sm:[zoom:0.6] overflow-hidden" aria-hidden><Etiqueta e={MODELO} w={5} h={3} dados={m.dados} empresa={empresa} /></span>
                  <span className="block sm:mt-2 text-sm text-ink">{m.rotulo}</span>
                </button>
              ))}
            </div>
            <details className="mt-3" data-personalizar-etiqueta>
              <summary className="text-sm text-acento cursor-pointer">Personalizar dados da etiqueta</summary>
              <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6">
                {CAMPOS_ETIQUETA.map((c) => <ToggleSwitch key={c} label={ROTULO_CAMPO_ETIQUETA[c]} checked={dados[c]} onChange={() => toggle(c)} />)}
              </div>
            </details>
          </fieldset>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-start">
            <label className="block">
              <span className="block text-sm font-medium text-ink mb-1.5">Tamanho</span>
              <Select value={tamanho} onChange={(e) => setTamanho(e.target.value as TamanhoEtiquetaProduto)} data-tamanho>
                {CHAVES_TAMANHO_ETIQUETA.map((k) => <option key={k} value={k}>{TAMANHOS_ETIQUETA_PRODUTO[k].rotulo}</option>)}
              </Select>
            </label>
            <div>
              <label className="block">
                <span className="block text-sm font-medium text-ink mb-1.5">Quantidade de etiquetas</span>
                <Select value={porProduto ? "produto" : "todos"} onChange={(e) => setPorProduto(e.target.value === "produto")} data-modo-quantidade>
                  <option value="todos">A mesma para todos os produtos</option>
                  <option value="produto">Uma para cada produto</option>
                </Select>
              </label>
              {!porProduto && <Input type="number" min={1} max={MAX_COPIAS_ETIQUETA} inputMode="numeric" className="mt-2" aria-label="Etiquetas de cada produto" value={copias} onChange={(e) => setCopias(e.target.value)} data-copias />}
            </div>
            <div>
              <label className="block">
                <span className="block text-sm font-medium text-ink mb-1.5">Nome da impressão</span>
                <Input value={nome} maxLength={80} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Prateleira de filtros" data-nome-impressao />
              </label>
              <Button type="button" variant="secondary" size="sm" className="mt-2" loading={guardando} onClick={() => void guardar()} data-guardar-impressao>Guardar impressão</Button>
            </div>
          </div>
        </div>
        {porProduto && (
          <ul className="bg-white rounded-card border border-surface-border divide-y divide-surface-linha max-h-72 overflow-y-auto" data-quantidades-etiqueta>
            {etiquetas.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 px-4 py-2">
                <span className="text-sm text-ink min-w-0 truncate">{e.codigo != null ? `${e.codigo} · ` : ""}{e.nome}</span>
                <Input type="number" min={0} max={MAX_COPIAS_ETIQUETA} inputMode="numeric" className="w-24 shrink-0" aria-label={`Etiquetas de ${e.nome}`} value={quantidades[e.id] ?? "1"}
                  onChange={(ev) => setQuantidades((q) => ({ ...q, [e.id]: ev.target.value }))} data-quantidade-etiqueta={e.id} />
              </li>
            ))}
          </ul>
        )}
        <Guardadas itens={guardadas} atual={nomeInicial} />
        <p className="text-[11px] font-semibold text-ink-muted uppercase tracking-wider">Prévia em tamanho real</p>
      </div>

      <div className="overflow-x-auto print:overflow-visible" data-previa-etiquetas>
        {t.folha ? paginas.map((pagina, n) => (
          <div key={n} className="folha-etiquetas" data-folha-etiquetas={n + 1}
            style={{
              width: "21cm", height: "29.6cm", boxSizing: "border-box", padding: `${t.folha!.topo}cm ${t.folha!.lado}cm 0`, background: neutro.superficie, overflow: "hidden",
              display: "grid", gridTemplateColumns: `repeat(${t.folha!.colunas}, ${t.w}cm)`, gridAutoRows: `${t.h}cm`, columnGap: `${t.folha!.vao}cm`, alignContent: "start",
            }}>
            {pagina.map((e) => <Etiqueta key={e.chave} e={e} w={t.w} h={t.h} dados={dados} empresa={empresa} solta={false} />)}
          </div>
        )) : (
          <div className="etiquetas-produto" style={{ display: "flex", flexWrap: "wrap", gap: "0.2cm" }}>
            {folha.map((e) => <Etiqueta key={e.chave} e={e} w={t.w} h={t.h} dados={dados} empresa={empresa} />)}
          </div>
        )}
      </div>

      <style>{`
        @media screen {
          .etiquetas-produto { min-width: max-content; }
          .folha-etiquetas { border: 1px solid ${neutro.borda}; margin-bottom: 0.5cm; }
          .folha-etiquetas .etiqueta-produto { outline: 1px dashed ${neutro.borda}; }
        }
        @media print {
          @page { ${t.folha ? "size: A4 portrait; margin: 0;" : "size: A4 portrait; margin: 0.8cm;"} }
          aside, header, nav, [role="dialog"] { display: none !important; }
          html, body, main, #conteudo-scroll,
          div:has(> #conteudo-scroll), div:has(> div > #conteudo-scroll) {
            display: block !important; height: auto !important; max-height: none !important; overflow: visible !important; background: #fff !important;
          }
          #conteudo-scroll { padding: 0 !important; }
          .etiquetas-produto { min-width: 0 !important; }
          .folha-etiquetas:not(:last-of-type) { break-after: page; }
        }
      `}</style>
    </div>
  );
}

"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronLeft, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { Dica } from "@/components/ui/dica";
import { neutro } from "@/lib/ui/tokens";
import { formatarMoeda } from "@/lib/utils";
import { retangulosEan13 } from "@/lib/produtos/ean";
import { TAMANHOS_ETIQUETA_PRODUTO, type TamanhoEtiquetaProduto } from "@/lib/produtos/etiqueta";

export interface EtiquetaProduto {
  id: string; nome: string; codigo: string | number | null; preco: number | null; unidade: string;
  local: string | null; gtin: string | null; ean13: string | null;
}

/** O máximo de etiquetas de um produto por impressão */
const MAX_COPIAS = 50;
const AJUDA = "Escolha o tamanho, quantas etiquetas de cada produto e o que sai na etiqueta. A prévia mostra o tamanho real; o código de barras sai quando o produto tem um GTIN/EAN-13 válido.";

/** O código de barras EAN-13 em SVG (95 módulos + margem), com os números embaixo */
function CodigoBarras({ ean, alturaCm }: { ean: string; alturaCm: number }) {
  return (
    <svg viewBox="-9 0 113 30" preserveAspectRatio="none" style={{ width: "100%", height: `${alturaCm}cm`, display: "block" }} aria-label={`Código de barras ${ean}`} data-ean={ean}>
      {retangulosEan13(ean).map((r) => <rect key={r.x} x={r.x} y={0} width={r.w} height={23} fill="currentColor" />)}
      <text x={47.5} y={29.5} textAnchor="middle" fontSize={6.5} fontFamily="monospace">{ean}</text>
    </svg>
  );
}

export function EtiquetasProdutoClient({ etiquetas, empresa, voltar }: { etiquetas: EtiquetaProduto[]; empresa: string; voltar: string }) {
  const [tamanho, setTamanho] = useState<TamanhoEtiquetaProduto>("7x4");
  // Como no Conta Azul: a mesma quantidade para todos ou uma para cada produto
  const [porProduto, setPorProduto] = useState(false);
  const [copias, setCopias] = useState("1");
  const [quantidades, setQuantidades] = useState<Record<string, string>>({});
  const [dados, setDados] = useState({ empresa: false, preco: true, codigo: true, barras: true, unidade: true, local: false });
  const toggle = (k: keyof typeof dados) => setDados((d) => ({ ...d, [k]: !d[k] }));
  const t = TAMANHOS_ETIQUETA_PRODUTO[tamanho];
  const n = Math.min(MAX_COPIAS, Math.max(1, Math.floor(Number(copias)) || 1));
  // Por produto, zero ou vazio tira o produto da folha
  const quantas = (id: string) => (porProduto ? Math.min(MAX_COPIAS, Math.max(0, Math.floor(Number(quantidades[id] ?? "1")) || 0)) : n);
  const folha = etiquetas.flatMap((e) => Array.from({ length: quantas(e.id) }, (_, i) => ({ ...e, chave: `${e.id}-${i}` })));
  const fonte = t.w <= 5 ? 8 : t.w <= 7 ? 9.5 : 12;

  if (!etiquetas.length) {
    return (
      <div className="max-w-xl mx-auto text-center py-16 px-4" data-sem-etiquetas>
        <p className="text-ink-muted">Nenhum produto selecionado para a etiqueta.</p>
        <Link href={voltar} className="text-primary-600 hover:underline text-sm mt-2 inline-block">Voltar para produtos</Link>
      </div>
    );
  }

  return (
    <div className="space-y-5" data-etiquetas-produto>
      <div className="print:hidden space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Link href={voltar} aria-label="Voltar para produtos" className="p-2 -ml-2 rounded-lg text-ink-muted hover:text-primary-600 hover:bg-surface-alt shrink-0">
              <ChevronLeft className="w-5 h-5" aria-hidden />
            </Link>
            <div className="min-w-0">
              <h1 className="page-title flex items-center gap-1.5">Etiquetas de produto <Dica texto={AJUDA} rotulo="Etiquetas de produto" lado="direita" /></h1>
              <p className="text-sm text-ink-muted" data-total-etiquetas>
                {etiquetas.length} {etiquetas.length === 1 ? "produto" : "produtos"} · {folha.length} {folha.length === 1 ? "etiqueta" : "etiquetas"}
              </p>
            </div>
          </div>
          <Button onClick={() => window.print()} className="w-full sm:w-auto" data-imprimir><Printer className="w-4 h-4" aria-hidden /> Imprimir</Button>
        </div>

        <div className="bg-white rounded-card border border-surface-border p-4 sm:p-6 grid grid-cols-1 md:grid-cols-3 gap-5 md:gap-6" data-opcoes-etiqueta>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-1 gap-4">
            <label className="block">
              <span className="block text-sm font-medium text-ink mb-1.5">Tamanho da etiqueta</span>
              <Select value={tamanho} onChange={(e) => setTamanho(e.target.value as TamanhoEtiquetaProduto)} data-tamanho>
                {Object.entries(TAMANHOS_ETIQUETA_PRODUTO).map(([k, v]) => <option key={k} value={k}>{v.rotulo}</option>)}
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
              {!porProduto && <Input type="number" min={1} max={MAX_COPIAS} inputMode="numeric" className="mt-2" aria-label="Etiquetas de cada produto" value={copias} onChange={(e) => setCopias(e.target.value)} data-copias />}
            </div>
          </div>
          <div className="md:col-span-2">
            <p className="block text-sm font-medium text-ink mb-1.5">Dados na etiqueta</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 sm:divide-x divide-surface-linha">
              <div className="sm:pr-3 divide-y divide-surface-linha">
                <ToggleSwitch label="Preço de venda" checked={dados.preco} onChange={() => toggle("preco")} />
                <ToggleSwitch label="Código do produto" checked={dados.codigo} onChange={() => toggle("codigo")} />
                <ToggleSwitch label="Código de barras (EAN-13)" checked={dados.barras} onChange={() => toggle("barras")} />
              </div>
              <div className="sm:pl-3 divide-y divide-surface-linha border-t border-surface-linha sm:border-t-0">
                <ToggleSwitch label="Unidade" checked={dados.unidade} onChange={() => toggle("unidade")} />
                <ToggleSwitch label="Local no estoque" checked={dados.local} onChange={() => toggle("local")} />
                <ToggleSwitch label="Nome da empresa" checked={dados.empresa} onChange={() => toggle("empresa")} />
              </div>
            </div>
          </div>
        </div>
        {porProduto && (
          <ul className="bg-white rounded-card border border-surface-border divide-y divide-surface-linha max-h-72 overflow-y-auto" data-quantidades-etiqueta>
            {etiquetas.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 px-4 py-2">
                <span className="text-sm text-ink min-w-0 truncate">{e.codigo != null ? `${e.codigo} · ` : ""}{e.nome}</span>
                <Input type="number" min={0} max={MAX_COPIAS} inputMode="numeric" className="w-24 shrink-0" aria-label={`Etiquetas de ${e.nome}`} value={quantidades[e.id] ?? "1"}
                  onChange={(ev) => setQuantidades((q) => ({ ...q, [e.id]: ev.target.value }))} data-quantidade-etiqueta={e.id} />
              </li>
            ))}
          </ul>
        )}
        <p className="text-[11px] font-semibold text-ink-muted uppercase tracking-wider">Prévia em tamanho real</p>
      </div>

      <div className="overflow-x-auto print:overflow-visible" data-previa-etiquetas>
        <div className="etiquetas-produto" style={{ display: "flex", flexWrap: "wrap", gap: "0.2cm" }}>
          {folha.map((e) => (
            <div key={e.chave} className="etiqueta-produto" data-etiqueta-produto={e.id}
              style={{
                width: `${t.w}cm`, height: `${t.h}cm`, border: `1px solid ${neutro.borda}`, borderRadius: 4, padding: "0.15cm 0.2cm",
                display: "flex", flexDirection: "column", justifyContent: "space-between", overflow: "hidden", breakInside: "avoid",
                fontSize: fonte, lineHeight: 1.2, background: neutro.superficie, color: neutro.texto,
              }}>
              <div style={{ minWidth: 0 }}>
                {dados.empresa && empresa && <div style={{ fontSize: fonte * 0.8, color: neutro.secundario, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{empresa}</div>}
                <div style={{ fontWeight: 700, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{e.nome}</div>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 4, color: neutro.secundario, fontSize: fonte * 0.85 }}>
                  <span>{dados.codigo && e.codigo != null ? `Cód. ${e.codigo}` : ""}{dados.unidade ? `${dados.codigo && e.codigo != null ? " · " : ""}${e.unidade}` : ""}</span>
                  {dados.local && e.local && <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{e.local}</span>}
                </div>
              </div>
              {dados.preco && <div style={{ fontWeight: 800, fontSize: fonte * 1.5 }} data-preco-etiqueta>{e.preco != null ? formatarMoeda(e.preco) : "—"}</div>}
              {dados.barras && (e.ean13
                ? <CodigoBarras ean={e.ean13} alturaCm={Math.min(1.4, t.h * 0.34)} />
                : e.gtin ? <div style={{ fontFamily: "monospace", fontSize: fonte * 0.85 }}>{e.gtin}</div> : null)}
            </div>
          ))}
        </div>
      </div>

      <style>{`
        @media screen { .etiquetas-produto { min-width: max-content; } }
        @media print {
          @page { margin: 0.8cm; }
          aside, header, nav, [role="dialog"] { display: none !important; }
          html, body, main, #conteudo-scroll,
          div:has(> #conteudo-scroll), div:has(> div > #conteudo-scroll) {
            display: block !important; height: auto !important; max-height: none !important; overflow: visible !important; background: #fff !important;
          }
          #conteudo-scroll { padding: 0 !important; }
          .etiquetas-produto { min-width: 0 !important; }
        }
      `}</style>
    </div>
  );
}

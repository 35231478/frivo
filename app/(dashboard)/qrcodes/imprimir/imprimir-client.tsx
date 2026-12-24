"use client";

import { useState, type CSSProperties } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { Printer, ChevronLeft } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { neutro } from "@/lib/ui/tokens";
import { ALVO_TOQUE } from "@/lib/listas/alvo-toque";
import { cn } from "@/lib/utils";
import { folhaDeEtiquetas, fonteDaEtiqueta, linhasDoTexto, LOGO_ETIQUETA_CM, MARGEM_ETIQUETAS_CM, MAX_LINHAS_NOME, VAO_ETIQUETAS_CM } from "@/lib/qrcode-folha";

type Etiqueta = {
  id: string;
  codigo: string;
  imagem: string;
  equipamento: string | null;
  local: string | null;
};
type EmpresaInfo = { nome: string; telefone: string; email: string; site: string; logo: string | null };

const ROTULOS_EQUIPAMENTO = { nome: "Nome do equipamento", local: "Local", codigo: "Código da etiqueta (texto)" };

const TAMANHOS: Record<string, number> = { "3x3": 3, "5x5": 5, "8x8": 8, "10x10": 10 }; // cm
const AJUDA = "Escolha o tamanho, o layout e os dados da etiqueta. A prévia mostra a folha em tamanho real; no celular, ela rola de lado.";
const POR_PAGINA: Record<string, number> = { "1": 1, "4": 2, "9": 3, "24": 4 }; // colunas no grid

/** O nome longo termina em reticências: a etiqueta não cresce além do que a conta da folha reservou */
const ATE_2_LINHAS: CSSProperties = { display: "-webkit-box", WebkitLineClamp: MAX_LINHAS_NOME, WebkitBoxOrient: "vertical", overflow: "hidden" };

export function ImprimirClient({ etiquetas, empresa, voltar = "/qrcodes", rotuloVoltar = "Voltar para QR Codes", rotulos = ROTULOS_EQUIPAMENTO }: { etiquetas: Etiqueta[]; empresa: EmpresaInfo; voltar?: string; rotuloVoltar?: string; /** O nome das linhas da etiqueta (equipamento ou veículo) */ rotulos?: typeof ROTULOS_EQUIPAMENTO }) {
  const [tamanho, setTamanho] = useState("5x5");
  const [layout, setLayout] = useState<"centro" | "lateral">("centro");
  const [porPagina, setPorPagina] = useState("9");
  const [dados, setDados] = useState({
    logo: true, nomeEmpresa: true, telefone: true, email: false, site: false,
    equipamento: true, local: true, codigo: true,
  });

  function toggle(k: keyof typeof dados) {
    setDados((d) => ({ ...d, [k]: !d[k] }));
  }

  const cm = TAMANHOS[tamanho];
  // As linhas da etiqueta mais alta: só o que está ligado e preenchido, e uma de folga
  const fonte = fonteDaEtiqueta(cm);
  const linhas = (t: string | null, max?: number) => linhasDoTexto(t, layout === "centro" ? cm : 1.9, fonte, max);
  const daEmpresa = (dados.nomeEmpresa ? linhas(empresa.nome) : 0) + (dados.telefone && empresa.telefone ? 1 : 0) + (dados.email ? linhas(empresa.email) : 0) + (dados.site ? linhas(empresa.site) : 0);
  const linhasDeTexto = 1 + daEmpresa + Math.max(0, ...etiquetas.map((e) => (dados.equipamento ? linhas(e.equipamento) : 0) + (dados.local ? linhas(e.local) : 0) + (dados.codigo ? 1 : 0)));
  const folha = folhaDeEtiquetas({ cm, layout, colunas: POR_PAGINA[porPagina], porPagina: Number(porPagina), linhasDeTexto, logo: dados.logo && !!empresa.logo });
  const folhas = Array.from({ length: Math.ceil(etiquetas.length / folha.porFolha) }, (_, i) => etiquetas.slice(i * folha.porFolha, (i + 1) * folha.porFolha));

  return (
    <div className="space-y-5 print:space-y-0" data-imprimir-qrcodes>
      {/* Painel de opções (não imprime) */}
      <div className="print:hidden space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Link href={voltar} aria-label={rotuloVoltar} data-voltar-impressao className={cn(ALVO_TOQUE, "p-2 -ml-2 rounded-lg text-ink-muted hover:text-primary-600 hover:bg-surface-alt shrink-0")}>
              <ChevronLeft className="w-5 h-5" aria-hidden />
            </Link>
            <div className="min-w-0">
              <h1 className="page-title flex items-center gap-1.5">Imprimir etiquetas <Dica texto={AJUDA} rotulo="Imprimir etiquetas" lado="direita" /></h1>
              <p className="text-sm text-ink-muted" data-total-etiquetas>{etiquetas.length} {etiquetas.length === 1 ? "etiqueta" : "etiquetas"}</p>
            </div>
          </div>
          <Button onClick={() => window.print()} className="w-full sm:w-auto" data-imprimir><Printer className="w-4 h-4" aria-hidden /> Imprimir</Button>
        </div>

        <div className="bg-white rounded-card border border-surface-border p-4 sm:p-6 grid grid-cols-1 md:grid-cols-3 gap-5 md:gap-6" data-opcoes-etiqueta>
          <div className="grid grid-cols-1 sm:grid-cols-3 md:grid-cols-1 gap-4">
            <label className="block">
              <span className="block text-sm font-medium text-ink mb-1.5">Tamanho da etiqueta</span>
              <Select value={tamanho} onChange={(e) => setTamanho(e.target.value)} data-tamanho>
                <option value="3x3">3 × 3 cm</option>
                <option value="5x5">5 × 5 cm</option>
                <option value="8x8">8 × 8 cm</option>
                <option value="10x10">10 × 10 cm</option>
              </Select>
            </label>
            <label className="block">
              <span className="block text-sm font-medium text-ink mb-1.5">Layout</span>
              <Select value={layout} onChange={(e) => setLayout(e.target.value as "centro" | "lateral")} data-layout>
                <option value="centro">QR centralizado, dados embaixo</option>
                <option value="lateral">QR à esquerda, dados à direita</option>
              </Select>
            </label>
            <label className="block">
              <span className="block text-sm font-medium text-ink mb-1.5">Etiquetas por página</span>
              <Select value={porPagina} onChange={(e) => setPorPagina(e.target.value)} data-por-pagina>
                <option value="1">1 por página</option>
                <option value="4">4 por página (2×2)</option>
                <option value="9">9 por página (3×3)</option>
                <option value="24">24 por página (4×6)</option>
              </Select>
              {!folha.cabeOPedido && <span className="block text-xs text-ink-muted mt-1" data-cabem>Neste tamanho {folha.porFolha === 1 ? "cabe 1" : `cabem ${folha.porFolha}`} por página</span>}
            </label>
          </div>

          <div className="md:col-span-2">
            <p className="block text-sm font-medium text-ink mb-1.5">Dados na etiqueta</p>
            {/* Celular: uma coluna só (duas espremiam o rótulo contra a chave) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 sm:divide-x divide-surface-linha">
              <div className="sm:pr-3 divide-y divide-surface-linha">
                <ToggleSwitch label="Logo da empresa" checked={dados.logo} onChange={() => toggle("logo")} />
                <ToggleSwitch label="Nome da empresa" checked={dados.nomeEmpresa} onChange={() => toggle("nomeEmpresa")} />
                <ToggleSwitch label="Telefone" checked={dados.telefone} onChange={() => toggle("telefone")} />
                <ToggleSwitch label="E-mail" checked={dados.email} onChange={() => toggle("email")} />
              </div>
              <div className="sm:pl-3 divide-y divide-surface-linha border-t border-surface-linha sm:border-t-0">
                <ToggleSwitch label="Site" checked={dados.site} onChange={() => toggle("site")} />
                <ToggleSwitch label={rotulos.nome} checked={dados.equipamento} onChange={() => toggle("equipamento")} />
                <ToggleSwitch label={rotulos.local} checked={dados.local} onChange={() => toggle("local")} />
                <ToggleSwitch label={rotulos.codigo} checked={dados.codigo} onChange={() => toggle("codigo")} />
              </div>
            </div>
          </div>
        </div>
        <p className="text-[11px] font-semibold text-ink-muted uppercase tracking-wider">Prévia em tamanho real</p>
      </div>

      {/* Área de impressão. Na tela, a folha mantém o tamanho real e rola de lado dentro da moldura (no
          celular as colunas espremiam e uma etiqueta caía em cima da outra); no papel, sai como sempre. */}
      <div className="previa-etiquetas overflow-x-auto print:overflow-visible" data-previa-etiquetas>
      {folhas.map((daFolha, i) => (
      <div
        key={i}
        className="etiquetas-grid" data-folha-etiquetas={i + 1}
        style={{ display: "grid", gridTemplateColumns: `repeat(${folha.colunas}, 1fr)`, gap: `${VAO_ETIQUETAS_CM}cm` }}
      >
        {daFolha.map((et) => (
          <div
            key={et.id}
            className="etiqueta" data-etiqueta={et.id}
            style={{
              border: `1px solid ${neutro.borda}`,
              borderRadius: 6,
              padding: `${MARGEM_ETIQUETAS_CM}cm`,
              display: "flex",
              flexDirection: layout === "centro" ? "column" : "row",
              alignItems: "center",
              gap: "0.25cm",
              breakInside: "avoid",
              textAlign: layout === "centro" ? "center" : "left",
            }}
          >
            <img src={et.imagem} alt={`QR Code ${et.codigo}`} style={{ width: `${cm}cm`, height: `${cm}cm`, maxWidth: "none", flexShrink: 0 }} />
            <div style={{ fontSize: fonte, lineHeight: 1.3, minWidth: 0, maxWidth: "100%", overflowWrap: "anywhere" }}>
              {dados.logo && empresa.logo && (
                <img src={empresa.logo} alt="logo" style={{ maxHeight: `${LOGO_ETIQUETA_CM}cm`, maxWidth: "100%", margin: layout === "centro" ? "0 auto 2px" : "0 0 2px", objectFit: "contain" }} />
              )}
              {dados.nomeEmpresa && empresa.nome && <div style={{ fontWeight: 700, ...ATE_2_LINHAS }}>{empresa.nome}</div>}
              {dados.telefone && empresa.telefone && <div>{empresa.telefone}</div>}
              {dados.email && empresa.email && <div style={ATE_2_LINHAS}>{empresa.email}</div>}
              {dados.site && empresa.site && <div style={ATE_2_LINHAS}>{empresa.site}</div>}
              {dados.equipamento && et.equipamento && <div style={{ fontWeight: 600, ...ATE_2_LINHAS }}>{et.equipamento}</div>}
              {dados.local && et.local && <div style={ATE_2_LINHAS}>{et.local}</div>}
              {dados.codigo && <div style={{ fontVariantNumeric: "tabular-nums", color: neutro.secundario }}>{et.codigo}</div>}
            </div>
          </div>
        ))}
      </div>
      ))}
      </div>

      <style>{`
        @media screen {
          /* A folha A4 como no papel, com a margem de 1 cm */
          .etiquetas-grid { width: 21cm; padding: 1cm; background: ${neutro.superficie}; border: 1px solid ${neutro.borda}; }
          .etiquetas-grid + .etiquetas-grid { margin-top: 0.8cm; }
        }
        @media print {
          @page { size: A4 portrait; margin: 1cm; }
          body { background: ${neutro.superficie}; }
          /* QA-58: no papel só a folha de etiquetas. A largura do A4 é menor que "lg", então o menu de baixo do
             celular (fixo) e o botão "Mais" apareciam por cima das etiquetas */
          aside, header, nav, [role="dialog"] { display: none !important; }
          /* QA-58: o painel é uma caixa da altura da tela que rola por dentro (h-screen + overflow-hidden, e o
             main com overflow-y-auto). Na impressão só a 1ª tela saía (9 de 30 etiquetas). Aqui o painel e as
             caixas em volta do conteúdo viram blocos comuns, da altura do que têm, e o papel quebra em páginas */
          html, body, main, #conteudo-scroll,
          div:has(> #conteudo-scroll), div:has(> div > #conteudo-scroll) {
            display: block !important; height: auto !important; max-height: none !important;
            overflow: visible !important; background: ${neutro.superficie} !important;
          }
          #conteudo-scroll { padding: 0 !important; }
          .etiquetas-grid + .etiquetas-grid { break-before: page; }
          .etiqueta { border-color: ${neutro.borda} !important; }
        }
      `}</style>
    </div>
  );
}

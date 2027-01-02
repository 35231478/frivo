"use client";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Building2, Download, FileArchive, MoreHorizontal, Plus, Printer, Settings, Upload } from "lucide-react";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { toast } from "@/components/ui/avisos";
import { ImportarNotas } from "@/components/fiscal/importar-notas";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { PARAMS_PERIODO } from "@/lib/periodo";
import { MSG_LOTE_VAZIO } from "@/lib/nfse/lote";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import { cn } from "@/lib/utils";

/** Os parâmetros de período da URL da tela (o lote é do mesmo período que a lista mostra) */
export function paramsDoPeriodo(sp: Pick<URLSearchParams, "get">): Record<string, string> {
  const saida: Record<string, string> = {};
  for (const chave of Object.keys(PARAMS_PERIODO)) {
    const v = sp.get(chave);
    if (v) saida[chave] = v;
  }
  return saida;
}

const BOTAO_MAIS = "inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-sm font-semibold border bg-white border-surface-border text-ink hover:bg-surface-alt whitespace-nowrap";
const imprimir = () => window.print();
/** O CSV sai com os filtros e a ordem da tela (a rota lê os mesmos parâmetros da URL) */
const exportar = () => { window.location.href = `/api/fiscal/notas/exportar${window.location.search}`; };

/**
 * Os botões do topo, na ordem do Conta Azul: Nova venda, Exportar, Imprimir (e Mais opções, ao lado). "Nova venda" abre a
 * nova fatura, para quem fatura (Financeiro › Faturas). No celular, Exportar e Imprimir vão para o Mais opções.
 */
export function BotoesTopoNotas() {
  const { pode } = usePermissoes();
  return (
    <div className="ml-auto flex items-center gap-2 print:hidden" data-topo-notas>
      {pode("financeiro", "medicoes") && (
        <Link href="/financeiro/faturas/nova" className="btn-primary shrink-0 h-9 py-0 max-sm:px-3" data-nova-venda><Plus className="w-4 h-4" aria-hidden /> <span className="max-[379px]:sr-only">Nova<span className="max-sm:sr-only"> venda</span></span></Link>
      )}
      <button type="button" onClick={exportar} className={cn(BOTAO_MAIS, "hidden md:inline-flex")} data-exportar><Download className="w-4 h-4" aria-hidden /> Exportar</button>
      <button type="button" onClick={imprimir} className={cn(BOTAO_MAIS, "hidden md:inline-flex")} data-imprimir><Printer className="w-4 h-4" aria-hidden /> Imprimir</button>
    </div>
  );
}

const notas = (q: number) => (q === 1 ? "1 nota" : `${q} notas`);

/**
 * Frente F, item 2: "Mais opções" da central de notas. "Baixar as NFS-e do período" baixa um zip com o PDF e o XML de
 * cada nota de produção autorizada ou cancelada do período da tela, e um resumo.csv (lib/nfse/lote-server). O
 * contador (somente leitura) também baixa; "Dados fiscais e certificado" não aparece para ele (a tela não abre).
 */
export function LoteNotas({ vazio = false }: { vazio?: boolean } = {}) {
  const searchParams = useSearchParams();
  const qs = useMemo(() => new URLSearchParams(paramsDoPeriodo(searchParams)).toString(), [searchParams]);
  const { somenteLeitura, pode } = usePermissoes();
  const [baixando, setBaixando] = useState(false);
  const [importando, setImportando] = useState(false);

  async function baixar() {
    setBaixando(true);
    try {
      const r = await fetch(`/api/fiscal/notas/lote?${qs}`);
      if (!r.ok) { const d = await r.json().catch(() => ({})); toast(d.erro ?? "Não foi possível montar o zip. Tente de novo.", "erro"); return; }
      const nome = /filename="([^"]+)"/.exec(r.headers.get("Content-Disposition") ?? "")?.[1] ?? "notas-fiscais.zip";
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url; a.download = nome;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      const q = Number(r.headers.get("X-Notas") ?? 0);
      const faltando = Number(r.headers.get("X-Arquivos-Faltando") ?? 0);
      toast(faltando ? `${notas(q)} no zip. Faltou ${faltando === 1 ? "1 arquivo" : `${faltando} arquivos`}: veja o resumo.csv.` : `${notas(q)} no zip.`, faltando ? "info" : "sucesso");
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setBaixando(false); }
  }

  return (
    <div className="shrink-0 print:hidden">
      <MenuAcoes rotulo="Mais opções" largura="min-w-64" ocupado={baixando}
        gatilho={<><MoreHorizontal className="w-4 h-4 max-md:rotate-90" aria-hidden /><span className="max-md:sr-only">Mais opções</span></>}
        classeGatilho={cn(BOTAO_MAIS, "max-md:w-11 max-md:justify-center max-md:px-0 max-md:border-transparent max-md:bg-transparent")} dadosGatilho={{ "data-mais-acoes-notas": "" }}>
        {(fechar) => (
          <>
            <div className="md:hidden" role="none">
              <ItemMenu id="exportar" icone={Download} onClick={() => { fechar(); exportar(); }}>Exportar</ItemMenu>
              <ItemMenu id="imprimir" icone={Printer} onClick={() => { fechar(); imprimir(); }}>Imprimir</ItemMenu>
            </div>
            {!somenteLeitura && <ItemMenu id="importar" icone={Upload} dados={{ "data-importar-notas": "" }} onClick={() => { fechar(); setImportando(true); }}>Importar</ItemMenu>}
            <ItemMenu id="baixar-periodo" icone={FileArchive} dados={{ "data-lote-baixar": "" }} desabilitado={baixando || vazio} motivo={baixando ? "Montando o zip…" : vazio ? MSG_LOTE_VAZIO : null}
              onClick={() => { fechar(); void baixar(); }}>
              Baixar as NFS-e do período
            </ItemMenu>
            {!somenteLeitura && (
              <ItemMenu id="dados-fiscais" icone={Settings} href="/financeiro/fiscal" onClick={fechar} dados={{ "data-dados-fiscais": "" }}>
                Dados fiscais e certificado
              </ItemMenu>
            )}
            {!somenteLeitura && pode("configuracoes", "visualizar") && (
              <ItemMenu id="dados-empresa" icone={Building2} href={hrefSecaoConfig("empresa")} onClick={fechar} dados={{ "data-dados-empresa": "" }}>
                Dados da empresa
              </ItemMenu>
            )}
          </>
        )}
      </MenuAcoes>
      {importando && <ImportarNotas onFechar={() => setImportando(false)} />}
    </div>
  );
}

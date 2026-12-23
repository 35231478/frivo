"use client";

import { ChevronDown, FileSpreadsheet, FileText, Printer, Upload } from "lucide-react";
import { MenuAcoes, ItemMenu } from "@/components/ui/menu-acoes";
import type { FormatoTabela } from "@/lib/relatorios/tabela";

/**
 * O Exportar dos relatórios em tabela (lib/relatorios/tabela-exportar.ts), como o do Conta Azul: Imprimir (o PDF numa
 * aba nova), a planilha do Excel e o CSV, com os filtros da tela. `href` dá o endereço de cada formato.
 */
export function ExportarRelatorio({ href, className, desabilitado }: { href: (formato: FormatoTabela) => string; className?: string; desabilitado?: boolean }) {
  const classe = className ?? "inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink-muted hover:bg-surface-alt transition-colors";
  const rotulo = <><Upload className="w-4 h-4" /> Exportar <ChevronDown className="w-3.5 h-3.5" /></>;
  // Nada para exportar: o botão fica apagado, sem menu
  if (desabilitado) return <button type="button" disabled className={`${classe} opacity-50 pointer-events-none`} data-exportar-relatorio>{rotulo}</button>;
  return (
    <MenuAcoes rotulo="Exportar" largura="min-w-48" dadosGatilho={{ "data-exportar-relatorio": "" }}
      classeGatilho={classe} gatilho={rotulo}>
      {(f) => (
        <div role="none" onClick={f}>
          <ItemMenu id="imprimir" icone={Printer} href={href("pdf")} novaAba dados={{ "data-exportar": "pdf" }}>Imprimir (PDF)</ItemMenu>
          <ItemMenu id="xlsx" icone={FileSpreadsheet} href={href("xlsx")} download dados={{ "data-exportar": "xlsx" }}>Planilha (Excel)</ItemMenu>
          <ItemMenu id="csv" icone={FileText} href={href("csv")} download dados={{ "data-exportar": "csv" }}>CSV</ItemMenu>
        </div>
      )}
    </MenuAcoes>
  );
}

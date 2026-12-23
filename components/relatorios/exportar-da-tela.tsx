"use client";

import { useSearchParams } from "next/navigation";
import { FileSpreadsheet, FileText, Printer } from "lucide-react";
import type { AcaoLista } from "@/components/listagem/cabecalho-lista";
import type { FormatoTabela } from "@/lib/relatorios/tabela";
import { ExportarRelatorio } from "@/components/relatorios/exportar-relatorio";

function enderecoExportar(id: string, sp: { toString(): string }, formato: FormatoTabela, extra: Record<string, string | number | undefined> = {}) {
  const q = new URLSearchParams(sp.toString());
  for (const k of ["pagina", "por", "voltar"]) q.delete(k);
  for (const [k, v] of Object.entries(extra)) if (v) q.set(k, String(v)); else q.delete(k);
  q.set("formato", formato);
  return `/api/relatorios/tabela/${id}?${q.toString()}`;
}

/** O Exportar de uma tela de trabalho que também é relatório: os filtros do endereço, mais os que a tela guarda (`extra`) */
export function ExportarDaTela({ id, extra, className }: { id: string; extra?: Record<string, string | number | undefined>; className?: string }) {
  const sp = useSearchParams();
  return (
    <ExportarRelatorio className={className} href={(formato) => enderecoExportar(id, sp ?? "", formato, extra)} />
  );
}

/** Os mesmos arquivos como itens do Mais ações, nas listas que já têm esse menu */
export function acoesDeExportar(id: string, sp: { toString(): string }, formatos: readonly FormatoTabela[] = ["pdf", "xlsx", "csv"]): AcaoLista[] {
  const rotulos = { pdf: "Exportar em PDF", xlsx: "Exportar em Excel", csv: "Exportar em CSV" }, icones = { pdf: Printer, xlsx: FileSpreadsheet, csv: FileText };
  return formatos.map((f) => ({ id: `exportar-${f}`, rotulo: rotulos[f], icone: icones[f], href: enderecoExportar(id, sp, f), download: true, dados: { "data-exportar": f } }));
}

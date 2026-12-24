"use client";

import { createContext, useContext, type ReactNode } from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { HREF_CATEGORIAS_PADRAO } from "@/lib/contratos/categoria";
import { textoSemCategoria, type SemCategoriaPadrao } from "@/lib/veiculos/contas-veiculo";

const Falta = createContext<SemCategoriaPadrao>(null);

/** A página diz se falta a categoria padrão; o aviso aparece nas abas Documentos e Manutenções da ficha */
export function CategoriaDoVeiculo({ falta, children }: { falta: SemCategoriaPadrao; children: ReactNode }) {
  return <Falta.Provider value={falta}>{children}</Falta.Provider>;
}

/** A conta a pagar do veículo sem categoria: o motivo e o atalho que abre a janela das categorias padrão */
export function AvisoSemCategoria({ aba, gera, contas }: {
  aba: "documentos" | "manutencoes";
  /** Há valor que ainda vira conta a pagar */
  gera: boolean;
  /** As contas da aba (as de quem vê o Financeiro) */
  contas: readonly ({ numero: string; status: string; semCategoria?: boolean } | undefined)[];
}) {
  const falta = useContext(Falta);
  const numeros = [...new Set(contas.flatMap((c) => (c?.semCategoria && c.status !== "CANCELADO" ? [c.numero] : [])))].sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }));
  const t = textoSemCategoria(aba, { falta: !!falta, gera, numeros });
  if (!t) return null;
  return (
    <div role="status" data-aviso-sem-categoria={aba} className="flex items-start gap-2 text-sm text-atencao-texto bg-atencao-claro border border-atencao/20 rounded-lg px-3 py-2">
      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
      <div className="min-w-0">
        <p className="font-semibold">{t.titulo}</p>
        {t.frase && <p>{t.frase}</p>}
        {falta?.configura && <Link href={HREF_CATEGORIAS_PADRAO} target="_blank" className="mt-1 inline-block underline font-medium" data-configurar-categoria>Configurar categorias padrão</Link>}
      </div>
    </div>
  );
}

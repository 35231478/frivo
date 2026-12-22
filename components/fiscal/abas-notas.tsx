import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * NF-e de produto (PR5): as abas da central de notas (Financeiro › Notas fiscais): NFS-e (serviço) e NF-e (produto).
 * Trocar de aba limpa os filtros (cada aba tem os seus cartões e a sua lista).
 */
export function AbasNotas({ atual }: { atual: "nfse" | "nfe" }) {
  const abas = [
    { id: "nfse", rotulo: "NFS-e (serviço)", href: "/financeiro/notas-fiscais" },
    { id: "nfe", rotulo: "NF-e (produto)", href: "/financeiro/notas-fiscais?tipo=nfe" },
  ] as const;
  return (
    <nav aria-label="Tipo de nota" className="flex gap-1 border-b border-surface-border" data-abas-notas>
      {abas.map((a) => (
        <Link key={a.id} href={a.href} aria-current={atual === a.id ? "page" : undefined} data-aba-nota={a.id}
          className={cn("px-3 py-2 text-sm -mb-px border-b-2 whitespace-nowrap",
            atual === a.id ? "border-primary-600 text-primary-700 font-semibold" : "border-transparent text-ink-muted hover:text-ink")}>
          {a.rotulo}
        </Link>
      ))}
    </nav>
  );
}

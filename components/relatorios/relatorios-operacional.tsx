"use client";

import Link from "next/link";
import { Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { useFiltrosFavoritos } from "@/components/listagem/gaveta-filtros";
import { relatoriosFavoritos, type GrupoRelatorios, type Relatorio } from "@/lib/financeiro/relatorios";

function Linha({ r, favorito, alternar }: { r: Relatorio; favorito: boolean; alternar: (id: string) => void }) {
  return (
    <li className="flex items-start gap-3 px-4 py-3" data-relatorio={r.id}>
      <div className="min-w-0 flex-1">
        <Link href={r.href} className="font-medium text-ink hover:text-acento hover:underline underline-offset-2" data-abrir-relatorio={r.id}>{r.nome}</Link>
        <p className="text-sm text-ink-muted mt-0.5">{r.descricao}</p>
      </div>
      <button type="button" onClick={() => alternar(r.id)} aria-pressed={favorito} data-favoritar-relatorio={r.id}
        aria-label={favorito ? `Tirar ${r.nome} dos favoritos` : `Marcar ${r.nome} como favorito`} title={favorito ? "Tirar dos favoritos" : "Marcar como favorito"}
        className="p-1.5 -m-1 rounded-md text-ink-muted hover:text-ink hover:bg-surface-alt transition-colors shrink-0">
        <Star className={cn("w-4 h-4", favorito && "fill-atencao text-atencao")} aria-hidden />
      </button>
    </li>
  );
}

/** Relatórios do operacional: os grupos abertos, e os favoritos da pessoa em cima */
export function RelatoriosOperacional({ grupos }: { grupos: GrupoRelatorios[] }) {
  const { favoritos, alternar } = useFiltrosFavoritos("relatorios-operacional");
  const marcados = relatoriosFavoritos(grupos, favoritos);
  const secoes = [...(marcados.length ? [{ id: "favoritos", nome: "Favoritos", relatorios: marcados }] : []), ...grupos];
  return (
    <div className="space-y-4" data-pagina-relatorios-operacional>
      <h1 className="page-title">Relatórios</h1>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {secoes.map((g) => (
          <section key={g.id} className="rounded-card border border-surface-border bg-white" data-grupo-relatorios={g.id}>
            <h2 className="px-4 py-3 border-b border-surface-border text-[15px] font-medium text-ink">{g.nome}</h2>
            <ul className="divide-y divide-surface-linha">
              {g.relatorios.map((r) => <Linha key={r.id} r={r} favorito={favoritos.includes(r.id)} alternar={alternar} />)}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

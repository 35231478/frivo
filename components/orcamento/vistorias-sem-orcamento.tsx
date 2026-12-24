import Link from "next/link";
import { FilePlus2 } from "lucide-react";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { LimparBuscaUrl } from "@/components/listagem/lista-url";
import { AvatarCliente } from "@/components/ui/avatar-cliente";
import type { VistoriaSemOrcamento } from "@/lib/orcamentos/vistorias-lista-server";
import { PLANILHA } from "@/lib/planilha";
import { cn, formatarData } from "@/lib/utils";

const FazerOrcamento = ({ v }: { v: VistoriaSemOrcamento }) => (
  <Link prefetch={false} href={`/orcamentos/novo?origemOsId=${encodeURIComponent(v.id)}`} className="btn-outline !px-2.5 !py-1 text-xs whitespace-nowrap" data-fazer-orcamento={v.id}>
    <FilePlus2 className="w-3.5 h-3.5" aria-hidden /> Fazer orçamento
  </Link>
);

/** A lista de Orçamentos com o filtro "Vistorias sem orçamento" ligado: as OS que esperam orçamento, com o prazo */
export function VistoriasSemOrcamento({ linhas, busca, podeCriar }: { linhas: VistoriaSemOrcamento[]; busca: string; podeCriar: boolean }) {
  if (!linhas.length) {
    return (
      <div className="flex flex-col items-center gap-2 py-12 text-center" data-lista-vazia>
        <p className="text-sm font-medium text-ink">{busca ? "Nenhum resultado encontrado" : "Nenhuma vistoria sem orçamento"}</p>
        {busca && <LimparBuscaUrl />}
      </div>
    );
  }
  return (
    <div data-vistorias-sem-orcamento>
      <ul className="md:hidden divide-y divide-surface-border" data-cartoes>
        {linhas.map((v) => (
          <li key={v.id} className="px-4 py-3" data-cartao={v.id}>
            <Link prefetch={false} href={`/ordens/${v.id}`} className="block min-w-0">
              <p className="text-sm font-mono font-semibold text-primary-600">{v.numero}</p>
              <p className="text-sm text-ink font-medium truncate" title={v.cliente}>{v.cliente}</p>
              <p className="text-xs text-ink-muted truncate">{[v.concluidaEm && `Concluída em ${formatarData(v.concluidaEm)}`, v.local].filter(Boolean).join(" · ")}</p>
            </Link>
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className={cn("text-xs tabular-nums", v.vencida ? "font-medium text-atrasado-texto" : "text-ink-muted")}>Prazo {v.prazo}</span>
              {podeCriar && <FazerOrcamento v={v} />}
            </div>
          </li>
        ))}
      </ul>
      <TabelaPro
        tela="orcamentos-vistorias"
        colunas={[
          { id: "data", titulo: "Conclusão", largura: 96, obrigatoria: true },
          { id: "os", titulo: "OS", largura: 96, obrigatoria: true, classe: "truncate" },
          { id: "cliente", titulo: "Cliente", obrigatoria: true, classe: "truncate" },
          { id: "local", titulo: "Local", largura: 240, classe: "truncate" },
          { id: "prazo", titulo: "Prazo do orçamento", largura: 168 },
          ...(podeCriar ? [{ id: "acoes", titulo: "Ações", fixa: true, largura: 160, alinhar: "direita" as const, classe: "py-0.5" }] : []),
        ]}
        linhas={linhas.map((v) => ({
          id: v.id, atributos: { "data-linha-vistoria": v.id }, href: `/ordens/${v.id}`, titulos: { cliente: v.cliente, local: v.local },
          celulas: {
            data: <span className={cn(PLANILHA.data, "text-ink")}>{v.concluidaEm ? formatarData(v.concluidaEm) : "—"}</span>,
            os: <Link prefetch={false} href={`/ordens/${v.id}`} className={cn(PLANILHA.codigo, "text-primary-600 hover:underline")}>{v.numero}</Link>,
            cliente: <span className="flex min-w-0 items-center gap-2 text-ink"><AvatarCliente nome={v.cliente} logoUrl={v.clienteLogo} size={20} /><span className="truncate">{v.cliente}</span></span>,
            local: <span className="text-ink-muted">{v.local || "—"}</span>,
            prazo: <span className={cn("tabular-nums", v.vencida ? "font-medium text-atrasado-texto" : "text-ink-muted")} data-prazo-vistoria={v.vencida ? "vencido" : "aberto"}>{v.prazo}</span>,
            acoes: podeCriar ? <FazerOrcamento v={v} /> : null,
          },
        }))}
      />
    </div>
  );
}

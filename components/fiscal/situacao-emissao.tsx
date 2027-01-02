import { AlertCircle, AlertTriangle, CheckCircle2 } from "lucide-react";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { cn } from "@/lib/utils";
import { ROTULO_ESTADO_LINHA, type EstadoLinha } from "@/lib/nfse/cidade";
import type { SituacaoEmissaoTela } from "@/lib/nfse/situacao-emissao-server";
import { LinkSePode } from "@/components/ui/link-se-pode";

const TOM: Record<EstadoLinha, TomStatus> = {
  CONFIGURADO: "ok", DESCONFIGURADO: "previsto", RECUSADO: "atrasado", VENCIDO: "atrasado", VENCENDO: "atencao", EM_TESTE: "acento",
};

/**
 * A situação da emissão de NFS-e no topo da central de notas: uma linha curta quando está tudo certo; quando não,
 * o que falta, cada item com o status e o botão que leva ao lugar certo de Dados fiscais.
 */
export function SituacaoEmissao({ s }: { s: SituacaoEmissaoTela }) {
  if (s.nivel === "liberada") {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted" data-situacao-emissao="liberada">
        <span className="inline-flex items-center gap-1.5 font-medium text-ok-texto"><CheckCircle2 className="w-3.5 h-3.5" aria-hidden />{s.titulo}</span>
        {s.ambiente && <span data-ambiente-emissao>{s.ambiente}</span>}
        {s.certificadoAte && <span>Certificado A1: {s.certificadoAte.replace(/\.$/, "").toLowerCase()}</span>}
        <LinkSePode semAcesso={null} href={s.hrefConfig} className="font-medium text-primary-700 hover:underline" data-abrir-dados-fiscais>Dados fiscais</LinkSePode>
      </div>
    );
  }
  const travada = s.nivel === "travada";
  // Uma pendência só: no computador, o aviso inteiro cabe numa faixa
  const numaLinha = s.pendencias.length === 1;
  return (
    <section role="alert" aria-label={s.titulo} data-situacao-emissao={s.nivel}
      className={cn("rounded-card p-3", numaLinha ? "max-xl:space-y-2 xl:flex xl:items-center xl:gap-4 xl:py-2" : "space-y-2", travada ? "bg-atrasado-claro" : "bg-atencao-claro")}>
      <div className={cn("flex items-center gap-2", numaLinha && "xl:shrink-0")}>
        {travada ? <AlertCircle className="w-4 h-4 shrink-0 text-atrasado-texto" aria-hidden /> : <AlertTriangle className="w-4 h-4 shrink-0 text-atencao-texto" aria-hidden />}
        <p className="text-sm font-semibold text-ink">{s.titulo}</p>
        {s.ambiente && <span className="text-xs text-ink-muted">{s.ambiente}</span>}
      </div>
      <ul className={cn("divide-y divide-surface-border rounded-lg bg-white", numaLinha && "xl:min-w-0 xl:flex-1")}>
        {s.pendencias.map((p) => (
          <li key={p.id} className={cn("grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 py-2 sm:flex", numaLinha && "xl:py-1.5")} data-pendencia-emissao={p.id} data-trava={p.trava ? "sim" : "nao"}>
            <div className={cn("min-w-0 row-span-2 sm:flex-1", numaLinha && "xl:flex xl:items-baseline xl:gap-3")}>
              <p className="text-sm text-ink">{p.titulo}</p>
              {p.detalhe && <p className="text-xs text-ink-muted">{p.detalhe}</p>}
            </div>
            <StatusPill tom={TOM[p.estado]} className="justify-self-end shrink-0">{ROTULO_ESTADO_LINHA[p.estado]}</StatusPill>
            <LinkSePode semAcesso={null} href={p.href} className="justify-self-end text-right text-xs font-medium text-primary-700 hover:underline sm:w-36 sm:shrink-0" data-acao-emissao={p.id}>{p.acao}</LinkSePode>
          </li>
        ))}
      </ul>
    </section>
  );
}

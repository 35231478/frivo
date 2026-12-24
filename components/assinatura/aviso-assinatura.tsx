import Link from "next/link";
import { AlertTriangle, Clock } from "lucide-react";
import type { FaseAcesso } from "@/lib/assinatura/regras";

/**
 * A faixa fina do topo da assinatura do Frivo: o fim do teste chegando, a fatura em atraso (carência) e o somente
 * leitura. O administrador vê o atalho para a tela de assinatura; os demais, a quem falar.
 */
export function AvisoAssinatura({ fase, texto, admin, cancelada = false, testeAcabou = false }: { fase: FaseAcesso; texto: string; admin: boolean; cancelada?: boolean; testeAcabou?: boolean }) {
  const grave = fase === "CARENCIA" || fase === "LEITURA";
  const Icone = grave ? AlertTriangle : Clock;
  return (
    <div role="status" data-aviso-assinatura={fase}
      className={grave
        ? "flex items-center gap-2 border-b border-atencao/30 bg-atencao-claro px-4 sm:px-6 py-1.5 text-xs text-atencao-texto print:hidden"
        : "flex items-center gap-2 border-b border-surface-border bg-surface-alt px-4 sm:px-6 py-1.5 text-xs text-ink-muted print:hidden"}>
      <Icone className="w-3.5 h-3.5 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">{texto}</span>
      {admin ? (
        <Link href="/configuracoes/assinatura" className="shrink-0 font-semibold underline-offset-2 hover:underline" data-aviso-assinatura-link>
          {cancelada ? "Assinar" : testeAcabou ? "Escolher plano" : grave ? "Pagar agora" : fase === "TESTE" ? "Escolher plano" : "Ver plano"}
        </Link>
      ) : grave ? <span className="shrink-0">Fale com o administrador.</span> : null}
    </div>
  );
}

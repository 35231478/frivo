import Link from "next/link";
import { HREF_IMPLANTACAO, type Progresso } from "@/lib/implantacao/etapas";

/**
 * Destaque da Implantação no painel, enquanto não chega a 100% (só para quem configura a empresa). Em 100%, some daqui.
 * 18/12 (Visão geral): uma faixa fina no topo, como o aviso do alto do Conta Azul, e não um cartão: o progresso, a
 * próxima etapa e o link para continuar.
 */
export function DestaqueImplantacao({ progresso }: { progresso: Progresso }) {
  return (
    <div data-implantacao-destaque={progresso.pct}
      className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-md bg-acento-claro px-4 py-2 text-[13px] text-ink-muted text-center">
      <span><span className="font-medium text-ink">Implantação:</span> {progresso.feitas} de {progresso.total} etapas concluídas</span>
      {progresso.proxima && <><span aria-hidden>·</span><span>Próxima: <span className="text-ink">{progresso.proxima.titulo}</span></span></>}
      <Link href={HREF_IMPLANTACAO} className="ml-1 font-medium text-acento hover:underline">Continuar implantação</Link>
    </div>
  );
}

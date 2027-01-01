"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, UserRoundCog } from "lucide-react";
import { cn } from "@/lib/utils";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useSelecaoMassa } from "@/components/acoes-massa/selecao";
import { JanelaTrocarTecnico } from "@/components/atividades/lote-atividades";
import type { OpcaoBusca } from "@/components/ui/busca-select";
import type { LinhaAtividade } from "@/lib/atividades/lista";
import { MAX_LOTE_ATIVIDADES, SEM_TECNICO_ATIVO } from "@/lib/despacho/regras";
import { plural } from "@/lib/texto/plural";

interface Abertas { linhas: LinhaAtividade[]; restantes: number; semData: string[]; emAndamento: string[]; colaboradores: OpcaoBusca[] }

const MOSTRA = 5;
const citar = (os: string[]) => os.slice(0, MOSTRA).join(", ") + (os.length > MOSTRA ? ` e mais ${os.length - MOSTRA}` : "");

/** O que a janela não troca, com a ação de cada caso */
export function foraDaTroca(d: Pick<Abertas, "restantes" | "semData" | "emAndamento">): string[] {
  return [
    ...(d.semData.length ? [`Sem visita marcada: ${citar(d.semData)}. Agendar na OS.`] : []),
    ...(d.emAndamento.length ? [`Visita já iniciada: ${citar(d.emAndamento)}. Trocar na OS.`] : []),
    ...(d.restantes ? [`Máximo de ${MAX_LOTE_ATIVIDADES} por vez. Faltam ${d.restantes}.`] : []),
  ];
}

/** O botão que lê as visitas abertas e abre a janela "Trocar técnico" da lista de Atividades já com elas */
function BotaoTrocar({ alvo, de, rotulo, className, aoTrocar, desabilitado, ...dados }: {
  alvo: { tecnicoId: string } | { osIds: string[] }; de: string; rotulo: string; className?: string; aoTrocar: () => void; desabilitado?: boolean;
} & Record<`data-${string}`, string>) {
  const [abertas, setAbertas] = useState<Abertas | null>(null);
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState("");
  async function abrir() {
    setLendo(true); setErro("");
    try {
      const r = await fetch("/api/despacho/abertas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(alvo) });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d) { setErro(d?.erro ?? "Não foi possível carregar. Tente de novo."); return; }
      if (d.linhas.length) setAbertas(d); else setErro(foraDaTroca(d).join(" ") || "Nenhuma visita a trocar. Atualize a página.");
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setLendo(false); }
  }
  const fora = abertas ? foraDaTroca(abertas) : [];
  return (
    <>
      <button type="button" onClick={abrir} disabled={lendo || desabilitado} {...dados}
        className={cn("shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-white hover:bg-surface-page px-3 py-1.5 max-lg:min-h-11 text-sm font-medium text-ink whitespace-nowrap disabled:opacity-60", className)}>
        {lendo ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <UserRoundCog className="w-4 h-4" aria-hidden />} {rotulo}
      </button>
      {erro && <p className="basis-full text-xs text-atrasado-texto" role="alert" data-erro-trocar>{erro}</p>}
      {/* No corpo da página: a barra de ações é flutuante e prenderia a janela dentro dela */}
      {abertas && createPortal(
        <JanelaTrocarTecnico linhas={abertas.linhas} colaboradores={abertas.colaboradores} de={de}
          aviso={fora.length > 0 && <div className="rounded-lg bg-atencao-claro text-atencao-texto px-3 py-2 text-xs space-y-0.5" data-fora-da-troca>{fora.map((f) => <p key={f}>{f}</p>)}</div>}
          onFechar={(mudou) => { setAbertas(null); if (mudou) aoTrocar(); }} />, document.body,
      )}
    </>
  );
}

/** Demitir e Inativar colaborador: as visitas marcadas com a pessoa vão para outro técnico sem sair da janela */
export function TrocarTecnicoDeQuemSai({ tecnicoId, visitas, aoTrocar }: { tecnicoId: string; visitas?: number; aoTrocar: () => void }) {
  const { pode } = usePermissoes();
  if (!visitas || !pode("ordens", "editar")) return null;
  return <div className="flex flex-wrap gap-2"><BotaoTrocar alvo={{ tecnicoId }} de={tecnicoId} rotulo={`Trocar técnico de ${plural(visitas, "visita", "visitas")}`} aoTrocar={aoTrocar} data-trocar-quem-sai="" /></div>;
}

/** A barra da lista de OS sem técnico: escolhe quem atende as visitas das OS marcadas */
export function TrocarTecnicoDasOs() {
  const sel = useSelecaoMassa();
  const { pode } = usePermissoes();
  if (!pode("ordens", "editar")) return null;
  const osIds = [...sel.selecionados];
  return <BotaoTrocar alvo={{ osIds }} de={SEM_TECNICO_ATIVO} rotulo="Trocar técnico" desabilitado={!osIds.length} aoTrocar={sel.limpar} data-acao-massa="trocar-tecnico" />;
}

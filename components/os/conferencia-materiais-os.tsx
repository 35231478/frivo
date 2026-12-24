"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCheck, PackageCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { toast } from "@/components/ui/avisos";
import { formatarDataHora } from "@/lib/utils";
import { formatarQtd } from "@/lib/estoque/regras";
import { ROTULO_DESTAQUE, type TipoDestaque } from "@/lib/materiais/regras";
import type { ItemFila, SituacaoConferenciaOs } from "@/lib/materiais/conferencia-server";

const TOM_DESTAQUE: Record<TipoDestaque, TomStatus> = { BAIXA_REPETIDA: "atrasado", ESTOQUE_NEGATIVO: "atrasado", FORA_DO_PREVISTO: "atencao", SEM_MATERIAL: "previsto" };

interface Resposta { conferencia: { situacao: SituacaoConferenciaOs; item: ItemFila } | null; podeAprovar: boolean }

/**
 * OS › Materiais: a CONFERÊNCIA dos materiais desta OS, a mesma regra da fila (lib/materiais/conferencia-server).
 * Parte 5c: o caminho principal é o painel Conferir (o botão do topo); este aviso continua aqui, com o mesmo aprovar.
 * Pendente: o aviso "A conferir" com os destaques, o previsto e "Aprovar conferência" (OS › Conferir
 * materiais). Corrigir ou estornar uma linha fica na lista de materiais usados em campo, logo abaixo. Conferida: quem
 * e quando. A OS fora da conferência (ou a empresa com a conferência desligada) não mostra nada.
 */
export function ConferenciaMateriaisOs({ osId, versao = 0, onAprovada }: { osId: string; versao?: number; onAprovada?: () => void }) {
  const [dados, setDados] = useState<Resposta | null>(null);
  const [aprovando, setAprovando] = useState(false);
  const carregar = useCallback(async () => {
    const r = await fetch(`/api/ordens/${osId}/conferencia-materiais`, { cache: "no-store" });
    setDados(r.ok ? await r.json() : null);
  }, [osId]);
  useEffect(() => { void carregar(); }, [carregar, versao]);

  async function aprovar() {
    setAprovando(true);
    try {
      const r = await fetch("/api/materiais/conferencia", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ osIds: [osId] }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast(j.erro ?? "Não foi possível aprovar a conferência. Tente de novo.", "erro"); return; }
      toast("Conferência aprovada.");
      await carregar();
      onAprovada?.();
    } finally { setAprovando(false); }
  }

  const c = dados?.conferencia;
  if (!c) return null;
  const i = c.item;

  if (c.situacao === "conferida") {
    return (
      <p className="text-sm text-ink-muted inline-flex items-center gap-1.5" data-conferencia-os="conferida">
        <CheckCheck className="w-4 h-4 text-ok" aria-hidden="true" />
        Materiais conferidos{i.conferidoPor ? ` por ${i.conferidoPor}` : ""}{i.conferidoEm ? ` em ${formatarDataHora(i.conferidoEm)}` : ""}
      </p>
    );
  }

  return (
    <section className="rounded-card border border-atencao/30 bg-atencao-claro px-4 py-3 space-y-2" data-conferencia-os="pendente">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="text-sm font-semibold text-atencao-texto inline-flex items-center gap-1.5 flex-1 min-w-0">
          <PackageCheck className="w-4 h-4 shrink-0" aria-hidden="true" /> A conferir
        </h3>
        {dados.podeAprovar && (
          <Button size="sm" variant="outline" loading={aprovando} onClick={aprovar} className="bg-white" data-acao="aprovar-conferencia-os">
            <CheckCheck className="w-4 h-4" /> Aprovar conferência
          </Button>
        )}
      </div>
      {i.destaques.length > 0 && (
        <div className="flex flex-wrap gap-1.5" data-destaques>
          {i.destaques.map((d, k) => (
            <StatusPill key={k} tom={TOM_DESTAQUE[d.tipo]} tamanho="sm" className="whitespace-normal max-w-full rounded-lg" data-destaque={d.tipo}>{ROTULO_DESTAQUE[d.tipo]}: {d.texto}</StatusPill>
          ))}
        </div>
      )}
      <p className="text-xs text-ink-muted" data-previsto-os>
        {i.previstos.length
          ? <>Previsto: {i.previstos.map((p) => `${p.nome} ${formatarQtd(p.quantidade)} ${p.unidade}`).join(" · ")}</>
          : "Sem material previsto no serviço."}
        {i.lancados.length === 0 && " Nenhum material lançado em campo."}
        {/* Parte 5a: a OS sem material também passa pela conferência quando tem algo a cobrar */}
        {i.lancados.length === 0 && i.previstos.length === 0 && " Confira os valores da OS antes de faturar."}
      </p>
    </section>
  );
}

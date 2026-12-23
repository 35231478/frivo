"use client";

/**
 * A9 (DUPLA E EQUIPES): "Quem está junto?" na OS aberta do técnico. A empresa liga em Configurações › App do
 * colaborador ("Perguntar quem está junto na atividade"). Na atividade com duas pessoas ou mais, pergunta UMA vez, com
 * a equipe já marcada; a resposta vai pela fila do aparelho (vale sem sinal) e o cartão some. As horas, o Executado
 * por, o desempenho e a comissão contam só os presentes (lib/equipes/presentes-server). Depois disso, quem corrige é o
 * escritório, na OS.
 */
import { useState } from "react";
import { toast } from "@/components/ui/avisos";
import { perguntaNoApp } from "@/lib/equipes/presentes";
import type { ExecucaoTela, NovaOperacao, OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

export function PerguntaPresentes({ r, x, fila, registrar }: {
  r: Pick<RetratoAtividade, "presentes">; x: Pick<ExecucaoTela, "atividade" | "bloqueada">;
  fila: readonly OperacaoFila[]; registrar: (ops: NovaOperacao[]) => Promise<void>;
}) {
  const p = r.presentes;
  // Sem toque, a equipe inteira fica marcada: guarda só quem foi desmarcado
  const [fora, setFora] = useState<ReadonlySet<string>>(new Set());
  const [gravando, setGravando] = useState(false);
  if (x.bloqueada || !p || !perguntaNoApp(p, x.atividade, fila)) return null;
  const marcados = p.pessoas.filter((t) => t.id === p.eu || !fora.has(t.id)).map((t) => t.id);
  const trocar = (id: string) => setFora((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  async function confirmar() {
    if (gravando || !marcados.length) return;
    setGravando(true);
    try {
      await registrar([{ tipo: "presentes", atividadeId: x.atividade.id, dados: { tecnicoIds: marcados } }]);
      toast("Equipe confirmada.");
    } finally { setGravando(false); }
  }
  return (
    <section className="rounded-card border border-surface-border bg-white px-4 py-3 space-y-2" aria-labelledby="titulo-presentes" data-pergunta-presentes={p.pessoas.length}>
      <h2 id="titulo-presentes" className="text-base font-semibold text-ink">Quem está junto?</h2>
      <ul>
        {p.pessoas.map((t) => (
          <li key={t.id}>
            {/* Quem está com o aparelho está na atividade: fica marcado (o servidor também o inclui sempre) */}
            <label className="flex items-center gap-3 min-h-[48px] touch-target" data-pessoa={t.id}>
              <input type="checkbox" checked={marcados.includes(t.id)} disabled={t.id === p.eu} onChange={() => trocar(t.id)}
                className="w-5 h-5 shrink-0 accent-primary-600" />
              <span className="min-w-0 break-words text-base text-ink">{t.nome}{t.responsavel && <span className="text-ink-muted"> (responsável)</span>}</span>
            </label>
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => void confirmar()} disabled={gravando || !marcados.length} data-confirmar-presentes
        className="w-full rounded-card border border-surface-border bg-white min-h-[48px] py-2 text-base font-semibold text-ink touch-target disabled:opacity-40">Confirmar</button>
    </section>
  );
}

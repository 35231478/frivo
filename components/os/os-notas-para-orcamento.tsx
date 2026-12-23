"use client";

import { useEffect, useState } from "react";
import { Camera, ClipboardCheck, Loader2, MessageSquareText } from "lucide-react";
import { formatarDataHora } from "@/lib/utils";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

/** O que GET /api/ordens/[id]/pendencia-orcamento?painel=1 devolve (lib/orcamentos/pendencia-server › notasDaOsParaOrcamento) */
export interface NotasDaOs {
  atividades: {
    id: string; titulo: string; tipo: string | null; tecnico: string | null; concluidaEm: string | null;
    observacao: string | null; resumo: string | null; pedidoOrcamento: string | null;
    equipamentos: { equipamento: string; observacao: string }[];
  }[];
  atencao: { item: string; observacao: string | null; equipamento: string | null }[];
  equipamentos: { id: string; titulo: string; detalhe: string | null }[];
  fotos: { chave: string; src: string; legenda: string | null; equipamento: string | null }[];
}

/**
 * R5: ao lado do orçamento novo que nasce da OS (a vistoria), o que o técnico escreveu e as fotos. Só leitura: o
 * escritório monta os itens olhando para cá (a escolha de itens e peças não é automática).
 */
export function NotasDaOsParaOrcamento({ osId, numeroOs }: { osId: string; numeroOs: string }) {
  const [notas, setNotas] = useState<NotasDaOs | null>(null);
  const [erro, setErro] = useState("");
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    let vivo = true;
    fetch(`/api/ordens/${encodeURIComponent(osId)}/pendencia-orcamento?painel=1`)
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!vivo) return;
        if (r.ok) setNotas(d); else setErro(d.erro ?? "Não foi possível ler a OS. Tente de novo.");
      })
      .catch(() => vivo && setErro("Sem conexão. Tente de novo."));
    return () => { vivo = false; };
  }, [osId, tentativa]);

  return (
    <aside className="card-padded space-y-4 text-sm" data-notas-da-os={osId} aria-label={`O que foi visto na ${rotuloDaOs(numeroOs)}`}>
      <h3 className="section-title">O que foi visto na {rotuloDaOs(numeroOs)}</h3>
      {erro && <ErroAoCarregar compacto oque="as notas da OS" motivo={erro} onTentar={() => { setErro(""); setTentativa((n) => n + 1); }} />}
      {!erro && !notas && <p className="flex items-center gap-2 text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando…</p>}
      {notas && <ConteudoNotas notas={notas} />}
    </aside>
  );
}

export function ConteudoNotas({ notas }: { notas: NotasDaOs }) {
  const textos = notas.atividades.filter((a) => a.observacao || a.resumo || a.pedidoOrcamento !== null || a.equipamentos.length);
  const vazio = !textos.length && !notas.atencao.length && !notas.fotos.length;
  if (vazio) return <p className="text-ink-muted" data-notas-vazias>O técnico não deixou observação nem foto nesta OS.</p>;
  return (
    <>
      {textos.map((a) => (
        <section key={a.id} className="space-y-1.5" data-nota-atividade={a.id}>
          <p className="font-semibold text-ink flex items-center gap-1.5">
            <MessageSquareText className="w-4 h-4 text-ink-muted shrink-0" aria-hidden /> {a.tipo ?? a.titulo}
          </p>
          <p className="text-xs text-ink-muted">
            {[a.tecnico, a.concluidaEm ? `concluída em ${formatarDataHora(a.concluidaEm)}` : null].filter(Boolean).join(", ")}
          </p>
          {a.pedidoOrcamento !== null && (
            <p className="rounded-lg bg-atencao-claro border border-atencao/20 px-2.5 py-1.5 text-ink whitespace-pre-wrap break-words" data-pedido-tecnico>
              <strong>Precisa de orçamento.</strong>{a.pedidoOrcamento ? ` ${a.pedidoOrcamento}` : ""}
            </p>
          )}
          {a.observacao && <p className="text-ink whitespace-pre-wrap break-words" data-nota-observacao>{a.observacao}</p>}
          {a.resumo && a.resumo !== a.observacao && <p className="text-ink whitespace-pre-wrap break-words" data-nota-resumo>{a.resumo}</p>}
          {a.equipamentos.map((e, i) => (
            <p key={i} className="text-ink whitespace-pre-wrap break-words"><span className="text-ink-muted">{e.equipamento}:</span> {e.observacao}</p>
          ))}
        </section>
      ))}

      {notas.atencao.length > 0 && (
        <section className="space-y-1.5" data-notas-atencao>
          <p className="font-semibold text-ink flex items-center gap-1.5"><ClipboardCheck className="w-4 h-4 text-atencao-texto shrink-0" aria-hidden /> Itens do checklist em atenção</p>
          <ul className="space-y-1">
            {notas.atencao.map((c, i) => (
              <li key={i} className="text-ink break-words">
                {c.equipamento && <span className="text-ink-muted">{c.equipamento}: </span>}
                {c.item}{c.observacao ? `. ${c.observacao}` : ""}
              </li>
            ))}
          </ul>
        </section>
      )}

      {notas.fotos.length > 0 && (
        <section className="space-y-1.5" data-notas-fotos>
          <p className="font-semibold text-ink flex items-center gap-1.5"><Camera className="w-4 h-4 text-ink-muted shrink-0" aria-hidden /> Fotos ({notas.fotos.length})</p>
          <ul className="grid grid-cols-3 gap-2">
            {notas.fotos.map((f) => (
              <li key={f.chave} className="min-w-0">
                <a href={f.src} target="_blank" rel="noopener noreferrer" className="block aspect-square rounded-lg overflow-hidden border border-surface-border bg-surface-page"
                  title={[f.equipamento, f.legenda].filter(Boolean).join(": ") || "Abrir a foto"}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={f.src} alt={f.legenda ?? ""} loading="lazy" className="w-full h-full object-cover" />
                </a>
                {f.legenda && <p className="mt-0.5 text-[11px] text-ink-muted truncate">{f.legenda}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

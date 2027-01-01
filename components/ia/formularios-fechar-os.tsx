"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import { perguntasVisiveis, ROTULO_SITUACAO_FORMULARIO, tituloRespostas, type FormularioDaOs, type PerguntaDoFormulario } from "@/lib/os/ficha/formularios-field";
import { cn } from "@/lib/utils";

/**
 * As respostas dos formulários da OS, para conferir antes de concluir. Só leitura: vem da rota da aba Formulários (mesma
 * permissão), não entra no selo nem no histórico da conversa. Responder e corrigir seguem na aba da OS.
 */
export function FormulariosFecharOs({ osId, aoAbrir }: { osId: string; aoAbrir?: () => void }) {
  const [lista, setLista] = useState<FormularioDaOs[] | null>(null);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    const ctrl = new AbortController();
    fetch(`/api/ordens/${osId}/formularios`, { signal: ctrl.signal })
      .then(async (r) => { if (!r.ok) throw new Error(); return (await r.json()) as { formularios: FormularioDaOs[] }; })
      .then((j) => setLista(j.formularios.filter((f) => !f.arquivado)))
      .catch(() => { if (!ctrl.signal.aborted) setErro(true); });
    return () => ctrl.abort();
  }, [osId]);
  const naAba = <Link href={`/ordens/${osId}?aba=formularios`} onClick={aoAbrir} className="text-acento hover:underline" data-abrir-formularios>Abrir formulários</Link>;
  if (erro) return <p className="mt-2 text-ink-muted" data-formularios-erro>Os formulários não carregaram. {naAba}</p>;
  if (!lista?.length) return null;
  return (
    <section className="mt-2" data-formularios-fechar>
      <p className="flex flex-wrap items-center justify-between gap-x-3"><span className="font-medium text-ink">Formulários ({lista.length})</span>{naAba}</p>
      <ul className="mt-1 divide-y divide-surface-linha rounded-lg border border-surface-border bg-white">
        {lista.map((f) => <Formulario key={f.chave} f={f} />)}
      </ul>
    </section>
  );
}

function Formulario({ f }: { f: FormularioDaOs }) {
  const [aberto, setAberto] = useState(false);
  const perguntas = perguntasVisiveis(f.perguntas);
  return (
    <li className="px-3 py-1" data-formulario-da-os={f.situacao}>
      <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} disabled={!perguntas.length} className="flex min-h-10 w-full items-center gap-2 text-left">
        <span className="min-w-0 flex-1">
          <span className="block break-words text-ink">{f.nome}</span>
          <span className="block break-words text-xs text-ink-muted">{ROTULO_SITUACAO_FORMULARIO[f.situacao]} · {tituloRespostas(f)}</span>
        </span>
        {perguntas.length > 0 && <ChevronDown className={cn("h-4 w-4 shrink-0 text-ink-muted transition-transform", aberto && "rotate-180")} aria-hidden />}
      </button>
      {aberto && (
        <ol className="space-y-1.5 pb-2" data-respostas-fechar>
          {perguntas.map((p, i) => (
            <li key={p.id}>
              <span className="block break-words text-ink-muted">{p.numero ?? i + 1}. {p.texto}</span>
              <span className={cn("block whitespace-pre-line break-words", p.alerta ? "text-atencao-texto" : "text-ink")}>{textoDaResposta(p)}</span>
            </li>
          ))}
        </ol>
      )}
    </li>
  );
}

/** A resposta por extenso, a observação e quantas fotos. O arquivo se abre na aba da OS */
export function textoDaResposta(p: PerguntaDoFormulario): string {
  const fotos = p.fotos.length ? `${p.fotos.length} ${p.fotos.length === 1 ? "foto" : "fotos"}` : null;
  return [p.resposta ?? (p.arquivo ? "Arquivo anexado" : null), p.observacao, fotos].filter(Boolean).join(" · ") || "Sem resposta";
}

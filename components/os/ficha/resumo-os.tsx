"use client";

/**
 * RESUMO DA OS COM IA (OS igual ao Field, parte 7). O cartão azul claro do Field: o título no centro (só o texto:
 * sem o brilho da IA, decisão do Edione 18/12), "Refazer" e o lápis à direita, o texto cortado e "Mostrar mais".
 *  - Ao abrir a OS, pede o resumo: se não há ou a OS mudou desde o último, a IA faz um novo. Enquanto isso, um
 *    carregamento discreto: o texto que já há fica mais claro (ou duas linhas cinza, sem texto), sem aviso escrito;
 *  - "Refazer" gera de novo; se alguém escreveu à mão, pergunta antes;
 *  - o lápis edita, e o escrito à mão não é trocado sozinho;
 *  - chegou registro depois da conclusão e o resumo dizia "não atendido": o aviso "Resumo desatualizado", com um toque
 *    para atualizar. Até lá nada muda, nem aqui nem no relatório do cliente (lib/os/resumo-desatualizado);
 *  - sem a IA (ou até ela responder), mostra a descrição e as conclusões, como antes.
 */
import { useEffect, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronUp, Pencil, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { resumoProvisorio } from "@/lib/os/ficha/geral-field";
import { RESUMO_MAX } from "@/lib/os/ficha/dados-novos-field";
import { EVENTO_RESUMO_ATUALIZADO } from "@/lib/os/resumo-desatualizado";
import { textoContador } from "@/lib/os/ficha/editar-atividade";
import { cn } from "@/lib/utils";

interface Desatualizado { atividadeId: string; titulo: string; equipamentos: string[] }
interface Resposta { resumo?: string | null; editado?: boolean; motivo?: string | null; erro?: string; desatualizados?: Desatualizado[]; atividades?: { id: string; resumo: string }[] }

export function ResumoDaOs({ os, onAtualizado }: { os: any; onAtualizado?: () => void }) {
  const { pode } = usePermissoes();
  const podeEditar = pode("ordens", "editar");
  const [resumo, setResumo] = useState<string | null>(os.resumo ?? null);
  const [editado, setEditado] = useState<boolean>(!!os.resumoEditado);
  const [gerando, setGerando] = useState(false);
  const [aberto, setAberto] = useState(false);
  const [editando, setEditando] = useState(false);
  const [rascunho, setRascunho] = useState("");
  const [perguntaRefazer, setPerguntaRefazer] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [desatualizados, setDesatualizados] = useState<Desatualizado[]>([]);

  const aplicar = (d: Resposta) => {
    if (d.resumo !== undefined) setResumo(d.resumo ?? null);
    if (d.editado !== undefined) setEditado(!!d.editado);
    if (d.desatualizados) setDesatualizados(d.desatualizados);
  };

  // Ao abrir: o resumo gravado ou um novo, se a OS mudou (o servidor decide)
  useEffect(() => {
    let vivo = true;
    setGerando(true);
    fetch(`/api/ordens/${os.id}/resumo`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Resposta | null) => { if (vivo && d) aplicar(d); })
      .catch(() => null)
      .finally(() => { if (vivo) setGerando(false); });
    return () => { vivo = false; };
  }, [os.id]);

  async function atualizarConclusao() {
    setErro(""); setGerando(true);
    try {
      const r = await fetch(`/api/ordens/${os.id}/resumo`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "atualizar" }) });
      const d: Resposta = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível atualizar o resumo. Tente de novo."); return; }
      setDesatualizados([]); aplicar(d);
      for (const atividade of d.atividades ?? []) window.dispatchEvent(new CustomEvent(EVENTO_RESUMO_ATUALIZADO, { detail: { osId: os.id, atividade } }));
      onAtualizado?.();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setGerando(false); }
  }

  async function refazer() {
    setPerguntaRefazer(false); setErro(""); setGerando(true);
    try {
      const r = await fetch(`/api/ordens/${os.id}/resumo`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "refazer" }) });
      const d: Resposta = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível refazer o resumo. Tente de novo."); return; }
      aplicar(d);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setGerando(false); }
  }

  async function salvar() {
    setSalvando(true); setErro("");
    try {
      const r = await fetch(`/api/ordens/${os.id}/resumo`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ texto: rascunho }) });
      const d: Resposta = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível salvar o resumo. Tente de novo."); return; }
      aplicar(d); setEditando(false);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  const texto = resumo?.trim() ? resumo : resumoProvisorio(os);
  if (!texto && !gerando && !editando && !desatualizados.length) return null;
  const chegaram = desatualizados.flatMap((x) => x.equipamentos);
  const longo = !!texto && (texto.length > 240 || texto.split("\n").length > 3);
  // A IA ainda não respondeu e não há resumo gravado: o carregamento discreto
  const carregando = gerando && !resumo;

  return (
    <section className="rounded-card bg-acento-claro px-5 py-4" aria-busy={carregando} data-resumo-os data-resumo-ia={resumo ? (editado ? "editado" : "ia") : "provisorio"}>
      <div className="relative mb-2 flex items-center justify-center">
        <h2 className="flex items-center gap-2 font-display text-[15px] font-semibold text-ink">
          Resumo da OS
        </h2>
        {podeEditar && !editando && (
          <div className="absolute right-0 max-lg:-right-3 flex items-center gap-1 max-lg:gap-0">
            <button type="button" onClick={() => (editado ? setPerguntaRefazer(true) : void refazer())} disabled={gerando}
              title="Refazer o resumo" aria-label="Refazer o resumo" data-resumo-refazer
              className="w-8 h-8 max-lg:w-11 max-lg:h-11 rounded-lg inline-flex items-center justify-center text-acento hover:bg-white disabled:opacity-50">
              <RotateCw className={cn("w-4 h-4", gerando && "animate-spin")} aria-hidden />
            </button>
            <button type="button" onClick={() => { setRascunho(resumo ?? texto ?? ""); setEditando(true); setErro(""); }}
              title="Editar o resumo" aria-label="Editar o resumo" data-resumo-editar
              className="w-8 h-8 max-lg:w-11 max-lg:h-11 rounded-lg inline-flex items-center justify-center text-acento hover:bg-white">
              <Pencil className="w-4 h-4" aria-hidden />
            </button>
          </div>
        )}
      </div>

      {chegaram.length > 0 && (
        <div className="mb-3 rounded-lg border border-atencao/30 bg-atencao-claro px-3 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-2" role="status" data-resumo-desatualizado={chegaram.length}>
          <div className="flex-1 min-w-[12rem] text-sm">
            <p className="flex items-center gap-1.5 font-semibold text-atencao-texto"><AlertTriangle className="w-4 h-4 shrink-0" aria-hidden /> Resumo desatualizado</p>
            <p className="mt-0.5 text-ink break-words">Registro recebido depois da conclusão: {chegaram.slice(0, 3).join("; ")}{chegaram.length > 3 ? ` e mais ${chegaram.length - 3}` : ""}.</p>
          </div>
          {podeEditar && <Button type="button" size="sm" loading={gerando} onClick={() => void atualizarConclusao()} data-resumo-atualizar>Atualizar resumo</Button>}
        </div>
      )}

      {perguntaRefazer && (
        <div className="mb-3 rounded-lg bg-white px-3 py-2 text-sm text-ink flex flex-wrap items-center gap-2" role="alert" data-resumo-pergunta>
          <span className="flex-1 min-w-[12rem]">Este resumo foi escrito à mão. Trocar pelo da IA?</span>
          <Button type="button" variant="secondary" size="sm" onClick={() => setPerguntaRefazer(false)}>Manter</Button>
          <Button type="button" size="sm" onClick={() => void refazer()} data-resumo-trocar>Trocar</Button>
        </div>
      )}

      {editando ? (
        <div data-resumo-edicao>
          <Textarea value={rascunho} onChange={(e) => setRascunho(e.target.value.slice(0, RESUMO_MAX))} rows={5} aria-label="Resumo da OS" className="bg-white" />
          <p className="mt-1 text-right text-xs text-ink-subtle tabular-nums">{textoContador(rascunho, RESUMO_MAX)}</p>
          <div className="mt-2 flex justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setEditando(false)}>Cancelar</Button>
            <Button type="button" size="sm" loading={salvando} onClick={() => void salvar()} data-resumo-salvar>Salvar</Button>
          </div>
        </div>
      ) : (
        <>
          {carregando && !texto && (
            <div className="space-y-2 py-1" data-resumo-carregando>
              <span className="sr-only">Carregando o resumo</span>
              <div className="h-3 w-full rounded bg-white/80" aria-hidden />
              <div className="h-3 w-2/3 rounded bg-white/80" aria-hidden />
            </div>
          )}
          {texto && <p className={cn("text-sm text-ink-muted whitespace-pre-wrap break-words", !aberto && "line-clamp-3", carregando && "opacity-60")}
            data-resumo-texto data-resumo-carregando={carregando || undefined}>{texto}</p>}
          {longo && (
            <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} data-resumo-mostrar
              className="mt-2 max-lg:mt-0 max-lg:min-h-11 max-lg:px-3 mx-auto flex items-center gap-1 text-xs font-semibold text-acento hover:underline">
              {aberto ? <>Mostrar menos <ChevronUp className="w-3.5 h-3.5" aria-hidden /></> : <>Mostrar mais <ChevronDown className="w-3.5 h-3.5" aria-hidden /></>}
            </button>
          )}
        </>
      )}
      {erro && <p className="mt-2 text-xs text-atrasado-texto" role="alert" data-resumo-erro>{erro}</p>}
    </section>
  );
}

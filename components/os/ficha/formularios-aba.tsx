"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Archive, ArchiveRestore, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, RefreshCw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { Lightbox, type ItemLightbox } from "@/components/ui/lightbox";
import { toast } from "@/components/ui/avisos";
import { cn, formatarDataHora } from "@/lib/utils";
import type { FotoGaleria } from "@/lib/os/galeria";
import {
  POR_PAGINA, ROTULO_SITUACAO_FORMULARIO, filtrarFormularios, formularioAvaliado, textoPontos, tiposDeFormulario, tituloRespostas,
  type FormularioDaOs, type PerguntaDoFormulario, type SituacaoFormulario,
} from "@/lib/os/ficha/formularios-field";

/**
 * OS IGUAL AO FIELD, PARTE 3: a aba Formulários. Esquerda: "Tipo de formulário", Responder, a busca, Atualizar, um
 * cartão por formulário (situação, pontos, nome, Público ou Privado, quem respondeu e quem editou por último) e a
 * paginação. Direita: "Respostas (n)", Visibilidade, Arquivar e Salvar; cada pergunta num quadro numerado, com as
 * opções e os pontos de cada uma, a resposta e as fotos. Frivo: "Equipamentos da visita" no fim da lista leva à
 * visita, na Geral, onde está o resto do atendimento do equipamento.
 */

const TOM_SITUACAO: Record<SituacaoFormulario, TomStatus> = { RESPONDIDO: "ok", EM_ANDAMENTO: "atencao", NAO_RESPONDIDO: "previsto" };

export function FormulariosAba({ osId, fotos, podeEditar, onVerVisita, onContagem }: {
  osId: string;
  /** As fotos da galeria da OS (o endereço de cada foto das respostas) */
  fotos: FotoGaleria[];
  podeEditar: boolean;
  /** "Equipamentos da visita": a visita aberta na Geral */
  onVerVisita: (atividadeId: string) => void;
  /** O número do selo da aba acompanha o que a lista trouxe */
  onContagem?: (n: number) => void;
}) {
  const [lista, setLista] = useState<FormularioDaOs[] | null>(null);
  const [erro, setErro] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [tipo, setTipo] = useState("");
  const [busca, setBusca] = useState("");
  const [arquivados, setArquivados] = useState(false);
  const [pagina, setPagina] = useState(0);
  const [aberto, setAberto] = useState<string | null>(null);
  const respostasRef = useRef<HTMLElement>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const r = await fetch(`/api/ordens/${osId}/formularios`);
      if (!r.ok) throw new Error(String(r.status));
      const d = await r.json();
      setLista(d.formularios ?? []);
      setErro(false);
      onContagem?.((d.formularios ?? []).length);
    } catch { setErro(true); } finally { setCarregando(false); }
  }, [osId, onContagem]);
  useEffect(() => { void carregar(); }, [carregar]);

  const filtrados = useMemo(() => filtrarFormularios(lista ?? [], { tipo, busca, arquivados }), [lista, tipo, busca, arquivados]);
  const paginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
  const pag = Math.min(pagina, paginas - 1);
  const visiveis = filtrados.slice(pag * POR_PAGINA, (pag + 1) * POR_PAGINA);
  const atual = filtrados.find((f) => f.chave === aberto) ?? visiveis[0] ?? null;
  const tipos = tiposDeFormulario(lista ?? []);
  const temArquivados = (lista ?? []).some((f) => f.arquivado);

  function escolher(f: FormularioDaOs) {
    setAberto(f.chave);
    // no celular as respostas ficam embaixo da lista
    if (typeof window !== "undefined" && window.matchMedia?.("(max-width: 1023px)").matches) respostasRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }

  function mudou(f: FormularioDaOs) {
    setLista((l) => (l ?? []).map((x) => (x.chave === f.chave ? f : x)));
  }

  return (
    <div className="bg-white rounded-card border border-surface-border shadow-card grid grid-cols-1 lg:grid-cols-[22rem_minmax(0,1fr)] min-w-0" data-aba-formularios>
      {/* esquerda: a lista */}
      <section className="lg:border-r border-surface-border flex flex-col min-w-0" aria-label="Formulários da OS">
        <div className="flex items-center gap-3 px-4 py-3 border-b border-surface-border">
          <label className="flex items-center gap-2 text-sm text-ink-muted flex-1 min-w-0">
            <span className="shrink-0">Tipo de formulário:</span>
            <select value={tipo} onChange={(e) => { setTipo(e.target.value); setPagina(0); }} aria-label="Tipo de formulário" data-tipo-formulario
              className="flex-1 min-w-0 max-w-[12rem] truncate bg-transparent text-sm font-semibold text-acento rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-acento cursor-pointer">
              <option value="">Todos</option>
              {tipos.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          {podeEditar && atual && (
            <Link href={`/ordens/${osId}/atividades/${atual.atividade.id}/executar`} data-responder-formulario
              className="shrink-0 h-9 px-3 inline-flex items-center rounded-lg border border-acento text-acento text-sm font-semibold hover:bg-acento-claro">
              Responder
            </Link>
          )}
        </div>
        <div className="flex items-center gap-3 px-4 pt-3">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden />
            <Input value={busca} onChange={(e) => { setBusca(e.target.value); setPagina(0); }} placeholder="Pesquisar por nome" aria-label="Pesquisar formulário por nome" className="pl-9" data-busca-formulario />
          </div>
          <button type="button" onClick={() => void carregar()} disabled={carregando} title={carregando ? "Carregando os formulários…" : undefined} data-atualizar-formularios
            className="shrink-0 inline-flex items-center gap-1 text-sm font-semibold text-acento hover:underline disabled:opacity-50">
            <RefreshCw className={cn("w-4 h-4", carregando && "animate-spin")} aria-hidden /> Atualizar
          </button>
        </div>

        <div className="p-4 space-y-3 flex-1">
          {erro && !lista ? (
            <p className="text-sm text-atrasado" role="alert">Não foi possível carregar os formulários. Toque em Atualizar.</p>
          ) : !lista ? (
            <p className="text-sm text-ink-muted" aria-busy="true">Carregando os formulários…</p>
          ) : !filtrados.length ? (
            <p className="text-sm text-ink-muted rounded-lg border border-dashed border-surface-border px-4 py-6 text-center" data-formularios-vazio>
              {lista.length ? (arquivados ? "Nenhum formulário arquivado." : "Nenhum formulário com esse filtro.") : "Nenhum formulário nesta OS. O checklist de cada equipamento atendido aparece aqui."}
            </p>
          ) : visiveis.map((f) => (
            <CartaoFormulario key={f.chave} f={f} selecionado={atual?.chave === f.chave} onEscolher={() => escolher(f)} />
          ))}
          {atual && (
            <button type="button" onClick={() => onVerVisita(atual.atividade.id)} data-equipamentos-da-visita
              className="w-full h-10 rounded-lg border border-surface-border text-sm font-medium text-ink hover:bg-surface-page">
              Equipamentos da visita
            </button>
          )}
          {(temArquivados || arquivados) && (
            <label className="flex items-center gap-2 text-sm text-ink-muted">
              <input type="checkbox" checked={arquivados} onChange={(e) => { setArquivados(e.target.checked); setPagina(0); setAberto(null); }} data-mostrar-arquivados />
              Mostrar só os arquivados
            </label>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 px-4 py-3 border-t border-surface-border" data-paginacao-formularios>
          <p className="text-sm text-ink-muted">
            {filtrados.length ? `${pag * POR_PAGINA + 1} - ${pag * POR_PAGINA + visiveis.length} de ${filtrados.length} ${filtrados.length === 1 ? "item" : "itens"}.` : "0 itens."}
          </p>
          <div className="flex gap-1.5">
            {([[ChevronsLeft, "Primeira página", 0], [ChevronLeft, "Página anterior", pag - 1], [ChevronRight, "Próxima página", pag + 1], [ChevronsRight, "Última página", paginas - 1]] as const).map(([Icone, rotulo, alvo]) => (
              <button key={rotulo} type="button" aria-label={rotulo} title={rotulo} disabled={alvo < 0 || alvo > paginas - 1 || alvo === pag}
                onClick={() => setPagina(alvo)} className="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-surface-border text-ink-muted hover:text-ink disabled:opacity-40">
                <Icone className="w-4 h-4" aria-hidden />
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* direita: as respostas */}
      <section ref={respostasRef} className="min-w-0 border-t lg:border-t-0 border-surface-border" aria-label="Respostas do formulário" data-respostas-formulario>
        {atual ? <Respostas key={atual.chave} osId={osId} f={atual} fotos={fotos} podeEditar={podeEditar} onMudou={mudou} />
          : <p className="p-6 text-sm text-ink-muted">Escolha um formulário na lista para ver as respostas.</p>}
      </section>
    </div>
  );
}

function CartaoFormulario({ f, selecionado, onEscolher }: { f: FormularioDaOs; selecionado: boolean; onEscolher: () => void }) {
  const linha = (rotulo: string, valor: string | null) => valor && (
    <p className="text-sm text-ink-muted">{rotulo} <span className="text-ink">{valor}</span></p>
  );
  return (
    <button type="button" onClick={onEscolher} aria-pressed={selecionado} data-cartao-formulario={f.chave} data-origem-formulario={f.origem}
      className={cn("w-full text-left rounded-card border bg-white", selecionado ? "border-acento ring-1 ring-acento bg-acento-claro/30" : "border-surface-border hover:border-acento/50")}>
      <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 border-b border-surface-border">
        <StatusPill tom={TOM_SITUACAO[f.situacao]} tamanho="sm">{ROTULO_SITUACAO_FORMULARIO[f.situacao]}</StatusPill>
        <StatusPill tom="acento" tamanho="sm" data-pontos-formulario={f.pontos}>Pontos: {f.pontos}</StatusPill>
        {f.arquivado && <StatusPill tom="previsto" tamanho="sm">Arquivado</StatusPill>}
      </div>
      <div className="px-4 py-3 space-y-0.5">
        <p className="font-semibold text-ink truncate" title={f.nome}>{f.nome}</p>
        <p className="text-xs text-ink-muted truncate" title={f.detalhe}>{f.detalhe}</p>
        <p className={cn("text-sm", f.privado ? "text-ink-muted" : "text-acento")} data-visibilidade-formulario>{f.privado ? "Privado" : "Público"}</p>
        {linha("Respondido por:", f.respondido?.nome ?? null)}
        {linha("Respondido em:", f.respondido?.em ? formatarDataHora(f.respondido.em) : null)}
        {linha("Última edição por:", f.editado?.nome ?? null)}
        {linha("Última edição em:", f.editado?.em ? formatarDataHora(f.editado.em) : null)}
      </div>
    </button>
  );
}

function Respostas({ osId, f, fotos, podeEditar, onMudou }: {
  osId: string; f: FormularioDaOs; fotos: FotoGaleria[]; podeEditar: boolean; onMudou: (f: FormularioDaOs) => void;
}) {
  const [privado, setPrivado] = useState(f.privado);
  const [salvando, setSalvando] = useState<"salvar" | "arquivar" | null>(null);
  const [lightbox, setLightbox] = useState<{ itens: ItemLightbox[]; indice: number } | null>(null);
  const porId = useMemo(() => new Map(fotos.filter((x) => x.origem === "EXECUCAO").map((x) => [x.id, x])), [fotos]);
  // "(0 pts.)" só aparece no formulário que pontua
  const avaliado = formularioAvaliado(f.perguntas);

  async function gravar(corpo: { privado?: boolean; arquivar?: boolean }, qual: "salvar" | "arquivar") {
    setSalvando(qual);
    try {
      const r = await fetch(`/api/ordens/${osId}/formularios/estado`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chave: f.chave, ...corpo }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível salvar o formulário.", "erro"); return; }
      onMudou({ ...f, privado: d.privado, arquivado: d.arquivado });
      toast(qual === "salvar" ? "Formulário salvo." : d.arquivado ? "Formulário arquivado." : "Formulário desarquivado.");
    } catch { toast("Erro de conexão. Tente de novo.", "erro"); } finally { setSalvando(null); }
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 px-5 py-3 border-b border-surface-border">
        <h2 className="text-lg font-semibold text-ink flex-1 min-w-[10rem]" data-titulo-respostas>{tituloRespostas(f)}</h2>
        <label className="flex items-center gap-1 text-sm text-ink-muted">
          Visibilidade:
          <select value={privado ? "privado" : "publico"} onChange={(e) => setPrivado(e.target.value === "privado")} disabled={!podeEditar}
            aria-label="Visibilidade" data-visibilidade className="bg-transparent text-sm font-semibold text-acento rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-acento cursor-pointer disabled:cursor-default">
            <option value="publico">Público</option>
            <option value="privado">Privado</option>
          </select>
        </label>
        {podeEditar && (
          <>
            <Button variant="outline" size="sm" onClick={() => gravar({ arquivar: !f.arquivado }, "arquivar")} loading={salvando === "arquivar"} data-arquivar-formulario>
              {f.arquivado ? <ArchiveRestore className="w-4 h-4" aria-hidden /> : <Archive className="w-4 h-4" aria-hidden />}
              {f.arquivado ? "Desarquivar" : "Arquivar"}
            </Button>
            <Button size="sm" onClick={() => gravar({ privado }, "salvar")} disabled={privado === f.privado} loading={salvando === "salvar"} data-salvar-formulario>Salvar</Button>
          </>
        )}
      </div>
      <ol className="p-5 space-y-4">
        {f.perguntas.length === 0 && <li className="text-sm text-ink-muted">Este equipamento não tem perguntas no checklist.</li>}
        {f.perguntas.map((p, i) => (
          <Pergunta key={p.id} n={i + 1} p={p} avaliado={avaliado} fotos={p.fotos.map((id) => porId.get(id)).filter((x): x is FotoGaleria => !!x)}
            onAbrirFoto={(itens, indice) => setLightbox({ itens, indice })} />
        ))}
      </ol>
      {lightbox && <Lightbox itens={lightbox.itens} indice={lightbox.indice} onIndice={(i) => setLightbox({ ...lightbox, indice: i })} onFechar={() => setLightbox(null)} />}
    </>
  );
}

function Pergunta({ n, p, avaliado, fotos, onAbrirFoto }: { n: number; p: PerguntaDoFormulario; avaliado: boolean; fotos: FotoGaleria[]; onAbrirFoto: (itens: ItemLightbox[], indice: number) => void }) {
  const itens: ItemLightbox[] = fotos.map((f) => ({ src: f.src, baixar: f.baixar, nomeArquivo: `foto-${f.id}.jpg`, titulo: f.legenda, detalhes: [p.texto] }));
  return (
    <li className="rounded-card border border-surface-border p-4 space-y-3" data-pergunta={n} data-alerta={p.alerta ? "" : undefined}>
      <p className="font-semibold text-ink">{n}. {p.texto}</p>
      {p.opcoes ? (
        <ul className="space-y-1.5" role="radiogroup" aria-label={p.texto}>
          {p.opcoes.map((o) => (
            <li key={o.texto} className="flex items-center gap-2 text-sm" role="radio" aria-checked={o.marcada} data-opcao-marcada={o.marcada ? "" : undefined}>
              <span className={cn("w-4 h-4 rounded-full shrink-0", o.marcada ? "border-[5px] border-acento bg-white" : "border-2 border-surface-border")} aria-hidden />
              <span className={cn(o.marcada ? "text-ink font-medium" : "text-ink-muted")}>{o.texto}</span>
              {avaliado && <span className="text-xs italic text-ink-subtle">{textoPontos(o.pontos)}</span>}
            </li>
          ))}
        </ul>
      ) : p.arquivo && p.arquivo.startsWith("data:image") ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={p.arquivo} alt={p.texto} className="max-h-40 rounded-lg border border-surface-border bg-white" />
      ) : (
        <p className={cn("rounded-lg border border-surface-border px-3 py-2 text-sm max-w-md", p.resposta ? "text-ink" : "text-ink-subtle", p.alerta && "border-atencao text-atencao")} data-resposta>
          {p.resposta ?? "Sem resposta"}
        </p>
      )}
      {p.observacao && <p className="text-sm text-ink-muted" data-observacao-pergunta>Observação: {p.observacao}</p>}
      {fotos.length > 0 && (
        <ul className="space-y-2" data-fotos-pergunta>
          {fotos.map((f, i) => (
            <li key={f.chave} className="flex items-start gap-3">
              <button type="button" onClick={() => onAbrirFoto(itens, i)} aria-label={`Abrir a foto ${i + 1}`} className="shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={f.mini ?? f.src} alt="" className="w-24 h-20 object-cover rounded-lg border border-surface-border" />
              </button>
              <div className="min-w-0">
                <p className="text-xs text-ink-muted">Legenda</p>
                <p className="text-sm text-ink">{f.legenda}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

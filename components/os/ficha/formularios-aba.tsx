"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, RefreshCw, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { confirmar } from "@/components/ui/avisos";
import { RespostasDoFormulario } from "@/components/os/ficha/formulario-respostas";
import { cn, formatarDataHora } from "@/lib/utils";
import type { FotoGaleria } from "@/lib/os/galeria";
import {
  POR_PAGINA, ROTULO_SITUACAO_FORMULARIO, filtrarFormularios, tiposDeFormulario, type FormularioDaOs, type SituacaoFormulario,
} from "@/lib/os/ficha/formularios-field";
import { PrimeiraVez, SemResultado, ErroAoCarregar } from "@/components/ui/sem-dado";

/**
 * OS IGUAL AO FIELD, PARTE 3: a aba Formulários. Esquerda: "Tipo de formulário", Responder, a busca, Atualizar, um
 * cartão por formulário (situação, pontos, nome, Público ou Privado, quem respondeu e quem editou por último) e a
 * paginação. Direita: "Respostas (n)", Visibilidade, Arquivar e Salvar, com as respostas editáveis ali mesmo
 * (components/os/ficha/formulario-respostas). Frivo: "Equipamentos da visita" no fim da lista leva à
 * visita, na Geral, onde está o resto do atendimento do equipamento.
 */

const TOM_SITUACAO: Record<SituacaoFormulario, TomStatus> = { RESPONDIDO: "ok", EM_ANDAMENTO: "atencao", NAO_RESPONDIDO: "previsto" };

export function FormulariosAba({ osId, fotos, podeEditar, onVerVisita, onContagem, onMudou }: {
  osId: string;
  /** As fotos da galeria da OS (o endereço de cada foto das respostas) */
  fotos: FotoGaleria[];
  podeEditar: boolean;
  /** "Equipamentos da visita": a visita aberta na Geral */
  onVerVisita: (atividadeId: string) => void;
  /** O número do selo da aba acompanha o que a lista trouxe */
  onContagem?: (n: number) => void;
  /** Uma resposta, foto ou legenda mudou: a OS em volta (Anexos, relatório) se atualiza */
  onMudou?: () => void;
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
  /** Há resposta alterada sem salvar no formulário aberto */
  const semSalvar = useRef(false);
  const sairSemSalvar = async () => !semSalvar.current || confirmar({ titulo: "Sair sem salvar?", mensagem: "As respostas alteradas neste formulário serão perdidas.", confirmarTexto: "Sair sem salvar", cancelarTexto: "Continuar editando", perigo: true });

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

  async function escolher(f: FormularioDaOs) {
    if (f.chave !== atual?.chave) {
      if (!(await sairSemSalvar())) return;
      semSalvar.current = false;
    }
    setAberto(f.chave);
    // no celular as respostas ficam embaixo da lista
    if (typeof window !== "undefined" && window.matchMedia?.("(max-width: 1023px)").matches) respostasRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }

  /** Depois de gravar: a lista se refaz no servidor (situação, pontos, quem editou) com o mesmo formulário aberto */
  async function gravou() {
    if (atual) setAberto(atual.chave);
    await carregar();
    onMudou?.();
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
            <ErroAoCarregar oque="os formulários" onTentar={() => void carregar()} />
          ) : !lista ? (
            <p className="text-sm text-ink-muted" aria-busy="true">Carregando os formulários…</p>
          ) : !filtrados.length ? (
            lista.length
              ? <SemResultado frase={arquivados ? "Nenhum formulário arquivado." : "Nenhum formulário com esse filtro."} onLimpar={() => { setTipo(""); setBusca(""); setArquivados(false); setPagina(0); }} data-formularios-vazio />
              : <PrimeiraVez frase="Nenhum formulário nesta OS." texto="O checklist de cada equipamento atendido aparece aqui." data-formularios-vazio />
          ) : visiveis.map((f) => (
            <CartaoFormulario key={f.chave} f={f} selecionado={atual?.chave === f.chave} onEscolher={() => void escolher(f)} />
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
        {atual ? (
          <RespostasDoFormulario key={atual.chave} osId={osId} f={atual} fotos={fotos} podeEditar={podeEditar} onMudou={mudou} onGravou={gravou}
            onSemSalvar={(sim) => { semSalvar.current = sim; }} onVerAtividade={() => onVerVisita(atual.atividade.id)} />
        )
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

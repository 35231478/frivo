"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Archive, ArchiveRestore, ImagePlus, Lock, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Lightbox, type ItemLightbox } from "@/components/ui/lightbox";
import { confirmar, toast } from "@/components/ui/avisos";
import { CampoFormulario } from "@/components/os/execucao-equipamento";
import { ReabrirOs } from "@/components/os/reabrir-os";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { cn } from "@/lib/utils";
import { LEGENDA_MAX, LEGENDA_MIN, legendaExecucao, type FotoGaleria } from "@/lib/os/galeria";
import { MAX_IMAGENS_PERGUNTA, imagensDaResposta, textoQuantasImagens } from "@/lib/formularios/perguntas";
import { formularioAvaliado, textoPontos, type FormularioDaOs, type PerguntaDoFormulario } from "@/lib/os/ficha/formularios-field";
import {
  MAX_OBSERVACAO, MAX_RESPOSTA, arquivoNaTela, enviosDoSalvar, escolherOpcao, mudancasDoFormulario, observacaoNaTela, opcoesNaTela, perguntasNaTela, respostaNaTela,
  statusNaTela, temOpcoes, valorNaTela, type EditorDoCampo, type EditorDoItem, type Rascunho,
} from "@/lib/os/ficha/formularios-editar";

/**
 * OS IGUAL AO FIELD: as respostas de um formulário da OS, editáveis na própria aba. "Respostas (n)", Visibilidade,
 * Arquivar e Salvar em cima; cada pergunta num quadro com o número dela no formulário. O Salvar grava as respostas,
 * as legendas e a visibilidade; a foto inserida ou excluída grava na hora (como na execução). Atividade concluída ou
 * OS cancelada: só leitura, com o motivo.
 */
export function RespostasDoFormulario({ osId, f, fotos, podeEditar, onMudou, onGravou, onSemSalvar, onVerAtividade }: {
  osId: string; f: FormularioDaOs; fotos: FotoGaleria[]; podeEditar: boolean;
  /** Visibilidade ou arquivado mudou */
  onMudou: (f: FormularioDaOs) => void;
  /** Resposta, foto ou legenda gravada: a lista se refaz */
  onGravou: () => Promise<void>;
  onSemSalvar: (sim: boolean) => void;
  onVerAtividade: () => void;
}) {
  const [privado, setPrivado] = useState(f.privado);
  const [rascunhos, setRascunhos] = useState<Record<string, Rascunho | undefined>>({});
  const [legendas, setLegendas] = useState<Record<string, string | undefined>>({});
  /** Legendas já gravadas: valem na tela até a OS recarregar as fotos */
  const [gravadas, setGravadas] = useState<Record<string, string>>({});
  /** Digitando num campo que só entra no rascunho ao sair dele */
  const [digitando, setDigitando] = useState(false);
  /** Muda depois de salvar: os campos recomeçam com o que ficou gravado */
  const [versao, setVersao] = useState(0);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState<"salvar" | "arquivar" | "foto" | null>(null);
  const [lightbox, setLightbox] = useState<{ itens: ItemLightbox[]; indice: number } | null>(null);
  const listaRef = useRef<HTMLOListElement>(null);
  // Concluída: "Reabrir" fica no próprio aviso (24/12: ele mandava mudar a situação, que está travada)
  const podeReabrir = usePermissoes().pode("ordens", "reabrir");
  const [reabrindo, setReabrindo] = useState(false);

  const porId = useMemo(() => new Map(fotos.filter((x) => x.origem === "EXECUCAO").map((x) => [x.id, x])), [fotos]);
  const edita = podeEditar && !!f.editavel;
  const perguntas = perguntasNaTela(f.perguntas, rascunhos);
  const avaliado = formularioAvaliado(f.perguntas);
  const { respostas: mudancas } = mudancasDoFormulario(f.perguntas, rascunhos);
  const temErro = Object.keys(mudancasDoFormulario(f.perguntas, rascunhos).erros).length > 0;
  const legendasMudadas = Object.entries(legendas).filter(([id, v]) => v !== undefined && v.trim() !== (gravadas[id] ?? legendaEscrita(porId.get(id))));
  const mudou = privado !== f.privado || mudancas.length > 0 || temErro || legendasMudadas.length > 0 || digitando;
  useEffect(() => { setGravadas({}); }, [fotos]);
  useEffect(() => { onSemSalvar(mudou); }, [mudou]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onSemSalvar(false), []); // eslint-disable-line react-hooks/exhaustive-deps

  const rascunhar = (id: string, r: Rascunho) => {
    setRascunhos((x) => ({ ...x, [id]: { ...x[id], ...r } }));
    setErros((x) => { const { [id]: _, ...resto } = x; return resto; });
  };

  async function chamar(url: string, metodo: string, corpo?: unknown): Promise<{ ok: boolean; d: Record<string, any> }> {
    try {
      const r = await fetch(url, { method: metodo, ...(corpo !== undefined && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }) });
      return { ok: r.ok, d: await r.json().catch(() => ({})) };
    } catch { return { ok: false, d: { erro: "Sem conexão. Tente de novo." } }; }
  }
  const gravarEstado = async (corpo: { privado?: boolean; arquivar?: boolean }) => {
    const { ok, d } = await chamar(`/api/ordens/${osId}/formularios/estado`, "PUT", { chave: f.chave, ...corpo });
    if (!ok) toast(d.erro ?? "Não foi possível salvar o formulário. Tente de novo.", "erro");
    else onMudou({ ...f, privado: d.privado, arquivado: d.arquivado });
    return ok ? (d as { arquivado: boolean }) : null;
  };

  async function arquivar() {
    setOcupado("arquivar");
    const d = await gravarEstado({ arquivar: !f.arquivado });
    if (d) toast(d.arquivado ? "Formulário arquivado." : "Formulário desarquivado.");
    setOcupado(null);
  }

  async function salvar() {
    // Telefone, e-mail, hora e moeda conferem ao sair do campo: com o aviso na tela, nada é gravado
    const { respostas, erros: novos } = mudancasDoFormulario(f.perguntas, rascunhos);
    setErros(novos);
    const curta = legendasMudadas.find(([, v]) => v!.trim() && v!.trim().length < LEGENDA_MIN);
    const invalido = listaRef.current?.querySelector("[data-erro-campo]");
    if (Object.keys(novos).length || curta || invalido) {
      toast(curta ? `Escreva a legenda com pelo menos ${LEGENDA_MIN} caracteres.` : "Confira as respostas marcadas.", "erro");
      const id = Object.keys(novos)[0];
      (id ? listaRef.current?.querySelector(`[data-pergunta-id="${id}"]`) : invalido)?.scrollIntoView?.({ block: "center", behavior: "smooth" });
      return;
    }
    setOcupado("salvar");
    try {
      let gravou = false;
      for (const envio of enviosDoSalvar(respostas)) {
        const { ok, d } = await chamar(`/api/ordens/${osId}/formularios/respostas`, "PUT", { chave: f.chave, respostas: envio });
        gravou ||= ok || !!d.salvas;
        if (!ok) {
          if (d.pergunta) setErros({ [d.pergunta]: d.erro });
          toast(d.erro ?? "Não foi possível salvar as respostas. Tente de novo.", "erro");
          if (gravou) await onGravou();
          return;
        }
      }
      for (const [id, v] of legendasMudadas) {
        const { ok, d } = await chamar(`/api/ordens/${osId}/fotos/${id}?origem=EXECUCAO`, "PATCH", v!.trim() ? { legenda: v!.trim() } : { restaurar: true });
        if (!ok) { toast(d.erro ?? "Não foi possível salvar a legenda. Tente de novo.", "erro"); if (gravou) await onGravou(); return; }
        setGravadas((x) => ({ ...x, [id]: v!.trim() }));
        gravou = true;
      }
      if (privado !== f.privado && !(await gravarEstado({ privado }))) return;
      if (gravou) await onGravou();
      setRascunhos({}); setLegendas({}); setDigitando(false); setVersao((n) => n + 1);
      toast("Formulário salvo.");
    } finally { setOcupado(null); }
  }

  /** A foto da pergunta (ou do equipamento) grava na hora, como na execução */
  async function inserirFotos(itemId: string | null, arquivos: File[]) {
    const cabem = arquivos.slice(0, f.fotosRestantes ?? 0);
    if (!cabem.length) return;
    setOcupado("foto");
    try {
      const { reduzirImagem, FOTO_GALERIA } = await import("@/lib/imagem-cliente");
      let n = 0;
      for (const a of cabem) {
        const imagem = await reduzirImagem(a, FOTO_GALERIA.ladoMax, FOTO_GALERIA.qualidade).then((r) => r.imagem, () => null);
        if (!imagem) { toast("Não foi possível ler a foto. Envie outra.", "erro"); break; }
        const { ok, d } = await chamar(`/api/ordens/${osId}/atividades/${f.atividade.id}/execucao/equipamentos/${f.equipamentoId}/fotos`, "POST", { dataUrl: imagem.dataUrl, itemId });
        if (!ok) { toast(d.erro ?? "Não foi possível salvar a foto. Tente de novo.", "erro"); break; }
        n++;
      }
      if (n) { await onGravou(); toast(n === 1 ? "Foto salva." : `${n} fotos salvas.`); }
    } finally { setOcupado(null); }
  }
  async function excluirFoto(id: string) {
    if (!(await confirmar({ mensagem: "Excluir esta foto?", perigo: true, confirmarTexto: "Excluir" }))) return;
    setOcupado("foto");
    const { ok, d } = await chamar(`/api/ordens/${osId}/fotos/${id}?origem=EXECUCAO`, "DELETE");
    if (ok) { await onGravou(); toast("Foto excluída."); } else toast(d.erro ?? "Não foi possível excluir a foto. Tente de novo.", "erro");
    setOcupado(null);
  }

  const blocoDeFotos = (itemId: string | null, ids: string[], texto: string) => (
    <FotosDaPergunta ids={ids} porId={porId} texto={texto} edita={edita} legenda={podeEditar} ocupado={ocupado === "foto"} restantes={f.fotosRestantes ?? 0} legendas={{ ...gravadas, ...legendas }}
      item={itemId ? texto : null} onLegenda={(id, v) => setLegendas((x) => ({ ...x, [id]: v }))} onAbrir={(itens, indice) => setLightbox({ itens, indice })}
      onInserir={(a) => void inserirFotos(itemId, a)} onExcluir={(id) => void excluirFoto(id)} />
  );

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 px-5 py-3 border-b border-surface-border bg-white lg:sticky lg:top-0 lg:z-10 lg:rounded-tr-card">
        <h2 className="text-lg font-semibold text-ink flex-1 min-w-[10rem]" data-titulo-respostas>{`Respostas (${perguntas.length})`}</h2>
        {f.interno ? (
          <span className="flex items-center gap-1 text-sm text-ink-muted" data-visibilidade-interno>
            Visibilidade: <span className="font-semibold text-ink">Interno</span>
            <Dica rotulo="Visibilidade" texto="O formulário é interno e não sai para o cliente. A opção fica em Configurações › Formulários." />
          </span>
        ) : (
          <label className="flex items-center gap-1 text-sm text-ink-muted">
            Visibilidade:
            <select value={privado ? "privado" : "publico"} onChange={(e) => setPrivado(e.target.value === "privado")} disabled={!podeEditar}
              aria-label="Visibilidade" data-visibilidade className="bg-transparent text-sm font-semibold text-acento rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-acento cursor-pointer disabled:cursor-default">
              <option value="publico">Público</option>
              <option value="privado">Privado</option>
            </select>
          </label>
        )}
        {podeEditar && (
          <>
            <Button variant="outline" size="sm" onClick={() => void arquivar()} loading={ocupado === "arquivar"} data-arquivar-formulario>
              {f.arquivado ? <ArchiveRestore className="w-4 h-4" aria-hidden /> : <Archive className="w-4 h-4" aria-hidden />}
              {f.arquivado ? "Desarquivar" : "Arquivar"}
            </Button>
            <Button size="sm" onClick={() => void salvar()} disabled={!mudou || ocupado === "foto"} loading={ocupado === "salvar"} data-salvar-formulario>Salvar</Button>
          </>
        )}
      </div>
      {podeEditar && !f.editavel && f.motivoTravado && (
        <div className="mx-5 mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-surface-border bg-surface-page px-3 py-2 text-sm text-ink-muted" data-motivo-travado>
          <Lock className="w-4 h-4 shrink-0" aria-hidden />
          <span className="flex-1 min-w-[12rem]">{f.motivoTravado}</span>
          {f.motivoTravado.startsWith("Atividade concluída") && (
            <>
              <button type="button" onClick={onVerAtividade} className="font-semibold text-acento hover:underline" data-ver-atividade>Ver a atividade</button>
              {podeReabrir && <button type="button" onClick={() => setReabrindo(true)} className="font-semibold text-acento hover:underline" data-reabrir-do-formulario>Reabrir</button>}
              <ReabrirOs osId={osId} atividadeId={f.atividade.id} aberto={reabrindo} onFechar={() => setReabrindo(false)} onReaberto={() => void onGravou()} />
            </>
          )}
        </div>
      )}
      <ol ref={listaRef} className="p-5 space-y-4" onInput={(e) => { if ((e.target as HTMLElement).closest("[data-campo-form]")) setDigitando(true); }}>
        {f.perguntas.length === 0 && <li className="text-sm text-ink-muted">{f.origem === "checklist" ? "Nenhum checklist ou formulário para este equipamento." : "Formulário sem perguntas."}</li>}
        {perguntas.map((p) => (
          <li key={`${p.id}:${versao}`} className={cn("rounded-card border p-4 space-y-3", erros[p.id] ? "border-atrasado" : "border-surface-border")}
            data-pergunta={p.numero} data-pergunta-id={p.id} data-alerta={p.alerta ? "" : undefined}>
            <div>
              <p className="font-semibold text-ink">{p.numero}. {p.texto}{p.editor?.de === "campo" && p.editor.obrigatorio && <span className="text-atrasado" aria-label="obrigatória"> *</span>}</p>
              {p.editor?.de === "campo" && p.editor.descricao?.trim() && <p className="text-xs text-ink-muted mt-0.5" data-descricao-pergunta>{p.editor.descricao}</p>}
            </div>
            <Resposta p={p} r={rascunhos[p.id]} edita={edita} avaliado={avaliado} onMudar={(r) => { rascunhar(p.id, r); setDigitando(false); }} onAbrir={(itens, indice) => setLightbox({ itens, indice })} />
            {f.origem === "checklist" && (p.fotos.length > 0 || (edita && p.editor?.de === "item" && (p.editor.pedirFoto || statusNaTela(p.editor, rascunhos[p.id]) === "ATENCAO"))) && blocoDeFotos(p.id, p.fotos, p.texto)}
            {erros[p.id] && <p className="text-xs text-atrasado" role="alert" data-erro-pergunta>{erros[p.id]}</p>}
          </li>
        ))}
        {f.fotosGerais && (edita || f.fotosGerais.length > 0) && (
          <li className="rounded-card border border-surface-border p-4 space-y-3" data-fotos-gerais>
            <p className="font-semibold text-ink">Fotos do equipamento{f.fotosGerais.length ? ` (${f.fotosGerais.length})` : ""}</p>
            {blocoDeFotos(null, f.fotosGerais, "Fotos do equipamento")}
          </li>
        )}
      </ol>
      {lightbox && <Lightbox itens={lightbox.itens} indice={lightbox.indice} onIndice={(i) => setLightbox({ ...lightbox, indice: i })} onFechar={() => setLightbox(null)} />}
    </>
  );
}

type AbrirFoto = (itens: ItemLightbox[], indice: number) => void;

/** A resposta de uma pergunta: as opções, o número, o texto ou o arquivo; editável ou só leitura */
function Resposta({ p, r, edita, avaliado, onMudar, onAbrir }: {
  p: PerguntaDoFormulario; r: Rascunho | undefined; edita: boolean; avaliado: boolean; onMudar: (r: Rascunho) => void; onAbrir: AbrirFoto;
}) {
  const e = p.editor;
  const opcoes = opcoesNaTela(p, r);
  const multipla = e?.de === "campo" && e.tipo === "MULTIPLA_ESCOLHA";
  const atencao = e?.de === "item" && statusNaTela(e, r) === "ATENCAO";
  const observa = e?.de === "item" && e.tipo !== "TEXTO_LONGO" && edita && (e.pedirObservacao || atencao || !!e.observacao);
  return (
    <>
      {opcoes && (!e || temOpcoes(e)) ? (
        <ul className="space-y-1" role={multipla ? "group" : "radiogroup"} aria-label={p.texto}>
          {opcoes.map((o) => (
            <li key={o.texto}>
              <button type="button" role={multipla ? "checkbox" : "radio"} aria-checked={o.marcada} disabled={!edita} onClick={() => onMudar(escolherOpcao(p, r, o.texto))}
                data-opcao={o.texto} data-opcao-marcada={o.marcada ? "" : undefined}
                className="flex items-center gap-2 py-1 pr-2 rounded text-sm text-left enabled:hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-acento disabled:cursor-default">
                <span className={cn("w-4 h-4 shrink-0 bg-white", multipla ? "rounded-[4px]" : "rounded-full", o.marcada ? "border-[5px] border-acento" : "border-2 border-surface-border")} aria-hidden />
                <span className={cn(o.marcada ? "text-ink font-medium" : "text-ink-muted")}>{o.texto}</span>
                {avaliado && <span className="text-xs italic text-ink-subtle">{textoPontos(o.pontos)}</span>}
              </button>
            </li>
          ))}
        </ul>
      ) : e?.de === "campo" && (e.tipo === "FOTO" || e.tipo === "MULTIPLAS_IMAGENS" || (e.tipo === "ASSINATURA" && arquivoNaTela(e, r)?.startsWith("data:image"))) ? (
        <ImagensDaResposta p={p} e={e} r={r} edita={edita && e.tipo !== "ASSINATURA"} onMudar={onMudar} onAbrir={onAbrir} />
      ) : e?.de === "campo" && edita && (e.tipo === "TEXTO_CURTO" || e.tipo === "TEXTO_LONGO") ? (
        <TextoComContador valor={respostaNaTela(e, r) ?? ""} maximo={MAX_RESPOSTA} linhas={e.tipo === "TEXTO_CURTO" ? 1 : 3} rotulo={p.texto} onMudar={(v) => onMudar({ resposta: v })} />
      ) : e?.de === "campo" && (edita || e.tipo === "DOCUMENTO") ? (
        <CampoFormulario semRotulo somenteLeitura={!edita} valor={{ resposta: respostaNaTela(e, r), arquivoUrl: arquivoNaTela(e, r) }}
          campo={{ id: p.id, label: p.texto, tipo: e.tipo, obrigatorio: e.obrigatorio, ordem: 0, opcoes: e.opcoes, ativo: true }} onSalvar={onMudar} />
      ) : e?.de === "item" && edita && e.tipo === "MEDICAO" && !e.calculada ? (
        <Medicao p={p} e={e} r={r} onMudar={onMudar} />
      ) : e?.de === "item" && edita && e.tipo === "TEXTO_LONGO" ? (
        <TextoComContador valor={observacaoNaTela(e, r)} maximo={MAX_OBSERVACAO} linhas={3} rotulo={p.texto} onMudar={(v) => onMudar({ observacao: v })} />
      ) : p.arquivo && p.arquivo.startsWith("data:image") ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={p.arquivo} alt={p.texto} className="max-h-40 rounded-lg border border-surface-border bg-white" />
      ) : (
        <>
        <p className={cn("rounded-lg border border-surface-border px-3 py-2 text-sm max-w-md whitespace-pre-wrap", p.resposta ? "text-ink" : "text-ink-subtle", p.alerta && "border-atencao text-atencao")} data-resposta>
          {p.resposta ?? "Sem resposta"}
          {edita && e?.de === "item" && e.calculada && <span className="block text-xs text-ink-muted">Calculado pelas outras medições.</span>}
        </p>
        {/* A borda de alerta sozinha não dizia o motivo: a faixa aparece também na resposta só leitura */}
        {e?.de === "item" && e.esperado && <p className={cn("text-xs", p.alerta ? "font-semibold text-atencao-texto" : "text-ink-muted")} data-esperado>{e.esperado}</p>}
        </>
      )}
      {observa ? (
        <label className="block space-y-1">
          <span className="text-xs text-ink-muted">Observação</span>
          <Textarea rows={2} value={observacaoNaTela(e as EditorDoItem, r)} maxLength={MAX_OBSERVACAO} onChange={(ev) => onMudar({ observacao: ev.target.value })} aria-label={`Observação: ${p.texto}`} data-observacao-editar />
        </label>
      ) : p.observacao && <p className="text-sm text-ink-muted" data-observacao-pergunta>Observação: {p.observacao}</p>}
    </>
  );
}

/** O texto com o contador do Field ("11 / 5000") */
function TextoComContador({ valor, maximo, linhas, rotulo, onMudar }: { valor: string; maximo: number; linhas: number; rotulo: string; onMudar: (v: string) => void }) {
  return (
    <div>
      {linhas === 1
        ? <Input value={valor} maxLength={maximo} onChange={(e) => onMudar(e.target.value)} placeholder="Responda aqui" aria-label={rotulo} data-texto-resposta />
        : <Textarea rows={linhas} value={valor} maxLength={maximo} onChange={(e) => onMudar(e.target.value)} placeholder="Responda aqui" aria-label={rotulo} data-texto-resposta />}
      <span className="block text-right text-[11px] text-ink-subtle tabular-nums mt-0.5" data-contador-resposta>{valor.length} / {maximo}</span>
    </div>
  );
}

function Medicao({ p, e, r, onMudar }: { p: PerguntaDoFormulario; e: EditorDoItem; r: Rascunho | undefined; onMudar: (r: Rascunho) => void }) {
  const na = statusNaTela(e, r) === "NAO_SE_APLICA";
  return (
    <div className="space-y-1.5" data-medicao-editar>
      <div className="flex flex-wrap items-center gap-2">
        <Input inputMode="decimal" value={na ? "" : valorNaTela(e, r)} disabled={na} onChange={(ev) => onMudar({ valor: ev.target.value })} placeholder={na ? "Não se aplica" : "Valor medido"}
          aria-label={p.texto} className="max-w-[10rem]" data-valor-medicao />
        {e.unidade && <span className="text-sm text-ink-muted">{e.unidade}</span>}
        <label className="inline-flex items-center gap-1.5 text-sm text-ink-muted cursor-pointer">
          <input type="checkbox" checked={na} onChange={(ev) => onMudar({ status: ev.target.checked ? "NAO_SE_APLICA" : null })} data-nao-se-aplica /> Não se aplica
        </label>
      </div>
      {e.esperado && <p className="text-xs text-ink-muted">{e.esperado}</p>}
    </div>
  );
}

const MINIATURA = "w-28 h-28 sm:w-32 sm:h-32 object-cover rounded-lg border border-surface-border bg-white";

function BotaoExcluirImagem({ rotulo, desligado, onClick }: { rotulo: string; desligado?: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} disabled={desligado} aria-label={rotulo} title="Excluir" data-excluir-imagem
      className="absolute -top-2 -right-2 w-6 h-6 inline-flex items-center justify-center rounded-full bg-atrasado text-white border-2 border-white hover:opacity-90 disabled:opacity-50">
      <X className="w-3.5 h-3.5" aria-hidden />
    </button>
  );
}

/** "Inserir imagem" com quantas ainda cabem, como no Field */
function InserirImagem({ restantes, varias, ocupado, onArquivos }: { restantes: number; varias: boolean; ocupado: boolean; onArquivos: (a: File[]) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <Button type="button" variant="outline" size="sm" loading={ocupado} disabled={restantes <= 0} onClick={() => ref.current?.click()} data-inserir-imagem>
        <ImagePlus className="w-4 h-4" aria-hidden /> Inserir imagem
      </Button>
      <span className="text-xs text-ink-muted" data-imagens-restantes>
        {restantes <= 0 ? "Limite de imagens atingido." : `Você ainda pode adicionar ${restantes === 1 ? "1 imagem" : `${restantes} imagens`}.`}
      </span>
      <input ref={ref} type="file" accept="image/*" multiple={varias} className="hidden" onChange={(e) => {
        const a = [...(e.target.files ?? [])]; e.target.value = "";
        if (a.length) onArquivos(varias ? a : a.slice(0, 1));
      }} />
    </div>
  );
}

/** Imagem, múltiplas imagens e assinatura desenhada do formulário: a prévia abre em tela cheia; a troca vai no Salvar */
function ImagensDaResposta({ p, e, r, edita, onMudar, onAbrir }: { p: PerguntaDoFormulario; e: EditorDoCampo; r: Rascunho | undefined; edita: boolean; onMudar: (r: Rascunho) => void; onAbrir: AbrirFoto }) {
  const [lendo, setLendo] = useState(false);
  const varias = e.tipo === "MULTIPLAS_IMAGENS";
  const maximo = varias ? MAX_IMAGENS_PERGUNTA : 1;
  const imagens = imagensDaResposta(arquivoNaTela(e, r));
  const gravar = (l: string[]) => onMudar(varias
    ? { resposta: l.length ? textoQuantasImagens(l.length) : "", arquivoUrl: l.length ? JSON.stringify(l) : null }
    : { arquivoUrl: l[0] ?? null });
  const itens: ItemLightbox[] = imagens.map((src, i) => ({ src, baixar: src, nomeArquivo: `imagem-${i + 1}.jpg`, titulo: p.texto, detalhes: [] }));
  async function inserir(arquivos: File[]) {
    setLendo(true);
    try {
      const { reduzirImagem, FOTO_GALERIA } = await import("@/lib/imagem-cliente");
      const novas: string[] = [];
      for (const a of arquivos.slice(0, maximo - imagens.length)) novas.push((await reduzirImagem(a, FOTO_GALERIA.ladoMax, FOTO_GALERIA.qualidade)).imagem.dataUrl);
      gravar([...imagens, ...novas]);
    } catch { toast("Não foi possível ler a foto. Envie outra.", "erro"); } finally { setLendo(false); }
  }
  return (
    <div className="space-y-3" data-imagens-pergunta>
      {imagens.length > 0 ? (
        <ul className="flex flex-wrap gap-4">
          {imagens.map((src, i) => (
            <li key={i} className="relative">
              <button type="button" onClick={() => onAbrir(itens, i)} aria-label={`Abrir a imagem ${i + 1}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt="" className={cn(MINIATURA, e.tipo === "ASSINATURA" && "object-contain")} />
              </button>
              {edita && <BotaoExcluirImagem rotulo={`Excluir a imagem ${i + 1}`} onClick={() => gravar(imagens.filter((_, j) => j !== i))} />}
            </li>
          ))}
        </ul>
      ) : !edita && <p className="text-sm text-ink-subtle" data-resposta>Sem resposta</p>}
      {edita && <InserirImagem restantes={maximo - imagens.length} varias={varias} ocupado={lendo} onArquivos={(a) => void inserir(a)} />}
    </div>
  );
}

/** A legenda que alguém escreveu (a do sistema não conta: aparece como sugestão no campo vazio) */
const legendaEscrita = (f: FotoGaleria | undefined) => (!f || f.legenda === f.legendaSistema || (!f.legendaSistema && f.legenda === legendaExecucao({ momento: null, item: null })) ? "" : f.legenda);

/** As fotos tiradas na execução (de um item ou do equipamento), cada uma com a legenda ao lado */
function FotosDaPergunta({ ids, porId, texto, item, edita, legenda, ocupado, restantes, legendas, onLegenda, onAbrir, onInserir, onExcluir }: {
  ids: string[]; porId: ReadonlyMap<string, FotoGaleria>; texto: string; item: string | null; edita: boolean; legenda: boolean; ocupado: boolean; restantes: number;
  legendas: Record<string, string | undefined>; onLegenda: (id: string, v: string) => void; onAbrir: AbrirFoto; onInserir: (a: File[]) => void; onExcluir: (id: string) => void;
}) {
  // A foto recém-inserida ainda não está na galeria que a OS trouxe: o endereço dela é sempre este
  const fotos = ids.map((id) => {
    const g = porId.get(id);
    const src = g?.src ?? `/api/fotos-atendimento/${id}`;
    return { id, g, src, mini: g?.mini ?? src, baixar: g?.baixar ?? src, legenda: g?.legenda ?? legendaExecucao({ momento: null, item }) };
  });
  const itens: ItemLightbox[] = fotos.map((f) => ({ src: f.src, baixar: f.baixar, nomeArquivo: `foto-${f.id}.jpg`, titulo: f.legenda, detalhes: [texto] }));
  return (
    <div className="space-y-3">
      {fotos.length > 0 && (
        <ul className="space-y-3" data-fotos-pergunta>
          {fotos.map((f, i) => (
            <li key={f.id} className="flex items-start gap-3" data-foto-pergunta={f.id}>
              <span className="relative shrink-0">
                <button type="button" onClick={() => onAbrir(itens, i)} aria-label={`Abrir a foto ${i + 1}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={f.mini} alt="" className={MINIATURA} />
                </button>
                {edita && <BotaoExcluirImagem rotulo={`Excluir a foto ${i + 1}`} desligado={ocupado} onClick={() => onExcluir(f.id)} />}
              </span>
              <label className="min-w-0 flex-1">
                <span className="block text-xs text-ink-muted mb-1">Legenda</span>
                {legenda
                  ? <Textarea rows={2} value={legendas[f.id] ?? legendaEscrita(f.g)} maxLength={LEGENDA_MAX} placeholder={f.legenda} onChange={(e) => onLegenda(f.id, e.target.value)} aria-label={`Legenda da foto ${i + 1}`} data-legenda-foto={f.id} />
                  : <span className="text-sm text-ink">{f.legenda}</span>}
              </label>
            </li>
          ))}
        </ul>
      )}
      {edita && <InserirImagem restantes={restantes} varias ocupado={ocupado} onArquivos={onInserir} />}
    </div>
  );
}

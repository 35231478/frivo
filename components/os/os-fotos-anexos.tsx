"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Camera, ChevronDown, Download, Eye, FileText, ImagePlus, Search, LayoutGrid, Loader2, Paperclip, Pencil, Trash2, Upload, Video, Wrench, AlertTriangle, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Lightbox } from "@/components/ui/lightbox";
import { confirmar, toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { cn, formatarDataHora } from "@/lib/utils";
import { DIAS_ANEXO_EXCLUIDO, podeVisualizarInline } from "@/lib/anexos";
import { ehVideo } from "@/lib/portal/video";
import { ehFoto, enviarArquivo, MSG_SEM_CONEXAO_ENVIO } from "@/lib/anexos-enviar";
import { SituacaoDoEnvio, useEnvioAnexos } from "@/components/anexos/envio";
import { AnexosExcluidos } from "@/components/anexos/excluidos";
import {
  agruparGaleria, LEGENDA_MAX, limparLegenda, MSG_LEGENDA, MSG_REFERENCIA, nomeArquivoFoto, podeRestaurarLegenda, REFERENCIA_GERAL,
  textoDaGaleria, type DocumentoGaleria, type FotoGaleria, type Galeria, type SecaoGaleria,
} from "@/lib/os/galeria";
import { LinhaDaGaleria } from "@/components/os/linha-da-galeria";
import { Dica } from "@/components/ui/dica";
import { useLotes, VerMaisLote } from "@/components/ui/em-lotes";
import {
  ANEXOS_MAX, cartoesDeAnexos, contarAnexos, filtrarAnexos, filtrarPorTipo, tituloAnexos, totalDeAnexos, type AceiteComAssinatura, type CartaoAnexo, type FiltroAnexos,
} from "@/lib/os/ficha/anexos-field";
import { TITULO_APP } from "@/lib/colaborador/app";
import { conferirAnexoDaOs, MAX_IMAGEM_VIDEO, MSG_IMAGEM_GRANDE, MSG_VIDEO_NAO_E_FOTO, TEXTO_LIMITES } from "@/lib/os/anexo-tamanho";
import { enviarAnexoDaOs, novoEnvioDeAnexo, type EnvioDeAnexo } from "@/lib/os/enviar-anexo";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";

const ACCEPT_FOTO = "image/*,.heic,.heif";
const ACCEPT_DOCUMENTO = ".pdf,.doc,.docx,.xls,.xlsx";
const ACCEPT_VIDEO = "video/*,.mp4,.m4v,.mov,.3gp,.webm";

function tamanhoLegivel(b: number) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
  return `${(b / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
}
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** De onde veio a foto (chip na miniatura). */
function origemFoto(f: FotoGaleria): { rotulo: string; classe: string } {
  if (f.origem === "EXECUCAO") return { rotulo: "Execução", classe: "pill-acento" };
  if (f.origem === "ADICIONAL") return { rotulo: "Serviço adicional", classe: "pill-atencao" };
  if (f.semReferencia) return { rotulo: "Sem referência", classe: "pill-previsto" };
  return f.atividade ? { rotulo: TITULO_APP, classe: "pill-ok" } : { rotulo: "Escritório", classe: "pill-previsto" };
}
const quemQuando = (f: { enviadoPor: string | null; enviadoEm: string }) =>
  [f.enviadoPor ?? "Autor não registrado", formatarDataHora(f.enviadoEm)].join(" · ");

/** Por que esta foto não pode ser excluída aqui (null = pode). */
function travaExclusao(f: FotoGaleria): string | null {
  if (f.origem === "ANEXO") return null;
  if (f.atividade && !f.atividade.aberta) return "Atividade concluída: reabra a atividade para excluir fotos da execução.";
  return null;
}

/**
 * "FOTOS & ANEXOS DO SERVIÇO": todas as fotos da OS num lugar só — as da execução (checklist,
 * antes/depois), as dos serviços adicionais e as enviadas pelo escritório e pelo app do técnico —
 * organizadas por EQUIPAMENTO + "Geral da OS". Foto nova exige a referência e a legenda.
 * Documentos (PDF, planilhas...) ficam à parte, sem equipamento. Enviar/excluir: OS › editar.
 */
export function OsFotosAnexos({ osId, galeria: inicial, onMudou, field = false, aceite, relatorios, abrirRelatorios = 0 }: {
  osId: string; galeria: Galeria; onMudou?: (g: Galeria) => void;
  /** OS igual ao Field: uma lista só de anexos, com os filtros e o "Agrupar por equipamento" */
  field?: boolean;
  /** A assinatura do cliente vira um cartão da lista (field) */
  aceite?: AceiteComAssinatura | null;
  /** Os relatórios do cliente, no filtro "Relatórios" da lista (field) */
  relatorios?: React.ReactNode;
  /** Cada vez que sobe, a lista abre em "Relatórios" (o link e o "Ver relatório" da OS) */
  abrirRelatorios?: number;
}) {
  const { pode } = usePermissoes();
  const router = useRouter();
  const podeEditar = pode("ordens", "editar");
  const [galeria, setGaleria] = useState<Galeria>(inicial);
  const [enviarFoto, setEnviarFoto] = useState<{ referencia: string; arquivos: File[] } | null>(null);
  // "Foto do serviço" abre direto a escolha do arquivo; a janela vem depois, já com as fotos (24/12: eram duas telas)
  const inputFoto = useRef<HTMLInputElement>(null);
  const referenciaDaFoto = useRef("");
  function pedirFoto(referencia: string) { referenciaDaFoto.current = referencia; inputFoto.current?.click(); }
  function escolherFotos(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivos = [...(e.target.files ?? [])];
    e.target.value = "";
    if (arquivos.length) setEnviarFoto({ referencia: referenciaDaFoto.current, arquivos });
  }
  const [legendaDe, setLegendaDe] = useState<FotoGaleria | null>(null);
  const [lightbox, setLightbox] = useState<{ secao: string; indice: number } | null>(null);
  const [excluidos, setExcluidos] = useState(0);
  const inputDoc = useRef<HTMLInputElement>(null);
  const inputVideo = useRef<HTMLInputElement>(null);

  // A contagem da aba acompanha o que foi enviado/excluído aqui
  const primeira = useRef(true);
  useEffect(() => { if (primeira.current) { primeira.current = false; return; } onMudou?.(galeria); }, [galeria]); // eslint-disable-line react-hooks/exhaustive-deps

  const secoes = useMemo(() => agruparGaleria(galeria), [galeria]);
  const nomeSecao = useMemo(() => new Map(secoes.map((s) => [s.chave, s.titulo])), [secoes]);
  const total = galeria.fotos.length;
  const comFoto = secoes.filter((s) => !s.geral && s.fotos.length).length;
  // OS grande: 25 equipamentos por vez (200 seções com fotos travavam a aba)
  const lotesSecoes = useLotes(secoes.length);
  const secaoAberta = lightbox ? secoes.find((s) => s.chave === lightbox.secao) : null;

  /** Revisão do relatório ao cliente: a foto sai ou não no relatório do link (fica no histórico da OS) */
  async function marcarNoRelatorio(f: FotoGaleria, noRelatorio: boolean) {
    setGaleria((g) => ({ ...g, fotos: g.fotos.map((x) => (x.chave === f.chave ? { ...x, noRelatorio } : x)) }));
    const res = await fetch(`/api/ordens/${osId}/fotos/${f.id}?origem=${f.origem}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ noRelatorio }),
    }).catch(() => null);
    if (!res?.ok) {
      const data = await res?.json().catch(() => null);
      setGaleria((g) => ({ ...g, fotos: g.fotos.map((x) => (x.chave === f.chave ? { ...x, noRelatorio: f.noRelatorio } : x)) }));
      toast(data?.erro ?? "Não foi possível mudar a foto no relatório. Tente de novo.", "erro");
    }
  }

  async function excluirFoto(f: FotoGaleria) {
    const deOnde = f.origem === "ANEXO" ? "" : " (e da execução)";
    const ok = await confirmar({
      titulo: "Excluir foto?", perigo: true, confirmarTexto: "Excluir foto",
      mensagem: `A foto “${f.legenda}” sai desta OS${deOnde}. ${f.origem === "ANEXO" ? `Pode ser recuperada por ${DIAS_ANEXO_EXCLUIDO} dias.` : "A exclusão fica no histórico."}`,
    });
    if (!ok) return;
    const url = f.origem === "ANEXO" ? `/api/ordens/${osId}/anexos/${f.id}` : `/api/ordens/${osId}/fotos/${f.id}?origem=${f.origem}`;
    const res = await fetch(url, { method: "DELETE" }).catch(() => null);
    const data = await res?.json().catch(() => ({}));
    if (!res?.ok) { toast(data?.erro ?? "Não foi possível excluir a foto. Tente de novo.", "erro"); return; }
    setGaleria((g) => ({ ...g, fotos: g.fotos.filter((x) => x.chave !== f.chave) }));
    setLightbox(null);
    if (f.origem === "ANEXO") setExcluidos((n) => n + 1);
    toast("Foto excluída.");
    router.refresh(); // o Histórico da OS (aba Resumo) mostra a exclusão sem recarregar
  }

  async function excluirDocumento(d: DocumentoGaleria) {
    const ok = await confirmar({
      titulo: "Excluir documento?", perigo: true, confirmarTexto: "Excluir documento",
      mensagem: `O arquivo “${d.nome}” sai desta OS. Pode ser recuperado por ${DIAS_ANEXO_EXCLUIDO} dias.`,
    });
    if (!ok) return;
    const res = await fetch(`/api/ordens/${osId}/anexos/${d.id}`, { method: "DELETE" }).catch(() => null);
    const data = await res?.json().catch(() => ({}));
    if (!res?.ok) { toast(data?.erro ?? "Não foi possível excluir o documento. Tente de novo.", "erro"); return; }
    setGaleria((g) => ({ ...g, documentos: g.documentos.filter((x) => x.id !== d.id) }));
    setExcluidos((n) => n + 1);
    router.refresh();
    toast("Anexo excluído.");
  }

  function recuperado(r: { tipo: string; documento: DocumentoGaleria; foto: FotoGaleria }) {
    setGaleria((g) => (r.tipo === "foto" ? { ...g, fotos: [...g.fotos, r.foto] } : { ...g, documentos: [r.documento, ...g.documentos] }));
    router.refresh();
  }

  // Documento e vídeo: o que parou no meio guarda até onde foi, e "Tentar de novo" continua dali
  const pelaMetade = useRef(new WeakMap<File, EnvioDeAnexo>());
  const envioDoc = useEnvioAnexos<{ tipo: string; documento: DocumentoGaleria }>({
    url: `/api/ordens/${osId}/anexos`,
    conferir: conferirAnexoDaOs,
    mandar: (arquivo, andamento) => {
      const e = pelaMetade.current.get(arquivo) ?? novoEnvioDeAnexo(arquivo);
      pelaMetade.current.set(arquivo, e);
      return enviarAnexoDaOs(osId, e, andamento);
    },
    aoEnviar: (d, arquivo) => {
      if (d.tipo !== "documento") return;
      setGaleria((g) => ({ ...g, documentos: [d.documento, ...g.documentos.filter((x) => x.id !== d.documento.id)] }));
      toast(`“${arquivo.name}” adicionado.`);
    },
    aoTerminar: (n) => { if (n) router.refresh(); },
  });
  function escolherAnexos(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivos = [...(e.target.files ?? [])];
    e.target.value = "";
    void envioDoc.enviar(arquivos);
  }
  // Os campos de arquivo e o andamento, nos dois desenhos da aba
  const envioDeAnexo = podeEditar ? (
    <>
      <input ref={inputFoto} type="file" multiple accept={ACCEPT_FOTO} onChange={escolherFotos} className="hidden" aria-label="Arquivo da foto" data-escolher-foto />
      <input ref={inputDoc} type="file" multiple accept={ACCEPT_DOCUMENTO} onChange={escolherAnexos} className="hidden" aria-label="Arquivo do documento" />
      <input ref={inputVideo} type="file" multiple accept={ACCEPT_VIDEO} onChange={escolherAnexos} className="hidden" aria-label="Arquivo do vídeo" />
      <SituacaoDoEnvio envio={envioDoc} />
    </>
  ) : null;

  const cabecalho = (
    <>
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted flex items-center gap-1">
            Fotos &amp; anexos do serviço
            <Dica rotulo="No relatório" lado="direita" texto="As fotos dos equipamentos saem no relatório do cliente; as fotos gerais da OS (estacionamento, veículo, fachada) só saem marcadas. Desmarque uma foto para tirá-la do relatório antes de mandar o link." />
          </h3>
          <p className="text-sm text-ink-muted mt-1" data-resumo-fotos>
            {total
              ? `${plural(total, "foto", "fotos")}${comFoto ? ` em ${plural(comFoto, "equipamento", "equipamentos")}` : ""} · ${plural(galeria.documentos.length, "documento", "documentos")}`
              : "Sem fotos. As da execução (checklist, antes e depois) entram aqui sozinhas, no equipamento de cada uma."}
          </p>
        </div>
        {podeEditar && (
          <div className="flex flex-col sm:flex-row gap-2">
            <Button onClick={() => pedirFoto("")} data-adicionar-foto><Camera className="w-4 h-4" aria-hidden="true" /> Adicionar foto</Button>
            <Button variant="secondary" onClick={() => inputDoc.current?.click()} loading={envioDoc.enviando} data-adicionar-documento>
              <Upload className="w-4 h-4" aria-hidden="true" /> Adicionar anexo
            </Button>
            <Button variant="secondary" onClick={() => inputVideo.current?.click()} disabled={envioDoc.enviando} data-adicionar-video>
              <Video className="w-4 h-4" aria-hidden="true" /> Adicionar vídeo
            </Button>
          </div>
        )}
      </div>
      {envioDeAnexo}
    </>
  );
  const corpo = (
    <>
      <div className="space-y-4">
        {secoes.slice(0, lotesSecoes.mostrados).map((s) => (
          <SecaoFotos
            key={s.chave} secao={s} podeEditar={podeEditar}
            onAbrir={(indice) => setLightbox({ secao: s.chave, indice })}
            onAdicionar={() => pedirFoto(s.chave)}
            onExcluir={excluirFoto}
            onEditarLegenda={setLegendaDe}
            onNoRelatorio={marcarNoRelatorio}
          />
        ))}
        <VerMaisLote {...lotesSecoes} />
      </div>

      <section className="space-y-3" data-secao-documentos aria-labelledby="titulo-documentos">
        <div className="flex items-center gap-2">
          <FileText className="w-4 h-4 text-ink-subtle" aria-hidden="true" />
          <h4 id="titulo-documentos" className="section-title">Anexos</h4>
          <span className="text-xs text-ink-muted">({galeria.documentos.length})</span>
        </div>
        {galeria.documentos.length === 0 ? (
          <PrimeiraVez compacto frase="Nenhum documento nesta OS." texto="Laudos, ART, notas e planilhas (PDF, DOC, XLS) entram aqui, sem precisar de equipamento." data-documentos-vazio />
        ) : (
          <ul className="divide-y divide-surface-linha rounded-lg border border-surface-border bg-white">
            {galeria.documentos.map((d) => (
              <li key={d.id} className="flex items-center gap-3 px-3 py-2.5" data-documento={d.id}>
                {ehVideo(d.tipo) ? <Video className="w-5 h-5 text-ink-subtle shrink-0" aria-hidden="true" /> : <FileText className="w-5 h-5 text-ink-subtle shrink-0" aria-hidden="true" />}
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-ink truncate">{d.nome}</p>
                  <p className="text-xs text-ink-muted truncate">{[d.legenda, tamanhoLegivel(d.tamanho), quemQuando(d)].filter(Boolean).join(" · ")}</p>
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  {(podeVisualizarInline(d.tipo) || ehVideo(d.tipo)) && (
                    <a href={d.src} target="_blank" rel="noreferrer" aria-label={`Ver ${d.nome}`} title="Ver"
                      className="p-2 rounded-md text-ink-muted hover:text-acento hover:bg-surface-page"><Eye className="w-4 h-4" aria-hidden="true" /></a>
                  )}
                  <a href={d.baixar} download={d.nome} aria-label={`Baixar ${d.nome}`} title="Baixar"
                    className="p-2 rounded-md text-ink-muted hover:text-acento hover:bg-surface-page"><Download className="w-4 h-4" aria-hidden="true" /></a>
                  {podeEditar && (
                    <button type="button" onClick={() => excluirDocumento(d)} aria-label={`Excluir ${d.nome}`} title="Excluir"
                      className="p-2 rounded-md text-ink-muted hover:text-atrasado hover:bg-atrasado-claro"><Trash2 className="w-4 h-4" aria-hidden="true" /></button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

    </>
  );
  const modais = (
    <>
      {legendaDe && (
        <ModalLegenda osId={osId} foto={legendaDe} onFechar={() => setLegendaDe(null)}
          onSalva={(legenda) => { setGaleria((g) => ({ ...g, fotos: g.fotos.map((x) => (x.chave === legendaDe.chave ? { ...x, legenda, semReferencia: false } : x)) })); setLegendaDe(null); router.refresh(); }} />
      )}
      {enviarFoto && (
        <ModalEnviarFoto
          osId={osId} equipamentos={galeria.equipamentos} referenciaInicial={enviarFoto.referencia} arquivosIniciais={enviarFoto.arquivos}
          onFechar={() => setEnviarFoto(null)}
          onEnviadas={(fs, fechar) => {
            setGaleria((g) => ({ ...g, fotos: [...g.fotos, ...fs.filter((f) => !g.fotos.some((x) => x.chave === f.chave))] }));
            if (fechar) setEnviarFoto(null);
            const f = fs[0];
            toast(`${fs.length === 1 ? "Foto adicionada" : `${fs.length} fotos adicionadas`} em “${nomeSecao.get(f.equipamentoId ?? REFERENCIA_GERAL) ?? "Geral da OS"}”.`);
          }}
        />
      )}

      {lightbox && secaoAberta && secaoAberta.fotos.length > 0 && (
        <Lightbox
          indice={Math.min(lightbox.indice, secaoAberta.fotos.length - 1)}
          onIndice={(i) => setLightbox({ secao: secaoAberta.chave, indice: i })}
          onFechar={() => setLightbox(null)}
          itens={secaoAberta.fotos.map((f) => ({
            src: f.src, baixar: f.baixar, nomeArquivo: nomeArquivoFoto(f.legenda, f.id), titulo: f.legenda,
            detalhes: [
              secaoAberta.titulo,
              f.atividade ? `Atividade: ${f.atividade.titulo}` : null,
              `Enviada por ${quemQuando(f)}`,
              f.galeria ? textoDaGaleria(f.galeria.tiradaEm, formatarDataHora) : null,
            ],
          }))}
        />
      )}
    </>
  );

  // OS igual ao Field: UMA lista só (decisão de 23/12). Cada foto aparece num lugar, com a legenda, "No relatório" e excluir
  // no próprio cartão; "Agrupar por equipamento" mostra as mesmas fotos separadas
  if (field) return (
    <div className="space-y-4" data-fotos-anexos data-anexos-field>
      <ListaDeAnexos galeria={galeria} secoes={secoes} aceite={aceite ?? null} podeEditar={podeEditar} enviandoDoc={envioDoc.enviando} envio={envioDeAnexo}
        relatorios={relatorios} abrirRelatorios={abrirRelatorios}
        onFoto={pedirFoto} onDocumento={() => inputDoc.current?.click()} onVideo={() => inputVideo.current?.click()}
        onAbrirFoto={(f) => { const s = secoes.find((x) => x.fotos.some((y) => y.chave === f.chave)); if (s) setLightbox({ secao: s.chave, indice: s.fotos.findIndex((y) => y.chave === f.chave) }); }}
        onExcluirDocumento={excluirDocumento} onExcluir={excluirFoto} onEditarLegenda={setLegendaDe} onNoRelatorio={marcarNoRelatorio} />
      {podeEditar && <AnexosExcluidos origem="OS" donoId={osId} versao={excluidos} aoRecuperar={recuperado} />}
      {modais}
    </div>
  );

  return (
    <div className="space-y-6" data-fotos-anexos>
      {cabecalho}
      {podeEditar && <AnexosExcluidos origem="OS" donoId={osId} versao={excluidos} aoRecuperar={recuperado} />}
      {corpo}
      {modais}
    </div>
  );
}

interface AcoesDaFoto {
  onExcluir: (f: FotoGaleria) => void; onEditarLegenda: (f: FotoGaleria) => void; onNoRelatorio: (f: FotoGaleria, noRelatorio: boolean) => void;
}

function SecaoFotos({ secao: s, podeEditar, onAbrir, onAdicionar, onExcluir, onEditarLegenda, onNoRelatorio }: {
  secao: SecaoGaleria; podeEditar: boolean; onAbrir: (i: number) => void; onAdicionar: () => void;
} & AcoesDaFoto) {
  const Icone = s.geral ? LayoutGrid : Wrench;
  const idTitulo = `secao-fotos-${s.chave}`;
  return (
    <section className="rounded-card border border-surface-border bg-white" data-secao-fotos={s.chave} aria-labelledby={idTitulo}>
      <div className="flex items-center gap-3 px-4 py-3 border-b border-surface-linha">
        <span className={cn("w-8 h-8 rounded-lg flex items-center justify-center shrink-0", s.geral ? "bg-surface-page text-ink-muted" : "bg-acento-claro text-acento")}>
          <Icone className="w-4 h-4" aria-hidden="true" />
        </span>
        <div className="flex-1 min-w-0">
          <h4 id={idTitulo} className="text-sm font-semibold text-ink truncate">{s.titulo}</h4>
          {s.detalhe && <p className="text-xs text-ink-muted truncate">{s.detalhe}</p>}
        </div>
        <span className="text-xs text-ink-muted shrink-0" data-qtd-fotos>{plural(s.fotos.length, "foto", "fotos")}</span>
        {podeEditar && (
          <Button variant="outline" size="sm" onClick={onAdicionar} aria-label={`Adicionar foto em ${s.titulo}`} data-adicionar-foto-secao>
            <ImagePlus className="w-4 h-4" aria-hidden="true" /> <span className="hidden sm:inline">Foto</span>
          </Button>
        )}
      </div>
      {s.fotos.length === 0 ? (
        <PrimeiraVez compacto frase={s.geral ? "Nenhuma foto geral." : "Nenhuma foto deste equipamento."} texto={s.geral ? "Fachada, quadro elétrico, área de trabalho." : undefined} data-secao-vazia />
      ) : (
        <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 p-3 sm:p-4">
          {s.fotos.map((f, i) => (
            <li key={f.chave} className="flex">
              <CartaoFoto foto={f} podeEditar={podeEditar} onAbrir={() => onAbrir(i)} onExcluir={onExcluir} onEditarLegenda={onEditarLegenda} onNoRelatorio={onNoRelatorio} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * O cartão da foto, o mesmo na lista e no agrupado por equipamento: a imagem que amplia, a origem, a legenda (com o lápis),
 * a atividade, quem e quando, "No relatório" e excluir.
 */
function CartaoFoto({ foto: f, equipamento, podeEditar, onAbrir, onExcluir, onEditarLegenda, onNoRelatorio }: {
  foto: FotoGaleria; podeEditar: boolean; onAbrir: () => void;
  /** De que equipamento é a foto, na lista única (no agrupado, o título da seção já diz) */
  equipamento?: string | null;
} & AcoesDaFoto) {
  const origem = origemFoto(f);
  const trava = travaExclusao(f);
  return (
    <div className="relative flex w-full min-w-0 flex-col rounded-lg border border-surface-border overflow-hidden bg-white" data-foto={f.chave} data-cartao-anexo="foto">
      <button type="button" onClick={onAbrir} className="relative block aspect-[4/3] bg-surface-page focus:outline-none focus-visible:ring-2 focus-visible:ring-acento"
        aria-label={`Ampliar foto: ${[f.legenda, equipamento].filter(Boolean).join(", ")}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={f.mini ?? f.src} alt="" loading="lazy" className="w-full h-full object-cover" data-foto-grade />
        {/* Embaixo à esquerda: em cima à direita fica o botão de excluir, e "App do colaborador" não cabe ao lado dele */}
        <span className={cn(origem.classe, "absolute left-1.5 bottom-1.5 max-w-[calc(100%-0.75rem)] truncate shadow-sm")} data-origem-foto>{origem.rotulo}</span>
      </button>
      <div className="p-2 space-y-0.5 min-w-0">
        <div className="flex items-start gap-1">
          <p className="flex-1 min-w-0 text-sm font-medium text-ink leading-snug line-clamp-2" title={f.legenda} data-legenda>{f.legenda || <span className="text-ink-subtle">Sem título</span>}</p>
          {podeEditar && (
            // A legenda se corrige sempre (é o texto do relatório); fica no histórico da OS, com a de antes
            <button type="button" onClick={() => onEditarLegenda(f)} title="Editar legenda" aria-label={`Editar legenda: ${f.legenda}`} data-editar-legenda
              className="shrink-0 -mr-1 -mt-0.5 rounded-md p-1 text-ink-subtle hover:text-acento hover:bg-surface-alt">
              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
        {equipamento && <p className="text-xs text-ink truncate" title={equipamento} data-equipamento-anexo>{equipamento}</p>}
        {f.atividade && <p className="text-xs text-ink-muted truncate" title={f.atividade.titulo}>{f.atividade.titulo}</p>}
        <p className="text-[11px] text-ink-subtle truncate" title={quemQuando(f)}>{quemQuando(f)}</p>
        {/* T2 (20): a foto que o técnico escolheu da galeria do celular, com a data em que foi tirada (a linha
            quebra antes da data, sem cortar) */}
        {f.galeria && <LinhaDaGaleria tiradaEm={f.galeria.tiradaEm} className="text-[11px]" />}
        {f.noRelatorio !== undefined && <NoRelatorio foto={f} podeEditar={podeEditar} onMudar={(v) => onNoRelatorio(f, v)} />}
      </div>
      {podeEditar && (
        <button
          type="button" onClick={() => !trava && onExcluir(f)} disabled={!!trava} title={trava ?? "Excluir foto"}
          aria-label={trava ? `Exclusão de “${f.legenda}” não permitida: ${trava}` : `Excluir foto: ${f.legenda}`} data-excluir-foto
          className="absolute right-1.5 top-1.5 rounded-full bg-white/90 p-1.5 text-ink-muted shadow-sm hover:text-atrasado hover:bg-white disabled:opacity-50 disabled:hover:text-ink-muted"
        >
          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/** "No relatório": a chave pequena do cartão da foto (sai ou não no relatório do cliente) */
function NoRelatorio({ foto: f, podeEditar, onMudar }: { foto: FotoGaleria; podeEditar: boolean; onMudar: (v: boolean) => void }) {
  const ligado = !!f.noRelatorio;
  return (
    <button type="button" role="switch" aria-checked={ligado} disabled={!podeEditar} onClick={() => onMudar(!ligado)}
      aria-label={`No relatório: ${f.legenda}`} data-no-relatorio={ligado}
      className="mt-1 -mx-1 flex w-[calc(100%+0.5rem)] items-center justify-between gap-2 rounded-md px-1 py-1 text-xs text-ink-muted hover:bg-surface-alt disabled:cursor-not-allowed disabled:hover:bg-transparent">
      <span className={ligado ? "text-ink font-medium" : undefined}>No relatório</span>
      <span className={cn("relative inline-flex h-4 w-7 shrink-0 rounded-full transition-colors", ligado ? "bg-acento" : "bg-surface-border")} aria-hidden="true">
        <span className={cn("absolute top-0.5 h-3 w-3 rounded-full bg-white shadow-sm transition-transform", ligado ? "translate-x-3.5" : "translate-x-0.5")} />
      </span>
    </button>
  );
}

interface FotoEscolhida { nome: string; dataUrl: string }
/** Foto nova (uma ou várias): escolher a imagem (comprimida no navegador), a QUE SE REFERE e a legenda — os três obrigatórios. */
function ModalEnviarFoto({ osId, equipamentos, referenciaInicial, arquivosIniciais, onFechar, onEnviadas }: {
  osId: string; equipamentos: Galeria["equipamentos"]; referenciaInicial: string; arquivosIniciais: File[];
  onFechar: () => void; onEnviadas: (fotos: FotoGaleria[], fechar: boolean) => void;
}) {
  const [imagens, setImagens] = useState<FotoEscolhida[]>([]);
  const trocar = useRef(false);
  const [lendo, setLendo] = useState(false);
  // Sem equipamento na OS só existe uma resposta: ela já vem escolhida
  const [referencia, setReferencia] = useState(referenciaInicial || (equipamentos.length ? "" : REFERENCIA_GERAL));
  const [legenda, setLegenda] = useState("");
  const [enviando, setEnviando] = useState(0);
  const [tentou, setTentou] = useState(false);
  const [erro, setErro] = useState("");
  const input = useRef<HTMLInputElement>(null);

  const legendaOk = !!limparLegenda(legenda);
  const faltas = [!imagens.length && "Escolha a foto.", !referencia && MSG_REFERENCIA, !legendaOk && MSG_LEGENDA].filter(Boolean) as string[];

  // O que foi escolhido antes de a janela abrir; o cursor vai ao que falta preencher
  const campoReferencia = useRef<HTMLSelectElement>(null), campoLegenda = useRef<HTMLInputElement>(null);
  const iniciou = useRef(false);
  /** Janela fechada enquanto a foto é preparada: nada mais entra nela */
  const aberta = useRef(true);
  useEffect(() => { aberta.current = true; return () => { aberta.current = false; }; }, []);
  useEffect(() => {
    if (iniciou.current) return;
    iniciou.current = true;
    void preparar(arquivosIniciais).then(() => { if (aberta.current) (referencia ? campoLegenda : campoReferencia).current?.focus(); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function escolher(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivos = [...(e.target.files ?? [])];
    e.target.value = "";
    void preparar(arquivos);
  }
  async function preparar(arquivos: File[]) {
    if (!arquivos.length) return;
    setLendo(true); setErro("");
    const novas: FotoEscolhida[] = [], recusadas: string[] = [];
    const { reduzirImagem, mensagemDaFoto, FOTO_GALERIA } = await import("@/lib/imagem-cliente");
    for (const f of arquivos) {
      if (!(await ehFoto(f))) { recusadas.push(`“${f.name}”: ${f.type.startsWith("video/") ? MSG_VIDEO_NAO_E_FOTO : "não é imagem (JPG, PNG, WEBP ou HEIC)."}`); continue; }
      if (f.size > MAX_IMAGEM_VIDEO) { recusadas.push(`“${f.name}”: ${MSG_IMAGEM_GRANDE}`); continue; }
      try { novas.push({ nome: f.name, dataUrl: (await reduzirImagem(f, FOTO_GALERIA.ladoMax, FOTO_GALERIA.qualidade)).imagem.dataUrl }); }
      catch (x) { recusadas.push(`“${f.name}”: ${mensagemDaFoto(x)}`); }
    }
    if (!aberta.current) return;
    if (novas.length) setImagens((xs) => (trocar.current ? novas : [...xs, ...novas]));
    setErro(recusadas.join(" "));
    setLendo(false);
  }
  function abrirEscolha(troca: boolean) { trocar.current = troca; input.current?.click(); }

  /** Uma por vez, com a mesma referência e legenda. A que falha fica na janela para enviar de novo; as outras já entraram */
  async function enviar() {
    setTentou(true);
    if (faltas.length || enviando) return;
    setErro("");
    const { dataUrlParaArquivo } = await import("@/lib/imagem-cliente");
    const enviadas: FotoGaleria[] = [], restam: FotoEscolhida[] = [];
    let motivo = "";
    for (const [i, img] of imagens.entries()) {
      setEnviando(i + 1);
      if (motivo === MSG_SEM_CONEXAO_ENVIO) { restam.push(img); continue; }
      const r = await enviarArquivo(`/api/ordens/${osId}/anexos`, dataUrlParaArquivo(img.dataUrl, nomeArquivoFoto(legenda, `${Date.now().toString(36)}${i || ""}`)), { referencia, legenda: legenda.trim() });
      if (r.ok && r.dados.tipo === "foto") enviadas.push(r.dados.foto);
      else { restam.push(img); motivo = r.ok ? "Não foi possível enviar a foto. Tente de novo." : r.erro; }
    }
    setEnviando(0);
    if (enviadas.length) onEnviadas(enviadas, !restam.length);
    if (!restam.length) return;
    setImagens(restam);
    const texto = imagens.length === 1 ? motivo : `${plural(restam.length, "foto não enviada", "fotos não enviadas")}. ${motivo}`;
    setErro(texto); toast(texto, "erro");
  }

  return (
    <Modal aberto titulo="Adicionar foto do serviço" onFechar={onFechar}>
      <div className="space-y-4" data-modal-foto>
        <div>
          <input ref={input} type="file" multiple accept={ACCEPT_FOTO} onChange={escolher} className="hidden" aria-label="Foto" data-input-foto />
          {imagens.length === 1 ? (
            <div className="relative rounded-lg overflow-hidden border border-surface-border bg-surface-page">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={imagens[0].dataUrl} alt="Foto escolhida" className="w-full max-h-64 object-contain" data-previa-foto />
              <div className="absolute right-2 bottom-2 flex gap-2">
                <Button variant="secondary" size="sm" onClick={() => abrirEscolha(false)}>Mais fotos</Button>
                <Button variant="secondary" size="sm" onClick={() => abrirEscolha(true)}>Trocar foto</Button>
              </div>
            </div>
          ) : imagens.length > 1 ? (
            <div className="space-y-2">
              <ul className="grid max-h-64 grid-cols-4 gap-2 overflow-y-auto sm:grid-cols-5" data-fotos-escolhidas>
                {imagens.map((im, i) => (
                  <li key={`${i}-${im.nome}`} className="relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={im.dataUrl} alt={im.nome} className="aspect-square w-full rounded-lg border border-surface-border object-cover" data-previa-foto />
                    <button type="button" disabled={!!enviando} onClick={() => setImagens((xs) => xs.filter((_, k) => k !== i))} aria-label={`Remover ${im.nome}`}
                      className="absolute right-1 top-1 rounded-full bg-white/90 p-1 text-ink shadow-sm hover:text-atrasado"><X className="h-3.5 w-3.5" aria-hidden /></button>
                  </li>
                ))}
              </ul>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-ink-muted">Mesma referência e legenda nas {imagens.length} fotos.</span>
                <Button variant="secondary" size="sm" className="shrink-0 whitespace-nowrap" onClick={() => abrirEscolha(false)} disabled={!!enviando}>Mais fotos</Button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => abrirEscolha(false)} disabled={lendo}
              className={cn("w-full rounded-lg border-2 border-dashed px-4 py-8 flex flex-col items-center gap-2 text-sm font-semibold transition-colors",
                tentou ? "border-atrasado/50 text-atrasado-texto" : "border-acento/30 text-acento hover:bg-acento-claro/40")}>
              {lendo ? <Loader2 className="w-6 h-6 animate-spin" aria-hidden="true" /> : <Camera className="w-6 h-6" aria-hidden="true" />}
              {lendo ? "Preparando a foto…" : "Escolher ou tirar a foto"}
              <span className="text-xs font-normal text-ink-muted">A foto é reduzida no seu aparelho antes de enviar.</span>
            </button>
          )}
        </div>

        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-ink">A que esta foto se refere? <span className="text-atrasado" aria-hidden="true">*</span></span>
          <Select ref={campoReferencia} value={referencia} onChange={(e) => setReferencia(e.target.value)} required aria-required="true" error={tentou && !referencia}
            placeholder="Escolha o equipamento ou “Geral da OS”" data-referencia-foto>
            {equipamentos.map((e) => <option key={e.id} value={e.id}>{e.titulo}{e.unidade || e.detalhe ? ` — ${[e.unidade, e.detalhe].filter(Boolean).join(" · ")}` : ""}</option>)}
            <option value={REFERENCIA_GERAL}>Geral da OS (não é de um equipamento)</option>
          </Select>
          {!equipamentos.length && <span className="block text-xs text-ink-muted">Sem equipamento vinculado: use “Geral da OS” ou vincule um no painel de Atividades.</span>}
        </label>

        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-ink">Legenda <span className="text-atrasado" aria-hidden="true">*</span></span>
          <Input ref={campoLegenda} value={legenda} onChange={(e) => setLegenda(e.target.value)} maxLength={LEGENDA_MAX} required aria-required="true"
            placeholder="Ex.: Dreno desobstruído, placa da condensadora" error={tentou && !legendaOk} data-legenda-foto />
          <span className="block text-xs text-ink-muted text-right tabular-nums">{legenda.length}/{LEGENDA_MAX}</span>
        </label>

        {(erro || (tentou && faltas.length > 0)) && (
          <div role="alert" className="flex items-start gap-2 text-sm text-atrasado-texto bg-atrasado-claro border border-atrasado/20 rounded-lg px-3 py-2" data-erro-foto>
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{erro || faltas.join(" ")}</span>
          </div>
        )}

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button onClick={enviar} loading={!!enviando} disabled={lendo} data-enviar-foto>
            {imagens.length > 1 ? (enviando ? `Enviando ${enviando} de ${imagens.length}` : `Adicionar ${imagens.length} fotos`) : "Adicionar foto"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/**
 * Editar a legenda de uma foto da galeria (qualquer origem). O servidor confere a permissão e grava no histórico.
 * Foto com legenda do sistema (execução com momento/item, serviço adicional): "Restaurar legenda do sistema".
 */
function ModalLegenda({ osId, foto, onFechar, onSalva }: { osId: string; foto: FotoGaleria; onFechar: () => void; onSalva: (legenda: string) => void }) {
  const [legenda, setLegenda] = useState(foto.semReferencia ? "" : foto.legenda);
  const [tentou, setTentou] = useState(false);
  const [salvando, setSalvando] = useState<"salvar" | "restaurar" | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const valida = limparLegenda(legenda);

  async function enviar(qual: "salvar" | "restaurar", corpo: Record<string, unknown>) {
    setSalvando(qual); setErro(null);
    const res = await fetch(`/api/ordens/${osId}/fotos/${foto.id}?origem=${foto.origem}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo),
    }).catch(() => null);
    const data = await res?.json().catch(() => ({}));
    setSalvando(null);
    if (!res?.ok) { setErro(data?.erro ?? "Não foi possível salvar a legenda. Tente de novo."); return; }
    onSalva(data.legenda);
    toast(qual === "restaurar" ? "Legenda do sistema restaurada." : "Legenda atualizada.");
  }

  async function salvar() {
    setTentou(true);
    if (!valida) return;
    if (valida === foto.legenda) { onFechar(); return; }
    await enviar("salvar", { legenda: valida });
  }

  return (
    <Modal aberto titulo="Editar legenda" onFechar={onFechar}>
      <div className="space-y-4" data-modal-legenda>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={foto.src} alt="" className="w-full max-h-48 object-contain rounded-lg border border-surface-border bg-surface-page" />
        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-ink">Legenda <span className="text-atrasado" aria-hidden="true">*</span></span>
          <Input value={legenda} onChange={(e) => setLegenda(e.target.value)} maxLength={LEGENDA_MAX} required aria-required="true" autoFocus
            error={tentou && !valida} data-legenda-nova onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); salvar(); } }} />
          <span className="block text-xs text-ink-muted text-right tabular-nums">{legenda.length}/{LEGENDA_MAX}</span>
        </label>
        {(erro || (tentou && !valida)) && (
          <div role="alert" className="flex items-start gap-2 text-sm text-atrasado-texto bg-atrasado-claro border border-atrasado/20 rounded-lg px-3 py-2" data-erro-legenda>
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{erro ?? MSG_LEGENDA}</span>
          </div>
        )}
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          {podeRestaurarLegenda(foto) && (
            <Button variant="ghost" className="sm:mr-auto" onClick={() => enviar("restaurar", { restaurar: true })} loading={salvando === "restaurar"}
              disabled={salvando === "salvar"} title={`Volta para a legenda automática: “${foto.legendaSistema}”. Fica no histórico da OS.`} data-restaurar-legenda>
              Restaurar legenda do sistema
            </Button>
          )}
          <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button onClick={salvar} loading={salvando === "salvar"} disabled={salvando === "restaurar"} data-salvar-legenda>Salvar legenda</Button>
        </div>
      </div>
    </Modal>
  );
}


/**
 * OS igual ao Field: "Lista de anexos (n/20)", a busca e "Adicionar anexo" (foto do serviço, com o equipamento e a legenda,
 * documento ou vídeo); a faixa com o limite e os tamanhos; os filtros Todos, Fotos, Documentos e Relatórios, com quantos
 * há; e a grade. "Agrupar por equipamento" troca a grade pelas seções. O contador não trava.
 */
function ListaDeAnexos({ galeria, secoes, aceite, podeEditar, enviandoDoc, onFoto, onDocumento, onVideo, onAbrirFoto, envio, relatorios, abrirRelatorios, onExcluirDocumento, ...acoes }: {
  galeria: Galeria; secoes: SecaoGaleria[]; aceite: AceiteComAssinatura | null; podeEditar: boolean; enviandoDoc: boolean;
  onFoto: (referencia: string) => void; onDocumento: () => void; onVideo: () => void; onAbrirFoto: (f: FotoGaleria) => void;
  onExcluirDocumento: (d: DocumentoGaleria) => void;
  /** O andamento e o erro do envio, no alto da lista */
  envio: React.ReactNode;
  relatorios?: React.ReactNode;
  abrirRelatorios: number;
} & AcoesDaFoto) {
  const [busca, setBusca] = useState("");
  const [menu, setMenu] = useState(false);
  const [filtro, setFiltro] = useState<FiltroAnexos>(abrirRelatorios > 0 ? "relatorios" : "todos");
  const [agrupar, setAgrupar] = useState(false);
  useEffect(() => { if (abrirRelatorios > 0) setFiltro("relatorios"); }, [abrirRelatorios]);
  const cartoes = useMemo(() => cartoesDeAnexos(galeria, aceite), [galeria, aceite]);
  const conta = contarAnexos(cartoes);
  const visiveis = filtrarAnexos(filtrarPorTipo(cartoes, filtro), busca);
  const n = totalDeAnexos(galeria, aceite);
  const lotes = useLotes(visiveis.length, `${filtro}|${busca}`, { tamanho: LOTE_ANEXOS });
  const porEquipamento = agrupar && (filtro === "todos" || filtro === "fotos");
  const chavesVisiveis = new Set(visiveis.map((c) => c.chave));
  const semFoto = visiveis.filter((c) => !c.foto);
  // OS grande: 25 equipamentos por vez (200 seções com fotos travavam a aba)
  const grupos = porEquipamento ? secoes.map((s) => ({ ...s, fotos: s.fotos.filter((f) => chavesVisiveis.has(f.chave)) })).filter((s) => !busca.trim() || s.fotos.length) : [];
  const lotesGrupos = useLotes(grupos.length, busca);
  const filtros: { id: FiltroAnexos; rotulo: string }[] = [
    { id: "todos", rotulo: `Todos (${conta.todos})` }, { id: "fotos", rotulo: `Fotos (${conta.fotos})` }, { id: "documentos", rotulo: `Documentos (${conta.documentos})` },
    ...(relatorios ? [{ id: "relatorios" as const, rotulo: "Relatórios" }] : []),
  ];
  const itemMenu = "w-full text-left px-3 py-2 text-sm text-ink hover:bg-surface-page flex items-center gap-2";
  const grade = (lista: CartaoAnexo[]) => (
    <ul className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4" data-grade-anexos>
      {lista.map((c) => (
        <li key={c.chave} className="flex">
          {c.foto
            ? <CartaoFoto foto={c.foto} equipamento={c.equipamento} podeEditar={podeEditar} onAbrir={() => onAbrirFoto(c.foto!)} {...acoes} />
            : <CartaoDeAnexo c={c} podeEditar={podeEditar} onExcluir={onExcluirDocumento} />}
        </li>
      ))}
    </ul>
  );
  return (
    <section className="bg-white rounded-card border border-surface-border shadow-card p-4 sm:p-5 space-y-4" data-lista-anexos>
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <h2 className="text-lg font-semibold text-ink flex-1" data-titulo-anexos>{tituloAnexos(n)}</h2>
        {filtro !== "relatorios" && (
          <div className="relative sm:w-64">
            <Search className="w-4 h-4 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden />
            <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar" aria-label="Pesquisar anexo" className="pl-9" data-busca-anexos />
          </div>
        )}
        {podeEditar && (
          <div className="relative">
            <Button onClick={() => setMenu((m) => !m)} loading={enviandoDoc} aria-expanded={menu} aria-haspopup="menu" data-adicionar-anexo className="w-full sm:w-auto">
              Adicionar anexo <ChevronDown className="w-4 h-4" aria-hidden />
            </Button>
            {menu && (
              <div role="menu" className="absolute right-0 z-20 mt-1 w-56 rounded-lg border border-surface-border bg-white shadow-card py-1" data-menu-adicionar-anexo>
                <button type="button" role="menuitem" onClick={() => { setMenu(false); onFoto(""); }} data-adicionar-foto className={itemMenu}><Camera className="w-4 h-4 text-ink-subtle" aria-hidden /> Foto do serviço</button>
                <button type="button" role="menuitem" onClick={() => { setMenu(false); onDocumento(); }} data-adicionar-documento className={itemMenu}><Upload className="w-4 h-4 text-ink-subtle" aria-hidden /> Documento (PDF, DOC, XLS)</button>
                <button type="button" role="menuitem" onClick={() => { setMenu(false); onVideo(); }} data-adicionar-video className={itemMenu}><Video className="w-4 h-4 text-ink-subtle" aria-hidden /> Vídeo</button>
              </div>
            )}
          </div>
        )}
      </div>
      <p className="rounded-lg bg-acento-claro text-acento text-sm px-4 py-3" data-limite-anexos>
        Até {ANEXOS_MAX} anexos por OS. {TEXTO_LIMITES}
      </p>
      {envio}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div role="group" aria-label="Filtrar os anexos" className="flex flex-wrap gap-2" data-filtros-anexos>
          {filtros.map((f) => (
            <button key={f.id} type="button" onClick={() => setFiltro(f.id)} aria-pressed={filtro === f.id} data-filtro-anexo={f.id}
              className={cn("h-9 rounded-full border px-3 text-sm", filtro === f.id ? "border-acento bg-acento-claro font-semibold text-acento" : "border-surface-border bg-white text-ink hover:bg-surface-page")}>{f.rotulo}</button>
          ))}
        </div>
        {(filtro === "todos" || filtro === "fotos") && (
          <label className="inline-flex items-center gap-2 text-sm text-ink cursor-pointer sm:ml-auto">
            <input type="checkbox" checked={agrupar} onChange={(e) => setAgrupar(e.target.checked)} className="w-4 h-4 accent-acento" data-agrupar-anexos /> Agrupar por equipamento
          </label>
        )}
      </div>
      {filtro === "relatorios" ? <section data-secao-relatorios>{relatorios}</section>
        : porEquipamento ? (
          <div className="space-y-4" data-anexos-por-equipamento>
            {grupos.slice(0, lotesGrupos.mostrados).map((s) => (
              <SecaoFotos key={s.chave} secao={s} podeEditar={podeEditar} onAbrir={(i) => onAbrirFoto(s.fotos[i])} onAdicionar={() => onFoto(s.chave)} {...acoes} />
            ))}
            <VerMaisLote {...lotesGrupos} />
            {semFoto.length > 0 && <div className="space-y-3"><h4 className="text-sm font-semibold text-ink">Documentos</h4>{grade(semFoto)}</div>}
          </div>
        ) : visiveis.length === 0 ? (
          cartoes.length
            ? <SemResultado busca={busca.trim()} onLimpar={() => { setBusca(""); setFiltro("todos"); }} data-anexos-vazio />
            : <PrimeiraVez frase="Nenhum anexo nesta OS." texto="As fotos da execução entram aqui sozinhas." data-anexos-vazio />
        ) : <>{grade(visiveis.slice(0, lotes.mostrados))}<VerMaisLote {...lotes} /></>}
    </section>
  );
}

/** Múltiplo de 2, 3 e 4 colunas: a última linha da grade fica completa */
const LOTE_ANEXOS = 24;

/** O cartão do documento, do vídeo ou da assinatura: abrir pela imagem; baixar e excluir embaixo */
function CartaoDeAnexo({ c, podeEditar, onExcluir }: { c: CartaoAnexo; podeEditar: boolean; onExcluir: (d: DocumentoGaleria) => void }) {
  const d = c.documento;
  const video = !!d && ehVideo(d.tipo);
  const imagem = (
    <div className={cn("aspect-[4/3] flex items-center justify-center overflow-hidden", c.tipo === "assinatura" ? "bg-white" : "bg-surface-page")}>
      {c.imagem
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={c.imagem} alt="" className={cn("w-full h-full", c.tipo === "assinatura" ? "object-contain p-3" : "object-cover")} loading="lazy" />
        : video ? <Video className="w-10 h-10 text-ink-subtle" aria-hidden data-cartao-video /> : <FileText className="w-10 h-10 text-ink-subtle" aria-hidden />}
    </div>
  );
  return (
    <div className="flex w-full min-w-0 flex-col rounded-lg border border-surface-border overflow-hidden bg-white" data-cartao-anexo={c.tipo} data-documento={d?.id}>
      {d && (podeVisualizarInline(d.tipo) || video)
        ? <a href={d.src} target="_blank" rel="noreferrer" aria-label={`Ver ${d.nome}`} title="Ver" className="block focus:outline-none focus-visible:ring-2 focus-visible:ring-acento">{imagem}</a>
        : d ? <a href={d.baixar} download={d.nome} aria-label={`Baixar ${d.nome}`} title="Baixar" className="block focus:outline-none focus-visible:ring-2 focus-visible:ring-acento">{imagem}</a> : imagem}
      <div className="flex flex-1 items-start gap-1 border-t border-surface-border p-2">
        <div className="min-w-0 flex-1">
          <p className={cn("text-sm font-medium truncate", c.titulo ? "text-ink" : "text-ink-subtle")} title={c.titulo || undefined}>{c.titulo || "Sem título"}</p>
          <p className="text-[11px] text-ink-subtle truncate" title={d ? quemQuando(d) : undefined}>{d ? [tamanhoLegivel(d.tamanho), quemQuando(d)].filter(Boolean).join(" · ") : c.em ? formatarDataHora(c.em) : "—"}</p>
        </div>
        {d && (
          <span className="flex shrink-0">
            <a href={d.baixar} download={d.nome} aria-label={`Baixar o arquivo ${d.nome}`} title="Baixar" className="p-1.5 rounded-md text-ink-muted hover:text-acento hover:bg-surface-page"><Download className="w-4 h-4" aria-hidden /></a>
            {podeEditar && <button type="button" onClick={() => onExcluir(d)} aria-label={`Excluir ${d.nome}`} title="Excluir" data-excluir-documento
              className="p-1.5 rounded-md text-ink-muted hover:text-atrasado hover:bg-atrasado-claro"><Trash2 className="w-4 h-4" aria-hidden /></button>}
          </span>
        )}
      </div>
    </div>
  );
}

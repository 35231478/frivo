"use client";

import { exemploCapacidade } from "@/lib/equipamento/capacidade";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, Copy, Loader2, RefreshCw, ScanLine, WifiOff, X } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { DICA_ETIQUETA_ILEGIVEL, ROTULO_ETIQUETA_ILEGIVEL } from "@/lib/equipamento/etiqueta-ilegivel";
import { Modal } from "@/components/ui/modal";
import { confirmar, toast } from "@/components/ui/avisos";
// Junto do app: sem sinal, o import na hora da foto não chegava e a etiqueta guardada para ler depois se perdia
import { FOTO_ETIQUETA, reduzirImagem } from "@/lib/imagem-cliente";
import { ScannerQR } from "@/components/os/scanner-qr";
import { BotaoFoto, Miniatura } from "@/components/tecnico/captura";
import { irPara, useTecnico } from "@/components/tecnico/contexto";
import { AvisoRascunho, useRascunhoGuardado } from "@/components/tecnico/rascunho-guardado";
import { ToqueNaCamada, useFecharComRascunho } from "@/components/tecnico/fechar-com-rascunho";
import { equipamentoDoQr } from "@/lib/tecnico/offline/estado";
import { etiquetaInativaDoQr, msgInativoNoCadastro } from "@/lib/tecnico/etiqueta-inativo";
import { etiquetaGeradaAqui, etiquetaNova, MSG_ETIQUETA_RECUSADA, perguntaVincular } from "@/lib/qrcodes/etiqueta-lida";
import { novoId } from "@/lib/tecnico/offline/motor";
import {
  MSG_SEM_SINAL_SERIE, MSG_TIPO_OBRIGATORIO, SERIE_MIN, msgMarcaModelo, UNIDADES_CAPACIDADE, apresentarCadastro, mesmaSerie, montarCapacidade, seriesNoAparelho,
  type CadastroEquipamento, type SerieNoAparelho, type TipoCadastro,
} from "@/lib/tecnico/cadastro-equipamento";
import { grafiaExistente } from "@/lib/texto/comparar";
import {
  DESC_OUTRO_IGUAL, ROTULO_ABRIR_CADASTRADO, ROTULO_OUTRO_IGUAL, ROTULO_VOLTAR_ATIVIDADE_CADASTRO, TITULO_CADASTRADO, contarNomeRepetido, msgNomeRepetido,
  rotuloUsarSugestao, sugerirNomeDiferente, type BaseIgual, type NomeNoLocal,
} from "@/lib/tecnico/adicionar-equipamento";
import { CampoSugestoes } from "@/components/tecnico/campo-sugestoes";
import { ROTULO_SUGESTOES_SALA, ROTULO_SUGESTOES_SETOR, setorInicial, sugestoesSala, sugestoesSetor, usosDaTela } from "@/lib/tecnico/sugestoes-local";
import { decidirTipo, ordenarPorUso, rotuloFonte, tipoCorrigido, type CadastroLocal, type SinaisTipo } from "@/lib/tecnico/tipo-sugestao";
import { condensadorasParaLigar, ehUnidadeExterna, type LadoEtiqueta } from "@/lib/equipamento-externa";
import {
  MSG_LIDO_ETIQUETA, MSG_NADA_LIDO_ETIQUETA, MSG_NAO_LEU_ETIQUETA, MSG_SEM_SINAL_ETIQUETA, ROTULO_LER_DE_NOVO, SUGESTOES_SEM_LEITURA, algoParaPreencher,
  camposDoPreenchimento, preenchimentoDaEtiqueta, type OndeEtiqueta,
} from "@/lib/tecnico/etiqueta-sem-sinal";
import { guardarEtiqueta, lerImagemDaEtiqueta, opEtiquetaLida, type LeituraImagem } from "@/lib/tecnico/offline/etiqueta-guardada";
import { CamposDaExterna } from "@/components/tecnico/campos-externa";
import { FLUIDOS_SUGERIDOS, FORM_EXTERNA_VAZIO, externaDaEtiqueta, externaDoForm, formDaEtiqueta, type FormExterna } from "@/lib/tecnico/unidade-externa";
import type { EquipamentoUnidade, ExecucaoTela, NovaOperacao, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

const campo = "w-full rounded-card border border-surface-border bg-white px-3 py-3 text-base text-ink";
const rotulo = "text-sm font-semibold text-ink";
const semSinal = () => typeof navigator !== "undefined" && !navigator.onLine;
/** A16: as sugestões do tipo dividem a largura (classes inteiras, para o Tailwind gerar) */
const COLUNAS: Record<number, string> = { 1: "grid-cols-1", 2: "grid-cols-2", 3: "grid-cols-3", 4: "grid-cols-4" };

/** Botão de foto secundário (borda cinza, letra preta) */
export const BOTAO_SECUNDARIO = "w-full border border-solid border-surface-border bg-white text-ink py-3 text-sm";

/** A etiqueta fotografada no equipamento era da unidade externa: os dados foram para a seção dela */
export const MSG_LIDA_NA_EXTERNA = "Etiqueta da unidade externa: os dados foram para a seção Unidade externa.";

/** Item 11: o que o leitor "Ler etiqueta ou QR" entrega ao cadastro quando não acha o equipamento */
export interface InicialCadastro {
  /** Campos lidos da etiqueta (mesmo formato da leitura do servidor) */
  campos?: Record<string, unknown> | null;
  unidade?: LadoEtiqueta | null;
  /** Nº de série lido como código de barras (sem leitura da etiqueta) */
  serie?: string | null;
  /** A foto da etiqueta já tirada no leitor (vai como foto do equipamento) */
  fotoEtiqueta?: string | null;
  /** A16: os campos que a IA marcou como duvidosos (o tipo duvidoso não decide sozinho) */
  duvidosos?: string[] | null;
  /** A23: a foto da etiqueta já reduzida para a leitura (o leitor não conseguiu ler): o cadastro guarda e lê de novo */
  imagemEtiqueta?: string | null;
  /** A23: por que o leitor não leu — sem sinal (lê sozinho quando o sinal voltar) ou a foto não deu */
  semLeitura?: "semSinal" | "naoLeu" | null;
}

export interface LeituraDaEtiqueta { campos: Record<string, unknown>; unidade: LadoEtiqueta | null; duvidosos?: string[] }

/** A foto reduzida no aparelho para a leitura (1600 px, orientação da câmera respeitada); null se não deu */
export async function imagemParaLeitura(arquivo: Blob): Promise<string | null> {
  try {
    return (await reduzirImagem(arquivo, FOTO_ETIQUETA.ladoMax, FOTO_ETIQUETA.qualidade)).imagem.dataUrl;
  } catch { return null; }
}

/**
 * A leitura da etiqueta no servidor (a mesma do cadastro pela foto do painel) — UM caminho só, para o cadastro e para
 * o leitor "Ler etiqueta ou QR" (lib/tecnico/offline/etiqueta-guardada › lerImagemDaEtiqueta). A foto original é
 * reduzida no aparelho antes de subir. Devolve null se a foto não deu para ler; falha de rede vira exceção (quem chama
 * diz "sem sinal").
 */
export async function lerEtiquetaNoServidor(atividadeId: string, arquivo: File): Promise<LeituraDaEtiqueta | null> {
  const imagem = await imagemParaLeitura(arquivo);
  if (!imagem) return null;
  const r = await lerImagemDaEtiqueta(atividadeId, imagem);
  if (r.tipo === "semSinal") throw new TypeError("Sem sinal");
  return r.tipo === "lida" ? { campos: r.campos, unidade: r.unidade, ...(r.duvidosos && { duvidosos: r.duvidosos }) } : null;
}

/**
 * A16: o tipo pela foto do aparelho, lido no servidor (só na dúvida e com sinal). A mesma redução da foto da
 * etiqueta. null = não leu (sem sinal, desligado, foto ruim): o técnico segue com as sugestões.
 */
export async function lerTipoDaFotoNoServidor(atividadeId: string, arquivo: File): Promise<{ tipo: string | null; duvidoso: boolean } | null> {
  try {
    const imagem = (await reduzirImagem(arquivo, FOTO_ETIQUETA.ladoMax, FOTO_ETIQUETA.qualidade)).imagem.dataUrl;
    const res = await fetch(`/api/tecnico/atividades/${atividadeId}/tipo-pela-foto`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ imagem }) });
    const d = await res.json().catch(() => null);
    if (!res.ok || !d || typeof d.tipo !== "string") return null;
    return { tipo: d.tipo, duvidoso: d.duvidoso !== false };
  } catch { return null; }
}

type SerieServidor = { doCliente: { id: string; titulo: string; fabricante: string; local: string | null; ativo: boolean }[]; outrosClientes: number };

/**
 * Aviso de nº de série repetido no cadastro em campo — SÓ aviso, nunca trava.
 *  - Na hora, sem depender de sinal: confere o que o aparelho já tem (equipamentos da unidade e os
 *    cadastros na fila esperando sincronizar).
 *  - Com sinal: confere também a empresa inteira (o servidor não diz nome de outro cliente).
 *  - Sem sinal: diz que a conferência completa acontece ao sincronizar.
 */
function AvisoSerieCampo({ numero, atividadeId, ignorarId, daUnidade, tipos, naOs, onVincular }: {
  numero: string; atividadeId: string; ignorarId: string; daUnidade: EquipamentoUnidade[]; tipos: readonly TipoCadastro[]; naOs: Set<string>; onVincular: (id: string) => void;
}) {
  const { motor, estado } = useTecnico();
  const [naFila, setNaFila] = useState<{ id: string; titulo: string; local: string | null; numeroSerie: string | null }[]>([]);
  const [servidor, setServidor] = useState<SerieServidor | null>(null);
  const [offline, setOffline] = useState(false);
  const n = numero.trim();

  // Cadastros que estão na fila do aparelho (de qualquer OS), ainda sem conferência do servidor
  useEffect(() => {
    if (!motor) return;
    let vivo = true;
    motor.banco.fila().then((ops) => {
      if (!vivo) return;
      setNaFila(ops.flatMap((o) => {
        if (o.tipo !== "cadastrarEquipamento") return [];
        const e = apresentarCadastro(o.dados, tipos);
        return [{ id: e.id, titulo: [e.titulo, e.fabricante].filter(Boolean).join(" · "), local: e.local, numeroSerie: e.numeroSerie }];
      }));
    }).catch(() => {});
    return () => { vivo = false; };
  }, [motor, estado.versao, tipos]);

  // Conferência completa, só com sinal
  useEffect(() => {
    setServidor(null);
    if (n.length < SERIE_MIN) { setOffline(false); return; }
    if (semSinal()) { setOffline(true); return; }
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      const qs = new URLSearchParams({ numero: n, ignorar: ignorarId });
      fetch(`/api/tecnico/atividades/${atividadeId}/serie?${qs}`, { signal: ctrl.signal, cache: "no-store" })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error("recusada"))))
        .then((d: SerieServidor) => { setServidor({ doCliente: Array.isArray(d?.doCliente) ? d.doCliente : [], outrosClientes: Number(d?.outrosClientes) || 0 }); setOffline(false); })
        .catch((e) => { if ((e as { name?: string })?.name !== "AbortError") setOffline(true); });
    }, 400);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [n, atividadeId, ignorarId]);

  const locais: SerieNoAparelho[] = useMemo(() => seriesNoAparelho(n, daUnidade, naFila, ignorarId), [n, daUnidade, naFila, ignorarId]);
  const idsLocais = new Set(locais.map((l) => l.id));
  const doServidor = (servidor?.doCliente ?? []).filter((d) => !idsLocais.has(d.id));
  const outros = servidor?.outrosClientes ?? 0;
  const achou = locais.length + doServidor.length + outros > 0;
  if (!achou && !offline) return null;

  return (
    <div className="space-y-2" data-aviso-serie-campo>
      {achou && (
        <div role="status" className="rounded-card border border-surface-border bg-surface-alt px-3 py-2 text-sm text-ink space-y-1.5" data-serie-repetida>
          <p className="flex items-start gap-2 font-semibold"><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> Nº de série já cadastrado: confira se não é o mesmo equipamento.</p>
          <ul className="space-y-1.5">
            {locais.map((l) => (
              <li key={l.id} data-serie-origem={l.origem}>
                <span className="block">{[l.titulo, l.local].filter(Boolean).join(" — ")}{l.origem === "fila" ? " (cadastrado neste celular)" : naOs.has(l.id) ? " (já está nesta OS)" : ""}</span>
                {l.origem === "unidade" && !naOs.has(l.id) && (
                  <button type="button" onClick={() => onVincular(l.id)} data-vincular-existente={l.id}
                    className="mt-1 inline-flex items-center rounded-card border border-surface-border bg-white px-3 text-sm font-semibold text-ink touch-target">Vincular este à OS</button>
                )}
              </li>
            ))}
            {doServidor.map((d) => <li key={d.id}>{[d.titulo, d.fabricante, d.local].filter(Boolean).join(" — ")}{d.ativo ? "" : " (inativo)"}</li>)}
            {outros > 0 && <li data-serie-outro-cliente>{outros === 1 ? "Existe em um equipamento de outro cliente." : `Existe em ${outros} equipamentos de outros clientes.`}</li>}
          </ul>
          {/* g3-41: uma linha só (o salvar continua liberado: é só um aviso) */}
        </div>
      )}
      {offline && <p className="flex items-start gap-2 text-xs text-ink-muted" data-serie-sem-sinal><WifiOff className="w-4 h-4 shrink-0" /> {MSG_SEM_SINAL_SERIE}</p>}
    </div>
  );
}

/**
 * A leitura da etiqueta de um lado (o equipamento ou a unidade externa). A23: o aviso é sempre em cinza (sem sinal não
 * é erro); `esperaSinal` = lê sozinha quando o sinal voltar (e, salvo o cadastro, a foto fica guardada para isso)
 */
export type Leitura = { tipo: "lendo" } | { tipo: "ok"; texto: string } | { tipo: "aviso"; texto: string; esperaSinal?: boolean };

/** O botão pequeno ao lado do aviso: lê a MESMA foto de novo */
export function BotaoLerDeNovo({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} data-ler-de-novo
      className="shrink-0 -my-2 inline-flex items-center gap-1.5 px-1 text-sm font-semibold text-primary-700 touch-target active:bg-primary-50">
      <RefreshCw className="w-4 h-4" aria-hidden /> {ROTULO_LER_DE_NOVO}
    </button>
  );
}

/** O estado da leitura da etiqueta (o cadastro e a tela da unidade externa: um só) */
export function StatusLeitura({ leitura, onLerDeNovo }: { leitura: Leitura | null | undefined; onLerDeNovo?: () => void }) {
  if (!leitura) return null;
  if (leitura.tipo === "lendo") return <p className="flex items-center gap-2 text-sm text-ink-muted" data-lendo-etiqueta><Loader2 className="w-4 h-4 animate-spin" /> Lendo a etiqueta…</p>;
  if (leitura.tipo === "ok") return <p role="status" data-leitura="ok" className="text-sm text-success-800">{leitura.texto}</p>;
  return (
    <div className="flex items-center justify-between gap-2">
      <p role="status" data-leitura="aviso" data-leitura-espera-sinal={leitura.esperaSinal || undefined} className="flex items-start gap-2 text-sm text-ink-muted">
        {leitura.esperaSinal && <WifiOff className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />}{leitura.texto}
      </p>
      {onLerDeNovo && <BotaoLerDeNovo onClick={onLerDeNovo} />}
    </div>
  );
}

/**
 * Cadastro de equipamento EM CAMPO, dentro da OS: para o equipamento que não está na unidade (nem
 * pelo QR, nem na lista). Enxuto, de dedão — cliente e unidade vêm da OS, não se pede de novo. Ao
 * salvar, o equipamento já fica vinculado à atividade e o técnico segue a execução nele. Funciona
 * sem sinal: fica na fila do aparelho e sobe sozinho.
 */
export function ModalCadastroEquipamento({ r, x, endereco, onFechar, registrar, qrInicial, inicial, aoCadastrar, moldura, igual, aoCadastrarOutroIgual }: {
  r: RetratoAtividade; x: ExecucaoTela; /** Endereço da OS para a marca d'água */ endereco?: string | null;
  onFechar: () => void; registrar: (ops: NovaOperacao[]) => Promise<void>;
  /** Etiqueta QR já lida (ex.: fotografada na câmera rápida): o equipamento novo nasce com ela */
  qrInicial?: string | null;
  /** Item 11: o que o leitor "Ler etiqueta ou QR" já tem (campos lidos, a série, a foto da etiqueta) */
  inicial?: InicialCadastro | null;
  /** Quem abriu quer o equipamento novo (ex.: para pôr as fotos nele) em vez de ir para a tela dele */
  aoCadastrar?: (equipamentoId: string) => void | Promise<void>;
  /** T1 (19): o que envolve o cadastro (a OS passa a tela cheia com a barra fina); ausente = o Modal */
  moldura?: React.ComponentType<{ aberto: boolean; titulo: string; onFechar: () => void; children: React.ReactNode }>;
  /** app-06: o cadastro aberto pelo "Cadastrar outro igual" já vem com tipo, marca, modelo, capacidade e setor */
  igual?: BaseIgual | null;
  /** app-06: com ele, depois de salvar aparece a tela "Equipamento cadastrado" com o "Cadastrar outro igual" */
  aoCadastrarOutroIgual?: (igual: BaseIgual) => void;
}) {
  const Moldura = moldura ?? Modal;
  const atividadeId = x.atividade.id;
  const cadastro = r.cadastro;
  const tipos = useMemo(() => cadastro?.tipos ?? [], [cadastro]);
  const { motor, estado } = useTecnico();
  // A16: o que a empresa sabe dos tipos (null = desligado ou retrato antigo: o tipo é escolhido como sempre foi)
  const conhecimento = cadastro?.sugestaoTipo ?? null;
  const tiposNaLista = useMemo(() => (conhecimento ? ordenarPorUso(tipos, conhecimento.uso) : tipos), [tipos, conhecimento]);
  const [id] = useState(() => novoId());
  // O tipo que o técnico escolheu (null = não mexeu: vale o que o app decidiu, que pode ser vazio na dúvida)
  const [tipoManual, setTipoManual] = useState<string | null>(() => igual?.tipo || null);
  const [etiquetaTipo, setEtiquetaTipo] = useState<SinaisTipo["etiqueta"]>(null);
  const [fotoTipo, setFotoTipo] = useState<SinaisTipo["foto"]>(null);
  const [lendoFoto, setLendoFoto] = useState(false);
  // Os cadastros que o aparelho ainda tem na fila (a correção feita agora já vale para o próximo, sem sinal também)
  const [locais, setLocais] = useState<CadastroLocal[]>([]);
  const [marca, setMarca] = useState(igual?.marca ?? "");
  const [modelo, setModelo] = useState(igual?.modelo ?? "");
  const [serie, setSerie] = useState("");
  // Sem etiqueta ou com ela apagada: o cadastro sobe sem marca e modelo, com o aviso ao escritório
  const [ilegivel, setIlegivel] = useState(false);
  const [capacidade, setCapacidade] = useState(igual?.capacidade ?? "");
  const [unidadeCap, setUnidadeCap] = useState<string>(igual?.unidadeCap || UNIDADES_CAPACIDADE[0]);
  // app-07: os usos de sala e setor do local (do servidor e os cadastros desta atividade na fila): ordenam as sugestões
  const usos = useMemo(() => usosDaTela(cadastro?.usos, r.equipamentosUnidade, x.equipamentos, cadastro), [cadastro, r.equipamentosUnidade, x.equipamentos]);
  // app-07: o Setor já vem com o último usado nesta OS; no "outro igual" (app-06) vale o Setor do anterior
  const [setorAberto] = useState(() => igual?.setor || setorInicial(usos));
  const [setor, setSetor] = useState(setorAberto);
  // app-06: salvo com o "Cadastrar outro igual" oferecido: o que foi gravado (para o resumo e o próximo cadastro)
  const [cadastrado, setCadastrado] = useState<{ titulo: string; igual: BaseIgual } | null>(null);
  const [ambiente, setAmbiente] = useState("");
  const [fotoEquip, setFotoEquip] = useState<string | null>(null);
  const [fotoEtiqueta, setFotoEtiqueta] = useState<string | null>(() => inicial?.fotoEtiqueta ?? null);
  // A leitura de cada etiqueta (a do equipamento e a da unidade externa). A23: a foto reduzida fica guardada para "Ler
  // de novo" e para a leitura quando o sinal voltar; a leitura a caminho continua valendo depois de salvar
  const [leituras, setLeituras] = useState<Partial<Record<OndeEtiqueta, Leitura>>>(() => (inicial?.imagemEtiqueta && !inicial.campos && inicial.semLeitura
    ? { equipamento: inicial.semLeitura === "semSinal" ? { tipo: "aviso", texto: MSG_SEM_SINAL_ETIQUETA, esperaSinal: true } : { tipo: "aviso", texto: MSG_NAO_LEU_ETIQUETA } }
    : {}));
  const imagens = useRef<Partial<Record<OndeEtiqueta, string>>>(inicial?.imagemEtiqueta && !inicial.campos ? { equipamento: inicial.imagemEtiqueta } : {});
  const aCaminho = useRef<Partial<Record<OndeEtiqueta, Promise<LeituraImagem>>>>({});
  const salvo = useRef(false);
  const leiturasAgora = useRef(leituras);
  leiturasAgora.current = leituras;
  const definirLeitura = (onde: OndeEtiqueta, l: Leitura | null) => setLeituras((v) => {
    const n = { ...v };
    if (l) n[onde] = l; else delete n[onde];
    return n;
  });
  const lendoAlguma = Object.values(leituras).some((l) => l?.tipo === "lendo");
  // A23: sem a leitura da etiqueta (sem sinal, ou ela não deu), o tipo mostra mais botões dos mais usados
  const semLeitura = leituras.equipamento?.tipo === "aviso";
  // T3 (17): a unidade externa, sempre opcional — recolhida até o técnico abrir (ou a leitura achar uma etiqueta externa)
  const [abertaExterna, setAbertaExterna] = useState(false);
  // Item 12 (A31): também capacidade, fluido, tensão e o Local com as opções rápidas da empresa (CamposDaExterna)
  const [externa, setExterna] = useState<FormExterna>(FORM_EXTERNA_VAZIO);
  // Item 12 (A31): o equipamento que É a externa (condensadora) guarda o fluido e a tensão que a etiqueta traz
  const [fluido, setFluido] = useState("");
  const [tensao, setTensao] = useState("");
  const { config } = useTecnico();
  const [ligadaAId, setLigadaAId] = useState("");
  const [fotoExterna, setFotoExterna] = useState<string | null>(null);
  const [scan, setScan] = useState(false);
  const [qrLido, setQrLido] = useState<string | null>(() => qrInicial?.trim() || null);
  const [qrDeOutro, setQrDeOutro] = useState<EquipamentoUnidade | null>(null);
  const [erroQr, setErroQr] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const marcaFoto = { osNumero: x.os.numero, endereco };
  // app-07: a Sala só com as salas do Setor escolhido; as duas filtradas pelo que já foi digitado
  const sugSala = useMemo(() => sugestoesSala(usos, ambiente, setor), [usos, ambiente, setor]);
  const sugSetor = useMemo(() => sugestoesSetor(usos, setor), [usos, setor]);
  const naOs = useMemo(() => new Set(x.equipamentos.map((e) => e.equipamento.id)), [x.equipamentos]);
  // app-06: os nomes que o local já tem (o cadastro do servidor e os cadastrados agora, ainda na fila deste aparelho)
  const nomesNoLocal = useMemo(() => {
    const porId = new Map<string, NomeNoLocal>();
    for (const e of [...r.equipamentosUnidade, ...x.equipamentos.map((t) => t.equipamento)]) if (e.id !== id) porId.set(e.id, e);
    return [...porId.values()];
  }, [r.equipamentosUnidade, x.equipamentos, id]);
  const repetidos = contarNomeRepetido(ambiente, setor, nomesNoLocal);
  const sugestaoNome = repetidos ? sugerirNomeDiferente(ambiente, setor, nomesNoLocal) : null;

  useEffect(() => {
    if (!motor || !conhecimento) return;
    let vivo = true;
    motor.banco.fila().then((ops) => {
      if (!vivo) return;
      setLocais(ops.flatMap((o) => (o.tipo === "cadastrarEquipamento" && o.dados.id !== id
        ? [{ marca: o.dados.marca, modelo: o.dados.modelo, tipo: o.dados.tipo, tipoCorrigidoDe: o.dados.tipoCorrigidoDe }] : [])));
    }).catch(() => {});
    return () => { vivo = false; };
  }, [motor, estado.versao, conhecimento, id]);

  // A16: confirmação só na dúvida. Sem dúvida, o campo já vem preenchido; na dúvida, vazio e com as sugestões
  const decisao = useMemo(() => decidirTipo(tipos, conhecimento, {
    marca, modelo, capacidade: montarCapacidade(capacidade, unidadeCap), etiqueta: etiquetaTipo, foto: fotoTipo,
  }, { locais, ...(semLeitura && { max: SUGESTOES_SEM_LEITURA }) }), [tipos, conhecimento, marca, modelo, capacidade, unidadeCap, etiquetaTipo, fotoTipo, locais, semLeitura]);
  const tipo = tipoManual ?? decisao.tipo ?? "";
  const tipoAutomatico = tipoManual === null && !!decisao.tipo;
  const nomeDoTipo = (v: string) => tipos.find((t) => t.valor === v)?.nome ?? v;

  async function vincularExistente(equipamentoId: string) {
    await registrar([{ tipo: "vincular", atividadeId, equipamentoIds: [equipamentoId] }]);
    toast("Equipamento vinculado à OS.");
    onFechar();
    irPara({ ver: "os", a: atividadeId, e: equipamentoId });
  }

  // O que está nos campos AGORA: a leitura volta depois de alguns segundos e não pode trocar o que o técnico digitou
  const atual = useRef({ tipo, marca, modelo, serie, capacidade, externa, fluido, tensao, tipoManual, decisao });
  atual.current = { tipo, marca, modelo, serie, capacidade, externa, fluido, tensao, tipoManual, decisao };
  // O equipamento É a externa (condensadora/VRF): a seção some e a etiqueta externa vai para os campos dele
  const tipoEscolhido = tipos.find((t) => t.valor === tipo);
  const ehExterno = ehUnidadeExterna({ chave: tipo.startsWith("custom:") ? null : tipo, nome: tipoEscolhido?.nome });
  // "Ligada a": as condensadoras da unidade e as cadastradas agora nesta OS (a já cadastrada solta liga sem duplicar)
  const ligaveis = useMemo(() => {
    const vistos = new Set<string>();
    return condensadorasParaLigar([...x.equipamentos.map((e) => e.equipamento), ...r.equipamentosUnidade].filter((e) => !vistos.has(e.id) && vistos.add(e.id)), id);
  }, [x.equipamentos, r.equipamentosUnidade, id]);
  // A série da externa digitada (ou lida) é a de uma condensadora que já está cadastrada: liga a ela em vez de repetir
  const externaJaCadastrada = !ligadaAId ? ligaveis.find((c) => mesmaSerie(externa.numeroSerie, c.numeroSerie)) ?? null : null;

  /**
   * Preenche com o que a etiqueta trouxe — só o que está vazio: o que o técnico já digitou vale. A etiqueta de unidade
   * EXTERNA vai para a seção da externa; a de interna, para os campos do equipamento (lib/equipamento-externa ›
   * destinoDaEtiqueta). Devolve quantos campos entraram e onde.
   */
  function aplicarCampos(c: Record<string, unknown>, lado: LadoEtiqueta | null, onde: OndeEtiqueta, duvidosos: readonly string[] = []): { n: number; destino: OndeEtiqueta } {
    const lido = (k: string) => (typeof c[k] === "string" ? (c[k] as string).trim() : "");
    const a = atual.current;
    const eqExterno = ehUnidadeExterna({ chave: a.tipo.startsWith("custom:") ? null : a.tipo, nome: tipos.find((t) => t.valor === a.tipo)?.nome });
    // A23: a regra do "só o vazio" é a mesma do servidor (a leitura que chega depois de salvar)
    const p = preenchimentoDaEtiqueta(c, lado, onde, eqExterno, {
      numeroSerie: a.serie, marca: a.marca, modelo: a.modelo, capacidade: a.capacidade, externa: a.externa,
    });
    let n = camposDoPreenchimento(p).length;
    // Item 12 (A31): a etiqueta da condensadora traz também capacidade, fluido e tensão — só o que está vazio
    const maisDaExterna = externaDaEtiqueta(c);
    if (p.destino === "externa") {
      const lidoExterna = {
        ...(p.numeroSerie && { numeroSerie: p.numeroSerie }), ...(p.marca && { marca: p.marca }), ...(p.modelo && { modelo: p.modelo }),
        ...(maisDaExterna.capacidade && { capacidade: maisDaExterna.capacidade }), ...(maisDaExterna.fluido && { fluido: maisDaExterna.fluido }), ...(maisDaExterna.tensao && { tensao: maisDaExterna.tensao }),
      };
      n = formDaEtiqueta(a.externa, lidoExterna).n;
      setExterna((x0) => formDaEtiqueta(x0, lidoExterna).form);
      setAbertaExterna(true);
      return { n, destino: p.destino };
    }
    if (p.numeroSerie) setSerie(p.numeroSerie);
    if (p.marca) setMarca(p.marca);
    if (p.modelo) setModelo(p.modelo);
    if (p.capacidade) {
      setCapacidade(p.capacidade.valor);
      if (p.capacidade.unidade) setUnidadeCap(p.capacidade.unidade);
    }
    // Item 12 (A31): no equipamento que É a externa (condensadora), o fluido e a tensão da etiqueta
    if (eqExterno) {
      if (!a.fluido.trim() && maisDaExterna.fluido) { setFluido(maisDaExterna.fluido); n++; }
      if (!a.tensao.trim() && maisDaExterna.tensao) { setTensao(maisDaExterna.tensao); n++; }
    }
    // O tipo da etiqueta entra como sinal (A16: decide sozinho só se a IA não o marcou como duvidoso e nada discorda;
    // o que o técnico escolheu vale)
    if (tipos.some((t) => t.valor === lido("tipo"))) {
      setEtiquetaTipo({ tipo: lido("tipo"), duvidoso: duvidosos.includes("tipo") });
      if (!a.tipo) n++;
    }
    return { n, destino: p.destino };
  }

  /** A23: o resultado de uma leitura na tela — sem sinal e "não deu para ler" em cinza, com "Ler de novo" */
  function mostrarLeitura(onde: OndeEtiqueta, r: LeituraImagem) {
    if (r.tipo === "semSinal") { definirLeitura(onde, { tipo: "aviso", texto: MSG_SEM_SINAL_ETIQUETA, esperaSinal: true }); return; }
    if (r.tipo !== "lida") { definirLeitura(onde, { tipo: "aviso", texto: MSG_NAO_LEU_ETIQUETA }); return; }
    const { n, destino } = aplicarCampos(r.campos, r.unidade, onde, r.duvidosos);
    const naExterna = destino === "externa" && onde === "equipamento";
    definirLeitura(onde, !n ? { tipo: "aviso", texto: MSG_NADA_LIDO_ETIQUETA } : { tipo: "ok", texto: naExterna ? MSG_LIDA_NA_EXTERNA : MSG_LIDO_ETIQUETA });
  }

  /**
   * A23: lê a foto GUARDADA deste lado (a primeira vez, o "Ler de novo" e a leitura quando o sinal volta). Sem sinal,
   * espera: o aviso fica em cinza e a leitura volta sozinha.
   */
  async function lerEtiqueta(onde: OndeEtiqueta) {
    const imagem = imagens.current[onde];
    if (!imagem) return;
    if (semSinal()) { definirLeitura(onde, { tipo: "aviso", texto: MSG_SEM_SINAL_ETIQUETA, esperaSinal: true }); return; }
    definirLeitura(onde, { tipo: "lendo" });
    const p = lerImagemDaEtiqueta(atividadeId, imagem);
    aCaminho.current[onde] = p;
    const r = await p;
    // A foto saiu (ou outra leitura começou), ou o cadastro já foi salvo (a leitura entra pela fila: leiturasDepois)
    if (aCaminho.current[onde] !== p || salvo.current) return;
    delete aCaminho.current[onde];
    mostrarLeitura(onde, r);
  }

  const esquecerEtiqueta = (onde: OndeEtiqueta) => { delete imagens.current[onde]; delete aCaminho.current[onde]; definirLeitura(onde, null); };

  // Item 11: o leitor já leu a etiqueta (ou só tirou a foto, sem sinal) e abriu o cadastro: começa preenchido. A23: a
  // foto que o leitor não leu sem sinal já é lida aqui se o sinal voltou
  useEffect(() => {
    if (!inicial) return;
    if (inicial.campos) aplicarCampos(inicial.campos, inicial.unidade ?? null, "equipamento", inicial.duvidosos ?? []);
    else if (inicial.serie) setSerie(inicial.serie);
    if (!inicial.campos && inicial.imagemEtiqueta && inicial.semLeitura === "semSinal" && !semSinal()) void lerEtiqueta("equipamento");
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // A23: o sinal voltou com o cadastro aberto — a etiqueta que esperava é lida sozinha (a mesma foto)
  useEffect(() => {
    const aoVoltar = () => {
      // app-06: já salvo (a tela "Equipamento cadastrado" ainda aberta), a foto guardada é lida pela fila, não aqui
      if (salvo.current) return;
      for (const onde of ["equipamento", "externa"] as const) {
        const l = leiturasAgora.current[onde];
        if (l?.tipo === "aviso" && l.esperaSinal) void lerEtiqueta(onde);
      }
    };
    window.addEventListener("online", aoVoltar);
    return () => window.removeEventListener("online", aoVoltar);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * A16: a foto do aparelho diz o tipo — só se a empresa liga, há sinal, o técnico não escolheu e o app está na dúvida.
   * A leitura começa assim que a foto é escolhida (como a da etiqueta). Não leu: seguem as sugestões.
   */
  async function lerTipoDaFoto(arquivo: File) {
    const a = atual.current;
    if (!conhecimento?.regras.fotoDoAparelho || a.tipoManual !== null || !a.decisao.duvida || semSinal()) return;
    setLendoFoto(true);
    try {
      const lida = await lerTipoDaFotoNoServidor(atividadeId, arquivo);
      if (lida) setFotoTipo(lida);
    } finally { setLendoFoto(false); }
  }

  /**
   * Item 6 (campo 05/12): a leitura começa ASSIM que a foto é escolhida — com a foto original reduzida no aparelho
   * (1600 px, orientação da câmera respeitada), sem esperar a marca d'água nem a localização da foto guardada — e os
   * campos aparecem assim que a resposta volta. A23: a foto reduzida fica guardada; sem sinal, a leitura espera por ele.
   */
  async function lerEtiquetaDoArquivo(arquivo: File, onde: OndeEtiqueta = "equipamento") {
    esquecerEtiqueta(onde);
    const imagem = await imagemParaLeitura(arquivo);
    if (!imagem) { definirLeitura(onde, { tipo: "aviso", texto: MSG_NAO_LEU_ETIQUETA }); return; }
    imagens.current[onde] = imagem;
    await lerEtiqueta(onde);
  }

  /**
   * A23: salvo SEM esperar a leitura. A que está a caminho entra quando voltar; a que espera o sinal fica guardada no
   * aparelho e é lida quando ele voltar (lib/tecnico/offline/etiqueta-guardada). Nos dois casos, pela gravação
   * "etiquetaLida": só preenche o que ainda estiver vazio no cadastro (o servidor confere). Nada vazio: nada a ler.
   */
  function leiturasDepois(d: CadastroEquipamento) {
    const semExterna = ehExterno || !!ligadaAId;
    if (!algoParaPreencher({ numeroSerie: d.numeroSerie, marca: d.marca, modelo: d.modelo, capacidade: d.capacidade, externa: semExterna ? null : { ...d.externa } })) return;
    for (const onde of (semExterna ? ["equipamento"] : ["equipamento", "externa"]) as OndeEtiqueta[]) {
      const imagem = imagens.current[onde];
      const l = leituras[onde];
      if (!imagem || !l) continue;
      const guardar = () => (motor ? guardarEtiqueta(motor.banco, { atividadeId, equipamentoId: id, onde, imagem }).then(() => undefined, () => undefined) : undefined);
      const p = aCaminho.current[onde];
      if (l.tipo === "lendo" && p) {
        void p.then((r) => {
          if (r.tipo === "lida") { const op = opEtiquetaLida({ atividadeId, equipamentoId: id, onde }, r); return op ? registrar([op]) : undefined; }
          if (r.tipo === "semSinal" || (r.tipo === "recusada" && r.status >= 500)) return guardar();
          return undefined;
        }).catch(() => undefined);
      } else if (l.tipo === "aviso" && l.esperaSinal) void guardar();
    }
  }

  async function aoLerQr(valor: string) {
    setScan(false); setErroQr(null);
    const inativa = etiquetaInativaDoQr(r, x.etiquetasPassadas, valor);
    if (inativa) { setQrDeOutro(null); setQrLido(null); setErroQr(msgInativoNoCadastro(inativa.titulo)); return; }
    const existente = equipamentoDoQr(r, valor, x);
    if (existente) { setQrDeOutro(existente); setQrLido(null); return; }
    setQrDeOutro(null);
    // 24/12: qualquer etiqueta serve. A gerada aqui entra direto; a de fora pergunta antes (o servidor a cria ao salvar)
    if (!etiquetaGeradaAqui(valor)) {
      const nova = etiquetaNova(valor);
      if ("recusa" in nova) { setErroQr(MSG_ETIQUETA_RECUSADA[nova.recusa]); return; }
      if (!(await confirmar(perguntaVincular()))) return;
    }
    setQrLido(valor.trim());
  }

  async function salvar() {
    if (!tipo) { setErro(MSG_TIPO_OBRIGATORIO); return; }
    const faltam = [...(marca.trim() ? [] : ["marca" as const]), ...(modelo.trim() ? [] : ["modelo" as const])];
    // A23, salvar sem esperar: com a etiqueta fotografada e a leitura por vir, a marca e o modelo entram dela (leiturasDepois)
    const l = leituras.equipamento;
    const vemDaEtiqueta = !!imagens.current.equipamento && (l?.tipo === "lendo" || (l?.tipo === "aviso" && !!l.esperaSinal));
    if (faltam.length && !ilegivel && !vemDaEtiqueta) { setErro(msgMarcaModelo(faltam)); return; }
    setErro(""); setSalvando(true);
    const ou = (v: string) => v.trim() || undefined;
    const fotos = [fotoEquip, fotoEtiqueta, ehExterno ? null : fotoExterna].filter((f): f is string => !!f);
    // A unidade externa só vai se tiver algo (e nunca no equipamento que já É a externa); ligada a uma condensadora, vale a ligação
    const dadosExterna = ehExterno || ligadaAId ? undefined
      : Object.fromEntries(Object.entries(externaDoForm(externa)).filter(([, v]) => v)) as CadastroEquipamento["externa"];
    const dados: CadastroEquipamento = {
      id, tipo, marca: ou(marca), modelo: ou(modelo), numeroSerie: ou(serie), capacidade: montarCapacidade(capacidade, unidadeCap),
      ...(ehExterno && ou(fluido) && { fluido: ou(fluido) }), ...(ehExterno && ou(tensao) && { tensao: ou(tensao) }),
      // Correção T3: setor/ambiente igual a um que a localização já tem (maiúscula, acento, espaço) → a grafia que já existe
      setor: grafiaExistente(setor, [...(cadastro?.setores ?? []), ...r.equipamentosUnidade.map((e) => e.setor)]) ?? undefined,
      ambiente: grafiaExistente(ambiente, [...(cadastro?.ambientes ?? []), ...r.equipamentosUnidade.map((e) => e.ambiente)]) ?? undefined,
      ...(fotos.length && { fotos }), ...(qrLido && { qrLido }),
      ...(dadosExterna && Object.keys(dadosExterna).length && { externa: dadosExterna }),
      ...(!ehExterno && ligadaAId && { ligadaAId }),
    };
    // A16: o app tinha dado um tipo sem dúvida e o técnico gravou outro: a correção ensina o modelo
    const corrigidoDe = conhecimento ? tipoCorrigido(decisao, tipo) : null;
    if (corrigidoDe) dados.tipoCorrigidoDe = corrigidoDe;
    if (ilegivel && faltam.length) dados.etiquetaIlegivel = true;
    try {
      await registrar([{ tipo: "cadastrarEquipamento", atividadeId, dados }]);
      salvo.current = true;
      guardado.esquecer();
      leiturasDepois(dados);
      toast(semSinal() ? "Equipamento guardado no celular: sobe quando houver sinal." : "Equipamento cadastrado e vinculado à OS.");
      if (aoCadastrar) { await aoCadastrar(id); onFechar(); return; }
      if (aoCadastrarOutroIgual) {
        setCadastrado({
          titulo: [nomeDoTipo(tipo), dados.ambiente].filter(Boolean).join(" · "),
          igual: { tipo, marca: marca.trim(), modelo: modelo.trim(), capacidade: capacidade.trim(), unidadeCap, setor: dados.setor ?? "" },
        });
        setSalvando(false);
        return;
      }
      onFechar();
      irPara({ ver: "os", a: atividadeId, e: id });
    } catch { setSalvando(false); }
  }

  // g3-01: com qualquer campo ou foto preenchidos, a seta, o X e o toque fora perguntam antes (a pergunta do voltar do aparelho)
  // app-06: no "outro igual", o que veio do anterior não conta como digitado
  // app-07: o Setor que já veio aberto (o último desta OS ou o do anterior) também não
  const base = { marca: igual?.marca ?? "", modelo: igual?.modelo ?? "", capacidade: igual?.capacidade ?? "" };
  const rascunho = !cadastrado && (tipoManual !== (igual?.tipo || null)
    || marca !== base.marca || modelo !== base.modelo || capacidade !== base.capacidade || setor !== setorAberto
    || [serie, ambiente, fluido, tensao, ligadaAId].some((v) => v.trim() !== "")
    || !!fotoEquip || !!fotoEtiqueta || !!fotoExterna || (qrLido ?? "") !== (qrInicial?.trim() ?? "")
    || (Object.keys(FORM_EXTERNA_VAZIO) as (keyof FormExterna)[]).some((k) => externa[k] !== FORM_EXTERNA_VAZIO[k]));
  // 24/12: o sistema fechou o app no meio do cadastro (pouca memória com a câmera aberta): os campos e as fotos voltam
  type Campos = { tipoManual: string | null; marca: string; modelo: string; serie: string; capacidade: string; unidadeCap: string; setor: string; ambiente: string
    fluido: string; tensao: string; ligadaAId: string; externa: FormExterna; fotoEquip: string | null; fotoEtiqueta: string | null; fotoExterna: string | null; qrLido: string | null };
  const porCampos = (c: Campos) => {
    setTipoManual(c.tipoManual); setMarca(c.marca); setModelo(c.modelo); setSerie(c.serie); setCapacidade(c.capacidade); setUnidadeCap(c.unidadeCap);
    setSetor(c.setor); setAmbiente(c.ambiente); setFluido(c.fluido); setTensao(c.tensao); setLigadaAId(c.ligadaAId); setExterna({ ...FORM_EXTERNA_VAZIO, ...c.externa });
    setFotoEquip(c.fotoEquip); setFotoEtiqueta(c.fotoEtiqueta); setFotoExterna(c.fotoExterna); setQrLido(qrInicial?.trim() || c.qrLido);
  };
  const vazio: Campos = { tipoManual: igual?.tipo || null, ...base, unidadeCap: igual?.unidadeCap || UNIDADES_CAPACIDADE[0], serie: "", setor: setorAberto, ambiente: "",
    fluido: "", tensao: "", ligadaAId: "", externa: FORM_EXTERNA_VAZIO, fotoEquip: null, fotoEtiqueta: null, fotoExterna: null, qrLido: null };
  const guardado = useRascunhoGuardado<Campos>({
    chave: `cadastro:${atividadeId}`, preenchido: rascunho, restaurar: porCampos,
    campos: { tipoManual, marca, modelo, serie, capacidade, unidadeCap, setor, ambiente, fluido, tensao, ligadaAId, externa, fotoEquip, fotoEtiqueta, fotoExterna, qrLido },
  });
  const { fechar, marcarToque } = useFecharComRascunho(rascunho, () => { guardado.esquecer(); onFechar(); });

  // app-06: salvo pela OS, a tela diz o que foi cadastrado e oferece o próximo igual (vários iguais no mesmo local)
  if (cadastrado) {
    return (
      <Moldura aberto titulo={TITULO_CADASTRADO} onFechar={onFechar}>
        <div className="space-y-3" data-cadastro-salvo>
          <p className="flex items-center gap-2 text-base font-semibold text-ink"><CheckCircle2 className="w-5 h-5 text-ok-texto shrink-0" aria-hidden /> {cadastrado.titulo}</p>
          <button type="button" onClick={() => { onFechar(); irPara({ ver: "os", a: atividadeId, e: id }); }} data-abrir-cadastrado
            className="w-full rounded-card bg-primary-600 text-white min-h-[52px] py-3 text-base font-semibold touch-target">{ROTULO_ABRIR_CADASTRADO}</button>
          <button type="button" onClick={() => aoCadastrarOutroIgual?.(cadastrado.igual)} data-cadastrar-outro-igual
            className="w-full rounded-card border border-surface-border bg-white text-left px-4 py-3 min-h-[60px] flex items-center gap-3 active:bg-surface-alt touch-target">
            <Copy className="w-5 h-5 text-primary-700 shrink-0" aria-hidden />
            <span className="min-w-0">
              <span className="block text-base font-semibold text-ink">{ROTULO_OUTRO_IGUAL}</span>
              <span className="block text-sm text-ink-muted">{DESC_OUTRO_IGUAL}</span>
            </span>
          </button>
          <button type="button" onClick={onFechar} data-voltar-atividade-cadastro
            className="w-full min-h-[48px] py-2 text-base font-semibold text-primary-700 touch-target">{ROTULO_VOLTAR_ATIVIDADE_CADASTRO}</button>
        </div>
      </Moldura>
    );
  }

  const tela = (
    <Moldura aberto titulo="Novo equipamento" onFechar={fechar}>
      <div className="space-y-4" data-modal-cadastro-equipamento>
        <AvisoRascunho recuperado={guardado.recuperado} aoRecomecar={() => { porCampos(vazio); guardado.dispensar(); }} />
        <div className="space-y-1" data-campo-tipo data-tipo-fonte={tipoAutomatico ? decisao.fonte ?? undefined : undefined} data-tipo-duvida={conhecimento && !tipo ? decisao.motivo ?? undefined : undefined}>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={`tipo-${id}`} className={rotulo}>Tipo de equipamento <span className="text-atrasado">*</span></label>
            {/* g3-21: um (i) só, ao lado do primeiro rótulo (antes havia outro sozinho numa linha no topo) */}
            <Dica rotulo="Tipo de equipamento" lado="esquerda"
              texto={`Fica neste local, já vinculado a esta OS.${conhecimento ? " O tipo vem preenchido quando o modelo já está cadastrado na empresa, a etiqueta ou a foto deixam claro e a capacidade combina com o tipo. Na dúvida, fica vazio com as sugestões. Trocar o tipo ensina o modelo para os próximos cadastros desta empresa." : ""}`} />
          </div>
          <select id={`tipo-${id}`} value={tipo} onChange={(e) => { setTipoManual(e.target.value); setErro(""); }} aria-label="Tipo de equipamento" data-tipo className={campo}>
            <option value="">Escolha…</option>
            {tiposNaLista.map((t) => <option key={t.valor} value={t.valor}>{t.nome}</option>)}
          </select>
          {tipoAutomatico && decisao.fonte && <p className="text-xs text-ink-muted" data-tipo-origem>{rotuloFonte(decisao.fonte)}</p>}
          {!tipo && decisao.sugestoes.length > 0 && (
            // A23: 4 botões (sem leitura da etiqueta) em 2 × 2 — em 4 colunas, "Condensadora" não cabe a 390 px
            <div className={`grid ${decisao.sugestoes.length === 4 ? "grid-cols-2 gap-px bg-surface-border" : `${COLUNAS[decisao.sugestoes.length] ?? "grid-cols-3"} bg-white divide-x divide-surface-border`} rounded-card border border-surface-border overflow-hidden`}
              role="group" aria-label="Sugestões de tipo" data-sugestoes-tipo>
              {decisao.sugestoes.map((v) => (
                <button key={v} type="button" onClick={() => { setTipoManual(v); setErro(""); }} data-sugestao-tipo={v}
                  className="min-h-[52px] min-w-0 bg-white px-1.5 py-1.5 text-sm font-semibold leading-tight text-ink inline-flex items-center justify-center text-center touch-target active:bg-surface-alt">
                  {nomeDoTipo(v)}
                </button>
              ))}
            </div>
          )}
          {lendoFoto && <p className="flex items-center gap-2 text-xs text-ink-muted" data-lendo-tipo-foto><Loader2 className="w-4 h-4 animate-spin" /> Lendo a foto</p>}
        </div>

        <div className="space-y-2">
          <span className={rotulo}>Etiqueta do equipamento</span>
          {fotoEtiqueta
            ? <Miniatura src={fotoEtiqueta} alt="foto da etiqueta" pendente onRemover={() => { setFotoEtiqueta(null); esquecerEtiqueta("equipamento"); }} />
            : <BotaoFoto grande onde="etiqueta" rotulo="Fotografar a etiqueta" marca={marcaFoto} onFoto={setFotoEtiqueta} aoEscolher={lerEtiquetaDoArquivo} />}
          <StatusLeitura leitura={leituras.equipamento} onLerDeNovo={leituras.equipamento?.tipo === "aviso" && imagens.current.equipamento ? () => { void lerEtiqueta("equipamento"); } : undefined} />
        </div>

        <label className="block space-y-1">
          <span className={rotulo}>Nº de série <span className="font-normal text-ink-muted">(recomendado)</span></span>
          <input value={serie} onChange={(e) => setSerie(e.target.value)} maxLength={80} aria-label="Número de série" data-serie placeholder="Como está na etiqueta" autoCapitalize="characters" className={campo} />
        </label>
        <AvisoSerieCampo numero={serie} atividadeId={atividadeId} ignorarId={id} daUnidade={r.equipamentosUnidade} tipos={tipos} naOs={naOs} onVincular={vincularExistente} />

        <div className="grid grid-cols-2 gap-2">
          <label className="block space-y-1">
            <span className={rotulo}>Marca {!ilegivel && <span className="text-atrasado">*</span>}</span>
            <input value={marca} onChange={(e) => { setMarca(e.target.value); setErro(""); }} maxLength={80} aria-label="Marca" aria-required={!ilegivel} data-marca placeholder="Ex.: LG" className={campo} />
          </label>
          <label className="block space-y-1">
            <span className={rotulo}>Modelo {!ilegivel && <span className="text-atrasado">*</span>}</span>
            <input value={modelo} onChange={(e) => { setModelo(e.target.value); setErro(""); }} maxLength={120} aria-label="Modelo" aria-required={!ilegivel} data-modelo className={campo} />
          </label>
        </div>
        {(ilegivel || !marca.trim() || !modelo.trim()) && (
          <div className="flex items-center gap-2">
            <button type="button" aria-pressed={ilegivel} onClick={() => { setIlegivel((v) => !v); setErro(""); }} data-etiqueta-ilegivel
              className={`flex-1 min-h-[48px] inline-flex items-center justify-center gap-2 rounded-card border px-3 text-sm font-semibold touch-target ${ilegivel ? "border-primary-600 bg-primary-50 text-primary-700" : "border-surface-border bg-white text-ink"}`}>
              {ilegivel && <CheckCircle2 className="w-4 h-4" aria-hidden />} {ROTULO_ETIQUETA_ILEGIVEL}
            </button>
            <Dica rotulo={ROTULO_ETIQUETA_ILEGIVEL} texto={DICA_ETIQUETA_ILEGIVEL} lado="esquerda" />
          </div>
        )}

        <div className="space-y-1">
          <span className={rotulo}>Capacidade</span>
          <div className="grid grid-cols-[1fr_7rem] gap-2">
            <input value={capacidade} onChange={(e) => setCapacidade(e.target.value.replace(/[^\d.,]/g, ""))} maxLength={12} inputMode="decimal" aria-label="Capacidade" data-capacidade placeholder={exemploCapacidade(unidadeCap)} className={campo} />
            <select value={unidadeCap} onChange={(e) => setUnidadeCap(e.target.value)} aria-label="Unidade da capacidade" className={campo}>
              {UNIDADES_CAPACIDADE.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </div>
        </div>

        {/* Item 12 (A31): na condensadora, o fluido e a tensão da etiqueta */}
        {ehExterno && (
          <div className="grid grid-cols-2 gap-2" data-fluido-tensao-cadastro>
            <label className="block space-y-1">
              <span className={rotulo}>Fluido</span>
              <input value={fluido} onChange={(e) => setFluido(e.target.value)} maxLength={40} list="externa-fluidos" autoCapitalize="characters" aria-label="Fluido" data-fluido placeholder="Ex.: R410A" className={campo} />
              <datalist id="externa-fluidos">{FLUIDOS_SUGERIDOS.map((f) => <option key={f} value={f} />)}</datalist>
            </label>
            <label className="block space-y-1">
              <span className={rotulo}>Tensão</span>
              <input value={tensao} onChange={(e) => setTensao(e.target.value)} maxLength={40} aria-label="Tensão" data-tensao placeholder="Ex.: 220 V" className={campo} />
            </label>
          </div>
        )}

        {/* g3-23: "Sala" e "Setor", nessa ordem, como no Corrigir. app-07: um embaixo do outro, cada um com as
            sugestões do local na ordem que importa (a barra do teclado do iPhone e os chips logo abaixo) */}
        <div className="space-y-3">
          <CampoSugestoes id={`cadastro-ambiente-${id}`} rotulo="Sala" valor={ambiente} onMudar={setAmbiente} sugestoes={sugSala}
            rotuloChips={ROTULO_SUGESTOES_SALA} placeholder="Ex.: Sala 201" classeCampo={campo} classeRotulo={rotulo} dados="ambiente" />
          <CampoSugestoes id={`cadastro-setor-${id}`} rotulo="Setor" valor={setor} onMudar={setSetor} sugestoes={sugSetor}
            rotuloChips={ROTULO_SUGESTOES_SETOR} placeholder="Ex.: 2º andar" classeCampo={campo} classeRotulo={rotulo} dados="setor" />
        </div>
        {/* app-06: o mesmo nome (sala no mesmo setor) já existe no local: avisa e sugere o próximo da sequência */}
        {repetidos > 0 && sugestaoNome && (
          <div className="rounded-card border border-atencao/20 bg-atencao-claro px-3 py-2 space-y-2" role="status" data-nome-repetido={repetidos}>
            <p className="text-sm text-ink">{msgNomeRepetido(ambiente, repetidos)}</p>
            <button type="button" onClick={() => setAmbiente(sugestaoNome)} data-usar-sugestao-nome={sugestaoNome}
              className="rounded-full border border-surface-border bg-white px-3 min-h-[40px] text-sm font-semibold text-ink active:bg-surface-alt touch-target">{rotuloUsarSugestao(sugestaoNome)}</button>
          </div>
        )}

        <div className="space-y-2">
          <span className={rotulo}>Foto do equipamento</span>
          {fotoEquip
            ? <Miniatura src={fotoEquip} alt="foto do equipamento" pendente onRemover={() => { setFotoEquip(null); setFotoTipo(null); }} />
            : <BotaoFoto grande onde="cadastro" rotulo="Fotografar o equipamento" marca={marcaFoto} onFoto={setFotoEquip} aoEscolher={conhecimento?.regras.fotoDoAparelho ? lerTipoDaFoto : undefined} />}
        </div>

        {/* T3 (17): a unidade externa — opcional, recolhida; some quando o equipamento JÁ É a externa */}
        {!ehExterno && (
          <div className="rounded-card border border-surface-border" data-secao-externa-campo>
            <button type="button" aria-expanded={abertaExterna} onClick={() => setAbertaExterna((v) => !v)} data-abrir-externa
              className="w-full flex items-center justify-between gap-2 px-3 py-3 text-sm font-semibold text-ink touch-target">
              <span>Unidade externa <span className="font-normal text-ink-muted">(opcional)</span></span>
              <ChevronDown className={`w-5 h-5 shrink-0 transition-transform ${abertaExterna ? "rotate-180" : ""}`} />
            </button>
            {abertaExterna && (
              <div className="space-y-3 border-t border-surface-border px-3 py-3">
                {ligaveis.length > 0 && (
                  <label className="block space-y-1">
                    <span className={rotulo}>Ligada a</span>
                    <select value={ligadaAId} onChange={(e) => setLigadaAId(e.target.value)} aria-label="Ligada a" data-ligada-a-campo className={campo}>
                      <option value="">Nenhuma (split 1 para 1)</option>
                      {ligaveis.map((c) => <option key={c.id} value={c.id}>{[c.titulo, c.local].filter(Boolean).join(" — ")}</option>)}
                    </select>
                  </label>
                )}
                {!ligadaAId && (
                  <>
                    <div className="space-y-2">
                      {fotoExterna
                        ? <Miniatura src={fotoExterna} alt="foto da etiqueta da unidade externa" pendente onRemover={() => { setFotoExterna(null); esquecerEtiqueta("externa"); }} />
                        : <BotaoFoto onde="etiqueta" rotulo="Fotografar a etiqueta da externa" marca={marcaFoto} onFoto={setFotoExterna} aoEscolher={(f) => lerEtiquetaDoArquivo(f, "externa")} className={BOTAO_SECUNDARIO} />}
                      <StatusLeitura leitura={leituras.externa} onLerDeNovo={leituras.externa?.tipo === "aviso" && imagens.current.externa ? () => { void lerEtiqueta("externa"); } : undefined} />
                    </div>
                    {externaJaCadastrada && (
                      <div role="status" className="rounded-card border border-surface-border bg-surface-alt px-3 py-2 text-sm text-ink space-y-1.5" data-externa-ja-cadastrada>
                        <p className="font-semibold">Esta série já é de {externaJaCadastrada.titulo}.</p>
                        <button type="button" onClick={() => setLigadaAId(externaJaCadastrada.id)} data-ligar-existente={externaJaCadastrada.id}
                          className="inline-flex items-center rounded-card border border-surface-border bg-white px-3 text-sm font-semibold text-ink touch-target">Ligar a esta condensadora</button>
                      </div>
                    )}
                    <CamposDaExterna form={externa} onChange={setExterna} locais={config.locaisExterna ?? []} />
                  </>
                )}
              </div>
            )}
          </div>
        )}

        <div className="space-y-2" data-qr-cadastro>
          {/* g3-39/g3-40: "QR" (como no resto do app), a explicação no (i) e "Ler QR" (a "etiqueta" fica para a placa) */}
          <div className="flex items-center gap-2">
            <span className={rotulo}>QR</span>
            {!qrLido && <Dica rotulo="QR" texto="Sem etiqueta? O número do QR é gerado ao salvar." lado="esquerda" />}
          </div>
          {qrLido ? (
            <p className="flex items-center justify-between gap-2 rounded-card border border-success-200 bg-success-50 px-3 py-2 text-sm text-success-800" data-qr-lido>
              <span className="inline-flex items-center gap-2"><CheckCircle2 className="w-4 h-4" /> Etiqueta QR lida.</span>
              <button type="button" onClick={() => setQrLido(null)} aria-label="Descartar a etiqueta QR lida" className="inline-flex items-center justify-center touch-target"><X className="w-5 h-5" /></button>
            </p>
          ) : (
            <button type="button" onClick={() => setScan(true)} data-ler-qr-cadastro
              className="w-full rounded-card border border-surface-border bg-white text-ink py-3 text-sm font-semibold inline-flex items-center justify-center gap-2 touch-target"><ScanLine className="w-5 h-5" /> Ler QR</button>
          )}
          {erroQr && <p role="alert" className="text-sm text-atrasado" data-qr-recusado>{erroQr}</p>}
          {qrDeOutro && (
            <div role="status" className="rounded-card border border-surface-border bg-surface-alt px-3 py-2 text-sm text-ink space-y-1.5" data-qr-de-outro>
              <p className="font-semibold">Este QR já é de {qrDeOutro.titulo}.</p>
              {!naOs.has(qrDeOutro.id) && (
                <button type="button" onClick={() => vincularExistente(qrDeOutro.id)} className="inline-flex items-center rounded-card border border-surface-border bg-white px-3 text-sm font-semibold text-ink touch-target">Vincular este à OS</button>
              )}
            </div>
          )}
        </div>

        {erro && <p role="alert" className="rounded-card bg-atrasado-claro px-3 py-2 text-sm text-atrasado-texto" data-erro-cadastro>{erro}</p>}
        {/* A23: salva sem esperar a leitura da etiqueta (o que ela trouxer depois só preenche o vazio) */}
        <button type="button" disabled={salvando} onClick={salvar} data-salvar-equipamento data-leitura-a-caminho={lendoAlguma || undefined}
          className="w-full rounded-card bg-primary-600 text-white py-4 text-base font-bold disabled:opacity-40 touch-target">Cadastrar e vincular à OS</button>
      </div>
      {scan && <ScannerQR onFechar={() => setScan(false)} onLer={aoLerQr} />}
    </Moldura>
  );
  return <ToqueNaCamada onToque={marcarToque}>{tela}</ToqueNaCamada>;
}

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, Loader2, QrCode, ScanLine, WifiOff, X } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { ScannerQR } from "@/components/os/scanner-qr";
import { BotaoFoto, Miniatura } from "@/components/tecnico/captura";
import { irPara, useTecnico } from "@/components/tecnico/contexto";
import { equipamentoDoQr } from "@/lib/tecnico/offline/estado";
import { novoId } from "@/lib/tecnico/offline/motor";
import {
  MSG_SEM_SINAL_SERIE, MSG_TIPO_OBRIGATORIO, SERIE_MIN, UNIDADES_CAPACIDADE, apresentarCadastro, mesmaSerie, montarCapacidade, seriesNoAparelho,
  type CadastroEquipamento, type SerieNoAparelho, type TipoCadastro,
} from "@/lib/tecnico/cadastro-equipamento";
import { grafiaExistente } from "@/lib/texto/comparar";
import { decidirTipo, ordenarPorUso, rotuloFonte, tipoCorrigido, type CadastroLocal, type SinaisTipo } from "@/lib/tecnico/tipo-sugestao";
import { condensadorasParaLigar, destinoDaEtiqueta, ehUnidadeExterna, type LadoEtiqueta } from "@/lib/equipamento-externa";
import { CamposDaExterna } from "@/components/tecnico/campos-externa";
import { FLUIDOS_SUGERIDOS, FORM_EXTERNA_VAZIO, externaDaEtiqueta, externaDoForm, formDaEtiqueta, type FormExterna } from "@/lib/tecnico/unidade-externa";
import type { EquipamentoUnidade, ExecucaoTela, NovaOperacao, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

const campo = "w-full rounded-card border border-surface-border bg-white px-3 py-3 text-base text-ink";
const rotulo = "text-sm font-semibold text-ink";
const semSinal = () => typeof navigator !== "undefined" && !navigator.onLine;
/** A16: as sugestões do tipo dividem a largura (classes inteiras, para o Tailwind gerar) */
const COLUNAS: Record<number, string> = { 1: "grid-cols-1", 2: "grid-cols-2", 3: "grid-cols-3", 4: "grid-cols-4" };

/** Botão de foto como botão secundário comum (sem a borda tracejada do BotaoFoto padrão) */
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
}

export interface LeituraDaEtiqueta { campos: Record<string, unknown>; unidade: LadoEtiqueta | null; duvidosos?: string[] }

/**
 * A leitura da etiqueta no servidor (a mesma do cadastro pela foto do painel) — UM caminho só, para o cadastro e para
 * o leitor "Ler etiqueta ou QR". A foto original é reduzida no aparelho (1600 px, orientação da câmera respeitada)
 * antes de subir. Devolve null se a foto não deu para ler; falha de rede vira exceção (quem chama diz "sem sinal").
 */
export async function lerEtiquetaNoServidor(atividadeId: string, arquivo: File): Promise<LeituraDaEtiqueta | null> {
  let imagem: string;
  try {
    const { reduzirImagem, FOTO_ETIQUETA } = await import("@/lib/imagem-cliente");
    imagem = (await reduzirImagem(arquivo, FOTO_ETIQUETA.ladoMax, FOTO_ETIQUETA.qualidade)).imagem.dataUrl;
  } catch { return null; }
  const res = await fetch(`/api/tecnico/atividades/${atividadeId}/etiqueta`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ imagem }) });
  const d = await res.json().catch(() => null);
  if (!res.ok || !d?.legivel) return null;
  const unidade = d.unidade === "INTERNA" || d.unidade === "EXTERNA" ? d.unidade : null;
  const duvidosos = Array.isArray(d.duvidosos) ? (d.duvidosos as unknown[]).filter((c): c is string => typeof c === "string") : [];
  return { campos: (d.campos ?? {}) as Record<string, unknown>, unidade, ...(duvidosos.length > 0 && { duvidosos }) };
}

/**
 * A16: o tipo pela foto do aparelho, lido no servidor (só na dúvida e com sinal). A mesma redução da foto da
 * etiqueta. null = não leu (sem sinal, desligado, foto ruim): o técnico segue com as sugestões.
 */
export async function lerTipoDaFotoNoServidor(atividadeId: string, arquivo: File): Promise<{ tipo: string | null; duvidoso: boolean } | null> {
  try {
    const { reduzirImagem, FOTO_ETIQUETA } = await import("@/lib/imagem-cliente");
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
          <p className="flex items-start gap-2 font-semibold"><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> Este nº de série já existe. Confira se não é o mesmo equipamento.</p>
          <ul className="space-y-1.5">
            {locais.map((l) => (
              <li key={l.id} data-serie-origem={l.origem}>
                <span className="block">{[l.titulo, l.local].filter(Boolean).join(" — ")}{l.origem === "fila" ? " (cadastrado neste aparelho)" : naOs.has(l.id) ? " (já está nesta OS)" : ""}</span>
                {l.origem === "unidade" && !naOs.has(l.id) && (
                  <button type="button" onClick={() => onVincular(l.id)} data-vincular-existente={l.id}
                    className="mt-1 inline-flex items-center rounded-card border border-surface-border bg-white px-3 text-sm font-semibold text-ink touch-target">Vincular este à OS</button>
                )}
              </li>
            ))}
            {doServidor.map((d) => <li key={d.id}>{[d.titulo, d.fabricante, d.local].filter(Boolean).join(" — ")}{d.ativo ? "" : " (inativo)"}</li>)}
            {outros > 0 && <li data-serie-outro-cliente>{outros === 1 ? "Existe em um equipamento de outro cliente." : `Existe em ${outros} equipamentos de outros clientes.`}</li>}
          </ul>
          <p>Apenas um aviso: é possível salvar assim mesmo.</p>
        </div>
      )}
      {offline && <p className="flex items-start gap-2 text-xs text-ink-muted" data-serie-sem-sinal><WifiOff className="w-4 h-4 shrink-0" /> {MSG_SEM_SINAL_SERIE}</p>}
    </div>
  );
}

function StatusLeitura({ lendo, leitura }: { lendo: boolean; leitura: { tipo: "ok" | "aviso"; texto: string } | null }) {
  return (
    <>
      {lendo && <p className="flex items-center gap-2 text-sm text-ink-muted" data-lendo-etiqueta><Loader2 className="w-4 h-4 animate-spin" /> Lendo a etiqueta…</p>}
      {leitura && <p role="status" data-leitura={leitura.tipo} className={leitura.tipo === "ok" ? "text-sm text-success-800" : "text-sm text-ink-muted"}>{leitura.texto}</p>}
    </>
  );
}

/**
 * Cadastro de equipamento EM CAMPO, dentro da OS: para o equipamento que não está na unidade (nem
 * pelo QR, nem na lista). Enxuto, de dedão — cliente e unidade vêm da OS, não se pede de novo. Ao
 * salvar, o equipamento já fica vinculado à atividade e o técnico segue a execução nele. Funciona
 * sem sinal: fica na fila do aparelho e sobe sozinho.
 */
export function ModalCadastroEquipamento({ r, x, endereco, onFechar, registrar, qrInicial, inicial, aoCadastrar, moldura }: {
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
  const [tipoManual, setTipoManual] = useState<string | null>(null);
  const [etiquetaTipo, setEtiquetaTipo] = useState<SinaisTipo["etiqueta"]>(null);
  const [fotoTipo, setFotoTipo] = useState<SinaisTipo["foto"]>(null);
  const [lendoFoto, setLendoFoto] = useState(false);
  // Os cadastros que o aparelho ainda tem na fila (a correção feita agora já vale para o próximo, sem sinal também)
  const [locais, setLocais] = useState<CadastroLocal[]>([]);
  const [marca, setMarca] = useState("");
  const [modelo, setModelo] = useState("");
  const [serie, setSerie] = useState("");
  const [capacidade, setCapacidade] = useState("");
  const [unidadeCap, setUnidadeCap] = useState<string>(UNIDADES_CAPACIDADE[0]);
  const [setor, setSetor] = useState("");
  const [ambiente, setAmbiente] = useState("");
  const [fotoEquip, setFotoEquip] = useState<string | null>(null);
  const [fotoEtiqueta, setFotoEtiqueta] = useState<string | null>(() => inicial?.fotoEtiqueta ?? null);
  // Qual etiqueta está sendo lida agora (a do equipamento ou a da unidade externa)
  const [lendo, setLendo] = useState<"equipamento" | "externa" | null>(null);
  const [leitura, setLeitura] = useState<{ tipo: "ok" | "aviso"; texto: string; onde: "equipamento" | "externa" } | null>(null);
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
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const marcaFoto = { osNumero: x.os.numero, endereco };
  const naOs = useMemo(() => new Set(x.equipamentos.map((e) => e.equipamento.id)), [x.equipamentos]);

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
  }, { locais }), [tipos, conhecimento, marca, modelo, capacidade, unidadeCap, etiquetaTipo, fotoTipo, locais]);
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
  function aplicarCampos(c: Record<string, unknown>, lado: LadoEtiqueta | null, onde: "equipamento" | "externa", duvidosos: readonly string[] = []): { n: number; destino: "equipamento" | "externa" } {
    const lido = (k: string) => (typeof c[k] === "string" ? (c[k] as string).trim() : "");
    const a = atual.current;
    const eqExterno = ehUnidadeExterna({ chave: a.tipo.startsWith("custom:") ? null : a.tipo, nome: tipos.find((t) => t.valor === a.tipo)?.nome });
    const destino = destinoDaEtiqueta(lado, onde, eqExterno);
    let n = 0;
    const por = (agora: string, novo: string, set: (v: string) => void) => { if (!agora.trim() && novo) { set(novo); n++; } };
    if (destino === "externa") {
      // Item 12 (A31): série, marca, modelo e também capacidade, fluido e tensão — só o que está vazio
      const r = formDaEtiqueta(a.externa, externaDaEtiqueta(c));
      setExterna(r.form);
      setAbertaExterna(true);
      return { n: r.n, destino };
    }
    // Item 12 (A31): a etiqueta da condensadora traz o fluido e a tensão (só no equipamento que É a externa)
    if (eqExterno) {
      por(a.fluido, lido("fluido"), setFluido);
      por(a.tensao, lido("tensao"), setTensao);
    }
    por(a.serie, lido("numero_serie"), setSerie);
    por(a.marca, lido("marca"), setMarca);
    por(a.modelo, lido("modelo"), setModelo);
    por(a.capacidade, lido("capacidade_valor"), setCapacidade);
    if (!a.capacidade.trim() && UNIDADES_CAPACIDADE.includes(lido("capacidade_unidade") as never)) setUnidadeCap(lido("capacidade_unidade"));
    // O tipo da etiqueta entra como sinal (A16: decide sozinho só se a IA não o marcou como duvidoso e nada discorda;
    // o que o técnico escolheu vale)
    if (tipos.some((t) => t.valor === lido("tipo"))) {
      setEtiquetaTipo({ tipo: lido("tipo"), duvidoso: duvidosos.includes("tipo") });
      if (!a.tipo) n++;
    }
    return { n, destino };
  }

  // Item 11: o leitor já leu a etiqueta (ou só tirou a foto, sem sinal) e abriu o cadastro: começa preenchido
  useEffect(() => {
    if (!inicial) return;
    if (inicial.campos) aplicarCampos(inicial.campos, inicial.unidade ?? null, "equipamento", inicial.duvidosos ?? []);
    else if (inicial.serie) setSerie(inicial.serie);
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
   * campos aparecem assim que a resposta volta. Sem sinal, digita-se.
   */
  async function lerEtiquetaDoArquivo(arquivo: File, onde: "equipamento" | "externa" = "equipamento") {
    const aviso = (texto: string) => setLeitura({ tipo: "aviso", texto, onde });
    setLeitura(null);
    if (semSinal()) { aviso("Sem sinal: digite os dados da etiqueta."); return; }
    setLendo(onde);
    try {
      const d = await lerEtiquetaNoServidor(atividadeId, arquivo);
      if (!d) { aviso("Não deu para ler a etiqueta: digite os dados."); return; }
      const { n, destino } = aplicarCampos(d.campos, d.unidade, onde, d.duvidosos);
      const naExterna = destino === "externa" && onde === "equipamento";
      setLeitura(!n ? { tipo: "aviso", texto: "Nada foi lido da etiqueta: digite os dados.", onde }
        : { tipo: "ok", texto: naExterna ? MSG_LIDA_NA_EXTERNA : "Lido da etiqueta: confira os campos.", onde });
    } catch {
      aviso("Sem sinal: digite os dados da etiqueta.");
    } finally { setLendo(null); }
  }

  function aoLerQr(valor: string) {
    setScan(false);
    const existente = equipamentoDoQr(r, valor);
    if (existente) { setQrDeOutro(existente); setQrLido(null); return; }
    setQrDeOutro(null); setQrLido(valor.trim());
  }

  async function salvar() {
    if (!tipo) { setErro(MSG_TIPO_OBRIGATORIO); return; }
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
    try {
      await registrar([{ tipo: "cadastrarEquipamento", atividadeId, dados }]);
      toast(semSinal() ? "Equipamento guardado no aparelho: sobe sozinho quando houver sinal." : "Equipamento cadastrado e vinculado à OS.");
      if (aoCadastrar) { await aoCadastrar(id); onFechar(); return; }
      onFechar();
      irPara({ ver: "os", a: atividadeId, e: id });
    } catch { setSalvando(false); }
  }

  return (
    <Moldura aberto titulo="Novo equipamento" onFechar={onFechar}>
      <div className="space-y-4" data-modal-cadastro-equipamento>
        <p className="flex justify-end -mb-2"><Dica rotulo="Novo equipamento" texto="Fica nesta unidade, já vinculado a esta OS." lado="esquerda" /></p>

        <div className="space-y-1" data-campo-tipo data-tipo-fonte={tipoAutomatico ? decisao.fonte ?? undefined : undefined} data-tipo-duvida={conhecimento && !tipo ? decisao.motivo ?? undefined : undefined}>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={`tipo-${id}`} className={rotulo}>Tipo de equipamento <span className="text-atrasado">*</span></label>
            {conhecimento && <Dica rotulo="Tipo de equipamento" lado="esquerda"
              texto="Vem preenchido quando o modelo já está cadastrado na empresa, a etiqueta ou a foto deixam claro e a capacidade combina com o tipo. Na dúvida, fica vazio com as sugestões. Trocar o tipo ensina o modelo para os próximos cadastros desta empresa." />}
          </div>
          <select id={`tipo-${id}`} value={tipo} onChange={(e) => { setTipoManual(e.target.value); setErro(""); }} aria-label="Tipo de equipamento" data-tipo className={campo}>
            <option value="">Escolha…</option>
            {tiposNaLista.map((t) => <option key={t.valor} value={t.valor}>{t.nome}</option>)}
          </select>
          {tipoAutomatico && decisao.fonte && <p className="text-xs text-ink-muted" data-tipo-origem>{rotuloFonte(decisao.fonte)}</p>}
          {!tipo && decisao.sugestoes.length > 0 && (
            <div className={`grid ${COLUNAS[decisao.sugestoes.length] ?? "grid-cols-3"} rounded-card border border-surface-border bg-white overflow-hidden divide-x divide-surface-border`}
              role="group" aria-label="Sugestões de tipo" data-sugestoes-tipo>
              {decisao.sugestoes.map((v) => (
                <button key={v} type="button" onClick={() => { setTipoManual(v); setErro(""); }} data-sugestao-tipo={v}
                  className="min-h-[52px] px-1.5 py-1.5 text-sm font-semibold leading-tight text-ink inline-flex items-center justify-center text-center touch-target active:bg-surface-alt">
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
            ? <Miniatura src={fotoEtiqueta} alt="foto da etiqueta" pendente onRemover={() => { setFotoEtiqueta(null); setLeitura(null); }} />
            : <BotaoFoto grande rotulo="Fotografar a etiqueta" marca={marcaFoto} onFoto={setFotoEtiqueta} aoEscolher={lerEtiquetaDoArquivo} />}
          <StatusLeitura lendo={lendo === "equipamento"} leitura={leitura?.onde === "equipamento" ? leitura : null} />
        </div>

        <label className="block space-y-1">
          <span className={rotulo}>Nº de série <span className="font-normal text-ink-muted">(recomendado)</span></span>
          <input value={serie} onChange={(e) => setSerie(e.target.value)} maxLength={80} aria-label="Número de série" data-serie placeholder="Como está na etiqueta" autoCapitalize="characters" className={campo} />
        </label>
        <AvisoSerieCampo numero={serie} atividadeId={atividadeId} ignorarId={id} daUnidade={r.equipamentosUnidade} tipos={tipos} naOs={naOs} onVincular={vincularExistente} />

        <div className="grid grid-cols-2 gap-2">
          <label className="block space-y-1">
            <span className={rotulo}>Marca</span>
            <input value={marca} onChange={(e) => setMarca(e.target.value)} maxLength={80} aria-label="Marca" data-marca placeholder="Ex.: LG" className={campo} />
          </label>
          <label className="block space-y-1">
            <span className={rotulo}>Modelo</span>
            <input value={modelo} onChange={(e) => setModelo(e.target.value)} maxLength={120} aria-label="Modelo" data-modelo className={campo} />
          </label>
        </div>

        <div className="space-y-1">
          <span className={rotulo}>Capacidade</span>
          <div className="grid grid-cols-[1fr_7rem] gap-2">
            <input value={capacidade} onChange={(e) => setCapacidade(e.target.value.replace(/[^\d.,]/g, ""))} maxLength={12} inputMode="decimal" aria-label="Capacidade" data-capacidade placeholder="Ex.: 12000" className={campo} />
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

        <div className="grid grid-cols-2 gap-2">
          <label className="block space-y-1">
            <span className={rotulo}>Setor</span>
            <input value={setor} onChange={(e) => setSetor(e.target.value)} maxLength={80} list="cadastro-setores" aria-label="Setor" data-setor placeholder="Ex.: 2º andar" className={campo} />
          </label>
          <label className="block space-y-1">
            <span className={rotulo}>Ambiente</span>
            <input value={ambiente} onChange={(e) => setAmbiente(e.target.value)} maxLength={80} list="cadastro-ambientes" aria-label="Ambiente" data-ambiente placeholder="Ex.: Sala 201" className={campo} />
          </label>
          <datalist id="cadastro-setores">{(cadastro?.setores ?? []).map((s) => <option key={s} value={s} />)}</datalist>
          <datalist id="cadastro-ambientes">{(cadastro?.ambientes ?? []).map((s) => <option key={s} value={s} />)}</datalist>
        </div>

        <div className="space-y-2">
          <span className={rotulo}>Foto do equipamento</span>
          {fotoEquip
            ? <Miniatura src={fotoEquip} alt="foto do equipamento" pendente onRemover={() => { setFotoEquip(null); setFotoTipo(null); }} />
            : <BotaoFoto grande rotulo="Fotografar o equipamento" marca={marcaFoto} onFoto={setFotoEquip} aoEscolher={conhecimento?.regras.fotoDoAparelho ? lerTipoDaFoto : undefined} />}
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
                        ? <Miniatura src={fotoExterna} alt="foto da etiqueta da unidade externa" pendente onRemover={() => { setFotoExterna(null); setLeitura(null); }} />
                        : <BotaoFoto rotulo="Fotografar a etiqueta da externa" marca={marcaFoto} onFoto={setFotoExterna} aoEscolher={(f) => lerEtiquetaDoArquivo(f, "externa")} className={BOTAO_SECUNDARIO} />}
                      <StatusLeitura lendo={lendo === "externa"} leitura={leitura?.onde === "externa" ? leitura : null} />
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
          <span className={rotulo}>QR Code</span>
          {qrLido ? (
            <p className="flex items-center justify-between gap-2 rounded-card border border-success-200 bg-success-50 px-3 py-2 text-sm text-success-800" data-qr-lido>
              <span className="inline-flex items-center gap-2"><CheckCircle2 className="w-4 h-4" /> Etiqueta QR lida.</span>
              <button type="button" onClick={() => setQrLido(null)} aria-label="Descartar a etiqueta QR lida" className="inline-flex items-center justify-center touch-target"><X className="w-5 h-5" /></button>
            </p>
          ) : (
            <>
              <button type="button" onClick={() => setScan(true)} data-ler-qr-cadastro
                className="w-full rounded-card border border-surface-border bg-white text-ink py-3 text-sm font-semibold inline-flex items-center justify-center gap-2 touch-target"><ScanLine className="w-5 h-5" /> Ler a etiqueta QR do equipamento</button>
              <p className="flex items-start gap-2 text-xs text-ink-muted"><QrCode className="w-4 h-4 shrink-0" /> Sem etiqueta? O número do QR é gerado ao salvar.</p>
            </>
          )}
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
        <button type="button" disabled={salvando || !!lendo} onClick={salvar} data-salvar-equipamento
          className="w-full rounded-card bg-primary-600 text-white py-4 text-base font-bold disabled:opacity-40 touch-target">Cadastrar e vincular à OS</button>
      </div>
      {scan && <ScannerQR onFechar={() => setScan(false)} onLer={aoLerQr} />}
    </Moldura>
  );
}

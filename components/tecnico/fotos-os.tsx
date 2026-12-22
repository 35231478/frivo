"use client";

/**
 * T2 (5 e 20): as fotos gerais da OS no app. Na aba Fotos, a câmera do rodapé e o "Tirar foto" da aba abrem a câmera em
 * sequência (várias, com o contador das fotos gerais e "Concluir"); P-20 (g2-21): a galeria fica DENTRO da câmera (o
 * atalho ao lado do disparo, onde `podeGaleria` deixa). Cada foto ENTRA NA HORA na fila como "Geral da OS", sem legenda:
 * fechar a classificação sem mexer não perde nada. Só depois, uma vez para o lote, aparece a classificação, já com
 * "Geral da OS" escolhido e a legenda opcional. O limite de fotos gerais por OS é da empresa (padrão 60).
 */
import { useEffect, useRef, useState } from "react";
import { Camera, Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { Miniatura, processarFoto, type MarcaFoto } from "@/components/tecnico/captura";
import { dataOriginalDaFoto } from "@/lib/tecnico/foto-app";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { CameraSequencia, cameraAoVivoDisponivel } from "@/components/tecnico/camera-sequencia";
import { pedirMovimento } from "@/lib/tecnico/orientacao-foto";
import { useTecnico } from "@/components/tecnico/contexto";
import { fotoTiradaAgora, MSG_GALERIA_SO_GERAL, MSG_SO_CAMERA, podeGaleria } from "@/lib/tecnico/camera";
import { novoClientId } from "@/lib/tecnico/offline/motor";
import { LEGENDA_MAX, MSG_LEGENDA, ORIGEM_GALERIA, REFERENCIA_GERAL } from "@/lib/os/galeria";
import { legendaAceita, operacaoDaClassificacao, operacoesDasFotos, type FotoDoLote } from "@/lib/tecnico/fotos-os";
import { FOTOS_GERAIS_PADRAO, fotosGeraisNaOs, msgLimiteFotosGerais, vagasFotosGerais } from "@/lib/tecnico/fotos-gerais";
import type { ConfigApp } from "@/lib/tecnico/config-app";
import type { ExecucaoTela, FotoServicoTela, NovaOperacao } from "@/lib/tecnico/offline/tipos";

const BARRA = "flex rounded-card border border-surface-border bg-white overflow-hidden divide-x divide-surface-border";
// Rótulo curto numa linha só
const ACAO = "flex-1 min-w-0 min-h-[52px] px-2 py-3 text-base font-semibold text-ink whitespace-nowrap inline-flex items-center justify-center gap-2 active:bg-surface-alt touch-target disabled:opacity-50";
/** P-20: o botão único da aba Fotos (o mesmo rótulo do botão de foto do app) */
export const ROTULO_TIRAR_FOTO = "Tirar foto";
const MSG_LER = "Não foi possível ler a foto. Tente de novo.";

/**
 * A opção do equipamento no seletor do lote (select nativo, que corta o texto longo): o nome e a marca/modelo, sem a
 * TAG nem o local — "Split Sala 2 · Daikin FTKC09". Marca e modelo do cadastro novo (T3); senão, o fabricante.
 */
export function rotuloDaOpcao(e: { titulo: string; fabricante?: string | null; marca?: string | null; modelo?: string | null }) {
  const marcaModelo = [e.marca, e.modelo].filter(Boolean).join(" ") || e.fabricante;
  return [e.titulo, marcaModelo].filter(Boolean).join(" · ");
}

/** Lê uma foto escolhida: a da câmera fica com a hora de agora; a da galeria, com a data original (EXIF ou do arquivo) */
async function lerFoto(f: File, config: ConfigApp, marca: MarcaFoto, daGaleria: boolean): Promise<FotoDoLote> {
  if (!daGaleria) return { id: novoClientId(), dataUrl: await processarFoto(f, config, marca) };
  const quando = await dataOriginalDaFoto(f);
  return { id: novoClientId(), dataUrl: await processarFoto(f, config, marca, quando), galeria: { tiradaEm: quando ? quando.toISOString() : null } };
}

export type FotosGerais = ReturnType<typeof useFotosGerais>;

/**
 * As fotos gerais da OS: a conta do limite, a câmera em sequência, a galeria e a classificação do lote. `registrar` põe
 * na fila (MotorSync): sem sinal, as fotos ficam no aparelho e sobem depois; a tela as mostra na hora.
 * Na aba Fotos, a câmera da barra da OS (T1) chama `tirar` daqui; P-20: o botão da aba chama `tirarNaAba` (a mesma
 * câmera; sem câmera ao vivo, o seletor do aparelho, que oferece câmera e galeria). `telas` (a câmera, os campos de
 * arquivo e a classificação) vai fora da aba, porque a câmera também abre pela barra.
 */
export function useFotosGerais({ x, marca, registrar }: { x: ExecucaoTela; marca: MarcaFoto; registrar: (ops: NovaOperacao[]) => Promise<void> }) {
  const { config } = useTecnico();
  const limite = config.fotosGeraisLimite ?? FOTOS_GERAIS_PADRAO; // config antiga guardada no aparelho: o padrão
  const usadas = fotosGeraisNaOs(x.fotosServico ?? [], x.fotosGeraisOutras);
  const vagas = vagasFotosGerais(limite, usadas);
  const aviso = msgLimiteFotosGerais(limite);
  // P-06: as fotos gerais da OS aceitam a galeria sempre, mesmo com "Foto somente pela câmera" (`podeGaleria`)
  const galeria = podeGaleria(config, "geralOs");
  const inputCamera = useRef<HTMLInputElement>(null);
  const inputGaleria = useRef<HTMLInputElement>(null);
  const [aoVivo, setAoVivo] = useState(false);
  useEffect(() => { setAoVivo(cameraAoVivoDisponivel()); }, []);
  const [camera, setCamera] = useState<{ usadas: number } | null>(null);
  // O lote desta rodada (os ids do aparelho) e se a classificação está aberta
  const [lote, setLote] = useState<string[]>([]);
  const [classificar, setClassificar] = useState(false);
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function entrar(fotos: FotoDoLote[]) {
    if (!fotos.length) return;
    await registrar(operacoesDasFotos(x.atividade.id, fotos));
    setLote((l) => [...l, ...fotos.map((f) => f.id)]);
  }

  /** Arquivos escolhidos (câmera do sistema ou galeria): até o limite; o resto fica de fora, com o aviso */
  async function ler(arquivos: File[], daGaleria: boolean) {
    if (!arquivos.length) return;
    setErro(null);
    const cabem = arquivos.slice(0, vagas);
    if (cabem.length < arquivos.length) setErro(arquivos.length - cabem.length === 1 ? `${aviso}: 1 foto ficou de fora.` : `${aviso}: ${arquivos.length - cabem.length} fotos ficaram de fora.`);
    if (!cabem.length) return;
    setLendo(true);
    try {
      const lidas: FotoDoLote[] = [];
      for (const f of cabem) {
        // Pela câmera, mas o arquivo é antigo (o aparelho abriu a galeria): é foto da galeria — se a empresa deixa
        const antiga = !daGaleria && !fotoTiradaAgora(f);
        if (antiga && !galeria) { setErro(MSG_SO_CAMERA); continue; }
        lidas.push(await lerFoto(f, config, marca, daGaleria || antiga));
      }
      await entrar(lidas);
      if (lidas.length) setClassificar(true);
    } catch {
      setErro(MSG_LER);
    } finally { setLendo(false); }
  }
  const aoEscolher = (daGaleria: boolean) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const arquivos = Array.from(e.target.files ?? []);
    e.target.value = "";
    void ler(arquivos, daGaleria);
  };
  const tirar = () => {
    if (lendo || !vagas) return;
    if (aoVivo) { void pedirMovimento(); setCamera({ usadas }); } // foto em pé: o sensor é pedido dentro do toque
    else inputCamera.current?.click();
  };
  /**
   * P-20 (g2-21): o botão único da aba Fotos. Com câmera ao vivo, a câmera do app (a galeria é o atalho dentro dela).
   * Sem ela, o seletor do aparelho sem `capture` (câmera ou galeria, várias): a foto de agora entra como da câmera e o
   * arquivo antigo como da galeria (`ler`, a mesma conta da câmera do sistema).
   */
  const tirarNaAba = () => {
    if (lendo || !vagas) return;
    if (aoVivo) tirar();
    else (galeria ? inputGaleria : inputCamera).current?.click();
  };
  const fecharClassificacao = () => { setClassificar(false); setLote([]); };
  const doLote = (x.fotosServico ?? []).filter((f) => f.clientId && lote.includes(f.clientId));

  const telas = (
    <>
      <input ref={inputCamera} type="file" accept="image/*" capture="environment" className="hidden" data-foto-os-camera-input onChange={aoEscolher(false)} />
      {galeria && (
        <input ref={inputGaleria} type="file" accept="image/*" multiple className="hidden" data-foto-os-escolher-input onChange={aoEscolher(false)} />
      )}
      {camera && (
        <CameraSequencia onde="geralOs" titulo={rotuloDaOs(x.os.numero)} marca={marca} limite={{ usadas: camera.usadas, max: limite, aviso }}
          passos={[{ chave: "geral", rotulo: "Fotos gerais", varias: true, onFoto: (dataUrl, origem) => entrar([{ id: novoClientId(), dataUrl, ...origem }]) }]}
          onFechar={() => { setCamera(null); setClassificar(true); }} />
      )}
      {classificar && doLote.length > 0 && (
        <ModalClassificarFotos x={x} fotos={doLote} registrar={registrar} onFechar={fecharClassificacao} />
      )}
    </>
  );
  return { limite, usadas, vagas, aviso, lendo, erro, galeria, tirar, tirarNaAba, telas };
}

/** g2-23: quantas fotos gerais ainda cabem, só quando faltam 2 ou menos para o limite ("" = longe do limite) */
export const textoRestamFotos = (vagas: number) => (vagas <= 0 || vagas > 2 ? "" : vagas === 1 ? "Resta 1 foto" : `Restam ${vagas} fotos`);

/**
 * Na aba Fotos: P-20 (g2-21), UM botão, "Tirar foto", que abre a câmera (a galeria fica dentro dela), e o contador das
 * fotos gerais. No limite, o aviso no lugar do contador e o botão desligado.
 */
export function FotosGeraisOs({ g }: { g: FotosGerais }) {
  return (
    <div className="space-y-1">
      <div className={BARRA} data-botoes-foto-os>
        <button type="button" disabled={g.lendo || !g.vagas} onClick={g.tirarNaAba} className={ACAO} data-foto-os-camera>
          {g.lendo ? <Loader2 className="w-5 h-5 animate-spin" aria-hidden /> : <Camera className="w-5 h-5 text-primary-700" aria-hidden />} {ROTULO_TIRAR_FOTO}
        </button>
      </div>
      {!g.vagas ? (
        <p className="text-sm font-semibold text-ink" role="status" data-limite-gerais>{g.aviso}</p>
      ) : (
        // g2-23: o contador só perto do limite ("Restam 2 fotos"); longe dele, nada
        textoRestamFotos(g.vagas) && <p className="text-sm text-ink-muted tabular-nums" data-contador-gerais>{textoRestamFotos(g.vagas)}</p>
      )}
      {g.erro && <p className="text-sm text-atrasado" role="alert" data-erro-foto>{g.erro}</p>}
    </div>
  );
}

/**
 * A classificação do lote, DEPOIS das fotos: "Geral da OS" já escolhido e a legenda opcional. As fotos já estão na OS:
 * fechar sem mexer deixa como estão. "Pronto" nunca fica desligado; a legenda curta demais só avisa.
 */
function ModalClassificarFotos({ x, fotos, registrar, onFechar }: {
  x: ExecucaoTela; fotos: FotoServicoTela[]; registrar: (ops: NovaOperacao[]) => Promise<void>; onFechar: () => void;
}) {
  const [referencia, setReferencia] = useState(REFERENCIA_GERAL);
  const [legenda, setLegenda] = useState("");
  const [tentou, setTentou] = useState(false);
  const [gravando, setGravando] = useState(false);
  const { config } = useTecnico();
  const n = fotos.length;
  // P-06: com "Foto somente pela câmera", a foto da galeria fica em Geral da OS (não vira foto do equipamento)
  const soGeral = !podeGaleria(config, "equipamento") && fotos.some((f) => f.origem === ORIGEM_GALERIA);
  async function pronto() {
    if (!legendaAceita(legenda)) { setTentou(true); return; }
    const op = operacaoDaClassificacao(x.atividade.id, fotos, referencia, legenda);
    if (op) {
      setGravando(true);
      try { await registrar([op]); } finally { setGravando(false); }
      toast(n === 1 ? "Foto classificada." : `${n} fotos classificadas.`);
    }
    onFechar();
  }
  return (
    <Modal aberto titulo={n === 1 ? "1 foto" : `${n} fotos`} onFechar={onFechar}>
      <div className="space-y-4" data-modal-foto-servico>
        <div className="flex flex-wrap gap-3" data-lote-fotos>
          {fotos.map((f, i) => (
            <span key={f.clientId ?? f.id ?? i} data-lote-foto data-da-galeria={f.origem ? "" : undefined}>
              <Miniatura src={f.local ?? `/api/ordens/${x.os.id}/anexos/${f.id}?inline=1`} alt={`foto ${i + 1}`} pendente={f.pendente} />
            </span>
          ))}
        </div>
        <label className="block space-y-1">
          <span className="text-sm font-semibold text-ink">{n === 1 ? "A que se refere" : "A que se referem"}</span>
          <select value={referencia} onChange={(e) => setReferencia(e.target.value)} aria-label="A que as fotos se referem" data-referencia
            className="w-full rounded-card border border-surface-border bg-white px-3 py-3 text-base">
            <option value={REFERENCIA_GERAL}>Geral da OS</option>
            {!soGeral && x.equipamentos.map((e) => (
              <option key={e.equipamento.id} value={e.equipamento.id}>{rotuloDaOpcao(e.equipamento)}</option>
            ))}
          </select>
          {soGeral && x.equipamentos.length > 0 && <span className="block text-sm text-ink-muted" data-galeria-so-geral>{MSG_GALERIA_SO_GERAL}</span>}
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-semibold text-ink">Legenda (opcional)</span>
          <input value={legenda} onChange={(e) => setLegenda(e.target.value)} maxLength={LEGENDA_MAX} aria-label="Legenda das fotos" data-legenda
            placeholder="Ex.: fachada da loja" className="w-full rounded-card border border-surface-border px-3 py-3 text-base" />
          {tentou && !legendaAceita(legenda) && <span className="block text-sm text-atrasado" data-legenda-curta>{MSG_LEGENDA}</span>}
        </label>
        <button type="button" disabled={gravando} onClick={pronto} data-salvar-foto-servico
          className="w-full rounded-card bg-primary-600 text-white py-4 text-base font-bold disabled:opacity-40 touch-target">
          Pronto
        </button>
      </div>
    </Modal>
  );
}

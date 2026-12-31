"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Camera, Loader2, RefreshCw, WifiOff } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { ScannerQR } from "@/components/os/scanner-qr";
import { processarFoto } from "@/components/tecnico/captura";
import { irPara, useTecnico } from "@/components/tecnico/contexto";
import { cadastroNoAparelho } from "@/lib/tecnico/permissao-equipamento";
import { imagemParaLeitura, type InicialCadastro } from "@/components/tecnico/cadastro-equipamento";
import { lerImagemDaEtiqueta } from "@/lib/tecnico/offline/etiqueta-guardada";
import { MSG_SEM_SINAL_ETIQUETA, ROTULO_LER_DE_NOVO } from "@/lib/tecnico/etiqueta-sem-sinal";
import { equipamentoDoQr } from "@/lib/tecnico/offline/estado";
import { FolhaEtiquetaInativa } from "@/components/tecnico/etiqueta-inativo";
import { etiquetaInativaDoQr } from "@/lib/tecnico/etiqueta-inativo";
import { respostaDoScan, textoDoScan, MSG_SCAN_ENVIAR } from "@/lib/tecnico/resposta-scan";
import {
  MSG_NAO_ENCONTRADO, MSG_OUTRO_CLIENTE, MSG_OUTRO_LOCAL, TITULO_LEITOR, avisoDoServidor, ehQrFrivo, podeGravarSerie, porEtiqueta, porSerie, textoCandidatos,
  type AvisoServidor,
} from "@/lib/tecnico/leitor-etiqueta";
import { detalheNaLista, subtituloCandidato, tituloNaLista } from "@/lib/tecnico/lista-unidade";
import { fotoTiradaAgora, MSG_SO_CAMERA, podeGaleria } from "@/lib/tecnico/camera";
import type { EquipamentoInfo, EquipamentoUnidade, EtiquetaInativa, ExecucaoTela, NovaOperacao, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

const semSinal = () => typeof navigator !== "undefined" && !navigator.onLine;
const SECUNDARIO = "w-full rounded-card border border-surface-border bg-white text-ink min-h-[52px] py-3 text-base font-semibold inline-flex items-center justify-center gap-2 active:bg-surface-alt touch-target";
const PRIMARIO = "w-full rounded-card bg-primary-600 text-white min-h-[52px] py-3 text-base font-bold touch-target disabled:opacity-40";

export { TITULO_LEITOR };
const ROTULO_MANUAL = "Ou digite o código do QR ou o nº de série";
const MSG_NAO_LEU = "Não foi possível ler a etiqueta. Tente de novo.";
const msgSemSerie = (serie: string) => `Etiqueta com nº de série ${serie}; o cadastro está sem série.`;

/** O equipamento como na lista da unidade: a sala no título; tipo, capacidade, marca, TAG (e o setor) embaixo */
function Linha({ e }: { e: EquipamentoInfo }) {
  return (
    <span className="min-w-0 text-left">
      <span className="block font-semibold text-ink truncate" data-titulo-unidade>{tituloNaLista(e)}</span>
      <span className="block text-xs text-ink-muted truncate">{[detalheNaLista(e), e.setor].filter(Boolean).join(" · ")}</span>
    </span>
  );
}

/** A linha do candidato: a sala no título; embaixo, só o que diferencia, quebrando a linha (nunca cortado) */
function LinhaCandidato({ e }: { e: EquipamentoInfo }) {
  const sub = subtituloCandidato(e);
  return (
    <span className="min-w-0 flex-1 text-left">
      <span className="block font-semibold text-ink break-words" data-titulo-unidade>{tituloNaLista(e)}</span>
      {sub && <span className="block text-xs text-ink-muted break-words" data-subtitulo-candidato>{sub}</span>}
    </span>
  );
}

/** O que abrir no cadastro quando o equipamento não foi achado */
export interface AbrirCadastro { inicial?: InicialCadastro | null; qr?: string | null }

type Fase =
  | { tipo: "scanner" }
  | { tipo: "lendo" }
  // O equipamento achado: da localização (fora da OS) → "Vincular a esta OS"; da OS → só quando dá para gravar a série
  | { tipo: "achado"; equipamento: EquipamentoInfo; naOs: boolean; via: "qr" | "serie"; valor: string; serie: string | null }
  | { tipo: "candidatos"; daOs: EquipamentoInfo[]; daLocalizacao: EquipamentoUnidade[]; serie: string | null; inicial: InicialCadastro }
  // A23: `semLeitura` = a foto não foi lida (sem sinal, ou não deu): "Ler de novo" lê a mesma foto
  // 31/12: a etiqueta é de um cadastro inativo deste local
  | { tipo: "inativa"; etiqueta: EtiquetaInativa; valor: string }
  | { tipo: "naoAchou"; aviso: AvisoServidor; inicial: InicialCadastro; motivo?: string; semLeitura?: "semSinal" | "naoLeu" };

/** A23: a última foto da etiqueta, guardada para "Ler de novo" (a imagem reduzida, os códigos de barras dela e a foto) */
interface FotoLida { imagem: string | null; barras: string[]; fotoEtiqueta: string | null }

/**
 * Leva de campo 05/12 — T3 (11): o leitor ÚNICO da OS. Tenta o QR da Frivo, o código de barras / nº de série e a foto
 * da etiqueta (leitura automática + código de barras da mesma foto). Já na OS → abre; da localização fora da OS →
 * "Vincular a esta OS"; vários que combinam → escolher pela sala (os da OS primeiro); NADA combina → "Cadastrar este
 * equipamento" já preenchido (com sinal, avisa se a série é de outro local/cliente). Regras em lib/tecnico/leitor-etiqueta.
 */
export function LeitorEtiqueta({ r, x, endereco, registrar, podeCadastrar, onFechar, onCadastrar }: {
  r: RetratoAtividade; x: ExecucaoTela; endereco?: string | null;
  registrar: (ops: NovaOperacao[]) => Promise<void>;
  /** "Permitir cadastrar equipamento em campo" ligado (e a OS com unidade) */
  podeCadastrar: boolean;
  onFechar: () => void;
  onCadastrar: (o: AbrirCadastro) => void;
}) {
  const { motor, config, usuario } = useTecnico();
  // P-05: gravar a série é do cadastro em campo (a empresa liga e o perfil tem Equipamentos › Criar)
  const cadastroLigado = cadastroNoAparelho(config, usuario);
  const atividadeId = x.atividade.id;
  const [fase, setFase] = useState<Fase>({ tipo: "scanner" });
  const fotoRef = useRef<HTMLInputElement>(null);
  const fotoLida = useRef<FotoLida | null>(null);
  // P-06: a foto da etiqueta segue a chave "Foto somente pela câmera" (desligada: a galeria vale)
  const soCamera = !podeGaleria(config, "etiqueta");

  function abrirNaOs(e: EquipamentoInfo) {
    onFechar();
    irPara({ ver: "os", a: atividadeId, e: e.id });
  }

  /**
   * O equipamento escolhido (ou o único que combina). Cadastro sem série e etiqueta com série: oferece "Gravar a série
   * no cadastro" (nunca grava sozinho). Senão: o da OS abre; o da localização, escolhido na lista, já vincula.
   */
  function irAoEquipamento(e: EquipamentoInfo, naOs: boolean, via: "qr" | "serie", valor: string, serie: string | null, escolhido: boolean) {
    const gravar = cadastroLigado && podeGravarSerie(e, serie);
    if (naOs && !gravar) { abrirNaOs(e); return; }
    if (!naOs && escolhido && !gravar) { void vincular(e as EquipamentoUnidade, via, valor); return; }
    setFase({ tipo: "achado", equipamento: e, naOs, via, valor, serie });
  }

  function cadastrar(inicial: InicialCadastro | null, qr?: string | null) {
    if (!podeCadastrar) { toast("Não está neste local: vincule pela lista.", "erro"); onFechar(); return; }
    onFechar();
    onCadastrar({ inicial, qr });
  }

  /** NADA combina no aparelho: com sinal e série, a empresa inteira diz se ela é de outro local/cliente (só aviso) */
  async function naoAchou(serie: string | null, inicial: InicialCadastro, motivo?: string) {
    let aviso: AvisoServidor = null;
    if (serie && !semSinal()) {
      setFase({ tipo: "lendo" });
      const qs = new URLSearchParams({ numero: serie });
      aviso = await fetch(`/api/tecnico/atividades/${atividadeId}/serie?${qs}`, { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null)).then(avisoDoServidor).catch(() => null);
    }
    setFase({ tipo: "naoAchou", aviso, inicial, motivo });
  }

  /** O resultado da leitura (QR, série digitada/código de barras ou foto) vira a próxima tela */
  async function mostrar(res: ReturnType<typeof porEtiqueta>, valor: string, inicial: InicialCadastro) {
    if (res.tipo === "naOs") { irAoEquipamento(res.equipamento, true, "serie", valor, res.serie, false); return; }
    if (res.tipo === "daUnidade") { irAoEquipamento(res.equipamento, false, res.via, valor, res.serie, false); return; }
    if (res.tipo === "candidatos") { setFase({ tipo: "candidatos", daOs: res.daOs, daLocalizacao: res.daLocalizacao, serie: res.serie, inicial }); return; }
    await naoAchou(res.serie, inicial);
  }

  async function aoLer(valorLido: string) {
    const valor = valorLido.trim();
    if (!valor) return;
    // 1) O QR da Frivo, no que o aparelho tem
    const inativa = etiquetaInativaDoQr(r, x.etiquetasPassadas, valor);
    if (inativa) { setFase({ tipo: "inativa", etiqueta: inativa, valor }); return; }
    const u = equipamentoDoQr(r, valor, x);
    if (u) {
      const daOs = x.equipamentos.find((e) => e.equipamento.id === u.id);
      if (daOs) { abrirNaOs(daOs.equipamento); return; }
      setFase({ tipo: "achado", equipamento: u, naOs: false, via: "qr", valor, serie: null });
      return;
    }
    if (ehQrFrivo(valor)) {
      // QR que o aparelho não conhece: o servidor decide (com sinal, agora; sem sinal, ao sincronizar)
      onFechar();
      await registrar([{ tipo: "scan", atividadeId, valor }]);
      if (semSinal() || !motor) { toast(MSG_SCAN_ENVIAR, "info"); return; }
      toast("Conferindo o QR…", "info");
      toast(...textoDoScan(await respostaDoScan(motor, atividadeId, valor)));
      return;
    }
    // 2) Código de barras / nº de série
    await mostrar({ ...porSerie(r, x.equipamentos, valor), serie: valor }, valor, { serie: valor });
  }

  /** 3) A foto da etiqueta: um QR na foto vale primeiro; os códigos de barras dela são séries candidatas; e a leitura do texto */
  async function aoFotografar(ev: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = ev.target.files?.[0];
    ev.target.value = "";
    if (!arquivo) return;
    if (soCamera && !fotoTiradaAgora(arquivo)) { toast(MSG_SO_CAMERA, "erro"); return; }
    setFase({ tipo: "lendo" });
    const foto = processarFoto(arquivo, config, { osNumero: x.os.numero, endereco }).catch(() => null);
    const codigos = await import("@/lib/qr/leitor").then(({ lerCodigosDaFoto }) => lerCodigosDaFoto(arquivo)).catch(() => ({ qr: null, barras: [] as string[] }));
    if (codigos.qr && (equipamentoDoQr(r, codigos.qr, x) || etiquetaInativaDoQr(r, x.etiquetasPassadas, codigos.qr) || ehQrFrivo(codigos.qr))) { await aoLer(codigos.qr); return; }
    const barras = [...(codigos.qr ? [codigos.qr] : []), ...codigos.barras];
    // A23: a foto reduzida para a leitura fica guardada ("Ler de novo", e o cadastro a lê quando o sinal voltar)
    const imagem = await imagemParaLeitura(arquivo);
    fotoLida.current = { imagem, barras, fotoEtiqueta: await foto };
    await lerFoto(fotoLida.current);
  }

  /** A leitura da foto guardada (a primeira vez e o "Ler de novo") */
  async function lerFoto(f: FotoLida) {
    setFase({ tipo: "lendo" });
    const leitura = !f.imagem ? null : semSinal() ? { tipo: "semSinal" as const } : await lerImagemDaEtiqueta(atividadeId, f.imagem);
    const lida = leitura?.tipo === "lida" ? leitura : null;
    const res = porEtiqueta(r, x.equipamentos, lida?.campos ?? {}, f.barras);
    // A16: os campos duvidosos vão junto (o tipo duvidoso não decide sozinho no cadastro)
    const inicial: InicialCadastro = { campos: lida?.campos ?? null, unidade: lida?.unidade ?? null, serie: res.serie, fotoEtiqueta: f.fotoEtiqueta, ...(lida?.duvidosos && { duvidosos: lida.duvidosos }) };
    // Sem a leitura do texto (sem sinal, ou a foto não deu): a série do código de barras ainda acha; o resto não diz
    // "não encontrado" — não dá para saber. A23: a foto vai para o cadastro, que a lê quando o sinal voltar
    if (!lida && res.tipo === "naoAchou") {
      const semLeitura = leitura?.tipo === "semSinal" ? "semSinal" as const : "naoLeu" as const;
      setFase({
        tipo: "naoAchou", aviso: null, inicial: { ...inicial, imagemEtiqueta: f.imagem, semLeitura }, semLeitura,
        motivo: semLeitura === "semSinal" ? MSG_SEM_SINAL_ETIQUETA : MSG_NAO_LEU,
      });
      return;
    }
    await mostrar(res, res.serie ?? "", inicial);
  }

  // A23: o sinal voltou com a tela "sem sinal" aberta — a mesma foto é lida sozinha
  const faseAgora = useRef(fase);
  faseAgora.current = fase;
  useEffect(() => {
    const aoVoltar = () => {
      const f = faseAgora.current;
      if (f.tipo === "naoAchou" && f.semLeitura === "semSinal" && fotoLida.current) void lerFoto(fotoLida.current);
    };
    window.addEventListener("online", aoVoltar);
    return () => window.removeEventListener("online", aoVoltar);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** A série da etiqueta no cadastro sem série: vai pela fila (sem sinal também); o servidor confere de novo */
  const opSerie = (e: EquipamentoInfo, serie: string): NovaOperacao => ({ tipo: "gravarSerie", atividadeId, equipamentoId: e.id, dados: { numeroSerie: serie } });

  async function vincular(e: EquipamentoUnidade, via: "qr" | "serie", valor: string, serie?: string | null) {
    onFechar();
    // Pelo QR, a mesma operação de sempre (vincula e marca atendido); pela série ou pela escolha, o vínculo da lista
    const ops: NovaOperacao[] = via === "qr" && valor ? [{ tipo: "scan", atividadeId, valor }] : [{ tipo: "vincular", atividadeId, equipamentoIds: [e.id] }];
    await registrar(serie ? [...ops, opSerie(e, serie)] : ops);
    toast(serie ? `${e.titulo}: vinculado a esta OS, com a série no cadastro.` : `${e.titulo}: vinculado a esta OS.`);
    irPara({ ver: "os", a: atividadeId, e: e.id });
  }

  async function gravarEAbrir(e: EquipamentoInfo, serie: string) {
    onFechar();
    await registrar([opSerie(e, serie)]);
    toast(`${e.titulo}: série ${serie} gravada no cadastro.`);
    irPara({ ver: "os", a: atividadeId, e: e.id });
  }

  if (fase.tipo === "scanner") {
    return (
      <ScannerQR titulo={TITULO_LEITOR} barras rotuloManual={ROTULO_MANUAL} onFechar={onFechar} onLer={(v) => { void aoLer(v); }}
        extra={(
          <>
            <input ref={fotoRef} type="file" accept="image/*" capture={soCamera ? "environment" : undefined} data-somente-camera={soCamera || undefined} onChange={aoFotografar} className="hidden" aria-label="Foto da etiqueta" data-leitor-foto-input />
            <button type="button" onClick={() => fotoRef.current?.click()} data-leitor-fotografar
              className="w-full rounded-card border border-surface-border bg-white text-ink py-3 text-sm font-semibold inline-flex items-center justify-center gap-2 touch-target">
              <Camera className="w-5 h-5" /> Fotografar a etiqueta
            </button>
          </>
        )} />
    );
  }

  if (fase.tipo === "lendo") {
    return (
      <Modal aberto titulo={TITULO_LEITOR} onFechar={onFechar}>
        <p className="flex items-center gap-2 text-base text-ink-muted py-4" data-leitor-lendo><Loader2 className="w-5 h-5 animate-spin" /> Procurando o equipamento…</p>
      </Modal>
    );
  }

  if (fase.tipo === "inativa") {
    return <FolhaEtiquetaInativa r={r} x={x} i={fase.etiqueta} valor={fase.valor} registrar={registrar} onFechar={onFechar}
      onAbrir={(id) => { onFechar(); irPara({ ver: "os", a: atividadeId, e: id }); }} onPassada={(e) => irAoEquipamento(e, x.equipamentos.some((q) => q.equipamento.id === e.id), "qr", fase.valor, null, false)} />;
  }

  if (fase.tipo === "achado") {
    const e = fase.equipamento;
    const serie = cadastroLigado && fase.serie && podeGravarSerie(e, fase.serie) ? fase.serie : null;
    return (
      <Modal aberto titulo={fase.naOs ? "Equipamento desta OS" : "Equipamento deste local"} onFechar={onFechar}>
        <div className="space-y-4" data-leitor-resultado={fase.naOs ? "naOs" : "daUnidade"}>
          <div className="rounded-card border border-surface-border px-3 py-3"><Linha e={e} /></div>
          {!fase.naOs && <p className="text-sm text-ink-muted">Ainda não está nesta OS.</p>}
          {serie && <p className="text-sm text-ink" data-leitor-serie-lida>{msgSemSerie(serie)}</p>}
          {fase.naOs ? (
            <>
              <button type="button" onClick={() => gravarEAbrir(e, serie!)} data-leitor-gravar-serie className={PRIMARIO}>Salvar a série no cadastro</button>
              <button type="button" onClick={() => abrirNaOs(e)} data-leitor-abrir className={SECUNDARIO}>Abrir sem salvar a série</button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => vincular(e as EquipamentoUnidade, fase.via, fase.valor)} data-leitor-vincular className={PRIMARIO}>Vincular a esta OS</button>
              {serie && <button type="button" onClick={() => vincular(e as EquipamentoUnidade, fase.via, fase.valor, serie)} data-leitor-gravar-serie className={SECUNDARIO}>Vincular e salvar a série no cadastro</button>}
            </>
          )}
          <button type="button" onClick={onFechar} className={SECUNDARIO}>Cancelar</button>
        </div>
      </Modal>
    );
  }

  if (fase.tipo === "candidatos") {
    const escolher = (e: EquipamentoInfo, naOs: boolean) => irAoEquipamento(e, naOs, "serie", "", fase.serie, true);
    const lista = (itens: EquipamentoInfo[], naOs: boolean) => (
      <ul className="divide-y divide-surface-border rounded-card border border-surface-border">
        {itens.map((e) => {
          const feito = naOs && x.equipamentos.find((q) => q.equipamento.id === e.id)?.feito;
          return (
            <li key={e.id}>
              <button type="button" onClick={() => escolher(e, naOs)} data-leitor-candidato={e.id} data-candidato-onde={naOs ? "os" : "localizacao"}
                className="w-full flex items-center justify-between gap-3 px-3 py-3 active:bg-surface-alt touch-target">
                <LinhaCandidato e={e} />
                <span className="shrink-0 text-sm font-semibold text-primary-700">{naOs ? (feito ? "Atendido" : "Abrir") : "Vincular"}</span>
              </button>
            </li>
          );
        })}
      </ul>
    );
    return (
      <Modal aberto titulo="Qual equipamento?" onFechar={onFechar}>
        <div className="space-y-3" data-leitor-resultado="candidatos">
          {fase.daOs.length > 0 && (
            <section className="space-y-2" data-candidatos-os>
              <h3 className="text-sm font-semibold text-ink" data-candidatos-titulo>{textoCandidatos(fase.daOs.length, "os")}</h3>
              {lista(fase.daOs, true)}
            </section>
          )}
          {fase.daLocalizacao.length > 0 && (
            <section className="space-y-2" data-candidatos-localizacao>
              <h3 className="text-sm font-semibold text-ink">{textoCandidatos(fase.daLocalizacao.length, "localizacao")}</h3>
              {lista(fase.daLocalizacao, false)}
            </section>
          )}
          {podeCadastrar && <button type="button" onClick={() => cadastrar(fase.inicial)} data-leitor-cadastrar className={SECUNDARIO}>Cadastrar outro equipamento</button>}
        </div>
      </Modal>
    );
  }

  const a = fase.aviso;
  const lidos = fase.inicial.campos ?? {};
  const txt = (k: string) => (typeof lidos[k] === "string" ? (lidos[k] as string).trim() : "");
  const resumo = [txt("marca"), txt("modelo"), txt("capacidade_valor") && `${txt("capacidade_valor")} ${txt("capacidade_unidade") || "BTU/h"}`, fase.inicial.serie && `série ${fase.inicial.serie}`].filter(Boolean).join(" · ");
  // A23: sem sinal não é erro — o título é o do leitor e a frase vem em cinza, com o ícone de sem sinal
  const esperaSinal = fase.semLeitura === "semSinal";
  return (
    <Modal aberto titulo={esperaSinal ? TITULO_LEITOR : fase.motivo ? "Etiqueta não lida" : "Equipamento não encontrado"} onFechar={onFechar}>
      <div className="space-y-4" data-leitor-resultado={a ? a.tipo : "naoAchou"} data-leitor-sem-leitura={fase.semLeitura ?? undefined}>
        <p className={esperaSinal ? "flex items-start gap-2 text-sm text-ink-muted" : "text-sm text-ink"} data-leitor-motivo>
          {esperaSinal && <WifiOff className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />}{fase.motivo ?? MSG_NAO_ENCONTRADO}
        </p>
        {resumo && <p className="text-sm text-ink-muted" data-leitor-lido>{resumo}</p>}
        {a && (
          <div role="status" className="rounded-card border border-surface-border bg-surface-alt px-3 py-2 text-sm text-ink space-y-1.5" data-leitor-aviso={a.tipo}>
            <p className="flex items-start gap-2 font-semibold"><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> {a.tipo === "outroLocal" ? MSG_OUTRO_LOCAL : MSG_OUTRO_CLIENTE}</p>
            {a.tipo === "outroLocal" && <ul className="space-y-1">{a.itens.map((i, n) => <li key={n}>{[i.titulo, i.local].filter(Boolean).join(" — ")}</li>)}</ul>}
          </div>
        )}
        {podeCadastrar && <button type="button" onClick={() => cadastrar(fase.inicial)} data-leitor-cadastrar className={PRIMARIO}>Cadastrar este equipamento</button>}
        {fase.semLeitura && fotoLida.current?.imagem && (
          <button type="button" onClick={() => { void lerFoto(fotoLida.current!); }} data-ler-de-novo className={SECUNDARIO}>
            <RefreshCw className="w-5 h-5" aria-hidden /> {ROTULO_LER_DE_NOVO}
          </button>
        )}
        <button type="button" onClick={onFechar} className={SECUNDARIO}>Cancelar</button>
      </div>
    </Modal>
  );
}

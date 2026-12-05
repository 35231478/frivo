"use client";

import { useMemo, useRef, useState } from "react";
import { AlertTriangle, Camera, Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { ScannerQR } from "@/components/os/scanner-qr";
import { processarFoto } from "@/components/tecnico/captura";
import { irPara, useTecnico } from "@/components/tecnico/contexto";
import { lerEtiquetaNoServidor, type InicialCadastro } from "@/components/tecnico/cadastro-equipamento";
import { equipamentoDoQr } from "@/lib/tecnico/offline/estado";
import { respostaDoScan, textoDoScan, MSG_SCAN_ENVIAR } from "@/lib/tecnico/resposta-scan";
import {
  MSG_OUTRO_CLIENTE, MSG_OUTRO_LOCAL, avisoDoServidor, ehQrFrivo, porEtiqueta, porSerie, type AvisoServidor,
} from "@/lib/tecnico/leitor-etiqueta";
import { detalheNaLista, tituloNaLista } from "@/lib/tecnico/lista-unidade";
import type { EquipamentoInfo, EquipamentoUnidade, ExecucaoTela, NovaOperacao, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

const semSinal = () => typeof navigator !== "undefined" && !navigator.onLine;
const SECUNDARIO = "w-full rounded-card border border-surface-border bg-white text-ink min-h-[52px] py-3 text-base font-semibold inline-flex items-center justify-center gap-2 active:bg-surface-alt touch-target";
const PRIMARIO = "w-full rounded-card bg-primary-600 text-white min-h-[52px] py-3 text-base font-bold touch-target disabled:opacity-40";

export const TITULO_LEITOR = "Ler etiqueta ou QR";
const ROTULO_MANUAL = "Ou digite o código do QR ou o nº de série";
const MSG_SEM_SINAL_FOTO = "Sem sinal: a etiqueta não foi lida. Digite os dados.";
const MSG_NAO_LEU = "Não deu para ler a etiqueta: digite os dados.";

/** O equipamento como na lista da unidade: a sala no título; tipo, capacidade, marca, TAG (e o setor) embaixo */
function Linha({ e }: { e: EquipamentoUnidade }) {
  return (
    <span className="min-w-0 text-left">
      <span className="block font-semibold text-ink truncate" data-titulo-unidade>{tituloNaLista(e)}</span>
      <span className="block text-xs text-ink-muted truncate">{[detalheNaLista(e), e.setor].filter(Boolean).join(" · ")}</span>
    </span>
  );
}

/** O que abrir no cadastro quando o equipamento não foi achado */
export interface AbrirCadastro { inicial?: InicialCadastro | null; qr?: string | null }

type Fase =
  | { tipo: "scanner" }
  | { tipo: "lendo" }
  | { tipo: "daUnidade"; equipamento: EquipamentoUnidade; via: "qr" | "serie"; valor: string }
  | { tipo: "candidatos"; lista: EquipamentoUnidade[]; inicial: InicialCadastro }
  | { tipo: "aviso"; aviso: NonNullable<AvisoServidor>; inicial: InicialCadastro };

/**
 * Leva de campo 05/12 — T3 (11): o leitor ÚNICO da OS. Tenta o QR da Frivo, o código de barras / nº de série e a foto
 * da etiqueta (leitura automática). Já na OS → abre; do cliente fora da OS → "Vincular a esta OS"; outro local ou
 * cliente → avisa; não achou → "Novo equipamento" pré-preenchido. Nada trava. Regras em lib/tecnico/leitor-etiqueta.
 */
export function LeitorEtiqueta({ r, x, endereco, registrar, podeCadastrar, onFechar, onCadastrar }: {
  r: RetratoAtividade; x: ExecucaoTela; endereco?: string | null;
  registrar: (ops: NovaOperacao[]) => Promise<void>;
  /** "Permitir cadastrar equipamento em campo" ligado (e a OS com unidade) */
  podeCadastrar: boolean;
  onFechar: () => void;
  onCadastrar: (o: AbrirCadastro) => void;
}) {
  const { motor, config } = useTecnico();
  const atividadeId = x.atividade.id;
  const [fase, setFase] = useState<Fase>({ tipo: "scanner" });
  const naOs = useMemo<EquipamentoInfo[]>(() => x.equipamentos.map((e) => e.equipamento), [x.equipamentos]);
  const fotoRef = useRef<HTMLInputElement>(null);

  function abrirNaOs(e: EquipamentoInfo) {
    toast(`${e.titulo}: já está nesta OS.`, "info");
    onFechar();
    irPara({ ver: "os", a: atividadeId, e: e.id });
  }

  function cadastrar(inicial: InicialCadastro | null, qr?: string | null) {
    if (!podeCadastrar) { toast("Equipamento não encontrado nesta unidade: vincule pela lista.", "erro"); onFechar(); return; }
    onFechar();
    onCadastrar({ inicial, qr });
  }

  /** Não está no aparelho: com sinal, a empresa inteira diz se é de outro local/cliente (só aviso); senão, cadastra */
  async function conferirOuCadastrar(serie: string | null, inicial: InicialCadastro) {
    if (serie && !semSinal()) {
      setFase({ tipo: "lendo" });
      const qs = new URLSearchParams({ numero: serie });
      const aviso = await fetch(`/api/tecnico/atividades/${atividadeId}/serie?${qs}`, { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null)).then(avisoDoServidor).catch(() => null);
      if (aviso) { setFase({ tipo: "aviso", aviso, inicial }); return; }
    }
    cadastrar(inicial);
  }

  async function aoLer(valorLido: string) {
    const valor = valorLido.trim();
    if (!valor) return;
    // 1) O QR da Frivo, no que o aparelho tem
    const u = equipamentoDoQr(r, valor);
    if (u) {
      const daOs = naOs.find((e) => e.id === u.id);
      if (daOs) { abrirNaOs(daOs); return; }
      setFase({ tipo: "daUnidade", equipamento: u, via: "qr", valor });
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
    const achado = porSerie(r, naOs, valor);
    if (achado.tipo === "naOs") { abrirNaOs(achado.equipamento); return; }
    if (achado.tipo === "daUnidade") { setFase({ tipo: "daUnidade", equipamento: achado.equipamento, via: "serie", valor }); return; }
    await conferirOuCadastrar(valor, { serie: valor });
  }

  /** 3) A foto da etiqueta: um QR na foto vale primeiro; senão, a leitura automática (com sinal) */
  async function aoFotografar(ev: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = ev.target.files?.[0];
    ev.target.value = "";
    if (!arquivo) return;
    setFase({ tipo: "lendo" });
    const foto = processarFoto(arquivo, config, { osNumero: x.os.numero, endereco }).catch(() => null);
    const qr = await import("@/lib/qr/leitor").then(({ lerQrDaFoto }) => lerQrDaFoto(arquivo)).catch(() => null);
    if (qr) { await aoLer(qr); return; }
    if (semSinal()) { toast(MSG_SEM_SINAL_FOTO, "info"); cadastrar({ fotoEtiqueta: await foto }); return; }
    const lida = await lerEtiquetaNoServidor(atividadeId, arquivo).catch(() => null);
    const fotoEtiqueta = await foto;
    if (!lida) { toast(MSG_NAO_LEU, "info"); cadastrar({ fotoEtiqueta }); return; }
    const res = porEtiqueta(r, naOs, lida.campos);
    const inicial: InicialCadastro = { campos: lida.campos, unidade: lida.unidade, fotoEtiqueta };
    if (res.tipo === "naOs") { abrirNaOs(res.equipamento); return; }
    if (res.tipo === "daUnidade") { setFase({ tipo: "daUnidade", equipamento: res.equipamento, via: "serie", valor: res.serie ?? "" }); return; }
    if (res.tipo === "candidatos") { setFase({ tipo: "candidatos", lista: res.lista, inicial }); return; }
    await conferirOuCadastrar(res.serie, inicial);
  }

  async function vincular(e: EquipamentoUnidade, via: "qr" | "serie", valor: string) {
    onFechar();
    // Pelo QR, a mesma operação de sempre (vincula e marca atendido); pela série ou pela escolha, o vínculo da lista
    await registrar(via === "qr" ? [{ tipo: "scan", atividadeId, valor }] : [{ tipo: "vincular", atividadeId, equipamentoIds: [e.id] }]);
    toast(`${e.titulo}: vinculado a esta OS.`);
    irPara({ ver: "os", a: atividadeId, e: e.id });
  }

  const botaoCadastrar = (inicial: InicialCadastro) => podeCadastrar && (
    <button type="button" onClick={() => cadastrar(inicial)} data-leitor-cadastrar className={SECUNDARIO}>Cadastrar novo equipamento</button>
  );

  if (fase.tipo === "scanner") {
    return (
      <ScannerQR titulo={TITULO_LEITOR} barras rotuloManual={ROTULO_MANUAL} onFechar={onFechar} onLer={(v) => { void aoLer(v); }}
        extra={(
          <>
            <input ref={fotoRef} type="file" accept="image/*" capture="environment" onChange={aoFotografar} className="hidden" aria-label="Foto da etiqueta" data-leitor-foto-input />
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

  if (fase.tipo === "daUnidade") {
    const e = fase.equipamento;
    return (
      <Modal aberto titulo="Equipamento do cliente" onFechar={onFechar}>
        <div className="space-y-4" data-leitor-resultado="daUnidade">
          <div className="rounded-card border border-surface-border px-3 py-3"><Linha e={e} /></div>
          <p className="text-sm text-ink-muted">Ainda não está nesta OS.</p>
          <button type="button" onClick={() => vincular(e, fase.via, fase.valor)} data-leitor-vincular className={PRIMARIO}>Vincular a esta OS</button>
          <button type="button" onClick={onFechar} className={SECUNDARIO}>Cancelar</button>
        </div>
      </Modal>
    );
  }

  if (fase.tipo === "candidatos") {
    return (
      <Modal aberto titulo="Qual equipamento?" onFechar={onFechar}>
        <div className="space-y-3" data-leitor-resultado="candidatos">
          <p className="text-sm text-ink-muted">Mesma marca e modelo nesta unidade. Escolha pela sala.</p>
          <ul className="divide-y divide-surface-border rounded-card border border-surface-border">
            {fase.lista.map((e) => (
              <li key={e.id}>
                <button type="button" onClick={() => vincular(e, "serie", "")} data-leitor-candidato={e.id}
                  className="w-full flex items-center justify-between gap-3 px-3 py-3 active:bg-surface-alt touch-target">
                  <Linha e={e} />
                  <span className="shrink-0 text-sm font-semibold text-primary-700">Vincular</span>
                </button>
              </li>
            ))}
          </ul>
          {botaoCadastrar(fase.inicial)}
        </div>
      </Modal>
    );
  }

  const a = fase.aviso;
  return (
    <Modal aberto titulo="Confira antes de cadastrar" onFechar={onFechar}>
      <div className="space-y-4" data-leitor-resultado={a.tipo}>
        <div role="status" className="rounded-card border border-atencao/20 bg-atencao-claro px-3 py-2 text-sm text-atencao-texto space-y-1.5">
          <p className="flex items-start gap-2 font-semibold"><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> {a.tipo === "outroLocal" ? MSG_OUTRO_LOCAL : MSG_OUTRO_CLIENTE}</p>
          {a.tipo === "outroLocal" && <ul className="space-y-1">{a.itens.map((i, n) => <li key={n}>{[i.titulo, i.local].filter(Boolean).join(" — ")}</li>)}</ul>}
        </div>
        {botaoCadastrar(fase.inicial)}
        <button type="button" onClick={onFechar} className={SECUNDARIO}>Cancelar</button>
      </div>
    </Modal>
  );
}

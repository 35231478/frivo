"use client";

import { useRef, useState } from "react";
import { Camera, Images, Loader2, Paperclip } from "lucide-react";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";

/** A câmera em sequência do app (a das fotos gerais), aberta pelo chat: cada foto tirada entra na fila na hora */
export interface CameraDoChat {
  vagas: number; onFoto: (dataUrl: string) => Promise<void>; onFechar: () => void;
  /** P-20: arquivos da galeria escolhidos de dentro da câmera: vão pelo caminho da galeria do chat e a câmera fecha */
  onGaleria?: (arquivos: File[]) => void;
}

/**
 * A21 — de onde as fotos do chat podem vir. Sem isso (escritório), só a galeria/pasta, várias de uma vez.
 *  - `galeria`: a empresa deixa escolher da galeria ("Foto somente pela câmera" desligado);
 *  - `camera`: a câmera em sequência do app; null = o aparelho não tem câmera ao vivo (vale a câmera do sistema);
 *  - `conferir`: o arquivo da câmera do sistema que não vale (só câmera e arquivo antigo) → o aviso.
 */
export interface OrigemFotosChat {
  galeria: boolean;
  camera: ((p: CameraDoChat) => React.ReactNode) | null;
  conferir?: (f: File) => string | null;
  /**
   * P-20: a câmera do app traz a galeria dentro dela (o atalho ao lado do disparo): com a câmera ao vivo, o botão abre a
   * câmera direto, sem o menu. Sem isso (ou sem câmera ao vivo), o menu de sempre
   */
  galeriaNaCamera?: boolean;
}

const BOTAO = "shrink-0 rounded-full w-11 h-11 inline-flex items-center justify-center text-ink-muted hover:text-primary-700 hover:bg-surface-alt disabled:opacity-40 touch-target";

/**
 * O botão da câmera do chat: UMA entrada para as fotos. Com galeria e câmera, um menu (em portal no body) com as duas;
 * só câmera, abre a câmera direto; sem câmera do app (escritório), a galeria com várias. `vagas`: quantas ainda cabem.
 * P-20 (app): com `galeriaNaCamera` e a câmera ao vivo, abre a câmera direto e a galeria fica dentro dela.
 */
export function BotaoFotosChat({ origem, vagas, preparando, desabilitado, onArquivos, onFotoDaCamera, onAviso, rotulo }: {
  /** Escritório, na aba Comentários da OS: o botão com o texto ("Adicionar anexo"), como no Field */
  rotulo?: string;
  origem?: OrigemFotosChat;
  vagas: number;
  preparando: boolean;
  desabilitado: boolean;
  /** Arquivos escolhidos (galeria ou câmera do sistema), já conferidos */
  onArquivos: (arquivos: File[]) => void;
  /** Uma foto da câmera em sequência */
  onFotoDaCamera: (dataUrl: string) => Promise<void>;
  /** O aviso (null = limpa), na linha de avisos da caixa de escrever */
  onAviso: (aviso: string | null) => void;
}) {
  const galeria = useRef<HTMLInputElement>(null);
  const cameraSistema = useRef<HTMLInputElement>(null);
  // As vagas de quando a câmera abriu: ela soma as que tira (o contador "n de 10")
  const [aoVivo, setAoVivo] = useState<{ vagas: number } | null>(null);
  const cheia = vagas <= 0;
  const bloqueado = desabilitado || preparando || cheia;
  const temGaleria = !origem || origem.galeria;

  function abrirCamera() {
    onAviso(null);
    if (origem?.camera) setAoVivo({ vagas });
    else cameraSistema.current?.click();
  }
  const abrirGaleria = () => { onAviso(null); galeria.current?.click(); };
  const lerArquivos = (conferir: boolean) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const arquivos = Array.from(e.target.files ?? []);
    e.target.value = "";
    const recusa = conferir && origem?.conferir ? arquivos.map((f) => origem.conferir!(f)).find(Boolean) : null;
    if (recusa) { onAviso(recusa); return; }
    if (arquivos.length) onArquivos(arquivos);
  };

  const icone = preparando ? <Loader2 className="w-5 h-5 animate-spin" /> : <Camera className="w-5 h-5" />;
  return (
    <>
      {!origem && rotulo ? (
        <button type="button" onClick={abrirGaleria} disabled={bloqueado} data-anexar-foto
          className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-surface-border bg-white px-3 text-sm font-medium text-ink hover:bg-surface-page disabled:opacity-40">
          {preparando ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Paperclip className="w-4 h-4 text-ink-muted" aria-hidden />} {rotulo}
        </button>
      ) : !origem ? (
        <button type="button" onClick={abrirGaleria} disabled={bloqueado} aria-label="Enviar fotos" title="Fotos" className={BOTAO} data-anexar-foto>{icone}</button>
      ) : origem.galeria && !bloqueado && !(origem.galeriaNaCamera && origem.camera) ? (
        <MenuAcoes rotulo="Enviar fotos" largura="min-w-48" gatilho={icone} classeGatilho={BOTAO} dadosGatilho={{ "data-anexar-foto": "" }}>
          {(fechar) => (
            <>
              <ItemMenu id="camera" icone={Camera} onClick={() => { fechar(); abrirCamera(); }} className="py-3 text-base">Câmera</ItemMenu>
              <ItemMenu id="galeria" icone={Images} onClick={() => { fechar(); abrirGaleria(); }} className="py-3 text-base">Galeria</ItemMenu>
            </>
          )}
        </MenuAcoes>
      ) : (
        <button type="button" onClick={abrirCamera} disabled={bloqueado} aria-label="Enviar fotos" title="Fotos" className={BOTAO} data-anexar-foto>{icone}</button>
      )}
      {temGaleria && <input ref={galeria} type="file" accept="image/*" multiple className="hidden" onChange={lerArquivos(false)} data-input-foto />}
      {origem && <input ref={cameraSistema} type="file" accept="image/*" capture="environment" className="hidden" onChange={lerArquivos(true)} data-input-camera />}
      {aoVivo && origem?.camera?.({
        vagas: aoVivo.vagas, onFoto: onFotoDaCamera, onFechar: () => setAoVivo(null),
        onGaleria: (arquivos) => { setAoVivo(null); onAviso(null); onArquivos(arquivos); },
      })}
    </>
  );
}

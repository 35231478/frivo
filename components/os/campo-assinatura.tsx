"use client";

import { useRef, useState } from "react";
import SignatureCanvas from "react-signature-canvas";
import { Eraser, Maximize2, PenLine, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { AssinaturaTelaCheia } from "@/components/os/assinatura-tela-cheia";
import { escalarTracos, exportarAssinatura, useAssinaturaPreservada, type Tamanho, type Traco } from "@/lib/assinatura-quadro";
import { desenhoDaAssinatura, erroDaAssinatura, MSG_QUADRO_VAZIO, nomeDaAssinatura, NOME_ASSINATURA_MAX } from "@/lib/formularios/assinatura-resposta";
import { neutro } from "@/lib/ui/tokens";

type Valor = { resposta: string | null; arquivoUrl: string | null };

/**
 * A pergunta ASSINATURA do formulário, igual no app, na execução do escritório e na aba Formulários da OS: "Assinar"
 * abre o quadro do aceite (com tela cheia) e o desenho fica na resposta. A resposta antiga, só com o nome, aparece como
 * texto e pode ser assinada.
 */
export function CampoAssinatura({ rotulo, valor, somenteLeitura, onSalvar, semNome = false }: {
  rotulo: string; valor?: Valor; somenteLeitura: boolean;
  onSalvar: (v: { resposta?: string | null; arquivoUrl?: string | null }) => void;
  /** Só o desenho: o nome já é pedido na tela de quem chama (assinatura reforçada) */
  semNome?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const desenho = desenhoDaAssinatura(valor), nome = nomeDaAssinatura(valor);
  const tem = !!desenho || !!nome;
  return (
    <div className="space-y-2" data-campo-assinatura={desenho ? "assinada" : nome ? "nome" : "vazia"}>
      {desenho && (
        <div className="flex h-28 max-w-sm items-center justify-center rounded-lg border border-surface-border bg-white p-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={desenho} alt={rotulo} className="max-h-full max-w-full object-contain" data-desenho-assinatura />
        </div>
      )}
      {nome && <p className="text-sm text-ink break-words" data-nome-assinatura>{nome}</p>}
      {!tem && somenteLeitura && <p className="text-sm text-ink-subtle">Sem resposta</p>}
      {!somenteLeitura && (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" onClick={() => setAberto(true)} className="min-h-[44px]" aria-label={`${desenho ? "Assinar de novo" : "Assinar"}: ${rotulo}`} data-abrir-quadro>
            <PenLine className="w-4 h-4" aria-hidden /> {desenho ? "Assinar de novo" : "Assinar"}
          </Button>
          {tem && (
            <button type="button" onClick={() => onSalvar({ resposta: "", arquivoUrl: null })} aria-label={`Remover assinatura: ${rotulo}`} data-remover-assinatura
              className="min-h-[44px] px-2 inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink">
              <X className="w-4 h-4" aria-hidden /> Remover
            </button>
          )}
        </div>
      )}
      <Modal aberto={aberto} onFechar={() => setAberto(false)} titulo={rotulo}>
        {aberto && <Quadro semNome={semNome} nomeInicial={nome ?? ""} onCancelar={() => setAberto(false)}
          onUsar={(v) => { setAberto(false); onSalvar(v); }} />}
      </Modal>
    </div>
  );
}

function Quadro({ semNome, nomeInicial, onUsar, onCancelar }: { semNome: boolean; nomeInicial: string; onUsar: (v: { resposta: string; arquivoUrl: string }) => void; onCancelar: () => void }) {
  const quadro = useRef<SignatureCanvas | null>(null);
  // Girar o celular ou abrir o teclado não apaga nem distorce o traço (o mesmo do aceite)
  useAssinaturaPreservada(quadro);
  const [nome, setNome] = useState(nomeInicial);
  const [erro, setErro] = useState("");
  const [cheia, setCheia] = useState<{ tracos: Traco[]; tamanho: Tamanho } | null | false>(false);
  const tamanho = (): Tamanho => { const c = quadro.current?.getCanvas(); return { largura: c?.offsetWidth ?? 0, altura: c?.offsetHeight ?? 0 }; };

  function abrirTelaCheia() {
    const tracos = (quadro.current?.toData() ?? []) as unknown as Traco[];
    setCheia(tracos.length ? { tracos, tamanho: tamanho() } : null);
  }
  function usarDaTelaCheia(tracos: Traco[], de: Tamanho) {
    setCheia(false);
    const para = tamanho();
    quadro.current?.fromData((para.largura && para.altura ? escalarTracos(tracos, de, para) : tracos) as unknown as ReturnType<SignatureCanvas["toData"]>);
    setErro("");
  }
  function salvar() {
    const q = quadro.current;
    if (!q || q.isEmpty()) { setErro(MSG_QUADRO_VAZIO); return; }
    const desenho = exportarAssinatura(q);
    const falha = erroDaAssinatura(desenho);
    if (falha) { setErro(falha); return; }
    onUsar({ resposta: nome.trim(), arquivoUrl: desenho });
  }

  return (
    <div className="space-y-4" data-quadro-assinatura>
      <div>
        <div className="flex flex-wrap items-center justify-end gap-x-3 mb-1">
          <button type="button" onClick={abrirTelaCheia} className="text-sm font-semibold text-primary-700 inline-flex items-center gap-1 min-h-[44px]" data-assinar-tela-cheia>
            <Maximize2 className="w-4 h-4" aria-hidden /> Assinar em tela cheia
          </button>
          <button type="button" onClick={() => { quadro.current?.clear(); setErro(""); }} className="text-sm text-ink-muted inline-flex items-center gap-1 min-h-[44px]" data-limpar-quadro>
            <Eraser className="w-4 h-4" aria-hidden /> Limpar
          </button>
        </div>
        <div className="border-2 border-dashed border-surface-border rounded-lg overflow-hidden touch-none">
          <SignatureCanvas ref={quadro} clearOnResize={false} penColor={neutro.texto} onEnd={() => setErro("")}
            canvasProps={{ className: "w-full h-44 bg-white", "aria-label": "Quadro de assinatura" } as React.CanvasHTMLAttributes<HTMLCanvasElement>} />
        </div>
        {erro && <p role="alert" className="mt-1 text-sm text-atrasado" data-erro-quadro>{erro}</p>}
      </div>
      {!semNome && (
        <label className="block space-y-1">
          <span className="text-sm font-medium text-ink">Nome de quem assina (opcional)</span>
          <Input value={nome} maxLength={NOME_ASSINATURA_MAX} onChange={(e) => setNome(e.target.value)} autoComplete="off" data-nome-quadro />
        </label>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="secondary" onClick={onCancelar} className="py-3">Cancelar</Button>
        <Button type="button" onClick={salvar} className="py-3" data-usar-assinatura>Salvar assinatura</Button>
      </div>
      {cheia !== false && <AssinaturaTelaCheia inicial={cheia} aoUsar={usarDaTelaCheia} aoVoltar={() => setCheia(false)} />}
    </div>
  );
}

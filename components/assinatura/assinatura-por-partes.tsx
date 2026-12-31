"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, Check, ChevronDown, FileSignature, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import { CapturaFoto } from "@/components/ui/captura-foto";
import { CampoAssinatura } from "@/components/os/campo-assinatura";
import { posicaoAtual } from "@/lib/tecnico/geo";
import { cn, formatarData } from "@/lib/utils";
import type { LeituraDaAssinatura, Localizacao } from "@/lib/assinatura-reforcada/regras";

/** O tempo conta também a resposta ao pedido de permissão do navegador */
const ESPERA_LOCALIZACAO_MS = 20_000;

export interface EnvioDaAssinatura { nome: string; selfie: string; desenho: string; hash: string; localizacao: Localizacao | null }
/** O próximo documento da mesma admissão: a foto, o desenho e a localização já colhidos, copiados no servidor */
export interface EnvioNaSequencia { sequencia: true; hash: string }

/**
 * A ASSINATURA REFORÇADA na tela, igual na admissão, no link do documento, no app e no aparelho do RH: o texto por cláusula e
 * anexo, com "Dar visto" no fim de cada parte; com todas vistas, o nome, a foto, o desenho e o botão de assinar, que pede a
 * localização. Quem confere os vistos e a hora é o servidor.
 */
export function AssinaturaPorPartes({ leitura, aoDarVisto, aoAssinar, rotuloAssinar, rotuloFoto, erro, sequencia }: {
  leitura: LeituraDaAssinatura;
  /** Grava o visto. Recusado, quem chama mostra o motivo e traz a leitura de novo: aqui a parte só segue sem o visto */
  aoDarVisto: (parte: { ordem: number; hash: string }) => Promise<boolean>;
  aoAssinar: (envio: EnvioDaAssinatura) => Promise<void>;
  rotuloAssinar: string;
  rotuloFoto: string;
  /** O motivo da recusa (o servidor decide) */
  erro?: string;
  /** Quem assinou há pouco nesta admissão: um toque assina, sem preencher tudo de novo */
  sequencia?: { nome: string; aoAssinar: (envio: EnvioNaSequencia) => Promise<void> } | null;
}) {
  const { partes } = leitura;
  const vistas = partes.filter((p) => p.vistoEm).length, todas = vistas === partes.length;
  const pendente = partes.find((p) => !p.vistoEm)?.ordem ?? null;
  const [aberta, setAberta] = useState<number | null>(pendente);
  const [gravando, setGravando] = useState<number | null>(null);
  const [nome, setNome] = useState("");
  const [selfie, setSelfie] = useState<string | null>(null);
  const [desenho, setDesenho] = useState<string | null>(null);
  const [erroFoto, setErroFoto] = useState("");
  const [passo, setPasso] = useState<"" | "localizacao" | "enviando">("");
  const lista = useRef<HTMLDivElement>(null);
  const rolar = useRef(false);

  // Depois do visto, a próxima parte sem ele abre e vem para o alto da tela. A rolagem espera a parte lida fechar (aberta):
  // antes disso a posição da próxima ainda conta a altura da cláusula inteira
  useEffect(() => { setAberta(pendente); }, [pendente]);
  useEffect(() => {
    if (!rolar.current || aberta !== pendente) return;
    rolar.current = false;
    lista.current?.querySelector(pendente === null ? "[data-assinar-tudo-visto]" : `[data-parte="${pendente}"]`)?.scrollIntoView?.({ block: "start" });
  }, [aberta, pendente]);

  async function visto(p: { ordem: number; hash: string }) {
    setGravando(p.ordem);
    rolar.current = true;
    try { if (!(await aoDarVisto({ ordem: p.ordem, hash: p.hash }))) rolar.current = false; } finally { setGravando(null); }
  }

  async function assinarNaSequencia() {
    setPasso("enviando");
    try { await sequencia?.aoAssinar({ sequencia: true, hash: leitura.hash }); } finally { setPasso(""); }
  }
  async function assinar() {
    if (!selfie || !desenho) return;
    setPasso("localizacao");
    const p = await posicaoAtual(ESPERA_LOCALIZACAO_MS);
    setPasso("enviando");
    try {
      await aoAssinar({ nome, selfie, desenho, hash: leitura.hash, localizacao: p && { latitude: p.lat, longitude: p.lng, precisao: p.precisao } });
    } finally { setPasso(""); }
  }

  const aviso = (texto: string) => (
    <p role="alert" className="flex items-start gap-2 bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-4 py-3" data-erro-assinatura>
      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden /> {texto}
    </p>
  );

  return (
    <div className="space-y-4" ref={lista} data-assinatura-por-partes>
      <div className="space-y-1.5" data-progresso-vistos={`${vistas}/${partes.length}`}>
        <p className="text-sm font-medium text-ink" aria-live="polite">{vistas} de {partes.length} {partes.length === 1 ? "parte vista" : "partes vistas"}</p>
        <div className="h-1.5 rounded-full bg-surface-alt overflow-hidden" aria-hidden>
          <div className="h-full bg-ok transition-[width]" style={{ width: `${(vistas / partes.length) * 100}%` }} />
        </div>
      </div>
      {erro && !todas && aviso(erro)}

      <ol className="space-y-2">
        {partes.map((p) => {
          const aberto = aberta === p.ordem;
          return (
            <li key={`${p.ordem}:${p.hash}`} className="rounded-lg border border-surface-border bg-white scroll-mt-3" data-parte={p.ordem} data-vista={p.vistoEm ? "sim" : "nao"}>
              <button type="button" onClick={() => setAberta(aberto ? null : p.ordem)} aria-expanded={aberto}
                className="w-full min-h-[44px] flex items-center gap-2.5 px-3 py-2 text-left" data-abrir-parte={p.ordem}>
                <span className={cn("w-5 h-5 shrink-0 rounded-full border flex items-center justify-center", p.vistoEm ? "bg-ok border-ok text-white" : "border-surface-border")} aria-hidden>
                  {p.vistoEm && <Check className="w-3.5 h-3.5" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-ink break-words">{p.titulo}</span>
                  {p.vistoEm && <span className="block text-xs text-ink-muted" data-hora-visto>Visto em {formatarData(p.vistoEm, "dd/MM/yyyy HH:mm")}</span>}
                </span>
                <ChevronDown className={cn("w-4 h-4 shrink-0 text-ink-muted transition-transform", aberto && "rotate-180")} aria-hidden />
              </button>
              {aberto && (
                <div className="border-t border-surface-border px-3 py-3 space-y-3">
                  <div className="text-sm leading-relaxed text-ink whitespace-pre-wrap break-words" data-texto-parte>{p.texto.trim()}</div>
                  {!p.vistoEm && (
                    <Button type="button" onClick={() => visto(p)} loading={gravando === p.ordem} disabled={gravando !== null}
                      className="w-full justify-center min-h-[44px]" data-dar-visto={p.ordem}>
                      <Check className="w-4 h-4" aria-hidden /> Dar visto
                    </Button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {todas && sequencia && (
        <div className="space-y-4 border-t border-surface-border pt-4 scroll-mt-3" data-assinar-tudo-visto data-na-sequencia>
          <p className="flex items-start gap-1.5 text-sm text-ink">
            <Check className="w-4 h-4 shrink-0 mt-0.5 text-ok-texto" aria-hidden />
            <span>Nome, foto e desenho já registrados: <strong>{sequencia.nome}</strong>.</span>
          </p>
          {erro && aviso(erro)}
          <Button type="button" onClick={assinarNaSequencia} loading={!!passo} className="w-full justify-center py-3" data-assinar>
            <FileSignature className="w-4 h-4" aria-hidden /> {rotuloAssinar}
          </Button>
        </div>
      )}
      {todas && !sequencia && (
        <div className="space-y-4 border-t border-surface-border pt-4 scroll-mt-3" data-assinar-tudo-visto>
          <FormField label="Nome completo de quem assina" required>
            <Input value={nome} onChange={(e) => setNome(e.target.value)} caixa="nome" data-assinatura-nome autoComplete="name" maxLength={120} />
          </FormField>
          <CapturaFoto valor={selfie} onValor={(v) => { setSelfie(v); setErroFoto(""); }} onErro={setErroFoto} rotulo={rotuloFoto} obrigatorio />
          {erroFoto && aviso(erroFoto)}
          <div>
            <p className="text-sm font-medium text-ink mb-1.5">Assinatura desenhada<span className="text-atrasado ml-0.5">*</span></p>
            <CampoAssinatura semNome rotulo="Assinatura" valor={{ resposta: null, arquivoUrl: desenho }} somenteLeitura={false} onSalvar={(v) => setDesenho(v.arquivoUrl ?? null)} />
          </div>
          <p className="flex items-start gap-1.5 text-xs text-ink-muted" data-aviso-localizacao>
            <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden />
            A localização do aparelho é pedida ao assinar. Sem ela, a assinatura vale e o documento registra a falta.
          </p>
          {erro && aviso(erro)}
          <Button type="button" onClick={assinar} loading={!!passo} disabled={nome.trim().length < 3 || !selfie || !desenho}
            className="w-full justify-center py-3" data-assinar>
            <FileSignature className="w-4 h-4" aria-hidden /> {passo === "localizacao" ? "Obtendo a localização…" : rotuloAssinar}
          </Button>
        </div>
      )}
    </div>
  );
}

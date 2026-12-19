"use client";

/**
 * CHAT-1.3 — Equipes › App do colaborador › Conversas: o nome e a imagem da conversa do técnico com o escritório.
 * Nome: padrão "Escritório", até 30 caracteres. Imagem: a enviada (recortada quadrada e reduzida aqui, no navegador),
 * senão a logo da empresa, senão o ícone de sempre. O preview é o que o técnico vê (o círculo do avatar).
 */
import { useRef } from "react";
import { Building2, ImagePlus, MessageCircle, RotateCcw } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { NOME_CONVERSA_MAX, NOME_CONVERSA_PADRAO } from "@/lib/chat/identidade";
import { prepararImagemConversa } from "@/lib/chat/imagem-conversa-cliente";

export interface ConversaConfig {
  /** O nome gravado ("" = o padrão) */
  nome: string;
  /** A imagem enviada (data URL pequeno); null = a padrão */
  imagem: string | null;
  /** A imagem padrão (a logo), quando há */
  padrao: string | null;
}

export function ConversaConfigSecao({ valor, onValor, onErro, children }: {
  /** CHAT-2 (PR B): os setores, no fim da mesma seção */
  children?: React.ReactNode;
  valor: ConversaConfig;
  onValor: (v: ConversaConfig) => void;
  onErro: (erro: string) => void;
}) {
  const arquivo = useRef<HTMLInputElement>(null);
  const mostrada = valor.imagem ?? valor.padrao;
  async function escolher(f: File | undefined) {
    if (!f) return;
    const r = await prepararImagemConversa(f);
    if (!r.ok) { onErro(r.erro); return; }
    onErro("");
    onValor({ ...valor, imagem: r.imagem });
  }
  return (
    <section className="bg-white rounded-card border border-surface-border p-6" data-secao-conversa>
      <div className="flex items-center gap-2 mb-4">
        <MessageCircle className="w-5 h-5 text-frivo-600" />
        <h2 className="text-lg font-semibold text-ink flex items-center gap-1.5">Conversas
          <Dica rotulo="Conversas" texto="O nome e a imagem da conversa com o escritório, como o técnico vê no Chat do app e nas notificações. Sem imagem, vale a logo da empresa; sem logo, o ícone de sempre. O balão continua mostrando quem respondeu." />
        </h2>
      </div>
      <div className="flex flex-col sm:flex-row gap-5 sm:items-center">
        <div className="flex items-center gap-3">
          <span className="shrink-0 w-16 h-16 rounded-full overflow-hidden bg-primary-50 text-primary-700 inline-flex items-center justify-center border border-surface-border" data-preview-conversa={mostrada ? "imagem" : "icone"}>
            {mostrada
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={mostrada} alt="Imagem da conversa" className="w-full h-full object-cover" />
              : <Building2 className="w-7 h-7" aria-label="Ícone padrão" />}
          </span>
          <div className="flex flex-col gap-1.5">
            <input ref={arquivo} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" data-arquivo-conversa
              aria-label="Imagem da conversa" tabIndex={-1}
              onChange={(e) => { void escolher(e.target.files?.[0]); e.target.value = ""; }} />
            <button type="button" onClick={() => arquivo.current?.click()} data-escolher-imagem
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-700 touch-target">
              <ImagePlus className="w-4 h-4" aria-hidden /> {valor.imagem ? "Trocar imagem" : "Escolher imagem"}
            </button>
            {valor.imagem && (
              <button type="button" onClick={() => onValor({ ...valor, imagem: null })} data-imagem-padrao
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-muted touch-target">
                <RotateCcw className="w-4 h-4" aria-hidden /> Voltar ao padrão
              </button>
            )}
          </div>
        </div>
        <label className="flex-1 min-w-0 block">
          <span className="block text-sm font-medium text-ink mb-1">Nome da conversa</span>
          <input value={valor.nome} onChange={(e) => onValor({ ...valor, nome: e.target.value.slice(0, NOME_CONVERSA_MAX) })} maxLength={NOME_CONVERSA_MAX}
            placeholder={NOME_CONVERSA_PADRAO} data-nome-conversa
            className="w-full rounded-lg border border-surface-border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/40" />
          <span className="block text-xs text-ink-muted mt-1">{valor.nome.trim() ? `${valor.nome.trim().length}/${NOME_CONVERSA_MAX}` : `Vazio: "${NOME_CONVERSA_PADRAO}".`}</span>
        </label>
      </div>
      {children}
    </section>
  );
}

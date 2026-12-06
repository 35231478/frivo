"use client";

/**
 * "ACOMPANHADO POR" no Concluir do app (item 4 da 2ª rodada). A sugestão (quem acompanhou a última visita na unidade,
 * senão o contato do cliente) vem no retrato: sem sinal também. Confirmar é um toque; Trocar abre o campo vazio para
 * outra pessoa (Cancelar volta). Só o confirmado ou o digitado sobe, junto do "concluir" — a sugestão sem toque nunca.
 * O mesmo nome abre preenchido na confirmação do cliente (assinatura). Regras: lib/tecnico/acompanhante.
 */
import { cn } from "@/lib/utils";
import { BARRA_DIVIDIDA, CARTAO } from "@/components/tecnico/grade";
import {
  ACOMPANHANTE_MAX, ROTULO_ACOMPANHANTE, cancelarTroca, confirmarAcompanhante, mostraAcompanhante, textoOrigem, trocarAcompanhante,
  type AcompanhanteTela, type EscolhaAcompanhante,
} from "@/lib/tecnico/acompanhante";

const ACAO = "flex-1 min-w-0 min-h-[48px] px-2 py-2.5 text-base font-semibold text-ink inline-flex items-center justify-center active:bg-surface-alt touch-target";
const CAMPO = "w-full rounded-card border border-surface-border bg-white px-3 py-3 text-base text-ink placeholder:text-ink-subtle";

export function AcompanhanteNaConclusao({ a, valor, onChange }: { a: AcompanhanteTela | null | undefined; valor: EscolhaAcompanhante; onChange: (e: EscolhaAcompanhante) => void }) {
  if (!mostraAcompanhante(a)) return null;
  const origem = valor.fonte === "sugestao" && valor.origem ? textoOrigem({ origem: valor.origem, em: valor.em }) : null;
  return (
    <section className="space-y-1" data-acompanhante-conclusao={valor.fonte}>
      <h3 className="text-sm font-semibold text-ink">{ROTULO_ACOMPANHANTE}</h3>
      {valor.fonte === "digitado" ? (
        <div className={cn(CARTAO, "p-3 space-y-2")}>
          <input aria-label="Nome de quem acompanhou" value={valor.nome} maxLength={ACOMPANHANTE_MAX} autoComplete="off" placeholder="Nome"
            onChange={(e) => onChange({ ...valor, nome: e.target.value })} data-acompanhante-nome className={CAMPO} />
          <input aria-label="Função de quem acompanhou" value={valor.funcao} maxLength={ACOMPANHANTE_MAX} autoComplete="off" placeholder="Função, ex.: zelador"
            onChange={(e) => onChange({ ...valor, funcao: e.target.value })} data-acompanhante-funcao className={CAMPO} />
          {valor.anterior && (
            <button type="button" onClick={() => onChange(cancelarTroca(valor))} data-acompanhante-cancelar
              className="w-full min-h-[44px] text-sm font-semibold text-ink-muted touch-target">Cancelar</button>
          )}
        </div>
      ) : (
        <div className={cn(CARTAO, "overflow-hidden divide-y divide-surface-border")}>
          <div className="flex items-start gap-3 px-4 py-2.5 leading-snug">
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold text-ink break-words" data-acompanhante-texto>{valor.nome}</span>
              {" "}
              {(valor.funcao.trim() || origem) && (
                <span className="flex flex-wrap gap-x-3 text-sm text-ink-muted">
                  {valor.funcao.trim() && <span data-acompanhante-funcao-texto>{valor.funcao.trim()}</span>}
                  {valor.funcao.trim() && origem && " "}
                  {origem && <span data-acompanhante-origem>{origem}</span>}
                </span>
              )}
            </span>
            {valor.fonte === "confirmado" && <>{" "}<span className="shrink-0 text-sm font-semibold text-success-700" data-acompanhante-confirmado>Confirmado</span></>}
          </div>
          <div className={cn(BARRA_DIVIDIDA, "border-0")}>
            {valor.fonte === "sugestao" && (
              <button type="button" onClick={() => onChange(confirmarAcompanhante(valor))} data-acompanhante-confirmar className={ACAO}>Confirmar</button>
            )}
            {valor.fonte === "sugestao" && " "}
            <button type="button" onClick={() => onChange(trocarAcompanhante(valor))} data-acompanhante-trocar className={cn(ACAO, "font-normal text-ink-muted")}>Trocar</button>
          </div>
        </div>
      )}
    </section>
  );
}

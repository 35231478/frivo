"use client";

import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { cn, formatarMoeda } from "@/lib/utils";
import { ehAberto, type CandidatoFrivo } from "@/lib/financeiro/conciliacao";
import { aceitaTarifa, camposDaRevisao, formaEscolhida, MSG_DIFERENCA, REVISAO_VAZIA, ROTULO_REVISAO, type CamposRevisao, type formasDaDiferenca } from "@/lib/financeiro/conciliacao-revisar";

const br = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;
const COLUNAS = { 4: "lg:grid-cols-4", 5: "lg:grid-cols-5" } as const;

/**
 * Revisar valores, como no Conta Azul: cada lançamento escolhido com Juros, Multa, Desconto, Tarifa e Baixa parcial,
 * vários de uma vez, e quanto cada um passa no banco. Em cima, a diferença inteira vai para um campo num toque. O
 * recebimento já lançado aceita só a tarifa do banco; o resto do que já foi baixado aparece com o valor que tem.
 */
export function RevisarValores({ entrada, formas, falta, onForma, escolhidos, revisoes, dinheiro, erros, onMudar }: {
  entrada: boolean;
  /** Os campos que fecham a diferença num toque, com a revisão já calculada */
  formas: ReturnType<typeof formasDaDiferenca>;
  /** O banco menos os escolhidos, antes de revisar (reais) */
  falta: number;
  onForma: (revisoes: Record<string, CamposRevisao>) => void;
  escolhidos: CandidatoFrivo[];
  revisoes: Record<string, CamposRevisao>;
  /** Quanto cada um passa no banco (reais) */
  dinheiro: Record<string, number>;
  erros: Record<string, string>;
  onMudar: (chave: string, m: Partial<CamposRevisao>) => void;
}) {
  const escolhida = formaEscolhida(formas, revisoes);
  return (
    <div className="space-y-3">
    {formas.length > 0 && (
      <div className="flex flex-wrap items-center gap-2 rounded-card border border-surface-border bg-white px-4 py-3" role="group" aria-label={MSG_DIFERENCA.lancar} data-lancar-diferenca>
        <span className="text-sm text-ink max-sm:w-full">{MSG_DIFERENCA.lancar} <span className="sr-only">{formatarMoeda(Math.abs(falta))}</span></span>
        {formas.map((f) => (
          <button key={f.campo} type="button" aria-pressed={escolhida === f.campo} onClick={() => onForma(f.revisoes)} data-forma={f.campo}
            className={cn("rounded-full border px-3 py-1 text-sm max-sm:min-h-11", escolhida === f.campo ? "border-primary-600 bg-primary-50 font-semibold text-primary-700" : "border-surface-border text-ink hover:bg-surface-alt")}>{ROTULO_REVISAO[f.campo]}</button>
        ))}
      </div>
    )}
    <ul className="space-y-3" data-revisar-valores>
      {escolhidos.map((c) => {
        const r = revisoes[c.chave] ?? REVISAO_VAZIA;
        const aberto = ehAberto(c);
        const campos = aberto ? camposDaRevisao(entrada) : aceitaTarifa(c) ? (["tarifa"] as const) : [];
        return (
          <li key={c.chave} className={cn("rounded-card border bg-white", erros[c.chave] ? "border-atrasado" : "border-surface-border")} data-revisar={c.chave}>
            <div className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-ink break-words">{c.descricao}</p>
                <p className="text-xs text-ink-muted">{[c.nome, c.numero, `${aberto ? "Vence em" : entrada ? "Recebido em" : "Pago em"} ${br(c.dia)}`].filter(Boolean).join(" · ")}</p>
              </div>
              <div className="flex gap-6 text-right text-sm">
                <div><p className="text-xs text-ink-muted">{aberto ? "Em aberto" : entrada ? "Recebido" : "Pago"}</p><p className="tabular-nums">{formatarMoeda(c.valor)}</p></div>
                <div><p className="text-xs text-ink-muted">No banco</p><p className="font-semibold tabular-nums" data-no-banco>{formatarMoeda(dinheiro[c.chave] ?? c.valor)}</p></div>
              </div>
            </div>
            {campos.length > 0 && (
              <div className={cn("grid grid-cols-2 gap-3 border-t border-surface-linha px-4 py-3", COLUNAS[aberto ? (campos.length as 4) : 5])}>
                {campos.map((k) => (
                  <label key={k} className="block">
                    <span className="block text-sm font-medium text-ink mb-1">{ROTULO_REVISAO[k]}</span>
                    <InputDinheiro valor={r[k]} onChange={(v) => onMudar(c.chave, { [k]: v })} placeholder={k === "parcial" ? formatarMoeda(c.valor).replace("R$", "").trim() : "0,00"} data-revisar-campo={k} />
                  </label>
                ))}
              </div>
            )}
            {erros[c.chave] && <p className="border-t border-surface-linha px-4 py-2 text-sm text-atrasado" role="alert">{erros[c.chave]}</p>}
          </li>
        );
      })}
    </ul>
    </div>
  );
}

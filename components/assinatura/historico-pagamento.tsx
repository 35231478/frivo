"use client";

import { useEffect, useState } from "react";
import { Eye, FileDown, Receipt } from "lucide-react";
import { AcoesComBotao, ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { Modal, RodapeJanela } from "@/components/ui/modal";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import {
  ROTULO_COBRANCA, ROTULO_FORMA, dataBR, descontoDaFatura, emAberto, reais, rotuloDoCartao, type FormaPagamento, type SituacaoCobranca,
} from "@/lib/assinatura/regras";
import type { CobrancaTela } from "@/lib/assinatura/servidor";
import { PrimeiraVez } from "@/components/ui/sem-dado";

const TOM_COBRANCA: Record<SituacaoCobranca, TomStatus> = { PENDENTE: "previsto", PAGA: "ok", VENCIDA: "atrasado", ESTORNADA: "atencao", CANCELADA: "previsto" };
const SEGUNDA_VIA: Record<FormaPagamento, string> = { BOLETO: "2ª via do boleto", PIX: "2ª via do Pix", CARTAO: "Pagar com cartão" };

export const RECORRENCIA = "Mensal";
export const periodoBR = (p: { de: string | null; ate: string } | null) => (!p ? "–" : p.de ? `${dataBR(p.de)} a ${dataBR(p.ate)}` : `Até ${dataBR(p.ate)}`);
const formaDe = (c: CobrancaTela) => (c.cartao ? rotuloDoCartao(c.cartao) : c.forma ? ROTULO_FORMA[c.forma] : "–");

type Notas = { estado: "consultando" | "pronto" | "falhou"; links: Record<string, string>; numeros: Record<string, string>; emEmissao: string[] };
const SEM_NOTAS = { links: {}, numeros: {}, emEmissao: [] };

/** Por que "Baixar nota" está desabilitado (null = há nota). */
function motivoSemNota(c: CobrancaTela, notas: Notas): string | null {
  if (notas.links[c.id]) return null;
  if (c.situacao !== "PAGA") return "A nota sai depois do pagamento.";
  if (notas.estado === "consultando") return "Consultando a nota.";
  if (notas.estado === "falhou") return "Não foi possível consultar a nota agora. Tente de novo.";
  if (notas.emEmissao.includes(c.id)) return "Nota em emissão.";
  return "Nota ainda não emitida.";
}

/** A nota na linha do pagamento: o número, com o link do PDF; em emissão; ou um traço. */
function NotaDaFatura({ c, notas }: { c: CobrancaTela; notas: Notas }) {
  const url = notas.links[c.id];
  if (url) {
    const numero = notas.numeros[c.id];
    return (
      <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-acento hover:underline whitespace-nowrap" data-nota-fatura="emitida"
        aria-label={`Baixar a nota fiscal${numero ? ` nº ${numero}` : ""} da fatura de ${dataBR(c.vencimento)}`}>
        <FileDown className="w-4 h-4 shrink-0" aria-hidden />{numero ? `Nº ${numero}` : "Baixar nota"}
      </a>
    );
  }
  if (c.situacao === "PAGA" && notas.emEmissao.includes(c.id)) return <span className="text-ink-muted whitespace-nowrap" data-nota-fatura="em-emissao">Em emissão</span>;
  return <span className="text-ink-muted" data-nota-fatura="sem">–</span>;
}

function Acoes({ c, notas, onVer }: { c: CobrancaTela; notas: Notas; onVer: () => void }) {
  const semNota = motivoSemNota(c, notas);
  return (
    <MenuAcoes rotulo={`Ações da fatura de ${dataBR(c.vencimento)}`}>
      {(fechar) => (
        <>
          <ItemMenu id="ver-fatura" icone={Eye} onClick={() => { fechar(); onVer(); }}>Ver</ItemMenu>
          <ItemMenu id="baixar-nota" icone={FileDown} href={notas.links[c.id]} novaAba onClick={fechar} desabilitado={!!semNota} motivo={semNota}>Baixar nota</ItemMenu>
          {emAberto(c.situacao) && c.link && (
            <ItemMenu id="segunda-via" icone={Receipt} href={c.link} novaAba onClick={fechar}>{SEGUNDA_VIA[c.forma ?? "PIX"]}</ItemMenu>
          )}
        </>
      )}
    </MenuAcoes>
  );
}

/** Aba Histórico de pagamento: uma linha por fatura, com Ações (ver, baixar a nota, 2ª via). */
export function HistoricoPagamento({ cobrancas }: { cobrancas: CobrancaTela[] }) {
  const [vendo, setVendo] = useState<CobrancaTela | null>(null);
  const pagas = cobrancas.filter((c) => c.situacao === "PAGA").length;
  const temPaga = pagas > 0;
  const [notas, setNotas] = useState<Notas>({ estado: temPaga ? "consultando" : "pronto", ...SEM_NOTAS });

  useEffect(() => {
    if (!temPaga) return;
    let vivo = true;
    (async () => {
      try {
        const r = await fetch("/api/assinatura/notas");
        if (!r.ok) throw new Error();
        const d = await r.json();
        if (vivo) setNotas({ estado: "pronto", links: d.notas ?? {}, numeros: d.numeros ?? {}, emEmissao: d.emEmissao ?? [] });
      } catch {
        if (vivo) setNotas({ estado: "falhou", ...SEM_NOTAS });
      }
    })();
    return () => { vivo = false; };
  }, [temPaga, pagas]); // pagou mais uma com a tela aberta: as notas são lidas de novo

  return (
    <section className="bg-white border border-surface-border rounded-card shadow-card" data-faturas>
      <h2 className="font-display text-lg font-semibold text-ink px-4 sm:px-5 py-4 border-b border-surface-border">Histórico de pagamento</h2>
      {cobrancas.length === 0 ? (
        <PrimeiraVez compacto frase="Nenhum pagamento registrado." data-sem-faturas />
      ) : (
        <>
          <div className="hidden lg:block overflow-x-auto p-4 sm:p-5">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-surface-alt text-left text-ink-muted">
                  {["Período", "Recorrência", "Plano", "Forma de pagamento", "Desconto"].map((t) => <th key={t} className="px-3 py-2.5 font-medium whitespace-nowrap">{t}</th>)}
                  <th className="px-3 py-2.5 font-medium text-right">Valor</th>
                  <th className="px-3 py-2.5 font-medium text-right">Total</th>
                  <th className="px-3 py-2.5 font-medium">Situação</th>
                  <th className="px-3 py-2.5 font-medium whitespace-nowrap">Nota fiscal</th>
                  <th className="px-3 py-2.5"><span className="sr-only">Ações</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {cobrancas.map((c) => (
                  <tr key={c.id} data-fatura={c.situacao}>
                    <td className="px-3 py-3 text-ink tabular-nums whitespace-nowrap">{periodoBR(c.periodo)}</td>
                    <td className="px-3 py-3 text-ink-muted">{RECORRENCIA}</td>
                    <td className="px-3 py-3 text-ink-muted">{c.planoNome ?? "–"}</td>
                    <td className="px-3 py-3 text-ink-muted">{formaDe(c)}</td>
                    <td className="px-3 py-3 text-ink-muted tabular-nums" data-desconto>{descontoDaFatura(c.valorCentavos, c.valorCheioCentavos) ?? "–"}</td>
                    <td className="px-3 py-3 text-ink-muted tabular-nums text-right whitespace-nowrap">{reais(c.valorCheioCentavos ?? c.valorCentavos)}</td>
                    <td className="px-3 py-3 text-ink font-medium tabular-nums text-right whitespace-nowrap">{reais(c.valorCentavos)}</td>
                    <td className="px-3 py-3"><StatusPill tom={TOM_COBRANCA[c.situacao]} tamanho="sm">{ROTULO_COBRANCA[c.situacao]}</StatusPill></td>
                    <td className="px-3 py-3"><NotaDaFatura c={c} notas={notas} /></td>
                    <td className="px-3 py-3 text-right"><AcoesComBotao><Acoes c={c} notas={notas} onVer={() => setVendo(c)} /></AcoesComBotao></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="lg:hidden divide-y divide-surface-border">
            {cobrancas.map((c) => {
              const desconto = descontoDaFatura(c.valorCentavos, c.valorCheioCentavos);
              return (
                <li key={c.id} className="px-4 py-3 text-sm" data-fatura-cartao={c.situacao}>
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-medium text-ink tabular-nums">{periodoBR(c.periodo)}</span>
                    <span className="flex items-center gap-1 -mt-1"><StatusPill tom={TOM_COBRANCA[c.situacao]} tamanho="sm">{ROTULO_COBRANCA[c.situacao]}</StatusPill><Acoes c={c} notas={notas} onVer={() => setVendo(c)} /></span>
                  </div>
                  <p className="text-ink-muted">{[c.planoNome, RECORRENCIA, formaDe(c)].filter(Boolean).join(" · ")}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <span className="font-medium text-ink tabular-nums">{reais(c.valorCentavos)}</span>
                    {desconto && <span className="text-ink-muted tabular-nums"><s>{reais(c.valorCheioCentavos)}</s> · {desconto} de desconto</span>}
                    {(notas.links[c.id] || notas.emEmissao.includes(c.id)) && <span className="ml-auto inline-flex items-center gap-1"><span className="text-ink-muted">Nota:</span> <NotaDaFatura c={c} notas={notas} /></span>}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {vendo && (
        <Modal aberto onFechar={() => setVendo(null)} titulo={`Fatura de ${dataBR(vendo.vencimento)}`}>
          <div className="space-y-4" data-janela-fatura>
            <dl className="space-y-2 text-sm">
              {([
                ["Período", periodoBR(vendo.periodo)], ["Recorrência", RECORRENCIA], ["Plano", vendo.planoNome ?? "–"], ["Forma de pagamento", formaDe(vendo)],
                ["Vencimento", dataBR(vendo.vencimento)], ...(vendo.pagaEm ? [["Pago em", dataBR(vendo.pagaEm.slice(0, 10))]] : []),
                ["Valor", reais(vendo.valorCheioCentavos ?? vendo.valorCentavos)], ["Desconto", descontoDaFatura(vendo.valorCentavos, vendo.valorCheioCentavos) ?? "–"],
                ["Total", reais(vendo.valorCentavos)], ["Situação", ROTULO_COBRANCA[vendo.situacao]],
              ] as [string, string][]).map(([r, v]) => (
                <div key={r} className="flex justify-between gap-4"><dt className="text-ink-muted">{r}</dt><dd className="text-ink text-right tabular-nums">{v}</dd></div>
              ))}
            </dl>
            <RodapeJanela>
              <button type="button" className="btn-secondary" onClick={() => setVendo(null)}>Fechar</button>
              {vendo.link && vendo.situacao !== "CANCELADA" && (
                <a href={vendo.link} target="_blank" rel="noopener noreferrer" className="btn-primary" data-link-fatura>
                  {emAberto(vendo.situacao) ? "Pagar" : "Ver comprovante"}
                </a>
              )}
            </RodapeJanela>
          </div>
        </Modal>
      )}
    </section>
  );
}

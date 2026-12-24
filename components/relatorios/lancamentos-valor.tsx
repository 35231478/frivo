"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { LinkSePode } from "@/components/ui/link-se-pode";
import { ArrowUpRight } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { ExportarRelatorio } from "@/components/relatorios/exportar-relatorio";
import { cn } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import { dataBr } from "@/lib/financeiro/relacao-contas";
import type { LancamentosDoValor } from "@/lib/relatorios/lancamentos-valor";
import { ErroAoCarregar, PrimeiraVez } from "@/components/ui/sem-dado";

/**
 * A gaveta dos lançamentos que formam um valor de relatório (DRE, Visão de caixa e Fluxo de caixa): a soma no rodapé é o
 * valor clicado. `url` é a rota que devolve a lista (null = fechada); com `formato`, a mesma rota exporta.
 */
export function GavetaLancamentosDoValor({ url, onFechar }: { url: string | null; onFechar: () => void }) {
  const [dados, setDados] = useState<LancamentosDoValor | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    setDados(null); setErro(null);
    if (!url) return;
    const cancelar = new AbortController();
    fetch(url, { signal: cancelar.signal })
      .then(async (r) => {
        const d = await r.json().catch(() => null);
        if (!r.ok || !d) throw new Error(d?.erro ?? "Lançamentos não carregados. Verifique a conexão.");
        setDados(d as LancamentosDoValor);
      })
      .catch((e: Error) => { if (e.name !== "AbortError") setErro(e.message); });
    return () => cancelar.abort();
  }, [url, tentativa]);

  return (
    <Drawer aberto={!!url} onFechar={onFechar} tamanho="grande" titulo={dados?.titulo ?? "Lançamentos do valor"}
      rodape={dados ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 w-full" data-rodape-valor>
          {dados.links.map((l) => (
            <LinkSePode key={l.href} prefetch={false} href={l.href} className="inline-flex items-center gap-1 text-sm font-medium text-primary-700 hover:underline" data-abrir-lista>
              {l.rotulo} <ArrowUpRight className="w-4 h-4" aria-hidden />
            </LinkSePode>
          ))}
          <p className="ml-auto text-sm text-ink-muted">
            Total <strong className={cn("ml-1 text-base tabular-nums", dados.total < 0 ? "text-atrasado" : "text-ink")} data-total-valor>{valorSemMoeda(dados.total)}</strong>
          </p>
        </div>
      ) : undefined}>
      {erro ? (
        <ErroAoCarregar oque="os lançamentos" motivo={erro} onTentar={() => setTentativa((n) => n + 1)} data-erro-valor />
      ) : !dados ? (
        <div className="space-y-2" aria-busy="true" aria-label="Carregando os lançamentos" data-carregando-valor>
          {[0, 1, 2, 3, 4].map((i) => <div key={i} className="h-9 rounded bg-surface-alt animate-pulse" />)}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-ink-muted" data-periodo-valor>
              {[dados.periodo, ...dados.filtros].join(" · ")}
            </p>
            {url && dados.linhas.length > 0 && <ExportarRelatorio href={(formato) => `${url}&formato=${formato}`} />}
          </div>
          {dados.linhas.length === 0 ? (
            <PrimeiraVez compacto frase="Nenhum lançamento neste valor." data-sem-lancamentos />
          ) : (
            <>
              <div className="max-md:hidden overflow-x-auto border border-surface-border rounded-lg">
                <table className="w-full text-sm" data-tabela-valor>
                  <thead className="bg-surface-alt text-xs font-semibold text-ink-muted text-left">
                    <tr>
                      <th className="px-3 py-2">Data</th><th className="px-3 py-2">Descrição</th><th className="px-3 py-2">Cliente ou fornecedor</th>
                      <th className="px-3 py-2">Categoria</th><th className="px-3 py-2">Centro de custo</th><th className="px-3 py-2 text-right">Valor (R$)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-border">
                    {dados.linhas.map((l) => (
                      <tr key={l.chave} className="hover:bg-surface-alt/50" data-lancamento-valor>
                        <td className="px-3 py-2 tabular-nums whitespace-nowrap text-ink-muted">{dataBr(l.dia)}</td>
                        <td className="px-3 py-2 min-w-48">
                          {l.href ? <LinkSePode prefetch={false} href={l.href} className="text-primary-700 hover:underline" data-abrir-lancamento>{l.descricao}</LinkSePode> : <span className="text-ink">{l.descricao}</span>}
                        </td>
                        <td className="px-3 py-2 text-ink">{l.nome}</td>
                        <td className="px-3 py-2 text-ink-muted">{l.categoria}</td>
                        <td className="px-3 py-2 text-ink-muted">{l.centro}</td>
                        <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap"><Valor l={l} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="md:hidden divide-y divide-surface-border border border-surface-border rounded-lg" data-cartoes-valor>
                {dados.linhas.map((l) => {
                  const corpo = (
                    <>
                      <span className="flex items-start justify-between gap-3">
                        <span className="text-sm font-medium text-ink">{l.descricao}</span>
                        <span className="text-sm text-right tabular-nums whitespace-nowrap"><Valor l={l} /></span>
                      </span>
                      <span className="block text-xs text-ink-muted">{[dataBr(l.dia), l.nome, l.categoria, l.centro].filter(Boolean).join(" · ")}</span>
                    </>
                  );
                  return <li key={l.chave}>{l.href ? <LinkSePode prefetch={false} href={l.href} className="block px-3 py-2.5 space-y-1 active:bg-surface-alt">{corpo}</LinkSePode> : <div className="px-3 py-2.5 space-y-1">{corpo}</div>}</li>;
                })}
              </ul>
            </>
          )}
        </div>
      )}
    </Drawer>
  );
}

/** O valor que entra no relatório; no rateio, o valor inteiro da conta embaixo */
function Valor({ l }: { l: LancamentosDoValor["linhas"][number] }) {
  return (
    <>
      <span className={l.valor < 0 ? "text-atrasado" : "text-ink"}>{valorSemMoeda(l.valor)}</span>
      {l.valorConta !== null && <span className="block text-xs text-ink-muted" data-valor-conta>de {valorSemMoeda(l.valorConta)}</span>}
    </>
  );
}

const CLASSE_VALOR = "tabular-nums [font:inherit] text-inherit hover:text-primary-700 hover:underline focus-visible:underline";

/** O valor da tabela que abre os lançamentos dele: a lista (`abre`) ou, sem ela, a gaveta. O zero não tem o que abrir */
export function ValorClicavel({ valor, texto, rotulo, onAbrir, abre }: { valor: number; texto: string; rotulo: string; onAbrir: () => void; abre?: { href: string; lista: string } | null }) {
  if (!valor) return <>{texto}</>;
  if (abre) {
    return <Link href={abre.href} prefetch={false} aria-label={`${rotulo}: ${texto}. Abrir ${abre.lista}`} title={`Abrir ${abre.lista}`} className={CLASSE_VALOR} data-abrir-lista-valor>{texto}</Link>;
  }
  return (
    <button type="button" onClick={onAbrir} aria-label={`${rotulo}: ${texto}. Ver lançamentos`} title="Ver lançamentos"
      className={CLASSE_VALOR} data-abrir-valor>
      {texto}
    </button>
  );
}

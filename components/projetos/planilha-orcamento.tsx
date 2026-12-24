"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { ErroAoCarregar, PrimeiraVez } from "@/components/ui/sem-dado";
import { cn } from "@/lib/utils";
import { reais, textoNumero, totalItem, type Planilha } from "@/lib/projetos/planilha";
import { comEtapa, jaNaPlanilha, soMarcados, totalDosGrupos, type GrupoTrazido, type ItemNaPlanilha } from "@/lib/projetos/planilha-orcamento";
import type { ItensDoOrcamento } from "@/lib/projetos/planilha-orcamento-server";

const plural = (n: number) => `${n} ${n === 1 ? "item" : "itens"}`;

/**
 * D-52 — "Trazer do orçamento": a prévia dos itens do orçamento de origem, por grupo, com a escolha do que vem. O que já
 * está na planilha aparece marcado como tal e não vem de novo. Nada é gravado aqui: os itens vão para a grade.
 * D-67: no orçamento por pavimento, cada pavimento é um grupo com o subtotal dele; no custo, com a etapa que recebe o
 * material (proposta pelo nome, e a pessoa troca).
 */
export function TrazerDoOrcamento({ base, planilha, atuais, etapas, onFechar, onAplicar }: {
  base: string; planilha: Planilha; atuais: readonly ItemNaPlanilha[]; etapas: readonly { id: string; nome: string }[]; onFechar: () => void; onAplicar: (grupos: GrupoTrazido[]) => void;
}) {
  const [dados, setDados] = useState<ItensDoOrcamento | null>(null);
  const [erro, setErro] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(new Set());
  /** A etapa trocada na prévia, por grupo ("" = sem etapa) */
  const [trocadas, setTrocadas] = useState<Record<number, string>>({});
  const presentes = useMemo(() => (dados ? jaNaPlanilha(dados.grupos, atuais) : []), [dados, atuais]);

  useEffect(() => {
    let vale = true;
    fetch(`${base}/orcamento`, { cache: "no-store" }).then(async (r) => {
      const d = await r.json().catch(() => null);
      if (!vale) return;
      if (!r.ok) { setErro(d?.erro ?? "Tente de novo."); return; }
      const ja = jaNaPlanilha(d.grupos, atuais);
      setMarcados(new Set((d as ItensDoOrcamento).grupos.flatMap((g, gi) => g.itens.map((_, ii) => (ja[gi][ii] ? "" : `${gi}-${ii}`)).filter(Boolean))));
      setDados(d);
    }).catch(() => { if (vale) setErro("Sem conexão. Tente de novo."); });
    return () => { vale = false; };
  }, [base, tentativa]); // eslint-disable-line react-hooks/exhaustive-deps

  const escolhidos = dados ? soMarcados(dados.grupos.map((g, gi) => (trocadas[gi] === undefined ? g : comEtapa(g, trocadas[gi] || null))), marcados) : [];
  const n = escolhidos.reduce((s, g) => s + g.itens.length, 0);
  const novos = dados ? dados.grupos.reduce((s, g, gi) => s + g.itens.filter((_, ii) => !presentes[gi][ii]).length, 0) : 0;
  const fora = dados && planilha === "CONTRATO" ? Math.round((dados.totalOrcamento - dados.total) * 100) / 100 : 0;
  const alternar = (chaves: string[], ligar: boolean) => setMarcados((m) => { const s = new Set(m); for (const c of chaves) if (ligar) s.add(c); else s.delete(c); return s; });

  return (
    <Modal aberto onFechar={onFechar} titulo={dados ? `Trazer do orçamento ${dados.codigo}` : "Trazer do orçamento"} tamanho="lg">
      <div className="space-y-4" data-trazer-orcamento>
        {erro ? <ErroAoCarregar compacto oque="os itens do orçamento" motivo={erro} onTentar={() => { setErro(""); setTentativa((t) => t + 1); }} />
          : !dados ? <p className="text-sm text-ink-muted">Carregando…</p>
          : !dados.grupos.length ? <PrimeiraVez compacto frase={planilha === "CUSTO" ? "Nenhum produto nem despesa no orçamento." : "Nenhum item no orçamento."} />
          : (
            <>
              <p className="text-sm text-ink" data-resumo-orcamento>
                {novos === 0 ? "Todos os itens já estão na planilha."
                  : <><strong>{n}</strong> de {plural(novos)} · total <span className="tabular-nums">{reais(totalDosGrupos(escolhidos))}</span></>}
              </p>
              {Math.abs(fora) >= 0.01 && (
                <p className="flex items-start gap-2 text-sm text-atencao-texto bg-atencao-claro border border-atencao/20 rounded-lg px-3 py-2" data-fora-dos-itens>
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden /> {fora < 0 ? "Desconto" : "Imposto"} do orçamento fora dos itens: {reais(Math.abs(fora))}.
                </p>
              )}
              {planilha === "CUSTO" && <p className="text-xs text-ink-muted" data-nota-servicos>Serviços ficam de fora: a mão de obra entra por função.</p>}
              <div className="border border-surface-border rounded-lg divide-y divide-surface-border max-h-[50vh] overflow-y-auto">
                {dados.grupos.map((g, gi) => {
                  const livres = g.itens.map((_, ii) => `${gi}-${ii}`).filter((_, ii) => !presentes[gi][ii]);
                  const todos = livres.length > 0 && livres.every((k) => marcados.has(k));
                  return (
                    <section key={g.nome} data-grupo-orcamento={g.nome}>
                      <label className="flex items-center gap-2 px-3 py-2 bg-surface-alt text-sm font-semibold text-ink">
                        <input type="checkbox" checked={todos} disabled={!livres.length} onChange={(e) => alternar(livres, e.target.checked)} aria-label={`Todos de ${g.nome}`} data-todos-do-grupo={g.nome} />
                        <span className="flex-1">{g.nome}</span>
                        <span className="tabular-nums font-normal text-ink-muted">{plural(g.itens.length)}{g.pavimento !== undefined && <span data-subtotal-pavimento> · {reais(totalDosGrupos([g]))}</span>}</span>
                      </label>
                      {planilha === "CUSTO" && g.pavimento !== undefined && etapas.length > 0 && livres.length > 0 && (
                        <label className="flex items-center gap-2 px-3 py-2 text-sm text-ink-muted border-t border-surface-border">
                          <span className="shrink-0">Etapa</span>
                          <Select value={trocadas[gi] ?? g.itens[0]?.etapaId ?? ""} onChange={(e) => setTrocadas((t) => ({ ...t, [gi]: e.target.value }))} placeholder="Sem etapa" aria-label={`Etapa de ${g.nome}`} data-etapa-do-pavimento={g.nome}>
                            {etapas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
                          </Select>
                        </label>
                      )}
                      <ul>
                        {g.itens.map((i, ii) => {
                          const k = `${gi}-${ii}`, ja = presentes[gi][ii];
                          return (
                            <li key={k}>
                              <label className={cn("flex items-start gap-2 px-3 py-1.5 text-sm", ja ? "text-ink-muted" : "text-ink cursor-pointer hover:bg-surface-alt/40")} data-item-orcamento={k}>
                                <input type="checkbox" className="mt-0.5" checked={!ja && marcados.has(k)} disabled={ja} onChange={(e) => alternar([k], e.target.checked)} />
                                <span className="flex-1 min-w-0 break-words">
                                  {i.descricao}
                                  <span className="block text-xs text-ink-muted tabular-nums">
                                    {textoNumero(i.quantidade)}{i.unidade ? ` ${i.unidade}` : ""} × {reais(i.valorUnitario)}{i.ambiente && ` · ${i.ambiente}`}{ja && " · já na planilha"}
                                    {!ja && planilha === "CUSTO" && i.valorUnitario === 0 && <span className="text-atencao-texto"> · sem custo no cadastro</span>}
                                  </span>
                                </span>
                                <span className="tabular-nums shrink-0">{reais(totalItem(i))}</span>
                              </label>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  );
                })}
              </div>
            </>
          )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
          {!!dados?.grupos.length && <Button onClick={() => onAplicar(escolhidos)} disabled={!n} data-por-na-planilha>Pôr na planilha</Button>}
        </div>
      </div>
    </Modal>
  );
}

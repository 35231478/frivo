"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, PackageCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { ErroAoCarregar, PrimeiraVez } from "@/components/ui/sem-dado";
import { toast } from "@/components/ui/avisos";
import { cn } from "@/lib/utils";
import { lerNumero, textoNumero } from "@/lib/projetos/planilha";
import type { MateriaisDaEtapa } from "@/lib/projetos/separar-etapa-server";

const q = (n: number) => textoNumero(Math.round(n * 1000) / 1000, 3);
const dataCurta = (iso: string | null) => (iso ? ` · ${iso.slice(8, 10)}/${iso.slice(5, 7)}` : "");

/**
 * D-55 — "Separar etapa": todos os materiais da etapa numa janela, cada um com o que falta separar, o estoque e o que o
 * estoque não cobre. A quantidade vem pronta e pode mudar; o que ficar vazio não é separado.
 */
export function SepararEtapa({ projetoId, etapas, etapaInicial, onFechar, onSeparado }: {
  projetoId: string; etapas: readonly { id: string; nome: string }[]; etapaInicial: string; onFechar: () => void; onSeparado: () => void;
}) {
  const [etapaId, setEtapaId] = useState(etapaInicial || etapas[0]?.id || "");
  const [dados, setDados] = useState<MateriaisDaEtapa | null>(null);
  const [osId, setOsId] = useState("");
  const [qtds, setQtds] = useState<Record<string, string>>({});
  const [erroCarga, setErroCarga] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async (id: string, vale: () => boolean = () => true) => {
    setDados(null); setErroCarga(""); setErro("");
    const r = await fetch(`/api/projetos/${projetoId}/etapas/${id}/materiais`, { cache: "no-store" }).catch(() => null);
    const d = r ? await r.json().catch(() => null) : null;
    if (!vale()) return;
    if (!r?.ok || !d) { setErroCarga(d?.erro ?? "Sem conexão. Tente de novo."); return; }
    const m = d as MateriaisDaEtapa;
    setDados(m); setOsId(m.osAbertas[0]?.id ?? "");
    setQtds(Object.fromEntries(m.linhas.map((l) => [l.produtoId, l.sugerido > 0 ? q(l.sugerido) : ""])));
  }, [projetoId]);
  // Trocar de etapa depressa: só vale a resposta da última escolhida
  useEffect(() => { let vale = true; if (etapaId) void carregar(etapaId, () => vale); return () => { vale = false; }; }, [carregar, etapaId]);

  const valor = (id: string) => { const t = (qtds[id] ?? "").trim(); return t ? lerNumero(t) : 0; };
  const pendentes = (dados?.linhas ?? []).filter((l) => l.pendente > 0 && l.emEstoque !== null);
  const semSeparacao = (dados?.linhas ?? []).filter((l) => l.pendente > 0 && l.emEstoque === null);
  const erroDe = (l: (typeof pendentes)[number]) => { const v = valor(l.produtoId); return v === null || v < 0 ? "Quantidade inválida. Confira o campo." : v > l.pendente ? `Falta separar só ${q(l.pendente)} ${l.unidade}.` : null; };
  const itens = pendentes.filter((l) => (valor(l.produtoId) ?? 0) > 0);
  const comErro = pendentes.some((l) => !!erroDe(l));
  const faltam = pendentes.filter((l) => l.faltaNoEstoque > 0).length;

  async function separar() {
    if (salvando || !osId || !itens.length || comErro) return;
    setSalvando(true); setErro("");
    try {
      const r = await fetch(`/api/projetos/${projetoId}/etapas/${etapaId}/materiais`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ordemServicoId: osId, itens: itens.map((l) => ({ produtoId: l.produtoId, quantidade: valor(l.produtoId) })) }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) { setErro(d?.erro ?? "Não foi possível separar. Tente de novo."); return; }
      toast(`${d.separados} ${d.separados === 1 ? "material separado" : "materiais separados"} para a ${d.os.numero}.`);
      for (const a of d.avisos ?? []) toast(a, "info");
      onSeparado();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  return (
    <Modal aberto onFechar={onFechar} titulo="Separar material da etapa" tamanho="lg">
      <div className="space-y-4" data-separar-etapa>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FormField label="Etapa">
            <Select value={etapaId} onChange={(e) => setEtapaId(e.target.value)} data-etapa-separar>
              {etapas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
            </Select>
          </FormField>
          {!!dados?.osAbertas.length && (
            <FormField label="OS que leva o material">
              <Select value={osId} onChange={(e) => setOsId(e.target.value)} data-os-separar>
                {dados.osAbertas.map((o) => <option key={o.id} value={o.id}>{o.numero}{dataCurta(o.data)}</option>)}
              </Select>
            </FormField>
          )}
        </div>

        {erroCarga ? <ErroAoCarregar compacto oque="os materiais da etapa" motivo={erroCarga} onTentar={() => void carregar(etapaId)} />
          : !dados ? <p className="text-sm text-ink-muted">Carregando…</p>
          : !dados.linhas.length ? <PrimeiraVez compacto frase="Nenhum material previsto nesta etapa." texto="O material entra pela planilha de custo, com a etapa no item." />
          : (
            <>
              {!dados.osAbertas.length && (
                <p className="flex items-start gap-2 text-sm text-atencao-texto bg-atencao-claro border border-atencao/20 rounded-lg px-3 py-2" data-sem-os>
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden /> <span>A etapa não tem OS aberta. <Link href={`/projetos/${projetoId}?aba=os`} className="underline">Gerar as OS da obra</Link></span>
                </p>
              )}
              <p className="text-sm text-ink" data-resumo-separar>
                {!pendentes.length ? "Todo o material da etapa já está separado."
                  : <><strong>{itens.length}</strong> de {pendentes.length} {pendentes.length === 1 ? "material" : "materiais"} para separar{faltam > 0 && <span className="text-atencao-texto"> · {faltam} com falta no estoque</span>}</>}
              </p>
              {!!pendentes.length && (
                <ul className="border border-surface-border rounded-lg divide-y divide-surface-border max-h-[50vh] overflow-y-auto">
                  {pendentes.map((l) => (
                    <li key={l.produtoId} className="p-3 grid grid-cols-[1fr_7rem] gap-3 items-center" data-material-etapa={l.produtoId}>
                      <div className="min-w-0">
                        <p className="text-sm text-ink break-words">{l.descricao}</p>
                        <p className="text-xs text-ink-muted tabular-nums">Falta separar {q(l.pendente)} {l.unidade}{l.separado > 0 && ` · separado ${q(l.separado)}`} · em estoque {q(l.emEstoque ?? 0)}</p>
                        {l.faltaNoEstoque > 0 && <p className="text-xs font-semibold text-atencao-texto tabular-nums" data-falta-no-estoque>Falta no estoque: {q(l.faltaNoEstoque)} {l.unidade}</p>}
                      </div>
                      <div>
                        <Input inputMode="decimal" value={qtds[l.produtoId] ?? ""} onChange={(e) => { setErro(""); setQtds((x) => ({ ...x, [l.produtoId]: e.target.value.replace(/[^\d.,]/g, "") })); }}
                          aria-label={`Quantidade de ${l.descricao}`} aria-invalid={!!erroDe(l)} className={cn("text-right tabular-nums", erroDe(l) && "border-atrasado")} data-qtd-separar />
                        {erroDe(l) && <p className="text-xs text-atrasado-texto mt-0.5" data-erro-qtd>{erroDe(l)}</p>}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {!!semSeparacao.length && <p className="text-xs text-ink-muted break-words" data-sem-controle>Sem controle de estoque, não separados: {semSeparacao.map((l) => `${l.descricao} (${q(l.pendente)} ${l.unidade})`).join(" · ")}.</p>}
            </>
          )}
        {erro && <p role="alert" className="flex items-start gap-2 text-sm text-atrasado-texto" data-erro-separar><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden /> {erro}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button onClick={separar} loading={salvando} disabled={!osId || !itens.length || comErro} data-confirmar-separar-etapa><PackageCheck className="w-4 h-4" aria-hidden /> Separar</Button>
        </div>
      </div>
    </Modal>
  );
}

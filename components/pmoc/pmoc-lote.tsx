"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, RefreshCw, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { ErroAoCarregar } from "@/components/ui/sem-dado";
import { useSelecaoLinhas } from "@/components/listagem/selecao-linhas";
import { AvisoLocaisFora } from "@/components/contratos/locais-fora";
import { juntarLocaisFora, type ContratoComLocaisFora } from "@/lib/contratos/locais";
import { AvisoArtSemUso } from "@/components/arts/aviso-sem-uso";
import { chaveDoAlvo, type AvisoSemUso } from "@/lib/arts/sem-uso";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { dataBR } from "@/lib/pmoc";
import { foraDaPublicacao, foraDaRenovacao, type LinhaDoLote } from "@/lib/pmoc-renovacao";
import { plural } from "@/lib/texto/plural";

type Acao = "renovar" | "publicar";
const TEXTO = {
  renovar: { titulo: "Renovar PMOC", icone: RefreshCw, fazendo: "Renovando", botao: (n: number) => `Renovar ${plural(n, "plano", "planos")}`, feito: (n: number) => `${plural(n, "plano renovado", "planos renovados")}, em rascunho.` },
  publicar: { titulo: "Publicar PMOC", icone: Send, fazendo: "Publicando", botao: (n: number) => `Publicar ${plural(n, "plano", "planos")}`, feito: (n: number) => `${plural(n, "plano publicado", "planos publicados")}.` },
} as const;

/**
 * Vários planos de uma vez, na lista: "Renovar" cria a próxima vigência de cada um (em rascunho, com as datas e o nome que
 * o "Renovar" do plano propõe) e "Publicar" publica os rascunhos completos. Os que não podem ficam na janela, com o
 * motivo. Cada plano passa pela rota própria: a falha de um não desfaz os outros.
 */
export function LotePmoc() {
  const { selecionados, limpar } = useSelecaoLinhas();
  const { pode } = usePermissoes();
  const [janela, setJanela] = useState<{ acao: Acao; ids: string[] } | null>(null);
  const n = selecionados.size, podeRenovar = pode("pmoc", "criar"), podePublicar = pode("pmoc", "editar");
  if (typeof document === "undefined" || (!podeRenovar && !podePublicar)) return null;
  const abrir = (acao: Acao) => setJanela({ acao, ids: [...selecionados] });
  return createPortal(
    <>
      {n > 0 && (
        <div className="fixed z-40 inset-x-2 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 bottom-20 lg:bottom-6 sm:w-max" role="region" aria-label="Ações nos planos marcados" data-barra-lote-pmoc>
          <div className="rounded-card bg-white text-ink border border-surface-border shadow-elevated px-3 sm:px-4 py-2.5 flex items-center gap-2 sm:gap-3">
            <button type="button" onClick={limpar} className="alvo-44 p-1 rounded-md text-ink-muted hover:text-ink hover:bg-surface-page" aria-label="Limpar seleção" title="Limpar seleção"><X className="w-4 h-4" /></button>
            <p className="text-sm font-semibold tabular-nums whitespace-nowrap" data-contagem-lote>{plural(n, "marcado", "marcados")}</p>
            <div className="flex items-center gap-2 ml-auto">
              {podeRenovar && <Button size="sm" variant="outline" className="whitespace-nowrap" onClick={() => abrir("renovar")} data-lote-renovar><RefreshCw className="w-4 h-4" aria-hidden /> Renovar</Button>}
              {podePublicar && <Button size="sm" variant="outline" className="whitespace-nowrap" onClick={() => abrir("publicar")} data-lote-publicar><Send className="w-4 h-4" aria-hidden /> Publicar</Button>}
            </div>
          </div>
        </div>
      )}
      {janela && <JanelaLotePmoc {...janela} onFechar={(mudou) => { setJanela(null); if (mudou) limpar(); }} />}
    </>,
    document.body,
  );
}

export function JanelaLotePmoc({ acao, ids, onFechar }: { acao: Acao; ids: string[]; onFechar: (mudou: boolean) => void }) {
  const router = useRouter();
  const { pode } = usePermissoes();
  const [planos, setPlanos] = useState<LinhaDoLote[] | null>(null);
  const [erro, setErro] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const [andamento, setAndamento] = useState<number | null>(null);
  const [falhas, setFalhas] = useState<{ id: string; nome: string; motivo: string }[] | null>(null);
  const [mudou, setMudou] = useState(false);
  const [arts, setArts] = useState<AvisoSemUso[]>([]);
  const [locais, setLocais] = useState<ContratoComLocaisFora[]>([]);
  const lista = ids.join(",");
  useEffect(() => {
    let vivo = true;
    setErro("");
    fetch(`/api/pmocs/renovacao?ids=${encodeURIComponent(lista)}`, { cache: "no-store" })
      .then(async (r) => ({ ok: r.ok, d: await r.json().catch(() => null) }))
      .then(({ ok, d }) => { if (!vivo) return; if (ok && d?.planos) setPlanos(d.planos); else setErro(d?.erro ?? "Tente de novo."); })
      .catch(() => { if (vivo) setErro("Sem conexão. Tente de novo."); });
    return () => { vivo = false; };
  }, [lista, tentativa]);

  const t = TEXTO[acao], motivo = acao === "renovar" ? foraDaRenovacao : foraDaPublicacao;
  const vao = (planos ?? []).filter((p) => !motivo(p)), fora = (planos ?? []).filter((p) => motivo(p));
  const contratos = vao.flatMap((p) => (p.contratoAte ? [p.contratoAte] : []));
  const aplicando = andamento !== null;

  async function aplicar() {
    const ruins: { id: string; nome: string; motivo: string }[] = [], paradas = new Map<string, AvisoSemUso>(), fora: ContratoComLocaisFora[] = [];
    for (const [i, p] of vao.entries()) {
      setAndamento(i + 1);
      const r = await fetch(acao === "renovar" ? `/api/pmocs/${p.id}/renovacao` : "/api/pmocs/publicar", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(acao === "renovar" ? p.proposta : { pmocId: p.id }),
      }).catch(() => null);
      const d = await r?.json().catch(() => null);
      if (r?.ok) { for (const a of (d?.artsSemUso ?? []) as AvisoSemUso[]) paradas.set(chaveDoAlvo(a), a); fora.push(...((d?.locaisFora ?? []) as ContratoComLocaisFora[])); continue; }
      ruins.push({ id: p.id, nome: p.nome, motivo: d?.erro ?? "Sem conexão. Confira o plano antes de repetir." });
    }
    setAndamento(null);
    const feitos = vao.length - ruins.length;
    if (feitos) { setMudou(true); router.refresh(); toast(t.feito(feitos)); }
    // A ART que ficou sem plano nenhum, ou o local fora do contrato: a janela continua aberta com o aviso
    setArts([...paradas.values()]); setLocais(juntarLocaisFora(fora));
    if (ruins.length || paradas.size || fora.length) setFalhas(ruins); else onFechar(true);
  }

  const fechar = () => { if (!aplicando) onFechar(mudou); };
  return (
    <Modal aberto onFechar={fechar} tamanho="lg" titulo={t.titulo}>
      <div className="space-y-4 text-sm" data-janela-lote-pmoc={acao}>
        {!planos && !erro && <p className="flex items-center gap-2 text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando…</p>}
        {erro && <ErroAoCarregar compacto oque="os planos" motivo={erro} onTentar={() => setTentativa((x) => x + 1)} />}
        {falhas && <AvisoArtSemUso avisos={arts} podeEditar={pode("clientes", "editar")} comCliente />}
        {falhas && <AvisoLocaisFora contratos={locais} comCliente aoIncluir={(id) => setLocais((l) => l.filter((x) => x.contratoId !== id))} />}
        {falhas && falhas.length > 0 && (
          <ul className="space-y-1.5" data-falhas-lote>
            {falhas.map((f) => <li key={f.id}><Link href={`/pmoc/${f.id}`} className="font-semibold text-ink underline">{f.nome}</Link> <span className="text-atrasado-texto">{f.motivo}</span></li>)}
          </ul>
        )}
        {planos && !falhas && (
          <>
            {vao.length > 0 && (
              <ul className="divide-y divide-surface-border rounded-lg border border-surface-border max-h-[45vh] overflow-y-auto" data-planos-do-lote>
                {vao.map((p) => (
                  <li key={p.id} className="px-3 py-2 sm:flex sm:items-baseline sm:gap-3" data-plano-do-lote={p.id}>
                    <span className="block min-w-0 flex-1 font-semibold text-ink">{acao === "renovar" ? p.proposta.nome : p.nome}</span>
                    <span className="block text-ink-muted tabular-nums sm:text-right">
                      {dataBR((acao === "renovar" ? p.proposta : p.vigencia).dataInicio)} a {dataBR((acao === "renovar" ? p.proposta : p.vigencia).dataExpiracao)} · {plural(p.equipamentos, "equipamento", "equipamentos")}
                      {acao === "renovar" && p.novos > 0 && <span className="block text-xs text-atencao-texto" data-novos-do-lote>{plural(p.novos, "equipamento do local está", "equipamentos do local estão")} fora do plano</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {acao === "renovar" && contratos.length > 0 && (
              <p className="text-atencao-texto" data-contratos-do-lote>
                {contratos.length === 1 ? `O contrato ${contratos[0].numero} termina em ${dataBR(contratos[0].fim)}, antes da nova vigência.` : `${contratos.length} contratos terminam antes da nova vigência.`}
                {pode("contratos", "editar") && <> <a href="/contratos?status=VENCENDO" target="_blank" rel="noopener noreferrer" className="font-semibold underline">{contratos.length === 1 ? "Ver o contrato" : "Ver os contratos"}</a></>}
              </p>
            )}
            {fora.length > 0 && (
              <div data-fora-do-lote>
                <p className="font-semibold text-ink">{fora.length === 1 ? "1 plano fica como está" : `${fora.length} planos ficam como estão`}</p>
                <ul className="mt-1 max-h-40 overflow-y-auto text-ink-muted space-y-0.5">
                  {fora.map((p) => <li key={p.id}><Link href={`/pmoc/${p.renovacao && acao === "renovar" ? p.renovacao.id : p.id}`} className="underline hover:text-ink">{p.nome}</Link>: {motivo(p)}</li>)}
                </ul>
              </div>
            )}
          </>
        )}
        <div className="flex justify-end gap-2 pt-2 border-t border-surface-border">
          <Button type="button" variant="secondary" onClick={fechar} disabled={aplicando}>{falhas ? "Fechar" : "Cancelar"}</Button>
          {!falhas && planos && vao.length > 0 && (
            <Button type="button" onClick={aplicar} loading={aplicando} data-confirmar-lote-pmoc>
              {aplicando ? `${t.fazendo} ${andamento} de ${vao.length}` : <><t.icone className="w-4 h-4" aria-hidden /> {t.botao(vao.length)}</>}
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}

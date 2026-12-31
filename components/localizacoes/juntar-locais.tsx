"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { ErroAoCarregar, PrimeiraVez } from "@/components/ui/sem-dado";
import type { LocalDeOutroCliente, ParEmDobro } from "@/lib/clientes/locais-em-dobro-server";

const n = (q: number) => `${q} ${q === 1 ? "local" : "locais"}`;

/**
 * Juntar locais em dobro: o Principal criado com o cliente e o mesmo endereço cadastrado de novo. A prévia mostra o que
 * cada um tem e quem fica; só os marcados se juntam. Nada é apagado: o local que sai fica inativo.
 */
export function JuntarLocais({ aberto, onFechar }: { aberto: boolean; onFechar: () => void }) {
  const router = useRouter();
  const [pares, setPares] = useState<ParEmDobro[] | null>(null);
  const [deOutro, setDeOutro] = useState<LocalDeOutroCliente[]>([]);
  const [falha, setFalha] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const [erro, setErro] = useState("");
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(new Set());
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    let vale = true;
    setPares(null); setErro(""); setFalha("");
    fetch("/api/unidades/em-dobro", { cache: "no-store" })
      .then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.erro); return d as { pares: ParEmDobro[]; deOutro?: LocalDeOutroCliente[] }; })
      .then(({ pares: ps, deOutro: outros }) => { if (vale) { setPares(ps); setDeOutro(outros ?? []); setMarcados(new Set(ps.filter((p) => p.fica).map((p) => p.id))); } })
      .catch((e: Error) => { if (vale) setFalha(e.message || "Tente de novo."); });
    return () => { vale = false; };
  }, [aberto, tentativa]);

  const juntaveis = (pares ?? []).filter((p) => p.fica), travados = (pares ?? []).filter((p) => !p.fica);
  const alternar = (id: string) => setMarcados((s) => { const x = new Set(s); if (!x.delete(id)) x.add(id); return x; });

  async function juntar() {
    setSalvando(true); setErro("");
    try {
      const r = await fetch("/api/unidades/em-dobro", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: [...marcados] }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível juntar. Tente de novo."); return; }
      toast(`${n(d.juntados)} em dobro ${d.juntados === 1 ? "resolvido" : "resolvidos"}.`);
      if (d.naoJuntados) toast(`${n(d.naoJuntados)} em uso desde a prévia: sem mudança.`, "erro");
      onFechar();
      router.refresh();
    } catch {
      setErro("Sem conexão. Tente de novo.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Juntar locais em dobro" tamanho="media">
      <div className="space-y-4" data-juntar-locais>
        <p className="text-sm text-ink-muted">Locais com o mesmo endereço do Principal do cliente.</p>
        {erro && <p role="alert" className="text-sm text-atrasado-texto">{erro}</p>}
        {falha && <ErroAoCarregar compacto oque="os locais em dobro" motivo={falha} onTentar={() => setTentativa((x) => x + 1)} />}
        {!pares && !falha && <p className="text-sm text-ink-muted" role="status">Carregando…</p>}
        {pares?.length === 0 && <PrimeiraVez compacto frase="Nenhum local em dobro." data-sem-dobro />}
        {juntaveis.length > 0 && (
          <ul className="rounded-card border border-surface-border divide-y divide-surface-linha" data-pares>
            {juntaveis.map((p) => (
              <li key={p.id}>
                <label className="flex items-start gap-3 px-3 py-3 cursor-pointer" data-par={p.id}>
                  <input type="checkbox" className="mt-1 accent-primary-600" checked={marcados.has(p.id)} onChange={() => alternar(p.id)} />
                  <span className="min-w-0 text-sm">
                    <span className="block font-semibold text-ink">{p.cliente}</span>
                    <span className="block text-xs text-ink-muted">{p.endereco}</span>
                    <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-ink">
                      <Lado l={p.principal} /> <span aria-hidden>+</span> <Lado l={p.outro} /> <ArrowRight className="w-4 h-4 text-ink-muted" aria-label="vira" /> <strong data-fica>{p.fica}</strong>
                    </span>
                    {p.contratos.length > 0 && <span className="mt-1 block text-ink" data-passa-contrato>{p.contratos.length === 1 ? "O contrato" : "Os contratos"} {p.contratos.join(", ")} {p.contratos.length === 1 ? "passa" : "passam"} para {p.fica}.</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
        {travados.length > 0 && (
          <section className="space-y-2" data-pares-travados>
            <h3 className="text-sm font-semibold text-ink">Os dois em uso: ficam como estão</h3>
            <ul className="rounded-card border border-surface-border divide-y divide-surface-linha">
              {travados.map((p) => (
                <li key={p.id} className="px-3 py-2.5 text-sm">
                  <a href={`/clientes/${p.clienteId}`} className="font-medium text-primary-700 hover:underline">{p.cliente}</a>
                  <span className="mt-0.5 flex flex-wrap gap-x-2 text-ink"><Lado l={p.principal} abre /> <span aria-hidden>+</span> <Lado l={p.outro} abre /></span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {juntaveis.length > 0 && <p className="text-xs text-ink-muted">O outro local fica inativo. Nada é apagado.</p>}
        {deOutro.length > 0 && (
          <section className="space-y-2" data-de-outro-cliente>
            <h3 className="text-sm font-semibold text-ink">Conferir: o nome parece de outro cliente</h3>
            <ul className="rounded-card border border-surface-border divide-y divide-surface-linha">
              {deOutro.map((l) => (
                <li key={l.id} className="px-3 py-2.5 text-sm text-ink" data-local-de-outro={l.id}>
                  <a href={`/localizacoes/${l.id}`} className="font-medium text-primary-700 hover:underline">{l.nome}</a>
                  <span className="block text-xs text-ink-muted">Cadastrado em {l.cliente}</span>
                  <span className="block text-xs text-ink-muted">Nome {l.igual ? "igual" : "quase igual"} ao cliente <a href={`/clientes/${l.parece.id}`} className="text-primary-700 hover:underline">{l.parece.nome}</a></span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onFechar}>{pares?.length && juntaveis.length ? "Cancelar" : "Fechar"}</Button>
          {juntaveis.length > 0 && <Button type="button" onClick={() => void juntar()} disabled={!marcados.size || salvando} data-confirmar-juntar>{salvando ? "Juntando…" : `Juntar (${marcados.size})`}</Button>}
        </div>
      </div>
    </Modal>
  );
}

const Lado = ({ l, abre }: { l: { id: string; nome: string; usos: string[] }; abre?: boolean }) => (
  <span>{abre ? <a href={`/localizacoes/${l.id}`} className="hover:underline">{l.nome}</a> : l.nome} <span className="text-xs text-ink-muted">({l.usos.length ? l.usos.join(", ") : "sem registros"})</span></span>
);

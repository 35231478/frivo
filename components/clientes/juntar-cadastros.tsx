"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, ArrowRight, Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { toast } from "@/components/ui/avisos";
import { ClienteCombobox } from "@/components/ui/cliente-combobox";
import { cn } from "@/lib/utils";
import { idDoAvulso } from "@/lib/clientes/perfis";
import type { PreviaJuncao } from "@/lib/clientes/juntar";

interface Lado { chave: string; nome: string; detalhe?: string }

async function pedir(corpo: object): Promise<{ previa?: PreviaJuncao; erro?: string }> {
  const r = await fetch("/api/cadastros-perfis/juntar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }).catch(() => null);
  const j = await r?.json().catch(() => null);
  return r?.ok && j?.previa ? { previa: j.previa } : { erro: j?.erro ?? "Não foi possível juntar os cadastros. Tente de novo." };
}

/**
 * Juntar dois cadastros: escolher qual fica, conferir a prévia (o que passa, o que completa, o que é diferente) e
 * confirmar. `outro` vazio (da ficha): a janela pede o outro cadastro antes.
 */
export function JuntarCadastros({ este, outro: outroInicial, onFechar, aoJuntar }: { este: Lado; outro?: Lado; onFechar: () => void; aoJuntar: (fica: string) => void }) {
  const [outro, setOutro] = useState<Lado | null>(outroInicial ?? null);
  // Entre um cliente e um cadastro só de fornecedor, fica o cliente
  const [fica, setFica] = useState(() => (idDoAvulso(este.chave) && outroInicial && !idDoAvulso(outroInicial.chave) ? outroInicial.chave : este.chave));
  const [previa, setPrevia] = useState<PreviaJuncao | null>(null);
  const [erro, setErro] = useState("");
  const [gravando, setGravando] = useState(false);
  const sai = outro && (fica === este.chave ? outro.chave : este.chave);

  useEffect(() => {
    setPrevia(null); setErro("");
    if (!sai) return;
    let vivo = true;
    void pedir({ fica, sai }).then((r) => { if (!vivo) return; if (r.previa) setPrevia(r.previa); else setErro(r.erro!); });
    return () => { vivo = false; };
  }, [fica, sai]);

  async function juntar() {
    if (!sai || gravando) return;
    setGravando(true);
    const r = await pedir({ fica, sai, confirmar: true });
    setGravando(false);
    if (!r.previa) { setErro(r.erro!); return; }
    toast(`${r.previa.sai.nome} juntado a ${r.previa.fica.nome}.`);
    aoJuntar(fica);
  }

  const lados = outro ? [este, outro] : [];
  const travado = lados.some((l) => idDoAvulso(l.chave)) && lados.some((l) => !idDoAvulso(l.chave));
  return (
    <Modal aberto onFechar={onFechar} titulo="Juntar cadastros" tamanho="media">
      <div className="space-y-4" data-juntar-cadastros>
        {!outroInicial && (
          <div>
            <p className="text-sm font-medium text-ink mb-1">Outro cadastro de {este.nome}</p>
            <ClienteCombobox value={outro?.chave ?? ""} excluirId={este.chave} semCriar soDoTipo placeholder="Pesquisar cadastro"
              onChange={(id, c) => { setOutro(id ? { chave: id, nome: c?.nomeFantasia || c?.nome || "Outro cadastro", detalhe: c?.cpfCnpj ?? undefined } : null); setFica(este.chave); }} />
          </div>
        )}
        {outro && (
          <fieldset>
            <legend className="flex items-center gap-1 text-sm font-medium text-ink mb-1.5">Cadastro que fica <Dica rotulo="Cadastro que fica" texto="Tudo do outro passa para ele. O outro fica inativo e vazio, com o registro da junção no histórico." /></legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {lados.map((l) => (
                <label key={l.chave} className={cn("flex items-start gap-2 rounded-lg border px-3 py-2.5 min-h-[44px] text-sm", fica === l.chave ? "border-acento bg-acento-claro" : "border-surface-border", travado ? "cursor-not-allowed" : "cursor-pointer")}>
                  <input type="radio" name="cadastro-que-fica" className="mt-0.5 accent-acento" checked={fica === l.chave} disabled={travado || gravando} onChange={() => setFica(l.chave)} data-fica={l.chave} />
                  <span className="min-w-0"><span className="block font-medium text-ink break-words">{l.nome}</span>{l.detalhe && <span className="block text-xs text-ink-muted break-words">{l.detalhe}</span>}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {erro && <p role="alert" className="text-sm text-atrasado bg-atrasado-claro border border-atrasado/20 rounded-lg px-3 py-2" data-erro-juntar>{erro}</p>}
        {sai && !previa && !erro && <p className="flex items-center gap-2 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Calculando a prévia…</p>}
        {previa && <Previa p={previa} />}

        <div className="flex gap-2 justify-end">
          <Button type="button" variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button type="button" onClick={juntar} disabled={!previa} loading={gravando} data-confirmar-juntar>Juntar cadastros</Button>
        </div>
      </div>
    </Modal>
  );
}

function Previa({ p }: { p: PreviaJuncao }) {
  const titulo = "text-sm font-semibold text-ink mb-1.5";
  return (
    <div className="space-y-4" data-previa-juntar>
      <p className="flex flex-wrap items-center gap-2 text-sm text-ink"><span className="break-words">{p.sai.nome}</span><ArrowRight className="w-4 h-4 text-ink-muted shrink-0" aria-hidden /><strong className="break-words">{p.fica.nome}</strong></p>
      <section>
        <h3 className={titulo}>O que passa</h3>
        {p.movimentos.length === 0 ? <p className="text-sm text-ink-muted">Nenhum registro no outro cadastro.</p> : (
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 text-sm">
            {p.movimentos.map((m) => <li key={m.id} className="flex justify-between gap-3 border-b border-surface-linha py-1.5" data-movimento={m.id}><span className="text-ink first-letter:uppercase">{m.rotulo}</span><span className="tabular-nums font-medium text-ink">{m.n.toLocaleString("pt-BR")}</span></li>)}
          </ul>
        )}
      </section>
      {p.completados.length > 0 && (
        <section>
          <h3 className={titulo}>Completa o cadastro que fica</h3>
          <dl className="text-sm">{p.completados.map((c) => <div key={c.campo} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 py-1 border-b border-surface-linha" data-completa={c.campo}><dt className="text-ink-muted">{c.rotulo}</dt><dd className="text-ink break-words whitespace-pre-wrap">{c.valor}</dd></div>)}</dl>
        </section>
      )}
      {p.diferentes.length > 0 && (
        <section>
          <h3 className={cn(titulo, "flex items-center gap-1")}>Diferente nos dois <Dica rotulo="Diferente nos dois" texto="Fica o dado do cadastro que fica. O do outro vai para o histórico." /></h3>
          <ul className="text-sm">{p.diferentes.map((d) => (
            <li key={d.campo} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 py-1 border-b border-surface-linha" data-diferente={d.campo}>
              <span className="text-ink-muted">{d.rotulo}</span><span className="min-w-0 break-words"><span className="text-ink">{d.fica}</span><span className="block text-xs text-ink-muted">No outro: {d.sai}</span></span>
            </li>
          ))}</ul>
        </section>
      )}
      <div className="rounded-lg border border-atencao/30 bg-atencao-claro px-3 py-2 text-sm text-atencao-texto flex gap-2" data-avisos-juntar>
        <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />
        <ul className="space-y-1">
          <li>A junção não se desfaz pela tela. {p.sai.nome} fica inativo e vazio.</li>
          {p.avisos.map((a) => <li key={a}>{a}</li>)}
        </ul>
      </div>
    </div>
  );
}

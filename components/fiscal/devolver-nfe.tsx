"use client";

/**
 * Gerar NF-e de devolução, a partir da nota emitida (central › menu da nota). Vem com tudo o que ainda dá para devolver;
 * a pessoa diminui o que não voltou e informa o CFOP de entrada de cada item (o usual aparece ao lado). É nota de entrada, com número próprio. A venda, a cobrança e o estoque não mudam.
 * Só homologação (sandbox do PlugNotas).
 */
import { aVista } from "@/components/ui/a-vista";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/avisos";
import { formatarMoeda } from "@/lib/utils";
import { aguardandoNfe } from "@/lib/nfe/nota-nfe";
import { erroDoCfop } from "@/lib/nfe/devolucao-nfe";
import type { PropostaDevolucao } from "@/lib/nfe/devolucao-nfe-server";
import { ErroAoCarregar } from "@/components/ui/sem-dado";
import { totalDaConta } from "@/lib/arredondar";
import { numeroDigitado } from "@/lib/forms/erros";
import { LinkSePode } from "@/components/ui/link-se-pode";

const qtd = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 4 });
const lerQtd = (t: string) => (t.trim() === "" ? 0 : numeroDigitado(t) ?? NaN);
const CONSULTAS = 4;
const ESPERA_MS = 2000;

export function DevolverNfe({ notaId, rotulo, onFechar, onPronto }: { notaId: string; rotulo: string; onFechar: () => void; onPronto: () => void }) {
  const [dados, setDados] = useState<PropostaDevolucao | null>(null);
  const [textos, setTextos] = useState<Record<number, string>>({});
  const [cfops, setCfops] = useState<Record<number, string>>({});
  const [erro, setErro] = useState("");
  const [erroCarga, setErroCarga] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const [enviando, setEnviando] = useState(false);
  const url = `/api/fiscal/nfe/${encodeURIComponent(notaId)}/devolucao`;

  useEffect(() => {
    let vivo = true;
    setErroCarga("");
    fetch(url, { cache: "no-store" }).then(async (r) => {
      const d = await r.json().catch(() => ({}));
      if (!vivo) return;
      if (!r.ok) { setErroCarga(d.erro ?? "Não foi possível abrir a nota. Tente de novo."); return; }
      setDados(d);
      setTextos(Object.fromEntries((d as PropostaDevolucao).itens.map((i) => [i.ordem, qtd(i.disponivel)])));
    }).catch(() => { if (vivo) setErroCarga("Sem conexão. Tente de novo."); });
    return () => { vivo = false; };
  }, [url, tentativa]);

  const itens = dados?.itens ?? [];
  const passa = (i: PropostaDevolucao["itens"][number]) => { const v = lerQtd(textos[i.ordem] ?? ""); return !Number.isFinite(v) || v < 0 || v > i.disponivel; };
  const total = itens.reduce((s, i) => { const v = lerQtd(textos[i.ordem] ?? ""); return s + (Number.isFinite(v) ? totalDaConta(v, i.valorUnitario) : 0); }, 0);
  const semCfop = (i: PropostaDevolucao["itens"][number]) => lerQtd(textos[i.ordem] ?? "") > 0 && !!erroDoCfop(i.cfopVenda, cfops[i.ordem]);
  const pronto = !!dados && !dados.pendencias.length && total > 0 && !itens.some(passa) && !itens.some(semCfop);

  async function emitir() {
    setEnviando(true); setErro("");
    try {
      const r = await fetch(url, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itens: itens.map((i) => ({ ordem: i.ordem, quantidade: lerQtd(textos[i.ordem] ?? ""), cfop: cfops[i.ordem] ?? null })).filter((i) => i.quantidade > 0) }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.nota) { setErro(d.erro ?? "Não foi possível emitir. Tente de novo."); return; }
      let nota = d.nota as { id: string; status: string; motivo: string | null };
      // O sandbox responde em segundos: pergunta algumas vezes antes de devolver a tela
      for (let i = 0; i < CONSULTAS && aguardandoNfe(nota.status); i++) {
        await new Promise((ok) => setTimeout(ok, ESPERA_MS));
        const c = await fetch(`/api/fiscal/nfe/${encodeURIComponent(nota.id)}`, { cache: "no-store" }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
        if (c?.nota) nota = c.nota;
      }
      if (nota.status === "CONCLUIDO") toast("NF-e de devolução emitida.");
      else if (aguardandoNfe(nota.status)) toast("Devolução enviada. Aguardando a SEFAZ.");
      else toast(`A devolução ficou com falha. ${nota.motivo ?? ""}`.trim(), "erro");
      onPronto();
    } catch { setErro("Sem conexão. Confira a lista antes de emitir de novo."); } finally { setEnviando(false); }
  }

  return (
    <Modal aberto onFechar={enviando ? () => {} : onFechar} titulo={`NF-e de devolução da ${rotulo}`} tamanho="lg">
      <div className="space-y-4" data-devolver-nfe>
        <span className="inline-flex rounded-full bg-atencao-claro text-atencao-texto text-xs font-semibold px-2.5 py-1">Homologação: sem valor fiscal</span>
        {!dados && erroCarga && <ErroAoCarregar compacto oque="a nota" motivo={erroCarga} onTentar={() => setTentativa((n) => n + 1)} data-erro-devolucao />}
        {!dados && !erroCarga && <p className="text-sm text-ink-muted flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" aria-hidden />Abrindo a nota</p>}
        {dados && (
          <>
            {dados.pendencias.length > 0 && (
              <ul className="rounded-lg bg-atencao-claro text-atencao-texto text-sm px-3 py-2 space-y-1" data-pendencias-devolucao>
                {dados.pendencias.map((p, i) => <li key={i}>{p.texto}{p.link && <> <LinkSePode semAcesso={null} href={p.link} className="font-semibold underline">{p.rotuloLink ?? "Abrir"}</LinkSePode></>}</li>)}
              </ul>
            )}
            <p className="text-sm text-ink">{dados.nota.cliente}</p>
            <ul className="divide-y divide-surface-border border-y border-surface-border">
              {itens.map((i) => (
                <li key={i.ordem} className="py-2.5 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-3" data-item-devolucao={i.ordem}>
                  <div className="min-w-0">
                    <p className="text-sm text-ink truncate" title={i.descricao}>{i.descricao}</p>
                    <p className="text-xs text-ink-muted tabular-nums">
                      {qtd(i.quantidade)} × {formatarMoeda(i.valorUnitario)}{i.devolvida > 0 ? ` · já devolvido ${qtd(i.devolvida)}` : ""}
                    </p>
                    {passa(i) && <p className="text-xs text-atrasado-texto">Até {qtd(i.disponivel)}</p>}
                  </div>
                  <div className="flex items-start gap-2 shrink-0">
                    <div className="w-28">
                      <label className="block text-xs text-ink-muted mb-1" htmlFor={`cfop-${i.ordem}`}>CFOP de entrada <span className="text-atrasado-texto">*</span></label>
                      <Input id={`cfop-${i.ordem}`} inputMode="numeric" maxLength={4} value={cfops[i.ordem] ?? ""} disabled={i.disponivel <= 0 || enviando} data-cfop
                        onChange={(e) => setCfops((c) => ({ ...c, [i.ordem]: e.target.value.replace(/\D/g, "") }))} className="tabular-nums" />
                      <p className="text-xs text-ink-muted mt-1" data-cfop-usual>Venda {i.cfopVenda}{i.cfopUsual ? `, usual ${i.cfopUsual}` : ""}</p>
                    </div>
                    <div className="w-20">
                      <label className="block text-xs text-ink-muted mb-1" htmlFor={`qtd-${i.ordem}`}>Quantidade</label>
                      <Input id={`qtd-${i.ordem}`} inputMode="decimal" value={textos[i.ordem] ?? ""} onChange={(e) => setTextos((t) => ({ ...t, [i.ordem]: e.target.value }))}
                        disabled={i.disponivel <= 0 || enviando} data-qtd className="text-right tabular-nums" />
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            <div className="flex items-center justify-between text-sm">
              <span className="text-ink-muted">Produtos devolvidos</span>
              <span className="font-semibold text-ink tabular-nums" data-total-devolucao>{formatarMoeda(total)}</span>
            </div>
            <p className="text-xs text-ink-muted">A venda, a cobrança e o estoque não mudam.</p>
          </>
        )}
        {erro && <div ref={aVista} role="alert" className="bg-atrasado-claro text-atrasado-texto text-sm rounded-lg px-3 py-2" data-erro-devolucao>{erro}</div>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onFechar} disabled={enviando}>Voltar</Button>
          <Button onClick={emitir} loading={enviando} disabled={!pronto} data-acao="emitir-devolucao">Emitir devolução</Button>
        </div>
      </div>
    </Modal>
  );
}

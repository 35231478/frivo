"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Columns2, History, Loader2, RotateCcw } from "lucide-react";
import { cn, formatarDataHora, formatarMoeda } from "@/lib/utils";
import { confirmar, toast } from "@/components/ui/avisos";
import { Dica } from "@/components/ui/dica";
import { Modal } from "@/components/ui/modal";
import { ErroAoCarregar, PrimeiraVez } from "@/components/ui/sem-dado";
import type { CampoDaLinha, Comparacao, LinhaDaVersao, ParDeLinhas, Situacao } from "@/lib/orcamentos/comparar-versoes";

/**
 * As versões do orçamento, na aba Histórico de toda empresa (com ou sem o módulo Frivo IA): guardar com um nome, comparar
 * duas lado a lado e restaurar enquanto está em rascunho. O orçamento já enviado guarda sozinho a que o cliente recebeu.
 */

interface Versao { id: string; numero: number; nome: string; totalGeral: number; criadoEm: string; criadoPor: string | null }
interface Estado { rascunho: boolean; versoes: Versao[] }

const FALHA = "Não foi possível concluir agora. Tente de novo.";

async function lerJson(r: Response) {
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(typeof d?.erro === "string" ? d.erro : FALHA), { precoTabela: !!d?.precoTabela });
  return d;
}
const enviar = async (url: string, corpo: unknown) =>
  lerJson(await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }));
const mensagem = (e: unknown) => (e instanceof Error ? e.message : FALHA);

const BOTAO = "inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-lg border border-surface-border px-3 text-sm font-semibold text-ink hover:bg-surface-alt disabled:opacity-60";

export function VersoesDoOrcamento({ orcamentoId, podeEditar }: { orcamentoId: string; podeEditar: boolean }) {
  const router = useRouter();
  const base = `/api/orcamentos/${orcamentoId}/versoes`;
  const [estado, setEstado] = useState<Estado | null>(null);
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [nome, setNome] = useState<string | null>(null);
  const [comparando, setComparando] = useState<string | null>(null);
  /** A versão que mexe no preço da tabela do cliente pede o motivo */
  const [pedeMotivo, setPedeMotivo] = useState<Versao | null>(null);
  const [motivo, setMotivo] = useState("");

  const carregar = useCallback(async () => {
    try {
      const d = await lerJson(await fetch(base));
      setEstado({ rascunho: !!d.rascunho, versoes: d.versoes ?? [] });
      setErroCarga(null);
    } catch (e) { setErroCarga(mensagem(e)); }
  }, [base]);
  useEffect(() => { void carregar(); }, [carregar]);

  async function guardar() {
    const texto = (nome ?? "").trim();
    if (!texto || ocupado) return;
    setOcupado(true); setErro(null);
    try {
      await enviar(base, { nome: texto });
      setNome(null);
      toast("Versão guardada.");
      await carregar();
    } catch (e) { setErro(mensagem(e)); } finally { setOcupado(false); }
  }

  async function restaurar(v: Versao, porque?: string) {
    if (!porque && !(await confirmar({ titulo: `Restaurar a versão ${v.numero}`, mensagem: `Os itens e o desconto voltam a ser os de "${v.nome}". A versão atual fica guardada.`, confirmarTexto: "Restaurar" }))) return;
    setOcupado(true); setErro(null);
    try {
      await enviar(`${base}/${v.id}`, porque ? { motivoPrecoTabela: porque } : {});
      setPedeMotivo(null); setMotivo("");
      toast(`Versão ${v.numero} restaurada.`);
      router.refresh();
      await carregar();
    } catch (e) {
      setErro(mensagem(e));
      if ((e as { precoTabela?: boolean }).precoTabela) setPedeMotivo(v);
    } finally { setOcupado(false); }
  }

  if (erroCarga) return <ErroAoCarregar compacto oque="as versões" motivo={erroCarga} onTentar={() => void carregar()} />;

  return (
    <section className="space-y-3" aria-labelledby="titulo-versoes-orcamento" data-versoes-do-orcamento>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="titulo-versoes-orcamento" className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-ink-muted">
          Versões <Dica rotulo="Versões" texto="Itens, valores e desconto guardados em um momento. O orçamento enviado que volta a rascunho guarda sozinho a versão que o cliente recebeu." />
        </h2>
        {podeEditar && nome === null && estado && (
          <button type="button" onClick={() => setNome("")} disabled={ocupado} data-guardar-versao className={BOTAO}>
            <History className="w-4 h-4" aria-hidden /> Guardar versão
          </button>
        )}
      </div>

      {nome !== null && (
        <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void guardar(); }}>
          <input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} autoFocus placeholder="Ex.: com cassete" aria-label="Nome da versão"
            data-nome-versao className="input-base min-w-0 flex-1 basis-48" />
          <button type="submit" disabled={ocupado || !nome.trim()} className="btn-primary min-h-11 sm:min-h-9">Guardar</button>
          <button type="button" onClick={() => setNome(null)} className={BOTAO}>Cancelar</button>
        </form>
      )}
      {erro && <p className="text-sm text-atrasado" role="alert" data-erro-versoes>{erro}</p>}
      {pedeMotivo && (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (motivo.trim()) void restaurar(pedeMotivo, motivo.trim()); }}>
          <label className="min-w-0 flex-1 basis-60 text-sm text-ink-muted">
            Motivo para mudar o preço da tabela do cliente
            <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} autoFocus data-motivo-versao className="input-base mt-1" />
          </label>
          <button type="submit" disabled={ocupado || !motivo.trim()} className="btn-primary min-h-11 sm:min-h-9">Restaurar</button>
          <button type="button" onClick={() => { setPedeMotivo(null); setErro(null); }} className={BOTAO}>Cancelar</button>
        </form>
      )}

      {!estado ? (
        <p className="flex items-center gap-2 text-sm text-ink-muted" role="status"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando</p>
      ) : estado.versoes.length === 0 ? (
        <PrimeiraVez compacto frase="Nenhuma versão guardada." />
      ) : (
        <ul className="divide-y divide-surface-border rounded-xl border border-surface-border">
          {estado.versoes.map((v) => (
            <li key={v.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5" data-versao={v.numero}>
              <div className="min-w-0 flex-1 basis-60">
                <p className="text-sm text-ink [overflow-wrap:anywhere]"><span className="font-semibold">V{v.numero}</span> · {v.nome}</p>
                <p className="text-xs text-ink-muted tabular-nums">{formatarDataHora(v.criadoEm)}{v.criadoPor ? ` · ${v.criadoPor}` : ""}</p>
              </div>
              <span className="text-sm font-semibold text-ink tabular-nums">{formatarMoeda(v.totalGeral)}</span>
              <div className="flex gap-2">
                <button type="button" onClick={() => setComparando(v.id)} aria-label={`Comparar a versão ${v.numero}`} data-comparar-versao className={BOTAO}>
                  <Columns2 className="w-4 h-4" aria-hidden /> Comparar
                </button>
                {podeEditar && estado.rascunho && (
                  <button type="button" onClick={() => void restaurar(v)} disabled={ocupado} aria-label={`Restaurar a versão ${v.numero}`} data-restaurar-versao className={BOTAO}>
                    <RotateCcw className="w-4 h-4" aria-hidden /> Restaurar
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {estado && comparando && <CompararVersoes base={base} versoes={estado.versoes} inicial={comparando} onFechar={() => setComparando(null)} />}
    </section>
  );
}

const SITUACAO: Record<Situacao, { rotulo: string; classe: string }> = {
  ENTROU: { rotulo: "Entrou", classe: "bg-ok-claro text-ok" },
  SAIU: { rotulo: "Saiu", classe: "bg-atrasado-claro text-atrasado" },
  MUDOU: { rotulo: "Mudou", classe: "bg-atencao-claro text-atencao" },
  IGUAL: { rotulo: "Igual", classe: "bg-surface-alt text-ink-muted" },
};
const COLUNAS = "md:grid md:grid-cols-[5rem_minmax(0,1fr)_minmax(0,1fr)] md:gap-x-4";

/** Duas versões lado a lado. No celular, as duas ficam uma embaixo da outra dentro de cada item */
function CompararVersoes({ base, versoes, inicial, onFechar }: { base: string; versoes: Versao[]; inicial: string; onFechar: () => void }) {
  const [de, setDe] = useState(inicial);
  const [para, setPara] = useState("atual");
  const [todas, setTodas] = useState(false);
  const [dados, setDados] = useState<Comparacao | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(async (vale: () => boolean = () => true) => {
    setDados(null); setErro(null);
    try {
      const d = await lerJson(await fetch(`${base}/comparar?de=${encodeURIComponent(de)}&para=${encodeURIComponent(para)}`));
      if (vale()) setDados(d);
    } catch (e) { if (vale()) setErro(mensagem(e)); }
  }, [base, de, para]);
  useEffect(() => {
    // Trocar de versão com a anterior ainda a caminho: só a última resposta vale
    let vale = true;
    void carregar(() => vale);
    return () => { vale = false; };
  }, [carregar]);

  const nome = (id: string) => { const v = versoes.find((x) => x.id === id); return v ? `V${v.numero} · ${v.nome}` : "Versão atual"; };
  const escolha = (rotulo: string, valor: string, trocar: (v: string) => void) => (
    <label className="min-w-0 text-xs font-semibold text-ink-muted">
      {rotulo}
      <select value={valor} onChange={(e) => trocar(e.target.value)} className="input-base select-seta mt-1 pr-9 font-normal" data-comparar={rotulo.toLowerCase()}>
        <option value="atual">Versão atual</option>
        {versoes.map((v) => <option key={v.id} value={v.id}>{nome(v.id)}</option>)}
      </select>
    </label>
  );
  const pares = dados?.pares.filter((p) => todas || p.situacao !== "IGUAL") ?? [];
  const dif = dados ? dados.totalPara - dados.totalDe : 0;
  const sinal = dif > 0 ? "+" : dif < 0 ? "−" : "";

  return (
    <Modal aberto onFechar={onFechar} titulo="Comparar versões" tamanho="grande">
      <div className="space-y-4" data-comparacao>
        <div className="grid gap-3 sm:grid-cols-2">{escolha("De", de, setDe)}{escolha("Para", para, setPara)}</div>
        {erro ? <ErroAoCarregar compacto oque="a comparação" motivo={erro} onTentar={() => void carregar()} />
          : !dados ? <p className="flex items-center gap-2 text-sm text-ink-muted" role="status"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando</p> : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <p className="text-sm text-ink" data-total-diferenca>
                Diferença no total: <strong className="tabular-nums">{sinal}{formatarMoeda(Math.abs(dif))}</strong>
              </p>
              <label className="inline-flex min-h-11 items-center gap-2 text-sm text-ink">
                <input type="checkbox" checked={todas} onChange={(e) => setTodas(e.target.checked)} data-comparar-todas className="h-4 w-4" /> Mostrar itens iguais
              </label>
            </div>
            {pares.length === 0 ? <p className="text-sm text-ink-muted" data-sem-diferenca>Nenhum item mudou.</p> : (
              <div className="rounded-xl border border-surface-border">
                <div className={cn(COLUNAS, "hidden border-b border-surface-border px-3 py-2 text-xs font-semibold text-ink-muted")} aria-hidden>
                  <span>Situação</span><span className="truncate">{nome(de)}</span><span className="truncate">{nome(para)}</span>
                </div>
                <ul className="divide-y divide-surface-border">{pares.map((p, i) => <LinhaComparada key={i} par={p} />)}</ul>
              </div>
            )}
            <dl className="rounded-xl border border-surface-border px-3 py-2 text-sm" data-resumo-comparado>
              {[...dados.resumo, { rotulo: "Total", de: dados.totalDe, para: dados.totalPara }].map((r) => (
                <div key={r.rotulo} className={cn("grid grid-cols-2 gap-x-4 py-1.5 tabular-nums md:grid-cols-[minmax(0,1fr)_9rem_9rem] md:py-1", r.rotulo === "Total" && "border-t border-surface-border font-semibold")} data-resumo={r.rotulo}>
                  <dt className="col-span-2 text-ink [overflow-wrap:anywhere] md:col-span-1">{r.rotulo}</dt>
                  <dd className="text-right text-ink-muted">{formatarMoeda(r.de)}</dd>
                  <dd className={cn("text-right", r.de !== r.para ? "font-semibold text-ink" : "text-ink-muted")}>{formatarMoeda(r.para)}</dd>
                </div>
              ))}
            </dl>
          </>
        )}
      </div>
    </Modal>
  );
}

function LinhaComparada({ par }: { par: ParDeLinhas }) {
  const s = SITUACAO[par.situacao];
  return (
    <li className={cn(COLUNAS, "space-y-2 px-3 py-2.5 md:space-y-0")} data-par={par.situacao}>
      <div><span className={cn("inline-block rounded-full px-2 py-0.5 text-xs font-semibold", s.classe)}>{s.rotulo}</span></div>
      <Lado rotulo="De" linha={par.de} mudou={[]} />
      <Lado rotulo="Para" linha={par.para} mudou={par.mudou} />
    </li>
  );
}

/** Um lado do item; o que mudou fica em destaque no lado "Para" */
function Lado({ rotulo, linha, mudou }: { rotulo: "De" | "Para"; linha: LinhaDaVersao | null; mudou: CampoDaLinha[] }) {
  const forte = (c: CampoDaLinha) => (mudou.includes(c) ? "font-semibold text-ink underline decoration-atencao decoration-2 underline-offset-2" : undefined);
  return (
    <div className="min-w-0 text-sm" data-lado={rotulo.toLowerCase()}>
      <span className="text-xs text-ink-subtle md:sr-only">{rotulo}: </span>
      {!linha ? <span className="text-ink-subtle">—</span> : (
        <>
          <span className={cn("text-ink [overflow-wrap:anywhere]", forte("descricao"))}>{linha.descricao}</span>
          {linha.grupo && <span className={cn("block text-xs text-ink-muted [overflow-wrap:anywhere]", forte("grupo"))}>{linha.grupo}</span>}
          {linha.observacao && <span className={cn("block text-xs text-ink-muted [overflow-wrap:anywhere]", forte("observacao"))}>{linha.observacao}</span>}
          {linha.equipamentos && <span className={cn("block text-xs text-ink-muted [overflow-wrap:anywhere]", forte("equipamentos"))}>{linha.equipamentos}</span>}
          <span className="block text-xs text-ink-muted tabular-nums">
            <span className={forte("quantidade")}>{linha.quantidade.toLocaleString("pt-BR")}</span> × <span className={forte("valorUnitario")}>{formatarMoeda(linha.valorUnitario)}</span>
            {" = "}<span className={forte("valorTotal")}>{formatarMoeda(linha.valorTotal)}</span>
          </span>
        </>
      )}
    </div>
  );
}

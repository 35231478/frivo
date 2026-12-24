"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, History, Loader2, RotateCcw, Send, Undo2 } from "lucide-react";
import { cn, formatarDataHora, formatarMoeda } from "@/lib/utils";
import { confirmar, toast } from "@/components/ui/avisos";
import { PEDIDO_MAX, type LadoDaLinha, type MantidaPrevia, type MudancaPrevia } from "@/lib/ia/orcamento/ajuste";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

/**
 * FRIVO IA, FASE 3 (itens 6 e 7) — a aba "Ajustes" do "Elaborar com a IA": a pessoa pede a mudança em texto livre
 * ("margem 30%", "versão sem elétrica"), vê ANTES o que vai mudar (cada linha e o total), aplica ou descarta, desfaz
 * o último e restaura qualquer versão. Quem vê custo também vê a margem que fecha, com a base de cada número.
 * O orçamento continua em rascunho: nada vai ao cliente daqui.
 */

interface Previa {
  entendido: string; nomeVersao: string | null; mudancas: MudancaPrevia[]; mantidas: MantidaPrevia[];
  totalAntes: number; totalDepois: number; margemUsada: number | null; baseHistorico: number | null; naoDa: string | null;
}
interface Ajuste { id: string; pedido: string; status: string; criadoEm: string; aplicadoEm: string | null; previa: Previa; podeDesfazer: boolean }
interface Versao { id: string; numero: number; nome: string; origem: string; totalGeral: number; criadoEm: string; criadoPor: string | null }
interface GrupoMargem { grupo: "cliente" | "tipo" | "empresa"; rotulo: string; base: number; frase: string; fecha: { baixa: number; mediana: number; alta: number } | null }
interface Estado { disponivel: boolean; rascunho: boolean; ajustes: Ajuste[]; versoes: Versao[]; margemQueFecha: GrupoMargem[] | null }

const EXEMPLOS = ["Trocar as condensadoras por outra marca", "Margem 30%", "Versão sem elétrica", "Margem que costuma fechar"];

const STATUS: Record<string, { rotulo: string; classe: string }> = {
  PROPOSTO: { rotulo: "Prévia", classe: "bg-atencao-claro text-atencao" },
  APLICADO: { rotulo: "Aplicado", classe: "bg-ok-claro text-ok" },
  DESFEITO: { rotulo: "Desfeito", classe: "bg-surface-alt text-ink-muted" },
};
const ROTULO_GRUPO: Record<GrupoMargem["grupo"], string> = { cliente: "Cliente", tipo: "Tipo de serviço", empresa: "Empresa" };

async function lerJson(r: Response) {
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(typeof d?.erro === "string" ? d.erro : "Não foi possível concluir agora. Tente de novo.") as Error & { precoTabela?: boolean };
    e.precoTabela = !!d?.precoTabela;
    throw e;
  }
  return d;
}

function Valor({ lado }: { lado: LadoDaLinha }) {
  return <span className="tabular-nums">{lado.quantidade.toLocaleString("pt-BR")} × {formatarMoeda(lado.valorUnitario)}</span>;
}

function LinhaMudanca({ m }: { m: MudancaPrevia }) {
  return (
    <li className="py-1.5 text-sm" data-mudanca-ajuste={m.acao}>
      <div className="flex items-start gap-2">
        <span className="mt-0.5 shrink-0 rounded bg-surface-alt px-1.5 text-[11px] font-semibold text-ink-muted">{m.ref}</span>
        <div className="min-w-0 flex-1">
          {m.depois && m.depois.descricao !== m.antes.descricao ? (
            <p className="break-words"><span className="text-ink-muted line-through">{m.antes.descricao}</span> <ArrowRight className="inline w-3.5 h-3.5" aria-label="passa a ser" /> {m.depois.descricao}</p>
          ) : (
            <p className={cn("break-words", !m.depois && "text-ink-muted line-through")}>{m.antes.descricao}</p>
          )}
          <p className="text-xs text-ink-muted">
            {m.depois ? <><Valor lado={m.antes} /> <ArrowRight className="inline w-3 h-3" aria-label="para" /> <Valor lado={m.depois} /></> : "Sai do orçamento"}
          </p>
        </div>
      </div>
    </li>
  );
}

function CartaoAjuste({ a, podeEditar, rascunho, ocupado, aoDecidir }: {
  a: Ajuste; podeEditar: boolean; rascunho: boolean; ocupado: boolean;
  aoDecidir: (a: Ajuste, acao: "aplicar" | "descartar" | "desfazer", motivo?: string) => Promise<"ok" | "motivo" | "erro">;
}) {
  const [pedeMotivo, setPedeMotivo] = useState(false);
  const [motivo, setMotivo] = useState("");
  const p = a.previa;
  const dif = p.totalDepois - p.totalAntes;
  const st = STATUS[a.status] ?? STATUS.PROPOSTO;
  const decidir = async (acao: "aplicar" | "desfazer") => {
    const r = await aoDecidir(a, acao, pedeMotivo ? motivo : undefined);
    if (r === "motivo") setPedeMotivo(true);
  };
  return (
    <article className="rounded-xl border border-surface-border p-3 space-y-2" data-ajuste-ia={a.status}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-semibold text-ink break-words" data-pedido-ajuste>{a.pedido}</p>
        <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold", st.classe)}>{st.rotulo}</span>
      </div>
      {p.entendido && <p className="text-sm text-ink-muted break-words">{p.entendido}</p>}
      <ul className="divide-y divide-surface-border" aria-label="O que muda">
        {p.mudancas.map((m) => <LinhaMudanca key={m.ref} m={m} />)}
      </ul>
      {p.mantidas.length > 0 && (
        <ul className="space-y-0.5" aria-label="O que fica como está" data-mantidas-ajuste>
          {p.mantidas.map((m) => (
            <li key={m.ref} className="text-xs text-ink-muted break-words"><span className="font-semibold">{m.ref}</span> {m.descricao}: {m.motivo}</li>
          ))}
        </ul>
      )}
      {p.margemUsada != null && (
        <p className="text-xs text-ink-muted" data-margem-usada>
          Margem de {p.margemUsada.toLocaleString("pt-BR")}% sobre o preço{p.baseHistorico ? `, a que fecha em ${p.baseHistorico} orçamentos` : ""}
        </p>
      )}
      <p className="text-sm" data-total-ajuste>
        Total <span className="tabular-nums">{formatarMoeda(p.totalAntes)}</span> <ArrowRight className="inline w-3.5 h-3.5" aria-label="para" />{" "}
        <strong className="tabular-nums">{formatarMoeda(p.totalDepois)}</strong>{" "}
        <span className={cn("tabular-nums text-xs", dif < 0 ? "text-atrasado" : "text-ok")}>({dif >= 0 ? "+" : "−"}{formatarMoeda(Math.abs(dif))})</span>
      </p>
      {pedeMotivo && (
        <label className="block text-xs text-ink-muted">
          Motivo para mudar o preço da tabela do cliente
          <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} data-motivo-ajuste
            className="mt-1 w-full rounded-lg border border-surface-border px-2.5 py-1.5 text-sm text-ink" />
        </label>
      )}
      {podeEditar && rascunho && a.status === "PROPOSTO" && (
        <div className="space-y-1">
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={ocupado} onClick={() => decidir("aplicar")} data-aplicar-ajuste
              className="inline-flex h-9 items-center rounded-lg bg-primary-600 px-3 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-60">
              Aplicar no orçamento
            </button>
            <button type="button" disabled={ocupado} onClick={() => aoDecidir(a, "descartar")} data-descartar-ajuste
              className="inline-flex h-9 items-center rounded-lg border border-surface-border px-3 text-sm font-semibold text-ink hover:bg-surface-alt disabled:opacity-60">
              Descartar
            </button>
          </div>
          <p className="text-xs text-ink-muted">A versão de agora fica guardada. O orçamento segue em rascunho.</p>
        </div>
      )}
      {podeEditar && a.podeDesfazer && (
        <button type="button" disabled={ocupado} onClick={() => decidir("desfazer")} data-desfazer-ajuste
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-surface-border px-3 text-sm font-semibold text-ink hover:bg-surface-alt disabled:opacity-60">
          <Undo2 className="w-4 h-4" aria-hidden /> Desfazer
        </button>
      )}
    </article>
  );
}

export function AjustesDoOrcamento({ orcamentoId, podeEditar }: { orcamentoId: string; podeEditar: boolean }) {
  const router = useRouter();
  const [estado, setEstado] = useState<Estado | null>(null);
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const [pedido, setPedido] = useState("");
  const [pensando, setPensando] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [nomeVersao, setNomeVersao] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    try {
      const d = await lerJson(await fetch(`/api/orcamentos/${orcamentoId}/ia/ajustes`));
      setEstado({ disponivel: !!d.disponivel, rascunho: !!d.rascunho, ajustes: d.ajustes ?? [], versoes: d.versoes ?? [], margemQueFecha: d.margemQueFecha ?? null });
      setErroCarga(null);
    } catch (e) {
      setErroCarga(e instanceof Error ? e.message : "Não foi possível abrir. Tente de novo.");
    }
  }, [orcamentoId]);
  useEffect(() => { carregar(); }, [carregar]);

  async function pedir(texto: string) {
    const t = texto.trim();
    if (!t || pensando) return;
    setPensando(t); setErro(null);
    try {
      const d = await lerJson(await fetch(`/api/orcamentos/${orcamentoId}/ia/ajustes`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pedido: t }),
      }));
      setEstado((s) => (s ? { ...s, ajustes: [d.ajuste, ...s.ajustes] } : s));
      setPedido("");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível concluir agora. Tente de novo.");
    } finally {
      setPensando(null);
    }
  }

  async function decidir(a: Ajuste, acao: "aplicar" | "descartar" | "desfazer", motivo?: string): Promise<"ok" | "motivo" | "erro"> {
    if (acao === "desfazer" && !(await confirmar({ titulo: "Desfazer o ajuste", mensagem: "As linhas voltam a ser as de antes do ajuste.", confirmarTexto: "Desfazer" }))) return "erro";
    setOcupado(true); setErro(null);
    try {
      await lerJson(await fetch(`/api/orcamentos/${orcamentoId}/ia/ajustes/${a.id}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao, ...(motivo ? { motivoPrecoTabela: motivo } : {}) }),
      }));
      if (acao !== "descartar") {
        toast(acao === "aplicar" ? "Ajuste aplicado no orçamento." : "Ajuste desfeito.");
        router.refresh();
      }
      await carregar();
      return "ok";
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível concluir agora. Tente de novo.");
      return (e as { precoTabela?: boolean }).precoTabela ? "motivo" : "erro";
    } finally {
      setOcupado(false);
    }
  }

  async function guardar() {
    const nome = (nomeVersao ?? "").trim();
    if (!nome) return;
    setOcupado(true); setErro(null);
    try {
      await lerJson(await fetch(`/api/orcamentos/${orcamentoId}/ia/versoes`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome }),
      }));
      setNomeVersao(null);
      toast("Versão guardada.");
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível concluir agora. Tente de novo.");
    } finally {
      setOcupado(false);
    }
  }

  async function restaurar(v: Versao) {
    if (!(await confirmar({ titulo: `Restaurar a versão ${v.numero}`, mensagem: `As linhas voltam a ser as de "${v.nome}". A versão de agora fica guardada.`, confirmarTexto: "Restaurar" }))) return;
    setOcupado(true); setErro(null);
    try {
      await lerJson(await fetch(`/api/orcamentos/${orcamentoId}/ia/versoes/${v.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }));
      toast(`Versão ${v.numero} restaurada.`);
      router.refresh();
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível concluir agora. Tente de novo.");
    } finally {
      setOcupado(false);
    }
  }

  if (erroCarga) return <ErroAoCarregar compacto oque="os ajustes" motivo={erroCarga} onTentar={() => void carregar()} />;
  if (!estado) return <p className="flex items-center gap-2 text-sm text-ink-muted" role="status"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando</p>;
  const podePedir = podeEditar && estado.rascunho && estado.disponivel && !pensando;

  return (
    <div className="space-y-5" data-ajustes-ia>
      {podeEditar && (
        <section className="space-y-2" aria-label="Pedir um ajuste">
          {!estado.rascunho && <p className="text-sm text-ink-muted" role="status" data-ajuste-so-rascunho>Só orçamento em rascunho recebe ajuste.</p>}
          {estado.rascunho && !estado.disponivel && <p className="text-sm text-ink-muted" role="status">Ajustes indisponíveis no momento. As versões continuam aqui.</p>}
          <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (podePedir) pedir(pedido); }}>
            <textarea value={pedido} onChange={(e) => setPedido(e.target.value)} rows={2} maxLength={PEDIDO_MAX} disabled={!podePedir && !pensando}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }}
              placeholder="Peça um ajuste, ex.: margem 30%" aria-label="Ajuste do orçamento" data-pedido-campo-ajuste
              className="flex-1 min-w-0 max-h-32 rounded-2xl border border-surface-border px-3.5 py-2.5 text-[15px] resize-none placeholder:text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/40 disabled:bg-surface-alt" />
            <button type="submit" disabled={!podePedir || !pedido.trim()} aria-label="Pedir ajuste" data-pedir-ajuste
              className="h-11 w-11 shrink-0 inline-flex items-center justify-center rounded-full bg-primary-600 text-white hover:bg-primary-700 disabled:opacity-50">
              <Send className="w-4 h-4" aria-hidden />
            </button>
          </form>
          <div className="flex flex-wrap gap-1.5" data-exemplos-ajuste>
            {EXEMPLOS.map((x) => (
              <button key={x} type="button" disabled={!podePedir} onClick={() => pedir(x)}
                className="rounded-full border border-surface-border px-2.5 py-1 text-xs text-ink hover:bg-surface-alt disabled:opacity-50">{x}</button>
            ))}
          </div>
          <p className="text-xs text-ink-muted">Primeiro a prévia; o orçamento só muda ao aplicar.</p>
        </section>
      )}

      {pensando && (
        <p className="flex items-center gap-2 text-sm text-ink-muted" role="status" data-pensando-ajuste>
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Calculando a prévia de “{pensando.slice(0, 60)}”
        </p>
      )}
      {erro && (
        <p className="flex items-start gap-1.5 text-sm text-atrasado" role="alert" data-erro-ajuste>
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden /> {erro}
        </p>
      )}

      {estado.ajustes.length > 0 && (
        <section className="space-y-3" aria-label="Ajustes pedidos">
          {estado.ajustes.map((a) => (
            <CartaoAjuste key={a.id} a={a} podeEditar={podeEditar} rascunho={estado.rascunho} ocupado={ocupado} aoDecidir={decidir} />
          ))}
        </section>
      )}

      {estado.margemQueFecha && (
        <section className="space-y-2" aria-labelledby="titulo-margem-fecha" data-margem-que-fecha>
          <h3 id="titulo-margem-fecha" className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Margem que fecha</h3>
          <ul className="space-y-1.5">
            {estado.margemQueFecha.map((g) => (
              <li key={`${g.grupo}-${g.rotulo}`} className="text-sm" data-grupo-margem={g.grupo} data-suficiente={g.fecha ? "sim" : "nao"}>
                <span className="font-semibold text-ink">{ROTULO_GRUPO[g.grupo]}{g.grupo === "empresa" ? "" : `: ${g.rotulo}`}</span>
                <span className="block text-xs text-ink-muted">{g.frase}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-ink-muted">Aprovados e recusados dos últimos 24 meses, com custo conhecido.</p>
        </section>
      )}

      <section className="space-y-2" aria-labelledby="titulo-versoes" data-versoes-orcamento>
        <div className="flex items-center justify-between gap-2">
          <h3 id="titulo-versoes" className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Versões ({estado.versoes.length})</h3>
          {podeEditar && nomeVersao === null && (
            <button type="button" onClick={() => setNomeVersao("")} disabled={ocupado} data-guardar-versao
              className="inline-flex items-center gap-1 text-sm font-semibold text-primary-700 hover:underline disabled:opacity-60">
              <History className="w-4 h-4" aria-hidden /> Guardar versão
            </button>
          )}
        </div>
        {nomeVersao !== null && (
          <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); guardar(); }}>
            <input value={nomeVersao} onChange={(e) => setNomeVersao(e.target.value)} maxLength={80} autoFocus placeholder="Nome da versão"
              aria-label="Nome da versão" data-nome-versao className="flex-1 min-w-0 rounded-lg border border-surface-border px-2.5 py-1.5 text-sm" />
            <button type="submit" disabled={ocupado || !nomeVersao.trim()} className="h-9 rounded-lg bg-primary-600 px-3 text-sm font-semibold text-white disabled:opacity-60">Guardar</button>
            <button type="button" onClick={() => setNomeVersao(null)} className="h-9 rounded-lg px-2 text-sm text-ink-muted hover:text-ink">Cancelar</button>
          </form>
        )}
        {estado.versoes.length === 0 ? (
          <PrimeiraVez compacto frase="Nenhuma versão guardada." texto="Cada ajuste aplicado guarda a de antes." />
        ) : (
          <ul className="divide-y divide-surface-border rounded-xl border border-surface-border">
            {estado.versoes.map((v) => (
              <li key={v.id} className="flex items-center gap-2 px-3 py-2" data-versao={v.numero}>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-ink break-words"><span className="font-semibold">V{v.numero}</span> · {v.nome}</p>
                  <p className="text-xs text-ink-muted tabular-nums">{formatarMoeda(v.totalGeral)} · {formatarDataHora(v.criadoEm)}{v.criadoPor ? ` · ${v.criadoPor}` : ""}</p>
                </div>
                {podeEditar && estado.rascunho && (
                  <button type="button" onClick={() => restaurar(v)} disabled={ocupado} aria-label={`Restaurar a versão ${v.numero}`} data-restaurar-versao
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-sm font-semibold text-primary-700 hover:bg-primary-50 disabled:opacity-60">
                    <RotateCcw className="w-4 h-4" aria-hidden /> Restaurar
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

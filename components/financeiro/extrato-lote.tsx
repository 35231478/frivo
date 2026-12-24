"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftRight, CalendarCheck, CalendarClock, CalendarX, CheckCircle2, ChevronUp, Layers, Loader2, RotateCcw, XCircle } from "lucide-react";
import { useMenuTeclado } from "@/components/ui/menu-teclado";
import { cn, formatarMoeda } from "@/lib/utils";
import { chaveHojeBR } from "@/lib/fuso";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { InputData } from "@/components/ui/input-data";
import { Dica } from "@/components/ui/dica";
import { CampoContaBancaria } from "@/components/financeiro/campo-conta-bancaria";
import {
  ACOES_LOTE_EXTRATO, ROTULO_LOTE_EXTRATO, motivoPedidoExtratoInvalido, resumoLoteExtrato, type AcaoLoteExtrato,
} from "@/lib/financeiro/extrato-acoes";

/**
 * "Ações em lote" do extrato (PR F5), na ordem do Conta Azul: Definir como quitado, Definir como em aberto, Marcar
 * como agendado, Desmarcar como agendado, Alterar data prevista, Alterar conta. Cada uma abre um modal com o
 * formulário e o resumo antes de confirmar (quantos entram e quantos ficam de fora, com o motivo), pelas mesmas
 * regras do servidor (lib/financeiro/extrato-acoes). O mesmo desenho do lote das listas de receber e pagar
 * (components/financeiro/acoes-lote).
 */
export interface LinhaLote { id: string; numero: string; valor: number; contaBancariaId?: string | null }

const ICONE: Record<AcaoLoteExtrato, React.ComponentType<{ className?: string }>> = {
  quitar: CheckCircle2, abrir: RotateCcw, agendar: CalendarCheck, desagendar: CalendarX, data: CalendarClock, conta: ArrowLeftRight,
};
const unidade = (n: number) => (n === 1 ? "lançamento" : "lançamentos");

/**
 * `paraBaixo`: na barra do topo da tabela (como no Conta Azul) o menu abre para baixo; na barra que flutua embaixo
 * (celular), para cima. Sem nada marcado o botão fica apagado, com o motivo.
 */
export function ExtratoLote({ linhas, podeReceber, onConcluido, paraBaixo }: { linhas: LinhaLote[]; podeReceber: boolean; onConcluido: () => void; paraBaixo?: boolean }) {
  const [aberto, setAberto] = useState(false);
  const [acao, setAcao] = useState<AcaoLoteExtrato | null>(null);
  const caixa = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  useMenuTeclado(caixa, botao, aberto, () => setAberto(false));
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (!caixa.current?.contains(e.target as Node)) setAberto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("mousedown", fora); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", esc); };
  }, [aberto]);
  const n = linhas.length;
  return (
    <div ref={caixa} className="relative">
      <button ref={botao} type="button" onClick={() => setAberto((v) => !v)} aria-haspopup="menu" aria-expanded={aberto} data-acoes-lote
        disabled={n === 0} title={n === 0 ? "Selecione os lançamentos" : undefined}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink bg-white border border-surface-border hover:bg-surface-page px-3 py-2 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed">
        <Layers className="w-4 h-4" /> Ações em lote <ChevronUp className={cn("w-3.5 h-3.5 transition-transform", aberto !== !!paraBaixo && "rotate-180")} />
      </button>
      {aberto && n > 0 && (
        <div role="menu" data-menu-lote
          className={cn("absolute w-60 bg-white border border-surface-border rounded-lg shadow-card-hover py-1 text-left z-10", paraBaixo ? "top-full mt-2 left-0" : "bottom-full mb-2 right-0")}>
          {ACOES_LOTE_EXTRATO.map((a) => {
            const Icone = ICONE[a];
            return (
              <button key={a} type="button" role="menuitem" onClick={() => { setAberto(false); setAcao(a); }} data-acao-lote={a}
                className="flex items-center gap-2 w-full px-3 py-2 text-sm text-ink hover:bg-surface-alt">
                <Icone className="w-3.5 h-3.5" /> {ROTULO_LOTE_EXTRATO[a].rotulo}
              </button>
            );
          })}
        </div>
      )}
      <Modal aberto={!!acao} onFechar={() => setAcao(null)} titulo={acao ? `${ROTULO_LOTE_EXTRATO[acao].rotulo}: ${n} ${unidade(n)}` : ""}>
        {acao && <ExecucaoLoteExtrato linhas={linhas} acao={acao} podeReceber={podeReceber} onFechar={(mudou) => { setAcao(null); if (mudou) onConcluido(); }} />}
      </Modal>
    </div>
  );
}

interface Resultado { feitas: { id: string; numero: string; detalhe: string }[]; ignoradas: { id: string; numero: string; motivo: string }[] }

function Ignoradas({ itens }: { itens: { id: string; numero: string; motivo: string }[] }) {
  if (!itens.length) return null;
  return (
    <div className="rounded-lg border border-surface-border" data-ignoradas>
      <p className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-ink-muted border-b border-surface-border bg-surface-alt/60">Ficam de fora</p>
      <ul className="divide-y divide-surface-border max-h-56 overflow-y-auto">
        {itens.map((i) => (
          <li key={i.id} className="px-3 py-1.5 text-sm flex flex-wrap gap-x-2" data-ignorada={i.id}>
            {i.numero && <span className="font-mono text-xs text-ink-muted pt-0.5">{i.numero}</span>}<span className="text-ink flex-1 min-w-0">{i.motivo}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ExecucaoLoteExtrato({ linhas, acao, podeReceber, onFechar }: { linhas: LinhaLote[]; acao: AcaoLoteExtrato; podeReceber: boolean; onFechar: (mudou: boolean) => void }) {
  const rot = ROTULO_LOTE_EXTRATO[acao];
  const [etapa, setEtapa] = useState<"form" | "enviando" | "resultado">("form");
  const [data, setData] = useState(acao === "quitar" ? chaveHojeBR() : "");
  const [contaBancariaId, setContaBancariaId] = useState("");
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [resultado, setResultado] = useState<Resultado | null>(null);

  const pedido = { data, contaBancariaId: contaBancariaId || null, motivo };
  const invalido = motivoPedidoExtratoInvalido(acao, pedido);
  const resumo = useMemo(() => resumoLoteExtrato(acao, linhas, podeReceber, contaBancariaId || null), [acao, linhas, podeReceber, contaBancariaId]);
  const nE = resumo.elegiveis.length, nI = resumo.ignoradas.length;

  async function confirmar() {
    if (invalido) { setErro(invalido); return; }
    setErro(""); setEtapa("enviando");
    try {
      const r = await fetch("/api/financeiro/extrato/lote", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          acao, linhas: resumo.elegiveis.map((l) => l.id),
          ...((acao === "quitar" || acao === "data") && { data }),
          ...((acao === "quitar" || acao === "conta") && { contaBancariaId: contaBancariaId || null }),
          ...(acao === "abrir" && { motivo: motivo.trim() }),
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível concluir. Tente de novo."); setEtapa("form"); return; }
      // As que a tela já deixou de fora entram no resultado, com o motivo
      const foraDaTela = resumo.ignoradas.map((i) => ({ id: i.id, numero: i.numero, motivo: i.motivo! }));
      setResultado({ feitas: d.feitas ?? [], ignoradas: [...foraDaTela, ...(d.ignoradas ?? [])] }); setEtapa("resultado");
    } catch {
      setErro("Sem conexão. Confira o extrato antes de tentar de novo."); setEtapa("form");
    }
  }

  if (etapa === "resultado" && resultado) {
    const f = resultado.feitas.length, i = resultado.ignoradas.length;
    return (
      <div className="space-y-4" data-resultado-lote>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <span className="flex items-center gap-1.5 font-semibold text-success-700" data-feitas><CheckCircle2 className="w-4 h-4" /> {f} {unidade(f)} {f === 1 ? rot.feito[0] : rot.feito[1]}</span>
          <span className={cn("flex items-center gap-1.5 font-semibold", i ? "text-atencao-texto" : "text-ink-muted")} data-ignoradas-n><XCircle className="w-4 h-4" /> {i} de fora</span>
        </div>
        {f > 0 && (
          <ul className="text-xs text-ink-muted max-h-40 overflow-y-auto space-y-0.5" data-feitas-lista>
            {resultado.feitas.map((x) => <li key={x.id}><span className="font-mono">{x.numero}</span> · {x.detalhe}</li>)}
          </ul>
        )}
        <Ignoradas itens={resultado.ignoradas} />
        <div className="flex justify-end"><Button onClick={() => onFechar(f > 0)} data-fechar-lote>Fechar</Button></div>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-form-lote={acao}>
      {erro && <div role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2" data-erro-lote>{erro}</div>}

      {acao === "quitar" && (
        <>
          <p className="text-sm text-ink-muted">
            Quita pelo que falta em cada lançamento.{" "}
            <Dica rotulo="Definir como quitado" texto="Receitas viram recebidas e despesas, pagas, na data escolhida. Cada uma pode voltar para em aberto pelo estorno." />
          </p>
          <FormField label="Data" required><InputData value={data} onChange={setData} aria-label="Data" /></FormField>
          {/* Conta obrigatória (pergunta 7): sem escolha, vale a de cada lançamento; o que não tem fica de fora, com o motivo */}
          <CampoContaBancaria lado="pagar" valor={contaBancariaId} onChange={setContaBancariaId} rotulo="Conta" vazio="A de cada lançamento" />
        </>
      )}
      {acao === "abrir" && (
        <>
          <p className="text-sm text-ink-muted">
            O recebimento ou o pagamento é estornado e o lançamento volta para em aberto.{" "}
            <Dica rotulo="Definir como em aberto" texto="O estorno fica no histórico da conta, com o motivo e quem fez." />
          </p>
          <FormField label="Motivo" required><Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} maxLength={500} aria-label="Motivo" data-motivo-lote /></FormField>
        </>
      )}
      {(acao === "agendar" || acao === "desagendar") && (
        <p className="text-sm text-ink-muted" data-texto-agendado>
          {acao === "agendar" ? "Marca a despesa como agendada no banco: no Contas a pagar, a situação mostra Agendado até ela ser paga." : "Tira a marca de agendado da despesa."}{" "}
          <Dica rotulo={ROTULO_LOTE_EXTRATO[acao].rotulo} texto="Só a despesa em aberto, como no lote de Contas a pagar. Não mexe em saldo, situação de pagamento nem nos cards." />
        </p>
      )}
      {acao === "data" && (
        <FormField label="Nova data prevista" required><InputData value={data} onChange={setData} aria-label="Nova data prevista" /></FormField>
      )}
      {acao === "conta" && (
        <CampoContaBancaria lado="pagar" valor={contaBancariaId} onChange={setContaBancariaId} rotulo="Nova conta" />
      )}

      <div className={cn("rounded-lg p-3 text-sm space-y-2", nE ? "bg-surface-alt" : "bg-atencao-claro")} data-resumo-lote>
        <p className="text-ink">
          <strong data-resumo-elegiveis>{nE}</strong> {unidade(nE)}{acao === "quitar" && nE > 0 && <> (<strong className="tabular-nums" data-resumo-total>{formatarMoeda(resumo.total)}</strong>)</>}
          {nI > 0 && <>; <strong data-resumo-ignoradas>{nI}</strong> de fora</>}.
        </p>
        <Ignoradas itens={resumo.ignoradas.map((i) => ({ id: i.id, numero: i.numero, motivo: i.motivo! }))} />
      </div>

      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        <Button variant="secondary" onClick={() => onFechar(false)} disabled={etapa === "enviando"}>Voltar</Button>
        <Button onClick={confirmar} disabled={nE === 0 || etapa === "enviando"} data-confirmar-lote>
          {etapa === "enviando" ? <Loader2 className="w-4 h-4 animate-spin" /> : null} {rot.rotulo} ({nE})
        </Button>
      </div>
    </div>
  );
}

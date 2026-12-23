"use client";

import { Fragment, useEffect, useId, useMemo, useRef, useState } from "react";
import { Ban, Barcode, CalendarCheck, CalendarClock, CalendarX, CheckCircle2, ChevronDown, ChevronUp, CircleDollarSign, Download, Handshake, Landmark, Layers, Loader2, Pencil, Undo2, XCircle } from "lucide-react";
import { cn, formatarMoeda, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
import { chaveHojeBR } from "@/lib/fuso";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { InputData } from "@/components/ui/input-data";
import { Dica } from "@/components/ui/dica";
import { CampoContaBancaria } from "@/components/financeiro/campo-conta-bancaria";
import { EditarEmLote } from "@/components/financeiro/editar-lote";
import {
  ACOES_DA_LISTA, CAMPOS_DA_LISTA, motivoPedidoInvalido, resumoPagar, resumoReceber, rotuloCampoData, rotuloLote,
  type AcaoLote, type CampoData, type ContaPagarLote, type ContaReceberLote, type ParamsVencimento, type TipoLista,
} from "@/lib/financeiro/acoes-lote";

/**
 * "Ações em lote" das listas financeiras (padrão do Conta Azul): com linhas marcadas, um menu com as ações da lista
 * (ACOES_DA_LISTA). No receber (PR 7), as do Conta Azul, na ordem e com os nomes dele: Download de cobrança, Definir como
 * recebido, Definir como em aberto, Alterar vencimento ou previsão, Alterar valor, Alterar conta e Cancelar. No pagar
 * (P7), as do Conta Azul: Definir como pago, Definir como em aberto, Marcar e Desmarcar como agendado, Alterar
 * vencimento e/ou previsão, Alterar valor, Alterar conta e Cancelar. Nas duas, o Editar do Conta Azul entra antes do
 * Cancelar (o Excluir de lá): com 1 conta marcada, abre o Editar dela; com mais, a edição em lote (editar-lote).
 * Cada uma abre um modal com o formulário e o RESUMO antes de confirmar ("X serão baixadas (R$ …), Y ignoradas: 1 já
 * recebida…"), calculado com as mesmas regras do servidor (lib/financeiro/acoes-lote). O servidor processa só as
 * elegíveis, numa transação, e devolve o que fez e o que ignorou.
 */
type Lista =
  | { tipo: "receber"; contas: (ContaReceberLote & { id: string; numero: string })[] }
  | { tipo: "pagar"; contas: (ContaPagarLote & { id: string; numero: string })[] };

const ICONE: Record<AcaoLote, React.ComponentType<{ className?: string }>> = {
  boletos: Barcode, cobranca: Download, baixar: CheckCircle2, emAberto: Undo2, agendar: CalendarCheck, desagendar: CalendarX, vencimento: CalendarClock, valor: CircleDollarSign, conta: Landmark, cancelar: Ban,
};
// FIN-01: nas duas listas o objeto é "conta" (a receber ou a pagar)
const unidade = (_tipo: TipoLista, n: number) => (n === 1 ? "conta" : "contas");
/** Texto da ⓘ do Valor em lote, por lista. */
const DICA_VALOR_LOTE: Record<TipoLista, string> = {
  receber: "Só entra a conta em aberto, sem recebimento, sem boleto emitido e sem nota fiscal, como no Editar. Com rateio, as categorias acompanham o valor novo, na proporção.",
  pagar: "Só entra a conta em aberto e sem pagamento. Na que se repete, muda só ela. Com rateio, as categorias acompanham o valor novo, na proporção.",
};

export function AcoesLote({ lista, onConcluido, emCima = false, contaPadraoId = null, onRenegociar, onEditar }: {
  lista: Lista; onConcluido: () => void;
  /**
   * O "Editar" do Conta Azul, o penúltimo item (antes do Excluir). Com uma conta marcada, abre o Editar dela (isto);
   * com mais de uma, a edição em lote. Sem ele (sem a permissão), o item não aparece
   */
  onEditar?: (id: string) => void;
  /**
   * Contas a receber: o "Renegociar" do Conta Azul, o 2º item do menu (depois do Download de cobrança). Abre a mesma
   * renegociação do botão ao lado (não é uma ação do lote no servidor). Sem ele (sem a permissão), o item não aparece
   */
  onRenegociar?: () => void;
  /** Na faixa de cima da tabela (contas a receber, PR 6): "Ações em lote ▾", o menu abre para baixo */
  emCima?: boolean;
  /** A conta bancária padrão da empresa: vem marcada no "Definir como recebido" (como no Informar recebimento da linha) */
  contaPadraoId?: string | null;
}) {
  const [aberto, setAberto] = useState(false);
  const [acao, setAcao] = useState<AcaoLote | null>(null);
  const [editando, setEditando] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  // O lote aberto já mudou contas? (o resultado chegou com alguma feita)
  const mudouRef = useRef(false);
  function fecharExecucao(mudou: boolean) {
    const atualizar = mudou || mudouRef.current;
    mudouRef.current = false;
    setAcao(null);
    if (atualizar) onConcluido();
  }
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (!caixa.current?.contains(e.target as Node)) setAberto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("mousedown", fora); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", esc); };
  }, [aberto]);
  const n = lista.contas.length;
  return (
    <div ref={caixa} className="relative">
      <button type="button" onClick={() => setAberto((v) => !v)} aria-haspopup="menu" aria-expanded={aberto} data-acoes-lote
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink bg-white border border-surface-border hover:bg-surface-page px-3 py-2 rounded-lg">
        <Layers className="w-4 h-4" /> Ações em lote
        {emCima ? <ChevronDown className={cn("w-3.5 h-3.5 transition-transform", aberto && "rotate-180")} /> : <ChevronUp className={cn("w-3.5 h-3.5 transition-transform", aberto && "rotate-180")} />}
      </button>
      {aberto && (
        <div role="menu" className={cn("absolute w-72 max-w-[calc(100vw-2rem)] bg-white border border-surface-border rounded-lg shadow-card-hover py-1 text-left z-10", emCima ? "top-full mt-1 left-0" : "bottom-full mb-2 right-0")} data-menu-lote>
          {ACOES_DA_LISTA[lista.tipo].map((a) => {
            const Icone = ICONE[a];
            return (
              <Fragment key={a}>
                <button type="button" role="menuitem" onClick={() => { setAberto(false); setAcao(a); }} data-acao-lote={a}
                  className={cn("flex items-center gap-2 w-full px-3 py-2 text-sm text-left whitespace-nowrap", a === "cancelar" ? "text-atrasado hover:bg-atrasado-claro" : "text-ink hover:bg-surface-alt")}>
                  <Icone className="w-3.5 h-3.5 shrink-0" /> {rotuloLote(lista.tipo, a).rotulo}
                </button>
                {/* O "Editar" do Conta Azul, o penúltimo (antes do Excluir, que no Frivo é Cancelar). Com 1 conta marcada,
                    abre o Editar dela (empilhado por cima do detalhe); com mais, a edição em lote (só o preenchido muda) */}
                {a === "conta" && onEditar && (
                  <button type="button" role="menuitem" data-acao-lote="editar"
                    onClick={() => { setAberto(false); if (n === 1) onEditar(lista.contas[0].id); else setEditando(true); }}
                    className="flex items-center gap-2 w-full px-3 py-2 text-sm text-left whitespace-nowrap text-ink hover:bg-surface-alt">
                    <Pencil className="w-3.5 h-3.5 shrink-0" /> Editar
                  </button>
                )}
                {a === "cobranca" && onRenegociar && (
                  <button type="button" role="menuitem" onClick={() => { setAberto(false); onRenegociar(); }} data-acao-lote="renegociar"
                    className="flex items-center gap-2 w-full px-3 py-2 text-sm text-left whitespace-nowrap text-ink hover:bg-surface-alt">
                    <Handshake className="w-3.5 h-3.5 shrink-0" /> Renegociar
                  </button>
                )}
              </Fragment>
            );
          })}
        </div>
      )}
      <Modal aberto={editando} onFechar={() => setEditando(false)} titulo={`Editar ${n} ${unidade(lista.tipo, n)}`}>
        {editando && <EditarEmLote tipo={lista.tipo} contas={lista.contas} onFechar={(mudou) => { setEditando(false); if (mudou) onConcluido(); }} />}
      </Modal>
      {/* Fechar pelo X ou pelo Esc depois de um lote que mudou contas também atualiza a lista (prova 22/12: só o
          botão Fechar atualizava, e as contas baixadas seguiam como vencidas) */}
      <Modal aberto={!!acao} onFechar={() => fecharExecucao(false)} titulo={acao ? `${rotuloLote(lista.tipo, acao).rotulo} — ${n} ${unidade(lista.tipo, n)}` : ""}>
        {acao && <ExecucaoLote lista={lista} acao={acao} contaPadraoId={contaPadraoId} onMudou={() => { mudouRef.current = true; }} onFechar={fecharExecucao} />}
      </Modal>
    </div>
  );
}

interface Resultado { feitas: { id: string; numero: string; detalhe: string }[]; ignoradas: { id: string; numero: string; motivo: string }[]; total: number }

/** Download de cobrança: o PDF vira um arquivo baixado (o navegador não abre data: em aba nova) */
function baixarArquivo(blob: Blob, nome: string) {
  if (typeof URL.createObjectURL !== "function") return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = nome; a.rel = "noopener";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function ExecucaoLote({ lista, acao, contaPadraoId, onFechar, onMudou }: {
  lista: Lista; acao: AcaoLote; contaPadraoId: string | null; onFechar: (mudou: boolean) => void;
  /** Avisa assim que o resultado tem conta alterada, para o X e o Esc do modal também atualizarem a lista */
  onMudou: () => void;
}) {
  const { tipo } = lista;
  const rot = rotuloLote(tipo, acao);
  const [etapa, setEtapa] = useState<"form" | "enviando" | "resultado">("form");
  const [data, setData] = useState(chaveHojeBR());
  const [forma, setForma] = useState("");
  // Definir como recebido (receber): a conta padrão da empresa vem marcada; Alterar conta começa sem escolha
  const [contaBancariaId, setContaBancariaId] = useState(tipo === "receber" && acao === "baixar" ? contaPadraoId ?? "" : "");
  const [campo, setCampo] = useState<CampoData>("vencimento");
  const [modo, setModo] = useState<"data" | "dias">("data");
  const [novaData, setNovaData] = useState("");
  const [dias, setDias] = useState("30");
  const [motivo, setMotivo] = useState("");
  const [valor, setValor] = useState<number | null>(null);
  const [erro, setErro] = useState("");
  // Erro de validação no campo (some quando a pessoa corrige)
  const [tentou, setTentou] = useState(false);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  // Baixar os boletos ("cobranca") não muda as contas: não conta como mudança
  useEffect(() => { if (resultado && resultado.feitas.length > 0 && acao !== "cobranca") onMudou(); }, [resultado, acao, onMudou]);
  const idModo = useId();

  // O campo de data que muda: o vencimento (padrão), a previsão ou, no pagar, os dois
  const comCampo = campo !== "vencimento" && CAMPOS_DA_LISTA[tipo].includes(campo);
  const previsao = comCampo && campo === "previsao";
  const vencimento: ParamsVencimento = modo === "data"
    ? { modo: "data", data: novaData, ...(comCampo && { campo }) }
    : { modo: "dias", dias: Number(dias), ...(comCampo && { campo }) };
  const extra = { valor };
  const pedido = { data, vencimento: acao === "vencimento" ? vencimento : null, motivo, valor, contaBancariaId: contaBancariaId || null };
  const invalido = motivoPedidoInvalido(acao, pedido, tipo);
  const erroCampo = tentou ? invalido ?? undefined : undefined;
  // O resumo segue as mesmas regras do servidor; recalcula com o que muda a regra (modo, campo, conta, valor)
  const resumo = useMemo(
    () => (lista.tipo === "receber" ? resumoReceber(acao, lista.contas, vencimento, contaBancariaId || null, extra) : resumoPagar(acao, lista.contas, vencimento, contaBancariaId || null, extra)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lista, acao, modo, campo, dias, novaData, contaBancariaId, valor],
  );
  const nE = resumo.elegiveis.length, nI = resumo.ignoradas.length;
  const verbo = (k: number) => (k === 1 ? rot.feito[0] : rot.feito[1]);

  async function confirmar() {
    if (invalido) { setTentou(true); return; }
    setErro(""); setEtapa("enviando");
    try {
      const ids = lista.contas.map((c) => c.id);
      if (acao === "boletos") {
        const r = await fetch("/api/contas-receber/lote/boletos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) { setErro(d.erro ?? "Não foi possível emitir os boletos. Tente de novo."); setEtapa("form"); return; }
        setResultado(d as Resultado); setEtapa("resultado");
        return;
      }
      if (acao === "cobranca") {
        const r = await fetch("/api/contas-receber/lote/cobranca", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }) });
        if (!r.ok) { const d = await r.json().catch(() => ({})); setErro(d.erro ?? "Não foi possível baixar os boletos. Tente de novo."); setEtapa("form"); return; }
        baixarArquivo(await r.blob(), "cobrancas.pdf");
        let res: Resultado = { feitas: [], ignoradas: [], total: 0 };
        try { res = JSON.parse(decodeURIComponent(r.headers.get("X-Lote-Resultado") ?? "")); } catch { /* o PDF veio; o resumo fica vazio */ }
        setResultado(res); setEtapa("resultado");
        return;
      }
      const r = await fetch(`/api/contas-${tipo}/lote`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          acao, ids,
          ...(acao === "baixar" && { data, formaPagamento: forma || null, contaBancariaId: contaBancariaId || null }),
          ...(acao === "vencimento" && { vencimento }),
          ...((acao === "cancelar" || acao === "emAberto") && { motivo: motivo.trim() }),
          ...(acao === "valor" && { valor }),
          ...(acao === "conta" && { contaBancariaId }),
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível concluir. Tente de novo."); setEtapa("form"); return; }
      setResultado(d as Resultado); setEtapa("resultado");
    } catch {
      setErro("Sem conexão: nada foi alterado. Tente de novo."); setEtapa("form");
    }
  }

  const Ignoradas = ({ itens }: { itens: { id: string; numero: string; motivo: string }[] }) => itens.length === 0 ? null : (
    <div className="rounded-lg border border-surface-border" data-ignoradas>
      <p className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-ink-muted border-b border-surface-border bg-surface-alt/60">Ignoradas — por quê</p>
      <ul className="divide-y divide-surface-border max-h-56 overflow-y-auto">
        {itens.map((i) => (
          <li key={i.id} className="px-3 py-1.5 text-sm flex flex-wrap gap-x-2" data-ignorada={i.id}>
            <span className="font-mono text-xs text-ink-muted pt-0.5">{i.numero}</span>{" "}<span className="text-ink flex-1 min-w-0">{i.motivo}</span>
          </li>
        ))}
      </ul>
    </div>
  );

  // Soma no resultado: a baixa (o que entrou) e o "em aberto" (o que voltou a faltar)
  const comTotal = acao === "baixar" || acao === "emAberto";
  if (etapa === "resultado" && resultado) {
    const f = resultado.feitas.length, i = resultado.ignoradas.length;
    return (
      <div className="space-y-4" data-resultado-lote>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <span className="flex items-center gap-1.5 font-semibold text-success-700" data-feitas><CheckCircle2 className="w-4 h-4" /> {f} {verbo(f)}{comTotal && f > 0 && ` · ${formatarMoeda(resultado.total)}`}</span>
          <span className={cn("flex items-center gap-1.5 font-semibold", i ? "text-atencao-texto" : "text-ink-muted")} data-ignoradas-n><XCircle className="w-4 h-4" /> {i} {i === 1 ? "ignorada" : "ignoradas"}</span>
        </div>
        {f > 0 && (
          <ul className="text-xs text-ink-muted max-h-40 overflow-y-auto space-y-0.5" data-feitas-lista>
            {resultado.feitas.map((x) => <li key={x.id}><span className="font-mono">{x.numero}</span> · {x.detalhe}</li>)}
          </ul>
        )}
        <Ignoradas itens={resultado.ignoradas} />
        {/* Baixar os boletos não muda as contas: fechar não recarrega a lista */}
        <div className="flex justify-end"><Button onClick={() => onFechar(f > 0 && acao !== "cobranca")} data-fechar-lote>Fechar</Button></div>
      </div>
    );
  }

  const nomeData = previsao ? `Nova ${rotuloCampoData(tipo, "previsao").toLowerCase()}` : campo === "ambos" && comCampo ? "Nova data" : "Nova data de vencimento";
  return (
    <div className="space-y-4" data-form-lote={acao}>
      {erro && <div role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2" data-erro-lote>{erro}</div>}

      {acao === "boletos" && (
        <p className="text-sm text-ink-muted">
          Um boleto por conta, no banco ligado.{" "}
          <Dica rotulo="Emitir boletos" texto="Vale o vencimento de cada conta, com a multa e os juros da empresa, e o cliente com e-mail recebe o boleto. Conta já com boleto, recebida, cancelada ou parcelada fica de fora, com o motivo." />
        </p>
      )}

      {acao === "cobranca" && (
        <p className="text-sm text-ink-muted">
          Os boletos das marcadas num PDF só.{" "}
          <Dica rotulo="Download de cobrança" texto="Só entra a conta com boleto emitido. As outras ficam de fora e aparecem no resumo, com o motivo." />
        </p>
      )}

      {acao === "baixar" && (
        <>
          {/* FIN-09b: a frase diz o que acontece; o porquê e o desfazer ficam na (i) */}
          <p className="text-sm text-ink-muted">
            Baixa total pelo que falta em cada {unidade(tipo, 1)}.{" "}
            <Dica rotulo="Baixa em lote" texto="A paga em parte quita o restante. Cada baixa pode ser estornada conta a conta, pelo histórico dela." />
          </p>
          <FormGrid>
            <FormField label={tipo === "receber" ? "Data do recebimento" : "Data do pagamento"} required error={erroCampo}><InputData value={data} onChange={setData} aria-label="Data" /></FormField>
            <FormField label="Forma de pagamento">
              <Select value={forma} onChange={(e) => setForma(e.target.value)} aria-label="Forma de pagamento" data-forma-lote>
                <option value="">Não informada</option>
                {Object.entries(LABELS_FORMA_PAGAMENTO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </Select>
            </FormField>
          </FormGrid>
          {/* Sem escolha, cada baixa usa a conta bancária da sua conta; a que não tem fica de fora, com o motivo */}
          <CampoContaBancaria lado={tipo} valor={contaBancariaId} onChange={setContaBancariaId} vazio="A de cada conta" />
        </>
      )}

      {acao === "emAberto" && (
        <>
          {tipo === "receber" ? (
            <p className="text-sm text-ink-muted">
              Desfaz os recebimentos de cada conta: o valor volta a faltar.{" "}
              <Dica rotulo="Definir como em aberto" texto="Cada recebimento é estornado como no “Estornar recebimento” da conta: fica no histórico, riscado, com o motivo. O pago pelo boleto no banco não se desfaz aqui." />
            </p>
          ) : (
            <p className="text-sm text-ink-muted">
              Desfaz os pagamentos de cada conta: o valor volta a faltar.{" "}
              <Dica rotulo="Definir como em aberto" texto="Cada pagamento é estornado como no “Estornar pagamento” da conta: fica no histórico, riscado, com o motivo." />
            </p>
          )}
          <FormField label="Motivo" required error={erroCampo}>
            <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} maxLength={500} placeholder="Ex.: baixa lançada na conta errada" aria-label="Motivo" data-motivo-lote />
          </FormField>
        </>
      )}

      {acao === "agendar" && (
        <p className="text-sm text-ink-muted">
          A situação mostra <strong className="text-ink">Agendado</strong> até o pagamento.{" "}
          <Dica rotulo="Marcar como agendado" texto="Para o pagamento já agendado no banco; guarda quando e quem marcou. Não mexe no saldo nem nos cards." />
        </p>
      )}
      {acao === "desagendar" && (
        <p className="text-sm text-ink-muted">Tira a marca de agendado. A situação volta a seguir o vencimento.</p>
      )}

      {acao === "vencimento" && (
        <>
          {/* Uma janela só para o vencimento e a previsão (no pagar, também os dois juntos) */}
          <div className="flex flex-wrap gap-x-4 gap-y-2" role="radiogroup" aria-label="O que muda" data-campo-data>
            {CAMPOS_DA_LISTA[tipo].map((c) => (
              <label key={c} className="inline-flex items-center gap-2 text-sm text-ink">
                <input type="radio" name="campo-data" checked={campo === c} onChange={() => setCampo(c)} className="accent-acento" data-campo-venc={c} />
                {rotuloCampoData(tipo, c)}
              </label>
            ))}
          </div>
          {previsao && tipo === "receber" ? (
            <p className="text-sm text-ink-muted">
              Muda só a previsão: o vencimento, a situação e o boleto ficam.{" "}
              <Dica rotulo="Previsão de recebimento" texto="A data em que o cliente disse que paga. Recebidas e canceladas ficam como estão." />
            </p>
          ) : previsao ? (
            <p className="text-sm text-ink-muted">
              Muda só a previsão: o vencimento e a situação ficam.{" "}
              <Dica rotulo="Previsão de pagamento" texto="A data em que a empresa pretende pagar. Pagas e canceladas ficam como estão." />
            </p>
          ) : (
            <p className="text-sm text-ink-muted">
              {tipo === "receber" ? "Recebidas" : "Pagas"} e canceladas ficam como estão.{" "}
              <Dica rotulo="Vencimento em lote" texto={tipo === "receber"
                ? "Com boleto emitido, cancele o boleto antes de mudar o vencimento."
                : "Nos dois, a previsão vazia só ganha data com a data única; empurrando dias, ela fica vazia."} />
            </p>
          )}
          {/* O rádio e o texto num <label>; o campo da data fica fora dele (label dentro de label não vale) */}
          <div className="space-y-2" role="radiogroup" aria-label="Como mudar">
            <div className="flex items-start gap-2 text-sm text-ink">
              <input type="radio" id={`${idModo}-data`} name="modo-venc" checked={modo === "data"} onChange={() => setModo("data")} className="mt-1 accent-acento" data-modo-venc="data" />
              <div className="flex-1 min-w-0 space-y-1.5">
                <label htmlFor={`${idModo}-data`} className="block font-medium">Nova data única para todas</label>
                {modo === "data" && (
                  <FormField label={nomeData} rotuloOculto error={erroCampo}><InputData value={novaData} onChange={setNovaData} aria-label={nomeData} /></FormField>
                )}
              </div>
            </div>
            <div className="flex items-start gap-2 text-sm text-ink">
              <input type="radio" id={`${idModo}-dias`} name="modo-venc" checked={modo === "dias"} onChange={() => setModo("dias")} className="mt-1 accent-acento" data-modo-venc="dias" />
              <div className="flex-1 min-w-0 space-y-1.5">
                <label htmlFor={`${idModo}-dias`} className="block font-medium">{previsao ? "Empurrar a partir da previsão de cada uma" : campo === "ambos" && comCampo ? "Empurrar cada data da própria conta" : "Empurrar a partir do vencimento de cada uma"}</label>
                {modo === "dias" && (
                  <FormField label="Dias" rotuloOculto error={erroCampo}>
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <Input type="number" step="1" value={dias} onChange={(e) => setDias(e.target.value)} className="w-28" aria-label="Dias" data-dias-lote /> <span className="text-ink-muted">dias (ex.: 30; negativo adianta)</span>
                    </span>
                  </FormField>
                )}
              </div>
            </div>
          </div>
        </>
      )}

      {acao === "valor" && (
        <>
          <p className="text-sm text-ink-muted">
            O mesmo valor para todas as marcadas.{" "}
            <Dica rotulo="Valor em lote" texto={DICA_VALOR_LOTE[tipo]} />
          </p>
          <FormField label="Novo valor" required error={erroCampo}>
            <InputDinheiro valor={valor} onChange={setValor} aria-label="Novo valor" data-valor-lote />
          </FormField>
        </>
      )}

      {acao === "conta" && (
        <>
          <p className="text-sm text-ink-muted">
            A mesma conta de {tipo === "receber" ? "recebimento" : "pagamento"} para todas as marcadas.{" "}
            <Dica rotulo="Conta em lote" texto={tipo === "receber"
              ? "Onde o dinheiro entra. Os recebimentos já lançados ficam na conta em que entraram."
              : "De onde o dinheiro sai. Os pagamentos já lançados ficam na conta de onde saíram."} />
          </p>
          <CampoContaBancaria lado={tipo} valor={contaBancariaId} onChange={setContaBancariaId} erro={erroCampo} />
        </>
      )}

      {acao === "cancelar" && (
        <>
          <p className="text-sm text-ink">As {unidade(tipo, 2)} viram <strong>canceladas</strong> e saem dos valores {tipo === "receber" ? "a receber" : "a pagar"}.{" "}
            <Dica rotulo="Cancelar em lote" texto="O registro e o histórico ficam: é cancelamento, não exclusão." />
          </p>
          <FormField label="Motivo" required error={erroCampo}><Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} maxLength={500} placeholder="Ex.: cobrança em duplicidade" aria-label="Motivo" data-motivo-lote /></FormField>
        </>
      )}

      {/* Resumo antes de confirmar: quem entra e quem fica de fora, com o porquê */}
      <div className={cn("rounded-lg p-3 text-sm space-y-2", nE ? "bg-surface-alt" : "bg-atencao-claro")} data-resumo-lote>
        <p className="text-ink">
          <strong data-resumo-elegiveis>{nE}</strong> {nE === 1 ? "será" : "serão"} {verbo(nE)}{acao === "baixar" && nE > 0 && <> (<strong className="tabular-nums" data-resumo-total>{formatarMoeda(resumo.total)}</strong>)</>}
          {nI > 0 && <>, <strong data-resumo-ignoradas>{nI}</strong> {nI === 1 ? "ignorada" : "ignoradas"} ({resumo.porMotivo.map((m) => `${m.n} ${m.motivo.replace(/\.$/, "").replace(/^(Esta conta|Conta) /, "").toLowerCase()}`).join(" · ")})</>}
          {nI === 0 && "."}
        </p>
        <Ignoradas itens={resumo.ignoradas.map((i) => ({ id: i.id, numero: i.numero, motivo: i.motivo! }))} />
      </div>

      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        <Button variant="secondary" onClick={() => onFechar(false)} disabled={etapa === "enviando"}>Voltar</Button>
        <Button variant={acao === "cancelar" || acao === "emAberto" ? "danger" : "primary"} onClick={confirmar} disabled={nE === 0 || etapa === "enviando"} data-confirmar-lote>
          {etapa === "enviando" ? <Loader2 className="w-4 h-4 animate-spin" /> : null} {rot.rotulo} ({nE})
        </Button>
      </div>
    </div>
  );
}

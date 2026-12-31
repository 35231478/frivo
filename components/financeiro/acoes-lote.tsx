"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Ban, Barcode, CalendarCheck, CalendarClock, CalendarX, CheckCircle2, ChevronDown, ChevronUp, CircleDollarSign, Download, FileText, Handshake, Landmark, Layers, Loader2, Pencil, ShieldCheck, ShieldX, Trash2, Undo2, XCircle } from "lucide-react";
import { useMenuTeclado } from "@/components/ui/menu-teclado";
import { cn, formatarData, formatarMoeda, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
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
import { toast } from "@/components/ui/avisos";
import { ContextoItemSimples, ItemMenu, SeparadorMenu } from "@/components/ui/menu-acoes";
import { CampoContaBancaria } from "@/components/financeiro/campo-conta-bancaria";
import { BoletoAoReceber } from "@/components/financeiro/boleto-ao-receber";
import { boletoAindaVale, cancelarBoletoAntes } from "@/lib/financeiro/boleto-ao-receber";
import { ultimoDiaSemJuros } from "@/lib/financeiro/vencimento-banco";
import { EditarEmLote } from "@/components/financeiro/editar-lote";
import {
  ACOES_APROVACAO, ACOES_DA_LISTA, avisoDoLote, CAMPOS_DA_LISTA, motivoAcaoApagada, motivoPedidoInvalido, resumoPagar, resumoReceber, rotuloCampoData, rotuloLote, textoIgnoradas,
  contasPorPix, textoPorPix,
  type AcaoLote, type CampoData, type ContaPagarLote, type ContaReceberLote, type ParamsVencimento, type TipoLista,
} from "@/lib/financeiro/acoes-lote";

/**
 * "Ações em lote" das listas financeiras (padrão do Conta Azul): com linhas marcadas, um menu com as ações da lista
 * (ACOES_DA_LISTA). No receber (PR 7), as do Conta Azul, na ordem e com os nomes dele: Download de cobrança, Definir como
 * recebido, Definir como em aberto, Alterar vencimento ou previsão, Alterar valor, Alterar conta, Cancelar e Excluir. No pagar
 * (P7), as do Conta Azul: Definir como pago, Definir como em aberto, Marcar e Desmarcar como agendado, Alterar
 * vencimento e/ou previsão, Alterar valor, Alterar conta e Cancelar. Nas duas, o Editar do Conta Azul entra antes do
 * Cancelar: com 1 conta marcada, abre o Editar dela; com mais, a edição em lote (editar-lote). A ação que não serve
 * para nenhuma das marcadas fica apagada, com o motivo ao passar o mouse; sem nada marcado, o menu abre com todas apagadas.
 * Cada uma abre um modal com o formulário e o RESUMO antes de confirmar ("X serão baixadas (R$ …), Y ignoradas: 1 já
 * recebida…"), calculado com as mesmas regras do servidor (lib/financeiro/acoes-lote). O servidor processa só as
 * elegíveis, numa transação, e devolve o que fez e o que ignorou: a janela fecha e um aviso no canto diz o resultado.
 */
type Lista =
  | { tipo: "receber"; contas: (ContaReceberLote & { id: string; numero: string })[] }
  | { tipo: "pagar"; contas: (ContaPagarLote & { id: string; numero: string; /** Quem recebe: o nome na linha dos juros */ fornecedor?: { nome: string } })[] };

const ICONE: Record<AcaoLote, React.ComponentType<{ className?: string }>> = {
  boletos: Barcode, cobranca: Download, baixar: CheckCircle2, emAberto: Undo2, agendar: CalendarCheck, desagendar: CalendarX, vencimento: CalendarClock, valor: CircleDollarSign, conta: Landmark, cancelar: Ban, excluir: Trash2, aprovar: ShieldCheck, recusar: ShieldX,
};
// FIN-01: nas duas listas o objeto é "conta" (a receber ou a pagar)
const unidade = (_tipo: TipoLista, n: number) => (n === 1 ? "conta" : "contas");
/** Texto da ⓘ do Valor em lote, por lista. */
const DICA_VALOR_LOTE: Record<TipoLista, string> = {
  receber: "Só entra a conta em aberto, sem recebimento, sem boleto emitido e sem nota fiscal, como no Editar. Com rateio, as categorias acompanham o valor novo, na proporção.",
  pagar: "Só entra a conta em aberto e sem pagamento. Na que se repete, muda só ela. Com rateio, as categorias acompanham o valor novo, na proporção.",
};

/** O menu aberto sem nada marcado: os itens aparecem apagados, com este motivo */
const SEM_CONTAS = "Selecione as contas.";

export function AcoesLote({ lista, onConcluido, emCima = false, contaPadraoId = null, onRenegociar, motivoRenegociar, onEditar, onEmitirNfe, motivoNfe, aprovar = false, soAprovar = false }: {
  lista: Lista; onConcluido: () => void;
  /** Contas a pagar com a exigência ligada: Aprovar e Recusar, os primeiros do menu, para quem tem a permissão */
  aprovar?: boolean;
  /** Quem aprova e não paga: só os dois */
  soAprovar?: boolean;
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
  /** Por que as marcadas não se renegociam: o item fica apagado, com o motivo ao passar o mouse (null = serve) */
  motivoRenegociar?: string | null;
  /** Contas a receber: a NF-e de produto das marcadas, que só o Frivo tem: no fim do menu, com o Emitir boletos */
  onEmitirNfe?: () => void;
  /** Por que nenhuma das marcadas leva NF-e (null = ao menos uma leva) */
  motivoNfe?: string | null;
  /** Na faixa de cima da tabela (contas a receber, PR 6): "Ações em lote ▾", o menu abre para baixo */
  emCima?: boolean;
  /** A conta bancária padrão da empresa: vem marcada no "Definir como recebido" (como no Informar recebimento da linha) */
  contaPadraoId?: string | null;
}) {
  const [aberto, setAberto] = useState(false);
  const [acao, setAcao] = useState<AcaoLote | null>(null);
  const [editando, setEditando] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  useMenuTeclado(caixa, botao, aberto, () => setAberto(false));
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
  // No celular o botão pode ficar longe da borda esquerda: o menu volta o que passaria da tela e sobe acima da barra de baixo
  const encaixar = useCallback((el: HTMLDivElement | null) => {
    if (!el || !emCima) return;
    const r = el.getBoundingClientRect();
    const passa = r.right - (document.documentElement.clientWidth - 8);
    if (passa > 0) el.style.left = `${-Math.min(passa, r.left - 8)}px`;
    el.scrollIntoView?.({ block: "nearest" });
  }, [emCima]);
  const n = lista.contas.length;
  const semMarcadas = n ? null : SEM_CONTAS;
  return (
    <div ref={caixa} className="relative">
      <button ref={botao} type="button" onClick={() => setAberto((v) => !v)} aria-haspopup="menu" aria-expanded={aberto} data-acoes-lote
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink bg-white border border-surface-border hover:bg-surface-page px-3 py-2 rounded-lg">
        <Layers className="w-4 h-4" /> Ações em lote
        {emCima ? <ChevronDown className={cn("w-3.5 h-3.5 transition-transform", aberto && "rotate-180")} /> : <ChevronUp className={cn("w-3.5 h-3.5 transition-transform", aberto && "rotate-180")} />}
      </button>
      {aberto && (
        <div role="menu" ref={encaixar} className={cn("absolute max-lg:scroll-mb-20 scroll-mb-2 w-72 max-w-[calc(100vw-2rem)] bg-white border border-surface-border rounded-lg shadow-card-hover py-1 text-left z-10", emCima ? "top-full mt-1 left-0" : "bottom-full mb-2 right-0")} data-menu-lote>
          <ContextoItemSimples.Provider value>
          {[...(aprovar ? ACOES_APROVACAO : []), ...(soAprovar ? [] : ACOES_DA_LISTA[lista.tipo])].map((a) => {
            const Icone = ICONE[a];
            const apagada = semMarcadas ?? motivoAcaoApagada(lista, a);
            return (
              <Fragment key={a}>
                {/* Os que só o Frivo tem ficam no fim, depois dos do Conta Azul */}
                {a === "boletos" && <SeparadorMenu />}
                <ItemMenu id={a} dados={{ "data-acao-lote": a }} icone={Icone} perigo={a === "cancelar" || a === "excluir" || a === "recusar"} desabilitado={!!apagada} motivo={apagada}
                  onClick={() => { setAberto(false); setAcao(a); }}>{rotuloLote(lista.tipo, a).rotulo}</ItemMenu>
                {/* O "Editar" do Conta Azul, o penúltimo (antes do Excluir, que no Frivo é Cancelar). Com 1 conta marcada,
                    abre o Editar dela (empilhado por cima do detalhe); com mais, a edição em lote (só o preenchido muda) */}
                {a === "conta" && onEditar && (
                  <ItemMenu id="editar" dados={{ "data-acao-lote": "editar" }} icone={Pencil} desabilitado={!!semMarcadas} motivo={semMarcadas}
                    onClick={() => { setAberto(false); if (n === 1) onEditar(lista.contas[0].id); else setEditando(true); }}>Editar</ItemMenu>
                )}
                {a === "recusar" && !soAprovar && <SeparadorMenu />}
                {a === "cobranca" && onRenegociar && (
                  <ItemMenu id="renegociar" dados={{ "data-acao-lote": "renegociar" }} icone={Handshake} desabilitado={!!(semMarcadas ?? motivoRenegociar)} motivo={semMarcadas ?? motivoRenegociar}
                    onClick={() => { setAberto(false); onRenegociar(); }}>Renegociar</ItemMenu>
                )}
              </Fragment>
            );
          })}
          {onEmitirNfe && (
            <ItemMenu id="nfe" dados={{ "data-abrir-nfe-lote": "" }} icone={FileText} desabilitado={!!(semMarcadas ?? motivoNfe)} motivo={semMarcadas ?? motivoNfe} onClick={() => { setAberto(false); onEmitirNfe(); }}>Emitir NF-e</ItemMenu>
          )}
          </ContextoItemSimples.Provider>
        </div>
      )}
      <Modal aberto={editando} onFechar={() => setEditando(false)} titulo={`Editar ${n} ${unidade(lista.tipo, n)}`} folha>
        {editando && <EditarEmLote partes={[{ tipo: lista.tipo, contas: lista.contas }]} onFechar={(mudou) => { setEditando(false); if (mudou) onConcluido(); }} />}
      </Modal>
      {/* Fechar pelo X ou pelo Esc depois de um lote que mudou contas também atualiza a lista (prova 22/12: só o
          botão Fechar atualizava, e as contas baixadas seguiam como vencidas) */}
      <Modal aberto={!!acao} onFechar={() => fecharExecucao(false)} titulo={acao ? `${rotuloLote(lista.tipo, acao).rotulo} — ${n} ${unidade(lista.tipo, n)}` : ""} folha>
        {acao && <ExecucaoLote lista={lista} acao={acao} contaPadraoId={contaPadraoId} onMudou={() => { mudouRef.current = true; }} onFechar={fecharExecucao} />}
      </Modal>
    </div>
  );
}

/** A baixa em lote de Contas a pagar, aberta direto (Folha do mês › Informar pagamento) */
export function BaixaEmLote({ contas, onFechar }: { contas: Extract<Lista, { tipo: "pagar" }>["contas"]; onFechar: (mudou: boolean) => void }) {
  const mudou = useRef(false);
  const lista = useMemo<Lista>(() => ({ tipo: "pagar", contas }), [contas]);
  return (
    <Modal aberto onFechar={() => onFechar(mudou.current)} titulo={`Informar pagamento — ${contas.length} ${unidade("pagar", contas.length)}`} folha>
      <ExecucaoLote lista={lista} acao="baixar" contaPadraoId={null} onMudou={() => { mudou.current = true; }} onFechar={(m) => onFechar(m || mudou.current)} />
    </Modal>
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

/** Por que a conta com boleto valendo ficou fora do Definir como recebido */
const FORA_JA_PAGA_NO_BOLETO = "Já paga pelo boleto no banco: baixada por ele.";
const FORA_BOLETO_NAO_CANCELADO = "O boleto não foi cancelado no banco: nada foi lançado.";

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
  const [modo, setModo] = useState<"datas" | "dias">("datas");
  const [novoVenc, setNovoVenc] = useState("");
  const [novaPrev, setNovaPrev] = useState("");
  const [dias, setDias] = useState("30");
  const [motivo, setMotivo] = useState("");
  const [valor, setValor] = useState<number | null>(null);
  const [cancelarBoletos, setCancelarBoletos] = useState(true);
  // Quantos boletos já foram vistos, enquanto o banco responde um a um; e os já cancelados, se for preciso tentar de novo
  const [cancelando, setCancelando] = useState(0);
  const jaCancelados = useRef(new Set<string>());
  const [erro, setErro] = useState("");
  // Erro de validação no campo (some quando a pessoa corrige)
  const [tentou, setTentou] = useState(false);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  // Baixar os boletos ("cobranca") não muda as contas: não conta como mudança
  useEffect(() => { if (resultado && resultado.feitas.length > 0 && acao !== "cobranca") onMudou(); }, [resultado, acao, onMudou]);

  // As duas datas lado a lado (a vazia não muda) ou os dias somados à data de cada conta: ao vencimento (padrão), à
  // previsão ou, no pagar, aos dois
  const vencimento: ParamsVencimento = modo === "datas"
    ? { modo: "datas", ...(novoVenc && { vencimento: novoVenc }), ...(novaPrev && { previsao: novaPrev }) }
    : { modo: "dias", dias: Number(dias), ...(campo !== "vencimento" && { campo }) };
  const extra = { valor };
  const pedido = { data, vencimento: acao === "vencimento" ? vencimento : null, motivo, valor, contaBancariaId: contaBancariaId || null };
  const invalido = motivoPedidoInvalido(acao, pedido, tipo);
  /** Definir como pago: os juros e a multa digitados em cada conta que vai ser paga depois do prazo */
  const [encargos, setEncargos] = useState<Record<string, number | null>>({});
  const erroCampo = tentou ? invalido ?? undefined : undefined;
  // O resumo segue as mesmas regras do servidor; recalcula com o que muda a regra (modo, campo, conta, valor)
  const resumo = useMemo(
    () => (lista.tipo === "receber" ? resumoReceber(acao, lista.contas, vencimento, contaBancariaId || null, extra) : resumoPagar(acao, lista.contas, vencimento, contaBancariaId || null, extra)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lista, acao, modo, campo, dias, novoVenc, novaPrev, contaBancariaId, valor],
  );
  // Recebidas por fora do boleto: os que ainda valem no banco são cancelados antes, um a um, se a pessoa deixar marcado
  const comBoleto = useMemo(() => {
    if (lista.tipo !== "receber" || acao !== "baixar") return [];
    const vai = new Set(resumo.elegiveis.map((e) => e.id));
    return lista.contas.filter((c) => vai.has(c.id) && boletoAindaVale(c)).map((c) => ({ id: c.id, numero: c.numero }));
  }, [lista, acao, resumo]);
  // Depois do vencimento (no fim de semana ou feriado, depois do dia útil seguinte), o banco cobra juros: o campo aparece
  const atrasadas = useMemo(() => {
    if (lista.tipo !== "pagar" || acao !== "baixar" || !data) return [];
    const vai = new Set(resumo.elegiveis.map((e) => e.id));
    return lista.contas.filter((c) => vai.has(c.id) && c.dataVencimento && ultimoDiaSemJuros(String(c.dataVencimento).slice(0, 10)) < data);
  }, [lista, acao, resumo, data]);
  const comJuros = atrasadas.flatMap((c) => (encargos[c.id] ? [[c.id, encargos[c.id]!] as const] : []));
  const totalLote = (Math.round(resumo.total * 100) + comJuros.reduce((s, [, v]) => s + Math.round(v * 100), 0)) / 100;
  const nE = resumo.elegiveis.length, nI = resumo.ignoradas.length;
  const verbo = (k: number) => (k === 1 ? rot.feito[0] : rot.feito[1]);
  /** Emitir boletos: quem paga por Pix entre as que vão (ou foram) para o banco */
  const porPix = lista.tipo === "receber" && acao === "boletos" ? contasPorPix(lista.contas, resultado?.feitas ?? resumo.elegiveis) : [];

  /** Deu certo: a janela fecha e o aviso no canto diz o resultado. Baixar os boletos não muda as contas: a lista fica */
  function concluir(r: Resultado) {
    const comTotal = acao === "baixar" || acao === "emAberto";
    const a = avisoDoLote(tipo, acao, { ...r, total: comTotal ? formatarMoeda(r.total) : null });
    toast(a.texto, a.tipo, undefined, a.temIgnoradas ? 9000 : undefined);
    onFechar(r.feitas.length > 0 && acao !== "cobranca");
  }

  /** Cancela no banco os boletos que ainda valem. Devolve o que não pode ser lançado: já pago pelo boleto ou não cancelado */
  async function cancelarBoletosAntes(): Promise<Resultado["ignoradas"]> {
    const fora: Resultado["ignoradas"] = [];
    for (const [k, c] of comBoleto.entries()) {
      if (jaCancelados.current.has(c.id)) continue;
      setCancelando(k + 1);
      const b = await cancelarBoletoAntes(c.id);
      if (b.situacao !== "erro") onMudou();
      if (b.situacao === "cancelado") jaCancelados.current.add(c.id);
      else fora.push({ ...c, motivo: b.situacao === "pago" ? FORA_JA_PAGA_NO_BOLETO : FORA_BOLETO_NAO_CANCELADO });
    }
    setCancelando(0);
    return fora;
  }

  async function confirmar() {
    if (invalido) { setTentou(true); return; }
    setErro(""); setEtapa("enviando");
    try {
      const fora = comBoleto.length && cancelarBoletos ? await cancelarBoletosAntes() : [];
      const ids = lista.contas.map((c) => c.id).filter((id) => !fora.some((f) => f.id === id));
      if (!ids.length) { concluir({ feitas: [], ignoradas: fora, total: 0 }); return; }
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
        concluir(res);
        return;
      }
      const r = await fetch(`/api/contas-${tipo}/lote`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          acao, ids,
          ...(acao === "baixar" && { data, formaPagamento: forma || null, contaBancariaId: contaBancariaId || null, ...(comJuros.length && { encargos: Object.fromEntries(comJuros) }) }),
          ...(acao === "vencimento" && { vencimento }),
          ...((acao === "cancelar" || acao === "recusar") && { motivo: motivo.trim() }),
          ...(acao === "valor" && { valor }),
          ...(acao === "conta" && { contaBancariaId }),
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível concluir. Tente de novo."); setEtapa("form"); return; }
      concluir({ ...(d as Resultado), ignoradas: [...fora, ...(d as Resultado).ignoradas] });
    } catch {
      setErro("Sem conexão: nada foi alterado. Tente de novo."); setEtapa("form");
    }
  }

  const Ignoradas = ({ itens }: { itens: { id: string; numero: string; motivo: string }[] }) => itens.length === 0 ? null : (
    <div className="rounded-lg border border-surface-border" data-ignoradas>
      <p className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-ink-muted border-b border-surface-border bg-surface-alt/60">Ignoradas: motivo de cada uma</p>
      <ul className="divide-y divide-surface-border max-h-56 overflow-y-auto">
        {itens.map((i) => (
          <li key={i.id} className="px-3 py-1.5 text-sm flex flex-wrap gap-x-2" data-ignorada={i.id}>
            <span className="font-mono text-xs text-ink-muted pt-0.5">{i.numero}</span>{" "}<span className="text-ink flex-1 min-w-0">{i.motivo}</span>
          </li>
        ))}
      </ul>
    </div>
  );

  // Só o Emitir boletos mostra a janela de resultado: o banco responde conta a conta e o motivo da recusa precisa ficar na tela
  if (etapa === "resultado" && resultado) {
    const f = resultado.feitas.length, i = resultado.ignoradas.length;
    return (
      <div className="space-y-4" data-resultado-lote>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <span className="flex items-center gap-1.5 font-semibold text-success-700" data-feitas><CheckCircle2 className="w-4 h-4" /> {f} {verbo(f)}</span>
          <span className={cn("flex items-center gap-1.5 font-semibold", i ? "text-atencao-texto" : "text-ink-muted")} data-ignoradas-n><XCircle className="w-4 h-4" /> {i} {i === 1 ? "ignorada" : "ignoradas"}</span>
        </div>
        {f > 0 && (
          <ul className="text-xs text-ink-muted max-h-40 overflow-y-auto space-y-0.5" data-feitas-lista>
            {resultado.feitas.map((x) => <li key={x.id}><span className="font-mono">{x.numero}</span> · {x.detalhe}</li>)}
          </ul>
        )}
        {porPix.length > 0 && <p className="text-sm text-atencao-texto" data-por-pix>{textoPorPix(porPix.length, f)}</p>}
        <Ignoradas itens={resultado.ignoradas} />
        <div className="flex justify-end"><Button onClick={() => onFechar(f > 0)} data-fechar-lote>Fechar</Button></div>
      </div>
    );
  }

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
          {atrasadas.length > 0 && (
            <fieldset className="min-w-0 rounded-lg border border-surface-border" data-juros-lote>
              <legend className="ml-2 px-1 text-sm font-medium text-ink">Juros ou multa{" "}
                <Dica rotulo="Juros ou multa" texto="Só nas pagas depois do prazo. O valor soma ao que sai da conta e ao total da despesa. Vazio, nada muda." />
              </legend>
              <ul className="divide-y divide-surface-border max-h-60 overflow-y-auto">
                {atrasadas.map((c) => (
                  <li key={c.id} className="flex items-center gap-3 px-3 py-2" data-juros-conta={c.id}>
                    <span className="min-w-0 flex-1 text-sm">
                      <span className="block truncate text-ink">{c.fornecedor?.nome ?? c.numero}</span>
                      <span className="block text-xs text-ink-muted tabular-nums">{formatarMoeda(Number(c.saldoRestante))}, venceu {formatarData(String(c.dataVencimento))}</span>
                    </span>
                    <span className="w-32 shrink-0"><InputDinheiro valor={encargos[c.id] ?? null} onChange={(v) => setEncargos((x) => ({ ...x, [c.id]: v }))} aria-label={`Juros ou multa de ${c.numero}`} /></span>
                  </li>
                ))}
              </ul>
            </fieldset>
          )}
          {comBoleto.length > 0 && <BoletoAoReceber lote quantos={comBoleto.length} cancelar={cancelarBoletos} onCancelar={setCancelarBoletos} desabilitado={etapa === "enviando"} />}
          {cancelando > 0 && <p className="text-sm text-ink-muted tabular-nums" role="status" data-cancelando-boletos>Cancelando os boletos no banco: {cancelando} de {comBoleto.length}.</p>}
        </>
      )}

      {acao === "emAberto" && (
        <>
          {tipo === "receber" ? (
            <p className="text-sm text-ink-muted">
              Desfaz os recebimentos de cada conta: o valor volta a faltar.{" "}
              <Dica rotulo="Definir como em aberto" texto="Cada recebimento é estornado como no “Estornar recebimento” da conta: fica no histórico, riscado. O pago pelo boleto no banco não se desfaz aqui." />
            </p>
          ) : (
            <p className="text-sm text-ink-muted">
              Desfaz os pagamentos de cada conta: o valor volta a faltar.{" "}
              <Dica rotulo="Definir como em aberto" texto="Cada pagamento é estornado como no “Estornar pagamento” da conta: fica no histórico, riscado." />
            </p>
          )}
        </>
      )}

      {acao === "agendar" && (
        <p className="text-sm text-ink-muted">
          A situação mostra <strong className="text-ink">Agendado</strong> até o pagamento.{" "}
          <Dica rotulo="Marcar como agendado" texto="Para o pagamento já agendado no banco; guarda quando e quem marcou. Não altera o saldo nem os cartões." />
        </p>
      )}
      {acao === "desagendar" && (
        <p className="text-sm text-ink-muted">Tira a marca de agendado. A situação volta a seguir o vencimento.</p>
      )}

      {acao === "vencimento" && (
        <>
          <p className="text-sm text-ink-muted">
            {tipo === "receber" ? "Recebidas" : "Pagas"} e canceladas ficam como estão.{" "}
            <Dica rotulo="Vencimento e previsão" texto={tipo === "receber"
              ? "A previsão é a data que o cliente informou e não muda o boleto. A data vazia não muda."
              : "A previsão é a data em que a empresa pretende pagar. A data vazia fica como está em cada conta."} />
          </p>
          {modo === "datas" ? (
            // Como no Conta Azul: as duas datas lado a lado; a que ficar vazia não muda
            <FormGrid>
              <FormField label="Novo vencimento" error={erroCampo}><InputData value={novoVenc} onChange={setNovoVenc} aria-label="Novo vencimento" /></FormField>
              <FormField label={`Nova ${rotuloCampoData(tipo, "previsao").toLowerCase()}`}>
                <InputData value={novaPrev} onChange={setNovaPrev} aria-label={`Nova ${rotuloCampoData(tipo, "previsao").toLowerCase()}`} />
              </FormField>
            </FormGrid>
          ) : (
            <>
              <div className="flex flex-wrap gap-x-4 gap-y-2" role="radiogroup" aria-label="O que muda" data-campo-data>
                {CAMPOS_DA_LISTA[tipo].map((c) => (
                  <label key={c} className="inline-flex items-center gap-2 text-sm text-ink">
                    <input type="radio" name="campo-data" checked={campo === c} onChange={() => setCampo(c)} className="accent-acento" data-campo-venc={c} />
                    {rotuloCampoData(tipo, c)}
                  </label>
                ))}
              </div>
              <FormField label="Dias" error={erroCampo} dica="Soma os dias à data de cada conta. Negativo adianta.">
                <Input type="number" step="1" value={dias} onChange={(e) => setDias(e.target.value)} className="w-28" aria-label="Dias" data-dias-lote />
              </FormField>
            </>
          )}
          <button type="button" onClick={() => { setModo(modo === "datas" ? "dias" : "datas"); setTentou(false); }} className="text-sm font-medium text-acento hover:underline" data-modo-venc={modo === "datas" ? "dias" : "datas"}>
            {modo === "datas" ? "Somar dias à data de cada conta" : "Informar as datas"}
          </button>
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

      {acao === "aprovar" && (
        <p className="text-sm text-ink-muted">
          Libera o pagamento das marcadas.{" "}
          <Dica rotulo="Aprovar pagamento" texto="Se o valor, o fornecedor ou os dados de pagamento mudarem depois, a conta volta para aprovação." />
        </p>
      )}
      {acao === "recusar" && (
        <FormField label="Motivo" required error={erroCampo}><Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} maxLength={500} aria-label="Motivo da recusa" data-motivo-recusa /></FormField>
      )}

      {acao === "excluir" && (
        <p className="text-sm text-ink">As contas saem da lista e dos totais. O registro e o histórico ficam guardados.{" "}
          {tipo === "receber"
            ? <Dica rotulo="Excluir em lote" texto="Só a conta lançada à mão, sem recebimento, boleto nem nota fiscal. A de contrato, orçamento ou fatura se cancela." />
            : <Dica rotulo="Excluir em lote" texto="Só a conta lançada à mão e sem pagamento. A de compra, folha ou despesa de campo muda na origem." />}
        </p>
      )}

      {/* Resumo antes de confirmar: quem entra e quem fica de fora, com o porquê */}
      <div className={cn("rounded-lg p-3 text-sm space-y-2", nE ? "bg-surface-alt" : "bg-atencao-claro")} data-resumo-lote>
        <p className="text-ink">
          <strong data-resumo-elegiveis>{nE}</strong> {nE === 1 ? "será" : "serão"} {verbo(nE)}{(acao === "baixar" || acao === "aprovar") && nE > 0 && <> (<strong className="tabular-nums" data-resumo-total>{formatarMoeda(totalLote)}</strong>)</>}
          {nI > 0 && <>, <strong data-resumo-ignoradas>{nI}</strong> {nI === 1 ? "ignorada" : "ignoradas"} ({textoIgnoradas(resumo.porMotivo)})</>}
          {nI === 0 && "."}
        </p>
        {porPix.length > 0 && (
          <div className="text-atencao-texto" data-por-pix>
            <p>{textoPorPix(porPix.length, nE)} O boleto sai mesmo assim. Para deixar de fora, desmarque na lista.</p>
            <details className="mt-1 text-xs text-ink-muted">
              <summary className="cursor-pointer select-none w-fit" data-ver-por-pix>Ver as contas por Pix</summary>
              <p className="mt-1 max-h-24 overflow-y-auto">{porPix.map((c) => c.numero).join(", ")}</p>
            </details>
          </div>
        )}
        <Ignoradas itens={resumo.ignoradas.map((i) => ({ id: i.id, numero: i.numero, motivo: i.motivo! }))} />
      </div>

      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        <Button variant="secondary" onClick={() => onFechar(false)} disabled={etapa === "enviando"}>Voltar</Button>
        <Button variant={acao === "cancelar" || acao === "excluir" || acao === "emAberto" || acao === "recusar" ? "danger" : "primary"} onClick={confirmar} disabled={nE === 0 || etapa === "enviando"} data-confirmar-lote>
          {etapa === "enviando" ? <Loader2 className="w-4 h-4 animate-spin" /> : null}{" "}
          {/* No celular o nome inteiro não cabe ao lado do Voltar; o título da janela já diz o que muda */}
          {acao === "vencimento" ? <><span className="sm:hidden">Salvar ({nE})</span><span className="hidden sm:inline">{rot.rotulo} ({nE})</span></> : `${rot.rotulo} (${nE})`}
        </Button>
      </div>
    </div>
  );
}

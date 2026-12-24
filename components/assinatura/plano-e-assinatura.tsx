"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarClock, Check, CreditCard, ExternalLink, FileText, QrCode, ShieldCheck, Ticket } from "lucide-react";
import { cn } from "@/lib/utils";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { Dica } from "@/components/ui/dica";
import { confirmar, toast } from "@/components/ui/avisos";
import {
  CARENCIA_DIAS, FORMAS_PAGAMENTO, msgIaTesteAcabou, msgIaTesteAviso, ROTULO_FORMA, dataBR, emAberto, planoContratavel, primeiraFaturaEmAberto, reais, rotuloDoCartao,
  type FaseAcesso, type FormaPagamento, type PlanoTela,
} from "@/lib/assinatura/regras";
import type { TelaAssinatura } from "@/lib/assinatura/servidor";
import type { PreviaCupom } from "@/lib/assinatura/cupons-servidor";
import type { PreviaPlano } from "@/lib/assinatura/cupons";
import { Input } from "@/components/ui/input";
import { Modal, RodapeJanela } from "@/components/ui/modal";
import { FormField } from "@/components/ui/form-field";
import { Textarea } from "@/components/ui/textarea";
import { Tabs } from "@/components/ui/tabs";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import { ABAS_PLANO, type AbaPlano } from "@/lib/assinatura/abas";
import { HistoricoPagamento, RECORRENCIA, periodoBR } from "@/components/assinatura/historico-pagamento";
import { DadosFaturamento } from "@/components/assinatura/dados-faturamento";
import { PrimeiraVez } from "@/components/ui/sem-dado";

const TOM_FASE: Record<FaseAcesso, TomStatus> = {
  SEM_ASSINATURA: "previsto", ISENTA: "acento", TESTE: "previsto", EM_DIA: "ok", CARENCIA: "atencao", LEITURA: "atrasado",
};
const ICONE_FORMA: Record<FormaPagamento, typeof CreditCard> = { CARTAO: CreditCard, PIX: QrCode, BOLETO: FileText };

/** O que pede atenção na situação (null = em dia: os valores e as datas já dizem tudo). */
function fraseDaSituacao(t: TelaAssinatura): string | null {
  const { estado, assinatura } = t;
  if (assinatura?.situacao === "CANCELADA") {
    return estado.fase === "LEITURA"
      ? "Assinatura cancelada: o sistema está somente leitura até assinar de novo. Nenhum dado foi apagado."
      : `Assinatura cancelada. Uso normal até ${dataBR(assinatura.acessoAte ?? null)}; depois, somente leitura.`;
  }
  switch (estado.fase) {
    case "SEM_ASSINATURA": return "Escolha um plano para começar o teste grátis ou assinar.";
    case "ISENTA": return "Esta empresa usa o Frivo sem cobrança.";
    case "TESTE": {
      const ate = dataBR(assinatura?.testeAte ?? null);
      return estado.diasDeTeste === 1 ? `Último dia do teste grátis: ${ate}.` : `Faltam ${estado.diasDeTeste} dias de teste grátis, até ${ate}.`;
    }
    case "EM_DIA": return null;
    case "CARENCIA": {
      const n = estado.diasAteLeitura;
      const prazo = n === 1 ? "1 dia" : `${n} dias`;
      if (primeiraFaturaEmAberto(estado)) return `Primeira fatura em aberto. Somente leitura em ${prazo} sem o pagamento.`;
      const desde = dataBR(estado.faturaVencidaEm ?? estado.pendenteDesde);
      return `Fatura em atraso desde ${desde}. Pague para não ficar em somente leitura.`;
    }
    case "LEITURA": return estado.testeAcabou
      ? "O teste grátis acabou: o sistema está somente leitura até assinar. Nenhum dado foi apagado."
      : "O sistema está somente leitura até o pagamento. Nenhum dado foi apagado.";
  }
}

interface Props {
  inicial: TelaAssinatura;
  /** O cupom do link (/configuracoes/assinatura?cupom=CODIGO): já vem preenchido e conferido. */
  cupomInicial?: string;
  /** A aba do link (?aba=historico). */
  abaInicial?: AbaPlano;
}

/** O preço com o cupom, antes de confirmar: o cheio riscado, o valor, o desconto e até quando vale. */
function PrecoComCupom({ previa }: { previa: PreviaPlano }) {
  if (previa.motivo) return <p className="text-sm text-atencao-texto" data-cupom-nao-vale>{previa.motivo}</p>;
  const comDesconto = previa.valorCentavos !== null && previa.precoCheioCentavos !== null && previa.valorCentavos < previa.precoCheioCentavos;
  return (
    <div className="rounded-lg bg-acento-claro px-3 py-2 text-sm space-y-0.5" data-preco-cupom>
      {comDesconto && <div className="text-ink-muted">Preço cheio <span className="line-through tabular-nums">{reais(previa.precoCheioCentavos)}</span></div>}
      {previa.desconto && <div className="text-ink" data-desconto-cupom>{previa.desconto}{previa.descontoAte ? ` até ${dataBR(previa.descontoAte)}` : ""}</div>}
      {comDesconto && <div className="font-semibold text-ink tabular-nums" data-valor-cupom>{reais(previa.valorCentavos)} por mês</div>}
      {previa.testeAte && <div className="text-ink" data-teste-cupom>Teste grátis até {dataBR(previa.testeAte)}</div>}
    </div>
  );
}

const ate = (n: number | null, um: string, varios: string) => (n === null ? `${varios[0].toUpperCase()}${varios.slice(1)} ilimitados` : `Até ${n} ${n === 1 ? um : varios}`);

/** O que o plano inclui: a frase do cadastro, os limites e os recursos que só alguns planos têm. */
function OQueInclui({ plano: p }: { plano: PlanoTela }) {
  const itens = [
    ate(p.limiteTecnicos, "técnico", "técnicos"),
    ate(p.limiteUsuariosEscritorio, "usuário de escritório", "usuários de escritório"),
    ...(p.frivoIa ? ["Frivo IA"] : []),
    ...(p.licitacoes ? ["Licitações"] : []),
  ];
  return (
    <div className="space-y-2 text-sm" data-inclui>
      {p.descricao && <p className="text-ink-muted">{p.descricao}</p>}
      <ul className="space-y-1">
        {itens.map((t) => (
          <li key={t} className="flex items-center gap-1.5 text-ink"><Check className="w-3.5 h-3.5 text-ok-texto shrink-0" aria-hidden />{t}</li>
        ))}
      </ul>
    </div>
  );
}

/** As vagas em uso e o uso da IA no teste; no limite, o aviso de mudar de plano. */
function UsoDoPlano({ vagas, ia }: { vagas: TelaAssinatura["vagas"]; ia: TelaAssinatura["iaNoTeste"] }) {
  const linhas = [
    { id: "tecnicos", rotulo: "Técnicos", ...vagas.tecnicos },
    { id: "usuarios", rotulo: "Usuários de escritório", ...vagas.usuarios },
    ...(ia ? [{ id: "ia", rotulo: "Pedidos à Frivo IA no teste", usados: ia.usados, limite: ia.limite as number | null }] : []),
  ];
  // As vagas: no limite, mudar de plano. A IA no teste tem o próprio aviso (a partir de 80% e quando acaba)
  const noLimite = linhas.some((l) => l.id !== "ia" && l.limite !== null && l.usados >= l.limite);
  const avisoIa = !ia || ia.fase === "livre" ? null : ia.fase === "acabou" ? msgIaTesteAcabou(ia.limite) : msgIaTesteAviso(ia.usados, ia.limite);
  return (
    <div className="space-y-2" data-uso-plano>
      <h4 className="text-sm font-semibold text-ink">Uso do plano</h4>
      <dl className="space-y-2">
        {linhas.map((l) => (
          <Linha key={l.id} rotulo={l.rotulo} dados={{ "data-vaga": l.id }} classeValor={l.limite !== null && l.usados >= l.limite ? "font-semibold text-atencao-texto" : undefined}>
            {l.limite === null ? `${l.usados} (ilimitado)` : `${l.usados} de ${l.limite}`}
          </Linha>
        ))}
      </dl>
      {avisoIa && <p className="text-sm text-atencao-texto" data-aviso-ia-teste={ia!.fase}>{avisoIa}</p>}
      {noLimite && <p className="text-sm text-atencao-texto" data-no-limite>No limite do plano. Quem já está cadastrado continua; para cadastrar mais, mude de plano.</p>}
    </div>
  );
}

/** Uma linha do cartão: o rótulo à esquerda, o valor à direita. */
function Linha({ rotulo, children, dados, classeValor, forte }: { rotulo: string; children: React.ReactNode; dados?: Record<`data-${string}`, string>; classeValor?: string; forte?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 text-sm" {...dados}>
      <dt className={forte ? "font-semibold text-ink" : "text-ink-muted"}>{rotulo}</dt>
      <dd className={cn("text-right tabular-nums", classeValor ?? "text-ink")}>{children}</dd>
    </div>
  );
}

/** Cartão, Pix ou boleto. O cartão é digitado na página do Asaas: aqui só se escolhe a forma. */
function EscolhaDaForma({ nome, forma, onForma }: { nome: string; forma: FormaPagamento; onForma: (f: FormaPagamento) => void }) {
  return (
    <>
      <fieldset>
        <legend className="text-sm font-medium text-ink mb-2">Forma de pagamento</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {FORMAS_PAGAMENTO.map((f) => {
            const Icone = ICONE_FORMA[f];
            return (
              <label key={f} className={cn("flex items-center gap-2 rounded-lg border px-3 py-2 text-sm cursor-pointer",
                forma === f ? "border-acento bg-acento-claro text-ink" : "border-surface-border text-ink-muted")}>
                <input type="radio" name={`forma-${nome}`} value={f} checked={forma === f} onChange={() => onForma(f)} className="sr-only" data-forma={f} />
                <Icone className="w-4 h-4" aria-hidden /> {ROTULO_FORMA[f]}
              </label>
            );
          })}
        </div>
      </fieldset>
      <p className="flex items-start gap-1.5 text-xs text-ink-muted">
        <ShieldCheck className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden />
        O pagamento é feito na página segura do Asaas. O Frivo não recebe os dados do cartão.
      </p>
    </>
  );
}

/**
 * Configurações › Plano e faturamento (só o administrador da empresa), em quatro abas: Resumo do plano (o plano atual, o
 * uso, a próxima renovação e a forma de pagamento), Histórico de pagamento, Dados de faturamento e Backup da conta.
 * O cartão é digitado na página do Asaas; aqui aparecem só a bandeira e os 4 últimos dígitos.
 */
export function PlanoEAssinatura({ inicial, cupomInicial, abaInicial = "resumo" }: Props) {
  const router = useRouter();
  const [aba, setAba] = useState<AbaPlano>(abaInicial);
  const [vendoPlanos, setVendoPlanos] = useState(!!cupomInicial);
  const [alterandoForma, setAlterandoForma] = useState(false);
  const [tela, setTela] = useState(inicial);
  const [cupomAberto, setCupomAberto] = useState(!!cupomInicial);
  const [codigo, setCodigo] = useState(cupomInicial ?? "");
  const [previa, setPrevia] = useState<PreviaCupom | null>(null);
  const [erroCupom, setErroCupom] = useState<string | null>(null);
  const [conferindo, setConferindo] = useState(false);
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const [forma, setForma] = useState<FormaPagamento>(inicial.assinatura?.formaPagamento ?? "PIX");
  const [enviando, setEnviando] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const { modo, estado, assinatura, planos, cobrancas, resumo } = tela;
  const desligada = modo === "desligado";
  const isenta = estado.fase === "ISENTA";
  // A mais antiga em aberto primeiro (as faturas vêm da mais nova para a mais velha)
  const aPagar = cobrancas.filter((c) => emAberto(c.situacao) && c.link).at(-1) ?? null;
  const pagarJa = aPagar && aPagar.vencimento <= tela.hoje ? aPagar : null;
  const temPlano = !!assinatura?.planoNome && !isenta;
  const mostraPlanos = !isenta && (vendoPlanos || !temPlano);
  const frase = fraseDaSituacao(tela);
  const cupomAtual = assinatura?.cupom ?? null;
  const podeCupom = !isenta && !desligada && !cupomAtual;
  const previaDe = (p: PlanoTela) => previa?.planos.find((x) => x.planoId === p.id) ?? null;
  const cupomVale = (p: PlanoTela) => { const x = previaDe(p); return !!x && !x.motivo; };

  async function conferirCupom(texto = codigo) {
    if (!texto.trim()) return;
    setConferindo(true);
    setErroCupom(null);
    try {
      const r = await fetch("/api/assinatura", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "conferir-cupom", cupom: texto }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setPrevia(null); setErroCupom(d.erro ?? "Não foi possível conferir o cupom. Tente de novo."); return; }
      setPrevia(d as PreviaCupom);
    } finally {
      setConferindo(false);
    }
  }

  // O link com o cupom: confere uma vez, ao abrir a tela
  const conferiuDoLink = useRef(false);
  useEffect(() => {
    if (!cupomInicial || conferiuDoLink.current || !podeCupom) return;
    conferiuDoLink.current = true;
    void conferirCupom(cupomInicial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // O pagamento é em outra aba, na página do Asaas: na volta, a tela lê a situação de novo
  const temFaturaAberta = cobrancas.some((c) => emAberto(c.situacao));
  useEffect(() => {
    if (!temFaturaAberta) return;
    let lendo = false;
    const aoVoltar = async () => {
      if (document.visibilityState !== "visible" || lendo) return;
      lendo = true;
      try {
        const r = await fetch("/api/assinatura").catch(() => null);
        const d = r?.ok ? ((await r.json().catch(() => null)) as TelaAssinatura | null) : null;
        if (!d || JSON.stringify([d.estado, d.cobrancas]) === JSON.stringify([tela.estado, tela.cobrancas])) return;
        setTela(d);
        router.refresh();
      } finally {
        lendo = false;
      }
    };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => document.removeEventListener("visibilitychange", aoVoltar);
  }, [temFaturaAberta, tela, router]);

  function tirarCupom() {
    setPrevia(null);
    setErroCupom(null);
    setCodigo("");
    setCupomAberto(false);
  }

  async function aplicarCupomAgora() {
    if (!previa) return;
    const p = assinatura?.planoId ? planos.find((x) => x.id === assinatura.planoId) : null;
    const doPlano = p ? previaDe(p) : null;
    if (doPlano?.motivo) { toast(doPlano.motivo, "erro"); return; }
    const linhas = [previa.resumo, doPlano?.desconto && doPlano.valorCentavos !== null ? `${reais(doPlano.valorCentavos)} por mês${doPlano.descontoAte ? ` até ${dataBR(doPlano.descontoAte)}` : ""}.` : "",
      doPlano?.testeAte ? `Teste grátis até ${dataBR(doPlano.testeAte)}.` : ""].filter(Boolean);
    const ok = await confirmar({ titulo: `Aplicar o cupom ${previa.codigo}?`, mensagem: linhas.join(" "), confirmarTexto: "Aplicar cupom" });
    if (!ok) return;
    await pedir({ acao: "aplicar-cupom", cupom: previa.codigo }, "Cupom aplicado.");
  }

  async function pedir(corpo: Record<string, unknown>, sucesso: string) {
    setEnviando(true);
    try {
      const r = await fetch("/api/assinatura", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível concluir agora. Tente de novo.", "erro"); return; }
      setTela(d as TelaAssinatura);
      setEscolhido(null);
      setVendoPlanos(false);
      setAlterandoForma(false);
      if (corpo.cupom) { setPrevia(null); setCupomAberto(false); setCodigo(""); }
      toast(sucesso);
      // A faixa do topo e os botões de gravar vêm do layout: sem isto, seguiam dizendo a situação de antes
      router.refresh();
    } finally {
      setEnviando(false);
    }
  }

  async function cancelarAssinatura() {
    await pedir({ acao: "cancelar", ...(motivo.trim() ? { motivo: motivo.trim() } : {}) }, "Assinatura cancelada.");
    setCancelando(false);
    setMotivo("");
  }

  async function reativar() {
    const r = assinatura?.reativar;
    if (!r) return;
    const ok = await confirmar({
      titulo: "Reativar a assinatura?",
      mensagem: r.vencimento
        ? `Plano ${assinatura!.planoNome}: ${reais(r.valorCentavos)} por mês${assinatura!.formaPagamento ? `, ${ROTULO_FORMA[assinatura!.formaPagamento]}` : ""}. A próxima fatura vence em ${dataBR(r.vencimento)}.`
        : `O teste grátis continua até ${dataBR(assinatura!.testeAte)}, sem cobrança.`,
      confirmarTexto: "Reativar assinatura", cancelarTexto: "Voltar",
    });
    if (ok) await pedir({ acao: "reativar" }, "Assinatura reativada.");
  }

  async function comecarTeste(p: PlanoTela) {
    const x = cupomVale(p) ? previaDe(p) : null;
    const ok = await confirmar({
      titulo: `Começar o teste grátis do plano ${p.nome}?`,
      mensagem: x
        ? `Cupom ${previa!.codigo}: ${previa!.resumo}.${x.testeAte ? ` Teste até ${dataBR(x.testeAte)}, sem cobrança e sem cartão.` : ""}`
        : `São ${p.diasTeste} dias sem cobrança e sem cartão. No fim, escolha a forma de pagamento para continuar.`,
      confirmarTexto: "Começar teste",
    });
    if (ok) await pedir({ acao: "teste", planoId: p.id, ...(x ? { cupom: previa!.codigo } : {}) }, "Teste grátis começou.");
  }

  async function assinar(p: PlanoTela) {
    const troca = assinatura?.assinou;
    const comCupom = cupomVale(p) ? { cupom: previa!.codigo } : {};
    await pedir({ acao: "assinar", planoId: p.id, forma, ...comCupom }, troca ? "Assinatura atualizada." : "Assinatura criada. Pague a fatura pelo link.");
  }

  async function salvarForma() {
    if (!assinatura?.planoId) return;
    await pedir({ acao: "assinar", planoId: assinatura.planoId, forma }, forma === "CARTAO" ? "Forma de pagamento salva. O cartão é informado ao pagar a fatura." : "Forma de pagamento salva.");
  }

  function mudarAba(id: string) {
    setAba(id as AbaPlano);
    window.history.replaceState(null, "", id === "resumo" ? window.location.pathname : `?aba=${id}`);
  }

  return (
    <div data-plano-assinatura>
      <Tabs tabs={[...ABAS_PLANO]} active={aba} onChange={mudarAba}>
        {() => (
          <div className="pt-5">
            {aba === "resumo" && resumoDoPlano()}
            {aba === "historico" && <HistoricoPagamento cobrancas={cobrancas} />}
            {aba === "faturamento" && <DadosFaturamento dados={tela.faturamento} onSalvo={setTela} />}
            {aba === "backup" && <BackupDaConta />}
          </div>
        )}
      </Tabs>
    </div>
  );

  function resumoDoPlano() {
    return (
    <div className="space-y-6">
      <section className="bg-white border border-surface-border rounded-card shadow-card" data-planos-e-atual>
        <div className="flex flex-wrap items-center gap-2 px-4 sm:px-5 py-4 border-b border-surface-border">
          <h2 className="font-display text-lg font-semibold text-ink">Planos</h2>
          <Dica rotulo="Atraso" texto={`Com uma fatura em atraso, o uso continua normal por ${CARENCIA_DIAS} dias, com aviso no topo. Depois, o sistema fica somente leitura até o pagamento: tudo continua visível e nada é apagado.`} />
          {modo === "simulado" && <StatusPill tom="acento" tamanho="sm" data-simulacao>Simulação</StatusPill>}
        </div>
        <div className="p-4 sm:p-5 space-y-4">
        {temPlano ? (
          <div className="grid gap-4 lg:grid-cols-2 items-start" data-plano-e-pagamento>
            <article className="border border-acento rounded-card" data-situacao>
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-surface-border">
                <h3 className="font-display text-base font-semibold text-ink">Plano atual</h3>
                <StatusPill tom={assinatura!.situacao === "CANCELADA" ? "atencao" : TOM_FASE[estado.fase]} data-fase={estado.fase}>{tela.rotulo}</StatusPill>
              </div>
              <div className="p-4 space-y-4">
                {frase && <p className={cn("rounded-lg px-3 py-2 text-sm", estado.fase === "TESTE" ? "bg-acento-claro text-ink" : "bg-atencao-claro text-atencao-texto")} data-frase-situacao>{frase}</p>}
                <dl className="space-y-3" data-plano-atual>
                  <Linha rotulo="Plano" forte>{assinatura!.planoNome}</Linha>
                  <Linha rotulo="Recorrência" forte>{RECORRENCIA}</Linha>
                  <Linha rotulo="Período" forte dados={{ "data-periodo": "" }}>{periodoBR(resumo.periodo)}</Linha>
                </dl>
                <div className="space-y-2">
                  <h4 className="text-sm font-semibold text-ink">Valores detalhados</h4>
                  <dl className="space-y-2">
                    <Linha rotulo="Valor pago" dados={{ "data-valor-pago": "" }}>
                      {resumo.valorPagoCentavos !== null ? `${reais(resumo.valorPagoCentavos)}${resumo.planoDoPeriodo ? ` (plano ${resumo.planoDoPeriodo})` : ""}`
                        : resumo.noTeste ? "Sem cobrança no teste" : resumo.estornado ? "Estornado" : !resumo.periodo ? "–" : aPagar ? "Em aberto" : "Nenhum pagamento"}
                    </Linha>
                    <Linha rotulo="Valor original do plano" dados={{ "data-valor-original": "" }}>{reais(resumo.valorOriginalCentavos)}</Linha>
                  </dl>
                </div>
                {(cupomAtual || assinatura!.reajuste) && (
                  <div className="space-y-2 border-t border-dashed border-surface-border pt-3 text-sm text-ink">
                    {cupomAtual && (
                      <p className="flex items-start gap-1.5" data-cupom-atual={cupomAtual.codigo}>
                        <Ticket className="w-3.5 h-3.5 mt-0.5 text-acento shrink-0" aria-hidden />
                        <span>{cupomAtual.encerrado ? `Cupom ${cupomAtual.codigo} encerrado` : <>Cupom {cupomAtual.codigo}: {cupomAtual.resumo}
                          {cupomAtual.descontoAte ? `. Válido até ${dataBR(cupomAtual.descontoAte)}` : ""}
                          {cupomAtual.precoGarantidoAte ? `. Preço garantido até ${dataBR(cupomAtual.precoGarantidoAte)}` : ""}</>}</span>
                      </p>
                    )}
                    {assinatura!.reajuste && (
                      <p className="flex items-start gap-1.5" data-reajuste-cliente={assinatura!.reajuste.data}>
                        <CalendarClock className="w-3.5 h-3.5 mt-0.5 text-acento shrink-0" aria-hidden />
                        <span>Novo valor: {reais(assinatura!.reajuste.valorCentavos)} por mês nas faturas a partir de {dataBR(assinatura!.reajuste.data)}.</span>
                      </p>
                    )}
                  </div>
                )}
                <UsoDoPlano vagas={tela.vagas} ia={tela.iaNoTeste} />
              </div>
              {!desligada && (assinatura!.cancelar || pagarJa || assinatura!.reativar || !vendoPlanos) && (
                <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-t border-surface-border">
                  {assinatura!.cancelar && (
                    <button type="button" className="mr-auto py-2 text-sm text-ink-muted underline-offset-2 hover:underline hover:text-atrasado-texto" disabled={enviando} onClick={() => setCancelando(true)} data-abrir-cancelar>
                      Cancelar assinatura
                    </button>
                  )}
                  <div className="ml-auto flex flex-wrap gap-2">
                    {pagarJa && (
                      <a href={pagarJa.link!} target="_blank" rel="noopener noreferrer" className="btn-primary" data-pagar-agora>
                        <ExternalLink className="w-4 h-4" aria-hidden /> Pagar {reais(pagarJa.valorCentavos)}
                      </a>
                    )}
                    {assinatura!.reativar && <button type="button" className="btn-primary" disabled={enviando} onClick={reativar} data-reativar>Reativar assinatura</button>}
                    {!vendoPlanos && (
                      <button type="button" className={assinatura!.assinou || assinatura!.reativar || pagarJa ? "btn-secondary" : "btn-primary"} disabled={enviando} onClick={() => setVendoPlanos(true)} data-ver-planos>
                        {assinatura!.assinou ? "Mudar de plano" : "Escolher plano"}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </article>
            {/* Ao lado do plano no escritório; no celular, um embaixo do outro */}
            {(resumo.proxima || (assinatura!.assinou && assinatura!.formaPagamento)) && (
              <div className="grid gap-4">
                {resumo.proxima && (
                  <article className="border border-surface-border rounded-card" data-proxima-renovacao>
                    <h3 className="font-display text-base font-semibold text-ink px-4 py-3 border-b border-surface-border">Próxima renovação</h3>
                    <div className="flex flex-wrap items-end gap-x-8 gap-y-4 p-4">
                      {([
                        ["recorrencia", "Recorrência", RECORRENCIA], ["data", "Próxima renovação", dataBR(resumo.proxima.data)],
                        ["forma", "Forma de pagamento", assinatura?.formaPagamento ? ROTULO_FORMA[assinatura.formaPagamento] : "–"], ["valor", "Valor", reais(resumo.proxima.valorCentavos)],
                      ] as const).map(([id, rotulo, valor]) => (
                        <div key={id} data-renovacao={id}>
                          <p className="text-sm text-ink-muted">{rotulo}</p>
                          <p className="font-semibold text-ink tabular-nums">{valor}</p>
                        </div>
                      ))}
                      {aPagar && !pagarJa && aPagar.vencimento === resumo.proxima.data && (
                        <a href={aPagar.link!} target="_blank" rel="noopener noreferrer" className="btn-secondary sm:ml-auto" data-antecipar>Pagar agora</a>
                      )}
                    </div>
                  </article>
                )}
                {assinatura?.assinou && assinatura.formaPagamento && (
                  <article className="border border-surface-border rounded-card" data-forma-atual={assinatura.formaPagamento}>
                    <h3 className="font-display text-base font-semibold text-ink px-4 py-3 border-b border-surface-border">Forma de pagamento</h3>
                    <div className="flex flex-wrap items-end gap-x-8 gap-y-4 p-4">
                      <div>
                        <p className="text-sm text-ink-muted">Forma de pagamento</p>
                        <p className="font-semibold text-ink">{ROTULO_FORMA[assinatura.formaPagamento]}</p>
                      </div>
                      {assinatura.formaPagamento === "CARTAO" && (
                        <div data-cartao>
                          <p className="text-sm text-ink-muted">Cartão</p>
                          <p className="font-semibold text-ink tabular-nums">{resumo.cartao ? rotuloDoCartao(resumo.cartao) : "Informado ao pagar a fatura"}</p>
                        </div>
                      )}
                      {!desligada && (
                        <button type="button" className="btn-secondary sm:ml-auto" disabled={enviando} onClick={() => { setForma(assinatura.formaPagamento!); setAlterandoForma(true); }} data-alterar-forma>Editar</button>
                      )}
                    </div>
                  </article>
                )}
              </div>
            )}
          </div>
        ) : frase && <p className="text-sm text-ink-muted" data-frase-situacao>{frase}</p>}
        {desligada && (
          <p className="text-sm text-ink-muted" data-desligada>A assinatura pelo Frivo ainda não está disponível.</p>
        )}
        {podeCupom && (
          <div data-tenho-cupom>
            {!cupomAberto ? (
              <button type="button" className="inline-flex items-center gap-1.5 text-sm text-acento hover:underline" onClick={() => setCupomAberto(true)} data-abrir-cupom>
                <Ticket className="w-4 h-4" aria-hidden /> Tenho um cupom
              </button>
            ) : (
              <div className="space-y-2">
                <form className="flex flex-wrap items-start gap-2" onSubmit={(e) => { e.preventDefault(); void conferirCupom(); }}>
                  <div className="w-48">
                    <Input value={codigo} onChange={(e) => { setCodigo(e.target.value.toUpperCase()); setPrevia(null); setErroCupom(null); }}
                      maxLength={30} placeholder="Código do cupom" aria-label="Código do cupom" error={!!erroCupom} data-codigo-cupom />
                  </div>
                  <button type="submit" className="btn-secondary" disabled={conferindo || !codigo.trim()} data-conferir-cupom>{conferindo ? "Conferindo..." : "Conferir"}</button>
                  <button type="button" className="btn-ghost text-sm text-ink-muted hover:text-ink px-2 py-2" onClick={tirarCupom}>Cancelar</button>
                </form>
                {erroCupom && <p className="text-sm text-atrasado" role="alert" data-erro-cupom>{erroCupom}</p>}
                {previa && (
                  <div className="text-sm space-y-1" data-previa-cupom={previa.codigo}>
                    <p className="text-ink"><span className="font-semibold">{previa.codigo}</span>: {previa.resumo}.</p>
                    {previa.aviso && <p className="text-atencao-texto" data-aviso-cupom>{previa.aviso}</p>}
                    {assinatura ? (
                      <button type="button" className="btn-primary" disabled={enviando} onClick={aplicarCupomAgora} data-aplicar-cupom>Aplicar cupom</button>
                    ) : (
                      <p className="text-ink-muted">Os preços com o cupom aparecem nos planos.</p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
        {mostraPlanos && (
          <div className="space-y-3" data-planos>
            {temPlano && (
              <div className="flex items-center justify-between gap-2 border-t border-surface-border pt-4">
                <h3 className="font-display text-base font-semibold text-ink">{assinatura!.assinou ? "Mudar de plano" : "Escolher plano"}</h3>
                <button type="button" className="btn-ghost text-sm" onClick={() => { setVendoPlanos(false); setEscolhido(null); }} data-fechar-planos>Fechar</button>
              </div>
            )}
          {planos.length === 0 && <p className="text-sm text-ink-muted" data-sem-planos>Os planos ainda não foram definidos.</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            {planos.map((p) => {
              const atual = assinatura?.planoId === p.id;
              const contratavel = planoContratavel(p);
              const comCupom = previaDe(p);
              const podeTestar = !assinatura && contratavel && (p.diasTeste > 0 || (cupomVale(p) && !!comCupom?.testeAte)) && !desligada;
              const aberto = escolhido === p.id;
              return (
                <article key={p.id} data-plano={p.ordem}
                  className={cn("bg-white border rounded-card shadow-card p-4 sm:p-5 flex flex-col gap-3", atual ? "border-acento" : "border-surface-border")}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-display text-base font-semibold text-ink">{p.nome}</h3>
                      <p className="text-sm text-ink-muted">{p.diasTeste > 0 ? `${p.diasTeste} dias de teste grátis` : "Sem teste grátis"}</p>
                    </div>
                    {atual && <StatusPill tom="acento" tamanho="sm">Plano atual</StatusPill>}
                  </div>
                  <p className="font-display text-2xl font-semibold tabular-nums text-ink" data-valor-plano>
                    {reais(p.valorCentavos)}{p.valorCentavos !== null && <span className="text-sm font-normal text-ink-muted"> por mês</span>}
                  </p>
                  {comCupom && <PrecoComCupom previa={comCupom} />}
                  <OQueInclui plano={p} />
                  {!aberto && (
                    <div className="mt-auto flex flex-wrap gap-2">
                      {podeTestar && (
                        <button type="button" className="btn-primary" disabled={enviando} onClick={() => comecarTeste(p)} data-comecar-teste>Começar teste grátis</button>
                      )}
                      {contratavel && !desligada && (!atual || !assinatura?.assinou) && (
                        <button type="button" className={podeTestar ? "btn-secondary" : "btn-primary"} disabled={enviando} onClick={() => setEscolhido(p.id)} data-assinar>
                          {assinatura?.assinou ? "Trocar para este plano" : "Assinar"}
                        </button>
                      )}
                    </div>
                  )}
                  {aberto && (
                    <div className="mt-auto space-y-3 border-t border-surface-border pt-3" data-escolher-forma>
                      <EscolhaDaForma nome={p.id} forma={forma} onForma={setForma} />
                      <div className="flex flex-wrap gap-2">
                        <button type="button" className="btn-primary" disabled={enviando} onClick={() => assinar(p)} data-confirmar-assinatura>
                          {enviando ? "Enviando..." : assinatura?.assinou ? "Salvar" : "Assinar"}
                        </button>
                        <button type="button" className="btn-secondary" disabled={enviando} onClick={() => setEscolhido(null)}>Cancelar</button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
          </div>
        )}
        </div>
      </section>
      {assinatura?.cancelar && (
        <Modal aberto={cancelando} onFechar={() => setCancelando(false)} titulo="Cancelar a assinatura?">
          <div className="space-y-3 text-sm text-ink" data-janela-cancelar>
            <p data-cancelar-ate>
              {assinatura.cancelar.noTeste ? "No teste grátis nada é cobrado. " : "A cobrança para. "}
              {assinatura.cancelar.semMesPago ? "Sem mês pago em vigor, o sistema fica somente leitura a partir de hoje." : `Uso normal até ${dataBR(assinatura.cancelar.ate)}; depois, somente leitura.`}
            </p>
            <p>Nada é apagado. É possível assinar de novo a qualquer hora.</p>
            {assinatura.cancelar.perdeCupom && (
              <p className="rounded-lg bg-atencao-claro px-3 py-2 text-atencao-texto" data-cancelar-cupom={assinatura.cancelar.perdeCupom}>
                {assinatura.cancelar.garantia
                  ? `O cupom ${assinatura.cancelar.perdeCupom} perde o preço garantido. Ao assinar de novo, vale o preço do dia.`
                  : `O desconto do cupom ${assinatura.cancelar.perdeCupom} se perde.`}
              </p>
            )}
            <FormField label="Motivo (opcional)">
              <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} rows={2} data-motivo-cancelar />
            </FormField>
            <RodapeJanela>
              <button type="button" className="btn-secondary" disabled={enviando} onClick={() => setCancelando(false)}>Voltar</button>
              <button type="button" className="btn-danger" disabled={enviando} onClick={cancelarAssinatura} data-confirmar-cancelar>
                {enviando ? "Cancelando..." : "Cancelar assinatura"}
              </button>
            </RodapeJanela>
          </div>
        </Modal>
      )}

      <Modal aberto={alterandoForma} onFechar={() => setAlterandoForma(false)} titulo="Editar forma de pagamento">
        <div className="space-y-4" data-janela-forma>
          <EscolhaDaForma nome="atual" forma={forma} onForma={setForma} />
          {forma === "CARTAO" && assinatura?.formaPagamento === "CARTAO" && (
            <p className="text-sm text-ink" data-trocar-cartao>
              {aPagar ? "O cartão novo é informado na página do Asaas, ao pagar a fatura em aberto." : "O cartão novo é informado ao pagar a próxima fatura, quando ela for gerada."}
            </p>
          )}
          <RodapeJanela>
            <button type="button" className="btn-secondary" disabled={enviando} onClick={() => setAlterandoForma(false)}>Cancelar</button>
            {forma !== assinatura?.formaPagamento
              ? <button type="button" className="btn-primary" disabled={enviando} onClick={salvarForma} data-salvar-forma>{enviando ? "Salvando..." : "Salvar"}</button>
              : forma === "CARTAO" && aPagar && <a href={aPagar.link!} target="_blank" rel="noopener noreferrer" className="btn-primary" data-informar-cartao>Informar cartão novo</a>}
          </RodapeJanela>
        </div>
      </Modal>
    </div>
    );
  }
}

/** Aba Backup da conta: leva à exportação de todos os dados (Configurações › Exportar dados), que confere quem pede. */
function BackupDaConta() {
  return (
    <section className="bg-white border border-surface-border rounded-card shadow-card" data-backup>
      <h2 className="font-display text-lg font-semibold text-ink px-4 sm:px-5 py-4 border-b border-surface-border">Backup da conta</h2>
      <div className="p-4 sm:p-5 space-y-4">
        <p className="text-sm text-ink">Cópia completa dos dados da empresa em um arquivo. Só o administrador gera.</p>
        <Link href={hrefSecaoConfig("exportar-dados")} className="btn-secondary" data-fazer-backup>Fazer backup da conta</Link>
      </div>
    </section>
  );
}

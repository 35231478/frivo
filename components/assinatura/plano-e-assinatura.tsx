"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarClock, Check, CreditCard, ExternalLink, FileText, QrCode, ShieldCheck, Ticket } from "lucide-react";
import { cn } from "@/lib/utils";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { Dica } from "@/components/ui/dica";
import { confirmar, toast } from "@/components/ui/avisos";
import {
  CARENCIA_DIAS, FORMAS_PAGAMENTO, ROTULO_COBRANCA, ROTULO_FORMA, dataBR, emAberto, planoContratavel, reais,
  type FaseAcesso, type FormaPagamento, type PlanoTela, type SituacaoCobranca,
} from "@/lib/assinatura/regras";
import type { TelaAssinatura } from "@/lib/assinatura/servidor";
import type { PreviaCupom } from "@/lib/assinatura/cupons-servidor";
import type { PreviaPlano } from "@/lib/assinatura/cupons";
import { Input } from "@/components/ui/input";
import { Modal, RodapeJanela } from "@/components/ui/modal";
import { FormField } from "@/components/ui/form-field";
import { Textarea } from "@/components/ui/textarea";

const TOM_FASE: Record<FaseAcesso, TomStatus> = {
  SEM_ASSINATURA: "previsto", ISENTA: "acento", TESTE: "previsto", EM_DIA: "ok", CARENCIA: "atencao", LEITURA: "atrasado",
};
const TOM_COBRANCA: Record<SituacaoCobranca, TomStatus> = { PENDENTE: "previsto", PAGA: "ok", VENCIDA: "atrasado", ESTORNADA: "atencao", CANCELADA: "previsto" };
const ICONE_FORMA: Record<FormaPagamento, typeof CreditCard> = { CARTAO: CreditCard, PIX: QrCode, BOLETO: FileText };

/** A frase da situação, abaixo do título. */
function fraseDaSituacao(t: TelaAssinatura): string {
  const { estado, assinatura } = t;
  if (assinatura?.situacao === "CANCELADA") {
    return estado.fase === "LEITURA"
      ? "Assinatura cancelada: o sistema está somente leitura até assinar de novo. Nenhum dado foi apagado."
      : `Assinatura cancelada. Uso normal até ${dataBR(assinatura.acessoAte ?? null)}; depois, somente leitura.`;
  }
  switch (estado.fase) {
    case "SEM_ASSINATURA": return "Escolha um plano para começar o teste grátis ou assinar.";
    case "ISENTA": return "Esta empresa usa o Frivo sem cobrança.";
    case "TESTE": return `Teste grátis até ${dataBR(assinatura?.testeAte ?? null)}.`;
    case "EM_DIA": return "Tudo pago. As próximas faturas aparecem abaixo.";
    case "CARENCIA": return `Fatura em atraso desde ${dataBR(estado.pendenteDesde)}. Pague para não ficar em somente leitura.`;
    case "LEITURA": return "O sistema está somente leitura até o pagamento. Nenhum dado foi apagado.";
  }
}

interface Props {
  inicial: TelaAssinatura;
  /** O cupom do link (/configuracoes/assinatura?cupom=CODIGO): já vem preenchido e conferido. */
  cupomInicial?: string;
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
    ...(ia ? [{ id: "ia", rotulo: "Frivo IA no teste", usados: ia.usados, limite: ia.limite as number | null }] : []),
  ];
  const noLimite = linhas.some((l) => l.limite !== null && l.usados >= l.limite);
  return (
    <div className="mt-3 space-y-1" data-uso-plano>
      <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {linhas.map((l) => (
          <div key={l.id} className="flex gap-1.5" data-vaga={l.id}>
            <dt className="text-ink-muted">{l.rotulo}:</dt>
            <dd className={cn("tabular-nums", l.limite !== null && l.usados >= l.limite ? "font-semibold text-atencao-texto" : "text-ink")}>
              {l.limite === null ? `${l.usados} (ilimitado)` : `${l.usados} de ${l.limite}`}
            </dd>
          </div>
        ))}
      </dl>
      {noLimite && <p className="text-sm text-atencao-texto" data-no-limite>No limite do plano. Quem já está cadastrado continua; para cadastrar mais, mude de plano abaixo.</p>}
    </div>
  );
}

/**
 * Configurações › Plano e faturamento (só o administrador da empresa): a situação, os planos (teste grátis, assinar,
 * trocar), a forma de pagamento e as faturas com o link de pagamento do Asaas. O cartão é digitado na página do Asaas.
 */
export function PlanoEAssinatura({ inicial, cupomInicial }: Props) {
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
  const { modo, estado, assinatura, planos, cobrancas } = tela;
  const desligada = modo === "desligado";
  const isenta = estado.fase === "ISENTA";
  const aPagar = cobrancas.filter((c) => emAberto(c.situacao) && c.link);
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
      if (!r.ok) { setPrevia(null); setErroCupom(d.erro ?? "Não foi possível conferir o cupom."); return; }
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
      if (!r.ok) { toast(d.erro ?? "Não foi possível concluir agora.", "erro"); return; }
      setTela(d as TelaAssinatura);
      setEscolhido(null);
      if (corpo.cupom) { setPrevia(null); setCupomAberto(false); setCodigo(""); }
      toast(sucesso);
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

  return (
    <div className="space-y-6" data-plano-assinatura>
      <section className="bg-white border border-surface-border rounded-card shadow-card p-4 sm:p-5" data-situacao>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display text-lg font-semibold text-ink">Situação</h2>
          <StatusPill tom={assinatura?.situacao === "CANCELADA" ? "atencao" : TOM_FASE[estado.fase]} data-fase={estado.fase}>{tela.rotulo}</StatusPill>
          {modo === "simulado" && <StatusPill tom="acento" tamanho="sm" data-simulacao>Simulação</StatusPill>}
        </div>
        <p className="mt-2 text-sm text-ink-muted" data-frase-situacao>{fraseDaSituacao(tela)}</p>
        {assinatura?.planoNome && !isenta && (
          <p className="mt-1 text-sm text-ink" data-plano-atual>
            {assinatura.planoNome} · {reais(assinatura.valorCentavos)} por mês
            {assinatura.formaPagamento && <> · {ROTULO_FORMA[assinatura.formaPagamento]}</>}
          </p>
        )}
        {assinatura?.reativar && !desligada && (
          <button type="button" className="btn-primary mt-3" disabled={enviando} onClick={reativar} data-reativar>Reativar assinatura</button>
        )}
        {aPagar.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {aPagar.slice(0, 1).map((c) => (
              <a key={c.id} href={c.link!} target="_blank" rel="noopener noreferrer" className="btn-primary" data-pagar-agora>
                <ExternalLink className="w-4 h-4" aria-hidden /> Pagar {reais(c.valorCentavos)}
              </a>
            ))}
          </div>
        )}
        {cupomAtual && (
          <p className="mt-1 flex items-center gap-1.5 text-sm text-ink" data-cupom-atual={cupomAtual.codigo}>
            <Ticket className="w-3.5 h-3.5 text-acento shrink-0" aria-hidden />
            {cupomAtual.encerrado ? `Cupom ${cupomAtual.codigo} encerrado` : <>Cupom {cupomAtual.codigo}: {cupomAtual.resumo}
              {cupomAtual.descontoAte ? `. Desconto até ${dataBR(cupomAtual.descontoAte)}` : ""}
              {cupomAtual.precoGarantidoAte ? `. Preço garantido até ${dataBR(cupomAtual.precoGarantidoAte)}` : ""}</>}
          </p>
        )}
        {assinatura?.reajuste && (
          <p className="mt-1 flex items-center gap-1.5 text-sm text-ink" data-reajuste-cliente={assinatura.reajuste.data}>
            <CalendarClock className="w-3.5 h-3.5 text-acento shrink-0" aria-hidden />
            Novo valor: {reais(assinatura.reajuste.valorCentavos)} por mês nas faturas a partir de {dataBR(assinatura.reajuste.data)}.
          </p>
        )}
        {desligada && (
          <p className="mt-3 text-sm text-ink-muted" data-desligada>A assinatura pelo Frivo ainda não está disponível.</p>
        )}
        {podeCupom && (
          <div className="mt-3" data-tenho-cupom>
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
                      <p className="text-ink-muted">Os preços com o cupom aparecem nos planos abaixo.</p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
        {assinatura && !isenta && <UsoDoPlano vagas={tela.vagas} ia={tela.iaNoTeste} />}
        {assinatura?.cancelar && !desligada && (
          <div className="mt-4 pt-3 border-t border-surface-border">
            <button type="button" className="btn-secondary text-atrasado-texto" disabled={enviando} onClick={() => setCancelando(true)} data-abrir-cancelar>
              Cancelar assinatura
            </button>
          </div>
        )}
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

      {!isenta && (
        <section data-planos>
          <div className="flex items-center gap-1.5 mb-3">
            <h2 className="font-display text-lg font-semibold text-ink">Planos</h2>
            <Dica rotulo="Atraso" texto={`Com uma fatura em atraso, o uso continua normal por ${CARENCIA_DIAS} dias, com aviso no topo. Depois, o sistema fica somente leitura até o pagamento: tudo continua visível e nada é apagado.`} />
          </div>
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
                      {atual && assinatura?.assinou && !desligada && (
                        <button type="button" className="btn-secondary" disabled={enviando} onClick={() => setEscolhido(p.id)} data-trocar-forma>Trocar a forma de pagamento</button>
                      )}
                    </div>
                  )}
                  {aberto && (
                    <div className="mt-auto space-y-3 border-t border-surface-border pt-3" data-escolher-forma>
                      <fieldset>
                        <legend className="text-sm font-medium text-ink mb-2">Forma de pagamento</legend>
                        <div className="grid gap-2 sm:grid-cols-3">
                          {FORMAS_PAGAMENTO.map((f) => {
                            const Icone = ICONE_FORMA[f];
                            return (
                              <label key={f} className={cn("flex items-center gap-2 rounded-lg border px-3 py-2 text-sm cursor-pointer",
                                forma === f ? "border-acento bg-acento-claro text-ink" : "border-surface-border text-ink-muted")}>
                                <input type="radio" name={`forma-${p.id}`} value={f} checked={forma === f} onChange={() => setForma(f)} className="sr-only" data-forma={f} />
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
        </section>
      )}

      <section className="bg-white border border-surface-border rounded-card shadow-card" data-faturas>
        <h2 className="font-display text-lg font-semibold text-ink px-4 sm:px-5 pt-4">Faturas</h2>
        {cobrancas.length === 0 ? (
          <p className="px-4 sm:px-5 py-4 text-sm text-ink-muted" data-sem-faturas>Nenhuma fatura ainda.</p>
        ) : (
          <ul className="mt-2 divide-y divide-surface-border">
            {cobrancas.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 sm:px-5 py-3 text-sm" data-fatura={c.situacao}>
                <span className="w-28 text-ink tabular-nums">{dataBR(c.vencimento)}</span>
                <span className="w-28 font-medium text-ink tabular-nums">{reais(c.valorCentavos)}</span>
                <span className="flex-1 min-w-[6rem] text-ink-muted">{c.forma ? ROTULO_FORMA[c.forma] : ""}</span>
                <StatusPill tom={TOM_COBRANCA[c.situacao]} tamanho="sm">{ROTULO_COBRANCA[c.situacao]}</StatusPill>
                {c.link && c.situacao !== "CANCELADA" && (
                  <a href={c.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-acento hover:underline" data-link-fatura>
                    {emAberto(c.situacao) ? "Pagar" : "Ver fatura"} <ExternalLink className="w-3.5 h-3.5" aria-hidden />
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

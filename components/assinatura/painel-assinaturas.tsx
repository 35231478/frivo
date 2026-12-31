"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Kpi } from "@/components/ui/kpi";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { MenuAcoes, ItemMenu } from "@/components/ui/menu-acoes";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { Tabs } from "@/components/ui/tabs";
import { AlertTriangle, ArrowLeftRight, Ban, CalendarPlus, CalendarX, CircleX, Gift, History, Power, RotateCcw, Ticket, TrendingUp } from "lucide-react";
import { InputData } from "@/components/ui/input-data";
import { AVISO_REAJUSTE_DIAS, dataMinimaDoReajuste, garantiaAcabando } from "@/lib/assinatura/reajuste";
import { confirmar, toast } from "@/components/ui/avisos";
import { MAX_DIAS_TESTE, MAX_PLANOS, ROTULO_FORMA, dataBR, planoContratavel, reais, type FaseAcesso, type FormaPagamento, type PlanoTela } from "@/lib/assinatura/regras";
import { somarDias } from "@/lib/assinatura/cupons";
import type { LinhaPainel, painelDoDono } from "@/lib/assinatura/servidor";
import type { EventoTela } from "@/lib/assinatura/cupons-servidor";
import { CuponsDono } from "@/components/assinatura/cupons-dono";
import { CustosDono } from "@/components/assinatura/custos-dono";
import { ConexaoComAsaas } from "@/components/assinatura/conexao-asaas";
import { NotaDono } from "@/components/assinatura/nota-dono";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";
import { chaveHojeBR, FUSO_OPERACAO } from "@/lib/fuso";

type Painel = Awaited<ReturnType<typeof painelDoDono>>;

const TOM_FASE: Record<FaseAcesso, TomStatus> = {
  SEM_ASSINATURA: "previsto", ISENTA: "acento", TESTE: "previsto", EM_DIA: "ok", CARENCIA: "atencao", LEITURA: "atrasado",
};

const ROTULO_MODO = { real: "Asaas ligado", simulado: "Simulação", desligado: "Asaas desligado" } as const;

/** O cadastro de um dos 2 planos: nome, valor por mês (vazio = a definir), dias de teste e ativo. */
function CartaoPlano({ ordem, plano, aoSalvar }: { ordem: number; plano: PlanoTela | undefined; aoSalvar: (p: PlanoTela) => void }) {
  const [nome, setNome] = useState(plano?.nome ?? "");
  const [valor, setValor] = useState(plano?.valorCentavos != null ? (plano.valorCentavos / 100).toFixed(2).replace(".", ",") : "");
  const [dias, setDias] = useState(String(plano?.diasTeste ?? 0));
  const [ativo, setAtivo] = useState(plano?.ativo ?? true);
  const [descricao, setDescricao] = useState(plano?.descricao ?? "");
  const num = (n: number | null | undefined) => (n == null ? "" : String(n));
  const [limiteTecnicos, setLimiteTecnicos] = useState(num(plano?.limiteTecnicos));
  const [limiteUsuarios, setLimiteUsuarios] = useState(num(plano?.limiteUsuariosEscritorio));
  const [limiteIa, setLimiteIa] = useState(num(plano?.limiteIaTeste));
  const [frivoIa, setFrivoIa] = useState(plano?.frivoIa ?? false);
  const [licitacoes, setLicitacoes] = useState(plano?.licitacoes ?? false);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);

  async function salvar() {
    setSalvando(true);
    try {
      const r = await fetch(`/api/admin/assinaturas/planos/${ordem}`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nome, valor, diasTeste: Number(dias), ativo, descricao, frivoIa, licitacoes,
          limiteTecnicos, limiteUsuariosEscritorio: limiteUsuarios, limiteIaTeste: limiteIa,
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErros(d.erros ?? {}); toast(d.erro ?? "Não foi possível salvar. Tente de novo.", "erro"); return; }
      setErros({});
      aoSalvar(d.plano);
      toast("Plano salvo.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <article className="bg-white border border-surface-border rounded-card shadow-card p-4 sm:p-5 space-y-3" data-cartao-plano={ordem}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-base font-semibold text-ink">Plano {ordem}</h3>
        {plano && <StatusPill tom={planoContratavel(plano) ? "ok" : "previsto"} tamanho="sm">{planoContratavel(plano) ? "Disponível" : "Indisponível"}</StatusPill>}
      </div>
      <FormField label="Nome" error={erros.nome}>
        <Input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={60} data-plano-nome />
      </FormField>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Valor por mês (R$)" error={erros.valor} hint="Em branco, a definir. Mudar o valor não altera quem já assinou.">
          <Input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="A definir" data-plano-valor />
        </FormField>
        <FormField label="Dias de teste grátis" error={erros.diasTeste}>
          <Input type="number" min={0} max={MAX_DIAS_TESTE} value={dias} onChange={(e) => setDias(e.target.value)} data-plano-dias />
        </FormField>
      </div>
      <FormField label="O que inclui" error={erros.descricao} hint="Uma frase, no cartão do plano.">
        <Input value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={300} data-plano-descricao />
      </FormField>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Técnicos" error={erros.limiteTecnicos} hint="Em branco, ilimitado.">
          <Input type="number" min={1} value={limiteTecnicos} onChange={(e) => setLimiteTecnicos(e.target.value)} data-plano-limite-tecnicos />
        </FormField>
        <FormField label="Usuários de escritório" error={erros.limiteUsuariosEscritorio} hint="Em branco, ilimitado.">
          <Input type="number" min={1} value={limiteUsuarios} onChange={(e) => setLimiteUsuarios(e.target.value)} data-plano-limite-usuarios />
        </FormField>
      </div>
      <fieldset className="space-y-1.5">
        <legend className="text-sm font-medium text-ink mb-1">Recursos do plano</legend>
        <label className="flex items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={frivoIa} onChange={(e) => setFrivoIa(e.target.checked)} data-plano-ia /> Frivo IA
        </label>
        <label className="flex items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={licitacoes} onChange={(e) => setLicitacoes(e.target.checked)} data-plano-licitacoes /> Licitações
        </label>
      </fieldset>
      <FormField label="Pedidos à Frivo IA no teste grátis" error={erros.limiteIaTeste} hint="Só o que a pessoa pede; o resumo automático da OS não conta. Aviso em 80%. Em branco, ilimitado.">
        <Input type="number" min={1} value={limiteIa} onChange={(e) => setLimiteIa(e.target.value)} data-plano-limite-ia />
      </FormField>
      <label className="flex items-center gap-2 text-sm text-ink">
        <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} data-plano-ativo /> Aparece para as empresas
      </label>
      <button type="button" className="btn-primary" disabled={salvando} onClick={salvar} data-salvar-plano>{salvando ? "Salvando..." : "Salvar"}</button>
    </article>
  );
}

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const rotuloMes = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;

type JanelaEmpresa = { tipo: "prorrogar" | "trocar-plano" | "aplicar-cupom" | "reajustar" | "historico"; linha: LinhaPainel } | null;

/** O histórico da assinatura de uma empresa. */
function Historico({ empresaId }: { empresaId: string }) {
  const [eventos, setEventos] = useState<EventoTela[] | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    fetch(`/api/admin/assinaturas/${empresaId}/historico`).then(async (r) => {
      const d = await r.json().catch(() => ({}));
      if (!vivo) return;
      if (!r.ok) setErro(d.erro ?? "Não foi possível carregar. Tente de novo."); else setEventos(d.eventos ?? []);
    }).catch(() => { if (vivo) setErro("Não foi possível carregar. Tente de novo."); });
    return () => { vivo = false; };
  }, [empresaId, tentativa]);
  if (erro) return <ErroAoCarregar compacto oque="o histórico" motivo={erro} onTentar={() => { setErro(null); setTentativa((n) => n + 1); }} />;
  if (eventos === null) return <p className="text-sm text-ink-muted">Carregando...</p>;
  if (eventos.length === 0) return <PrimeiraVez compacto frase="Nenhum registro." data-sem-historico />;
  return (
    <ol className="divide-y divide-surface-border" data-historico>
      {eventos.map((e) => (
        <li key={e.id} className="py-2 text-sm" data-evento={e.tipo}>
          <div className="text-ink">{e.descricao}</div>
          <div className="text-xs text-ink-muted tabular-nums">
            {new Date(e.criadoEm).toLocaleString("pt-BR", { timeZone: FUSO_OPERACAO, dateStyle: "short", timeStyle: "short" })}{e.autorNome ? ` · ${e.autorNome}` : " · Sistema"}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Área do dono do Frivo: o resumo, os 2 planos, os cupons e a assinatura de cada empresa (nada de dentro das empresas). */
export function PainelAssinaturas({ inicial }: { inicial: Painel }) {
  const [painel, setPainel] = useState(inicial);
  const { resumo, linhas, planos, modo, cupons } = painel;
  const planoDeTeste = planos.find((p) => planoContratavel(p) && p.diasTeste > 0) ?? null;
  const contrataveis = planos.filter(planoContratavel);
  const [janela, setJanela] = useState<JanelaEmpresa>(null);
  const [dias, setDias] = useState("30");
  const [planoNovo, setPlanoNovo] = useState("");
  const [cupom, setCupom] = useState("");
  const [valorNovo, setValorNovo] = useState("");
  const [dataReajuste, setDataReajuste] = useState("");
  const [enviando, setEnviando] = useState(false);

  const notasMudaram = useCallback((n: number) => setPainel((x) => (x.resumo.notasComProblema === n ? x : { ...x, resumo: { ...x.resumo, notasComProblema: n } })), []);

  async function pedir(l: LinhaPainel, corpo: Record<string, unknown>, sucesso: string) {
    setEnviando(true);
    try {
      const r = await fetch(`/api/admin/assinaturas/${l.empresaId}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível concluir. Tente de novo.", "erro"); return false; }
      setPainel(d as Painel);
      toast(sucesso);
      return true;
    } finally {
      setEnviando(false);
    }
  }

  async function acao(l: LinhaPainel, acao: "isentar" | "tirar-isencao" | "iniciar-teste" | "ligar-cobranca" | "cancelar-reajuste" | "cancelar") {
    const textos = {
      cancelar: {
        titulo: `Cancelar a assinatura de ${l.nome}?`,
        mensagem: "A cobrança para no Asaas. A empresa usa até o fim do mês pago e depois fica somente leitura. Nada é apagado.",
        confirmarTexto: "Cancelar assinatura", cancelarTexto: "Voltar", perigo: true, ok: "Assinatura cancelada.",
      },
      "ligar-cobranca": {
        titulo: `Ligar a cobrança de ${l.nome}?`,
        mensagem: "A empresa passa a ver Plano e faturamento e escolhe o plano. Nada é cobrado antes de assinar.",
        confirmarTexto: "Ligar cobrança", ok: "Cobrança ligada.",
      },
      "cancelar-reajuste": {
        titulo: `Cancelar o reajuste de ${l.nome}?`,
        mensagem: `O valor continua ${reais(l.valorCentavos)} por mês. Com o aviso já enviado, o cancelamento vai por e-mail.`,
        confirmarTexto: "Cancelar reajuste", cancelarTexto: "Voltar", ok: "Reajuste cancelado.",
      },
      isentar: { titulo: `Isentar ${l.nome}?`, mensagem: l.assinou
        ? "A cobrança para no Asaas e as faturas em aberto são canceladas. As pagas continuam no histórico."
        : "A empresa usa o Frivo sem cobrança.", confirmarTexto: "Isentar", ok: "Empresa isenta." },
      "tirar-isencao": { titulo: `Tirar a isenção de ${l.nome}?`, mensagem: "A empresa escolhe o plano em Plano e faturamento. Nada é cobrado antes de assinar.", confirmarTexto: "Tirar isenção", ok: "Isenção retirada." },
      "iniciar-teste": { titulo: `Dar teste grátis a ${l.nome}?`, mensagem: `${planoDeTeste?.nome ?? ""}, ${planoDeTeste?.diasTeste ?? 0} dias a partir de hoje.`, confirmarTexto: "Dar teste", ok: "Teste grátis liberado." },
    }[acao];
    if (!(await confirmar(textos))) return;
    await pedir(l, acao === "iniciar-teste" ? { acao, planoId: planoDeTeste?.id } : { acao }, textos.ok);
  }

  function abrir(tipo: NonNullable<JanelaEmpresa>["tipo"], l: LinhaPainel) {
    setDias("30");
    setPlanoNovo(contrataveis.find((p) => p.id !== l.planoId)?.id ?? "");
    setCupom("");
    setValorNovo("");
    setDataReajuste(dataMinimaDoReajuste(chaveHojeBR(), l.precoGarantidoAte, l.descontoAte ?? null));
    setJanela({ tipo, linha: l });
  }

  async function confirmarJanela() {
    if (!janela) return;
    const l = janela.linha;
    const ok = janela.tipo === "prorrogar" ? await pedir(l, { acao: "prorrogar", dias: Number(dias) }, "Teste prorrogado.")
      : janela.tipo === "trocar-plano" ? await pedir(l, { acao: "trocar-plano", planoId: planoNovo }, "Plano trocado.")
      : janela.tipo === "aplicar-cupom" ? await pedir(l, { acao: "aplicar-cupom", cupom }, "Cupom aplicado.")
      : janela.tipo === "reajustar" ? await pedir(l, { acao: "reajustar", valor: valorNovo, data: dataReajuste }, "Reajuste marcado.")
      : true;
    if (ok) setJanela(null);
  }

  // O novo fim do teste, para conferir antes de confirmar
  const hoje = chaveHojeBR();
  const fimAtual = janela?.linha.testeAte ?? null;
  const diasN = Number(dias);
  const novoFim = janela?.tipo === "prorrogar" && Number.isInteger(diasN) && diasN >= 1
    ? somarDias(fimAtual && fimAtual >= hoje ? fimAtual : somarDias(hoje, -1), diasN) : null;
  const planoEscolhido = planos.find((p) => p.id === planoNovo);
  const tituloJanela = janela ? {
    prorrogar: `Prorrogar o teste de ${janela.linha.nome}`,
    "trocar-plano": `Trocar o plano de ${janela.linha.nome}`,
    "aplicar-cupom": `Aplicar cupom em ${janela.linha.nome}`,
    reajustar: `Reajustar o preço de ${janela.linha.nome}`,
    historico: `Histórico de ${janela.linha.nome}`,
  }[janela.tipo] : "";

  return (
    <div className="space-y-6" data-painel-assinaturas>
      <PageHeader title="Assinaturas" description="Planos, cupons e a assinatura de cada empresa. Área só do dono do Frivo." backHref="/admin/empresas"
        actions={<StatusPill tom={modo === "real" ? "ok" : "acento"} data-modo-asaas={modo}>{ROTULO_MODO[modo]}</StatusPill>} />
      {modo === "real" && <ConexaoComAsaas />}

      <section className="space-y-3" data-resumo>
        <dl className="grid gap-3 grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <Kpi rotulo="Receita por mês">{reais(resumo.mrrCentavos)}</Kpi>
          <Kpi rotulo="Assinantes">{resumo.pagantes}</Kpi>
          <Kpi rotulo="Em teste">{resumo.emTeste}</Kpi>
          <Kpi rotulo="Teste acaba em 7 dias"><span data-testes-acabando>{resumo.testesAcabando}</span></Kpi>
          <Kpi rotulo="Garantia acaba em 60 dias"><span data-garantias-acabando>{resumo.garantiasAcabando}</span></Kpi>
          <Kpi rotulo="Atrasados">{resumo.emAtraso}{resumo.somenteLeitura > 0 ? ` (${resumo.somenteLeitura} só leitura)` : ""}</Kpi>
        </dl>
        {resumo.cancelamentosDaEmpresa > 0 && (
          <p role="status" className="flex items-center gap-2 rounded-card border border-atencao/30 bg-atencao-claro px-4 py-2.5 text-sm text-atencao-texto" data-aviso-cancelamentos>
            <CircleX className="w-4 h-4 shrink-0" aria-hidden />
            {resumo.cancelamentosDaEmpresa === 1 ? "1 empresa cancelou" : `${resumo.cancelamentosDaEmpresa} empresas cancelaram`} pela própria tela nos últimos 30 dias.
          </p>
        )}
        {resumo.estornos > 0 && (
          <p role="status" className="flex items-center gap-2 rounded-card border border-atrasado/30 bg-atrasado-claro px-4 py-2.5 text-sm text-atrasado-texto" data-aviso-estornos>
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden />
            {resumo.estornos === 1 ? "1 empresa com estorno ou contestação" : `${resumo.estornos} empresas com estorno ou contestação`} nos últimos 90 dias. O acesso não trava.
          </p>
        )}
        {resumo.notasComProblema > 0 && (
          <p role="status" className="flex items-center gap-2 rounded-card border border-atrasado/30 bg-atrasado-claro px-4 py-2.5 text-sm text-atrasado-texto" data-aviso-notas>
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden />
            {resumo.notasComProblema === 1 ? "1 nota fiscal com problema" : `${resumo.notasComProblema} notas fiscais com problema`}. Confira o motivo na aba Nota fiscal.
          </p>
        )}
        <div className="bg-white border border-surface-border rounded-card shadow-card p-4" data-receita-meses>
          <h3 className="text-sm font-medium text-ink mb-2">Recebido por mês</h3>
          <ul className="grid grid-cols-3 sm:grid-cols-6 gap-3">
            {resumo.receitaPorMes.map((m) => (
              <li key={m.mes} data-mes={m.mes}>
                <div className="text-xs text-ink-muted">{rotuloMes(m.mes)}</div>
                <div className="text-sm font-medium text-ink tabular-nums">{reais(m.centavos)}</div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <Tabs tabs={[
        { id: "empresas", label: "Empresas", badge: linhas.length },
        { id: "planos", label: "Planos" },
        { id: "cupons", label: "Cupons", badge: cupons.length },
        { id: "nota", label: "Nota fiscal", badge: resumo.notasComProblema || undefined },
        { id: "custos", label: "Custos" },
      ]} defaultTab="empresas">
        {(aba) => (
          <>
      {aba === "planos" && (
      <section data-planos-dono>
        <div className="grid gap-4 md:grid-cols-2">
          {Array.from({ length: MAX_PLANOS }, (_, i) => i + 1).map((ordem) => (
            <CartaoPlano key={ordem} ordem={ordem} plano={planos.find((p) => p.ordem === ordem)}
              aoSalvar={(p) => setPainel((x) => ({ ...x, planos: [...x.planos.filter((q) => q.ordem !== p.ordem), p].sort((a, b) => a.ordem - b.ordem) }))} />
          ))}
        </div>
      </section>
      )}

      {aba === "nota" && <NotaDono aoMudar={notasMudaram} />}

      {aba === "custos" && <CustosDono />}

      {aba === "cupons" && <CuponsDono cupons={cupons} planos={planos} aoMudar={(lista) => setPainel((x) => ({ ...x, cupons: lista }))} />}

      {/* Lista, não tabela: no celular cada empresa vira um cartão (nada rola de lado nem esconde o nome) */}
      {aba === "empresas" && (
      <section data-empresas-assinatura>
        <div className="bg-white border border-surface-border rounded-card shadow-card">
          <div className="hidden md:grid grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1.5fr)_minmax(0,1fr)_2.75rem] gap-4 px-4 py-2 border-b border-surface-border text-xs uppercase tracking-wide text-ink-muted font-medium">
            <span>Empresa</span><span>Situação</span><span>Plano</span><span>Próxima fatura</span><span className="sr-only">Ações</span>
          </div>
          <ul className="divide-y divide-surface-border">
            {linhas.map((l) => (
              <li key={l.empresaId} data-linha-empresa={l.empresaId}
                className="grid grid-cols-[minmax(0,1fr)_2.75rem] md:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1.5fr)_minmax(0,1fr)_2.75rem] gap-x-4 gap-y-1.5 px-4 py-3 text-sm items-start">
                <div className="min-w-0">
                  <div className="font-medium text-ink truncate">{l.nome}</div>
                  <div className="text-xs text-ink-muted tabular-nums">{l.cnpj}{!l.ativa && " · inativa"}</div>
                </div>
                <div className="row-start-2 md:row-start-auto">
                  <StatusPill tom={l.cancelada ? "atencao" : TOM_FASE[l.fase]} tamanho="sm" data-cancelada={l.cancelada ? "" : undefined}>{l.rotulo}</StatusPill>
                  {l.fase === "TESTE" && l.testeAte && <div className="text-xs text-ink-muted mt-0.5">até {dataBR(l.testeAte)}</div>}
                  {l.cancelada && l.acessoAte && <div className="text-xs text-ink-muted mt-0.5">{l.fase === "LEITURA" ? "somente leitura" : `uso até ${dataBR(l.acessoAte)}`}</div>}
                  {l.cancelamento?.por === "EMPRESA" && (
                    <div className="text-xs text-ink-muted mt-0.5 break-words" data-cancelada-pela-empresa>
                      pela empresa{l.cancelamento.em ? ` em ${dataBR(l.cancelamento.em)}` : ""}{l.cancelamento.motivo ? `. Motivo: ${l.cancelamento.motivo}` : ""}
                    </div>
                  )}
                  {l.estorno && (
                    <div className="mt-1" data-estorno-empresa={l.estorno.tipo}>
                      <StatusPill tom="atrasado" tamanho="sm">{l.estorno.tipo === "CONTESTACAO" ? "Contestação" : "Estorno"}</StatusPill>
                      <span className="ml-1.5 text-xs text-ink-muted">{reais(l.estorno.valorCentavos)} em {dataBR(l.estorno.data)}</span>
                    </div>
                  )}
                  {l.testeAcabou && l.testeAte && <div className="text-xs text-ink-muted mt-0.5" data-teste-acabou>teste acabou em {dataBR(l.testeAte)}</div>}
                  {!l.cancelada && !l.testeAcabou && l.diasAtraso > 0 && <div className="text-xs text-ink-muted mt-0.5">{l.diasAtraso} {l.diasAtraso === 1 ? "dia" : "dias"} de atraso</div>}
                </div>
                <div className="row-start-3 md:row-start-auto text-ink min-w-0">
                  <span className="md:hidden text-xs text-ink-muted">Plano: </span>{l.planoNome ?? "—"}
                  {l.cupom && <span className="ml-1.5 align-middle"><StatusPill tom="acento" tamanho="sm" data-cupom-empresa={l.cupom}>{l.cupom}</StatusPill></span>}
                  {l.valorCentavos != null && l.fase !== "ISENTA" && (
                    <div className="text-xs text-ink-muted">
                      {reais(l.valorCentavos)}{l.valorCheioCentavos != null && l.valorCheioCentavos !== l.valorCentavos ? ` (cheio ${reais(l.valorCheioCentavos)})` : ""}
                      {l.formaPagamento ? ` · ${ROTULO_FORMA[l.formaPagamento as FormaPagamento] ?? ""}` : ""}
                    </div>
                  )}
                  {l.precoGarantidoAte && l.fase !== "ISENTA" && (
                    <div className={garantiaAcabando(l.precoGarantidoAte, hoje) && !l.reajuste ? "text-xs font-medium text-atencao-texto" : "text-xs text-ink-muted"}
                      data-garantia-empresa={l.precoGarantidoAte}>
                      {l.precoGarantidoAte < hoje ? "Garantia acabou em" : "Preço garantido até"} {dataBR(l.precoGarantidoAte)}
                    </div>
                  )}
                  {l.reajuste && (
                    <div className="text-xs text-ink" data-reajuste-empresa={l.reajuste.data}>
                      Reajuste: {reais(l.reajuste.valorCentavos)} a partir de {dataBR(l.reajuste.data)}
                    </div>
                  )}
                </div>
                <div className="row-start-4 md:row-start-auto text-ink tabular-nums">
                  <span className="md:hidden text-xs text-ink-muted">Próxima fatura: </span>{l.proximoVencimento ? dataBR(l.proximoVencimento) : "—"}
                </div>
                <div className="col-start-2 row-start-1 md:col-start-auto md:row-start-auto flex justify-end">
                  <MenuAcoes rotulo={`Ações de ${l.nome}`}>
                    {(fechar) => (
                      <>
                        {l.fase === "TESTE" || (l.fase === "LEITURA" && !l.cancelada && !l.assinou && l.testeAte) ? (
                          <ItemMenu id="prorrogar" icone={CalendarPlus} desabilitado={l.assinou} motivo={l.assinou ? "Já escolheu a forma de pagamento." : null}
                            onClick={() => { fechar(); abrir("prorrogar", l); }}>Prorrogar teste</ItemMenu>
                        ) : null}
                        {l.fase !== "ISENTA" && l.planoNome && contrataveis.length > 1 && (
                          <ItemMenu id="trocar-plano" icone={ArrowLeftRight} onClick={() => { fechar(); abrir("trocar-plano", l); }}>Trocar plano</ItemMenu>
                        )}
                        {l.fase !== "ISENTA" && (
                          <ItemMenu id="aplicar-cupom" icone={Ticket} desabilitado={!!l.cupom || l.fase === "SEM_ASSINATURA"}
                            motivo={l.cupom ? `Já usa o cupom ${l.cupom}. Vale um cupom por empresa.` : l.fase === "SEM_ASSINATURA" ? "Uso livre: ligue a cobrança ou dê o teste grátis antes." : null}
                            onClick={() => { fechar(); abrir("aplicar-cupom", l); }}>Aplicar cupom</ItemMenu>
                        )}
                        {l.fase !== "ISENTA" && l.fase !== "SEM_ASSINATURA" && (l.reajuste
                          ? <ItemMenu id="cancelar-reajuste" icone={CalendarX} onClick={() => { fechar(); acao(l, "cancelar-reajuste"); }}>Cancelar reajuste</ItemMenu>
                          : <ItemMenu id="reajustar" icone={TrendingUp} desabilitado={!l.assinou} motivo={l.assinou ? null : "Ainda não assinou: o valor sai do plano na hora de assinar."}
                              onClick={() => { fechar(); abrir("reajustar", l); }}>Reajustar preço</ItemMenu>)}
                        {l.fase === "SEM_ASSINATURA" && (
                          <ItemMenu id="ligar-cobranca" icone={Power} onClick={() => { fechar(); acao(l, "ligar-cobranca"); }}>Ligar cobrança</ItemMenu>
                        )}
                        {(l.fase === "SEM_ASSINATURA" || (l.fase === "EM_DIA" && !l.planoNome) || (l.cancelada && l.fase === "LEITURA")) && planoDeTeste && (
                          <ItemMenu id="dar-teste" icone={Gift} desabilitado={modo === "desligado"} motivo={modo === "desligado" ? "Falta a chave do Asaas." : null} onClick={() => { fechar(); acao(l, "iniciar-teste"); }}>Dar teste grátis</ItemMenu>
                        )}
                        {l.fase !== "ISENTA" && l.fase !== "SEM_ASSINATURA" && !l.cancelada && (
                          <ItemMenu id="cancelar-assinatura" icone={CircleX} desabilitado={l.fase === "EM_DIA" && !l.assinou}
                            motivo={l.fase === "EM_DIA" && !l.assinou ? "Ainda não assinou: não há o que cancelar." : null} onClick={() => { fechar(); acao(l, "cancelar"); }}>Cancelar assinatura</ItemMenu>
                        )}
                        {l.fase === "ISENTA"
                          ? <ItemMenu id="tirar-isencao" icone={RotateCcw} onClick={() => { fechar(); acao(l, "tirar-isencao"); }}>Tirar isenção</ItemMenu>
                          : <ItemMenu id="isentar" icone={Ban} onClick={() => { fechar(); acao(l, "isentar"); }}>Isentar</ItemMenu>}
                        <ItemMenu id="historico" icone={History} onClick={() => { fechar(); abrir("historico", l); }}>Histórico</ItemMenu>
                      </>
                    )}
                  </MenuAcoes>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>
      )}
          </>
        )}
      </Tabs>

      <Modal aberto={janela !== null} onFechar={() => setJanela(null)} titulo={tituloJanela}>
        {janela?.tipo === "historico" && <Historico empresaId={janela.linha.empresaId} />}
        {janela && janela.tipo !== "historico" && (
          <div className="space-y-3" data-janela-empresa={janela.tipo}>
            {janela.tipo === "prorrogar" && (
              <>
                <FormField label="Dias a mais" hint={`De 1 a ${MAX_DIAS_TESTE}.`}>
                  <Input type="number" min={1} max={MAX_DIAS_TESTE} value={dias} onChange={(e) => setDias(e.target.value)} data-prorrogar-dias />
                </FormField>
                <p className="text-sm text-ink" data-novo-fim>
                  {fimAtual ? `Hoje o teste vai até ${dataBR(fimAtual)}. ` : ""}{novoFim ? `Passa a ir até ${dataBR(novoFim)}.` : ""}
                </p>
              </>
            )}
            {janela.tipo === "trocar-plano" && (
              <>
                <FormField label="Novo plano">
                  <Select value={planoNovo} onChange={(e) => setPlanoNovo(e.target.value)} data-trocar-plano>
                    {contrataveis.filter((p) => p.id !== janela.linha.planoId).map((p) => <option key={p.id} value={p.id}>{p.nome} · {reais(p.valorCentavos)}</option>)}
                  </Select>
                </FormField>
                <p className="text-sm text-ink" data-efeito-troca>
                  {janela.linha.assinou
                    ? `Valor no Asaas: ${reais(planoEscolhido?.valorCentavos ?? null)} por mês, com o cupom quando valer.`
                    : "Vale para o teste. A cobrança começa quando a empresa assinar."}
                </p>
              </>
            )}
            {janela.tipo === "aplicar-cupom" && (
              <>
                <FormField label="Código do cupom">
                  <Input value={cupom} onChange={(e) => setCupom(e.target.value.toUpperCase())} maxLength={30} data-aplicar-cupom-codigo />
                </FormField>
                <p className="text-sm text-ink-muted">Os dias de teste do cupom contam do 1º dia do teste. Já assinada, o desconto vai para o Asaas na hora.</p>
              </>
            )}
            {janela.tipo === "reajustar" && (
              <>
                <p className="text-sm text-ink" data-preco-atual>
                  Hoje: {reais(janela.linha.valorCheioCentavos ?? janela.linha.valorCentavos)} por mês
                  {janela.linha.precoGarantidoAte ? `. Preço garantido até ${dataBR(janela.linha.precoGarantidoAte)}` : ""}.
                </p>
                <FormField label="Valor novo por mês">
                  <Input inputMode="decimal" placeholder="0,00" value={valorNovo} onChange={(e) => setValorNovo(e.target.value)} data-reajuste-valor />
                </FormField>
                <FormField label="A partir da fatura de" hint={`De ${dataBR(dataMinimaDoReajuste(hoje, janela.linha.precoGarantidoAte, janela.linha.descontoAte ?? null))} em diante.`}>
                  <div data-reajuste-data><InputData value={dataReajuste} onChange={setDataReajuste} aria-label="A partir da fatura de" /></div>
                </FormField>
                <p className="text-sm text-ink-muted">
                  Os administradores recebem o aviso por e-mail {AVISO_REAJUSTE_DIAS} dias antes. As faturas anteriores não mudam.
                </p>
              </>
            )}
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button type="button" className="btn-secondary" disabled={enviando} onClick={() => setJanela(null)}>Cancelar</button>
              <button type="button" className="btn-primary" disabled={enviando || (janela.tipo === "aplicar-cupom" && !cupom.trim()) || (janela.tipo === "reajustar" && (!valorNovo.trim() || !dataReajuste))} onClick={confirmarJanela} data-confirmar-janela>
                {enviando ? "Enviando..." : "Confirmar"}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

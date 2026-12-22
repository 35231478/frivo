"use client";

import { useState } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Kpi } from "@/components/ui/kpi";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { MenuAcoes, ItemMenu } from "@/components/ui/menu-acoes";
import { Ban, Gift, RotateCcw } from "lucide-react";
import { confirmar, toast } from "@/components/ui/avisos";
import { MAX_DIAS_TESTE, MAX_PLANOS, ROTULO_FORMA, dataBR, planoContratavel, reais, type FaseAcesso, type FormaPagamento, type PlanoTela } from "@/lib/assinatura/regras";
import type { LinhaPainel, painelDoDono } from "@/lib/assinatura/servidor";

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
      if (!r.ok) { setErros(d.erros ?? {}); toast(d.erro ?? "Não foi possível salvar.", "erro"); return; }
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
        <FormField label="Valor por mês (R$)" error={erros.valor} hint="Vazio = a definir. Mudar o valor não altera quem já assinou.">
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
        <FormField label="Técnicos" error={erros.limiteTecnicos} hint="Vazio = sem limite.">
          <Input type="number" min={1} value={limiteTecnicos} onChange={(e) => setLimiteTecnicos(e.target.value)} data-plano-limite-tecnicos />
        </FormField>
        <FormField label="Usuários de escritório" error={erros.limiteUsuariosEscritorio} hint="Vazio = sem limite.">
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
      <FormField label="Usos da Frivo IA no teste grátis" error={erros.limiteIaTeste} hint="Perguntas e pedidos à IA durante o teste. Vazio = sem limite.">
        <Input type="number" min={1} value={limiteIa} onChange={(e) => setLimiteIa(e.target.value)} data-plano-limite-ia />
      </FormField>
      <label className="flex items-center gap-2 text-sm text-ink">
        <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} data-plano-ativo /> Aparece para as empresas
      </label>
      <button type="button" className="btn-primary" disabled={salvando} onClick={salvar} data-salvar-plano>{salvando ? "Salvando..." : "Salvar"}</button>
    </article>
  );
}

/** Área do dono do Frivo: os 2 planos e a situação da assinatura de cada empresa (nada de dentro das empresas). */
export function PainelAssinaturas({ inicial }: { inicial: Painel }) {
  const [painel, setPainel] = useState(inicial);
  const { resumo, linhas, planos, modo } = painel;
  const planoDeTeste = planos.find((p) => planoContratavel(p) && p.diasTeste > 0) ?? null;

  async function acao(l: LinhaPainel, acao: "isentar" | "tirar-isencao" | "iniciar-teste") {
    const textos = {
      isentar: { titulo: `Isentar ${l.nome}?`, mensagem: "A empresa usa o Frivo sem cobrança. As faturas que já existem não mudam.", confirmarTexto: "Isentar" },
      "tirar-isencao": { titulo: `Tirar a isenção de ${l.nome}?`, mensagem: "A empresa volta a ter a assinatura cobrada.", confirmarTexto: "Tirar isenção" },
      "iniciar-teste": { titulo: `Dar teste grátis a ${l.nome}?`, mensagem: `${planoDeTeste?.nome ?? ""}, ${planoDeTeste?.diasTeste ?? 0} dias a partir de hoje.`, confirmarTexto: "Dar teste" },
    }[acao];
    if (!(await confirmar(textos))) return;
    const r = await fetch(`/api/admin/assinaturas/${l.empresaId}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao, planoId: planoDeTeste?.id }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { toast(d.erro ?? "Não foi possível concluir.", "erro"); return; }
    setPainel(d as Painel);
    toast("Feito.");
  }

  return (
    <div className="space-y-6" data-painel-assinaturas>
      <PageHeader title="Assinaturas" description="Os planos do Frivo e a situação de cada empresa. Área só do dono do Frivo." backHref="/admin/empresas"
        actions={<StatusPill tom={modo === "real" ? "ok" : "acento"} data-modo-asaas={modo}>{ROTULO_MODO[modo]}</StatusPill>} />

      <dl className="grid gap-3 grid-cols-2 lg:grid-cols-4" data-resumo>
        <Kpi rotulo="Receita por mês">{reais(resumo.mrrCentavos)}</Kpi>
        <Kpi rotulo="Pagantes">{resumo.pagantes}</Kpi>
        <Kpi rotulo="Em teste">{resumo.emTeste}</Kpi>
        <Kpi rotulo="Em atraso">{resumo.emAtraso}{resumo.somenteLeitura > 0 ? ` (${resumo.somenteLeitura} só leitura)` : ""}</Kpi>
      </dl>

      <section data-planos-dono>
        <h2 className="font-display text-lg font-semibold text-ink mb-3">Planos</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {Array.from({ length: MAX_PLANOS }, (_, i) => i + 1).map((ordem) => (
            <CartaoPlano key={ordem} ordem={ordem} plano={planos.find((p) => p.ordem === ordem)}
              aoSalvar={(p) => setPainel((x) => ({ ...x, planos: [...x.planos.filter((q) => q.ordem !== p.ordem), p].sort((a, b) => a.ordem - b.ordem) }))} />
          ))}
        </div>
      </section>

      {/* Lista, não tabela: no celular cada empresa vira um cartão (nada rola de lado nem esconde o nome) */}
      <section className="bg-white border border-surface-border rounded-card shadow-card" data-empresas-assinatura>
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
                <StatusPill tom={TOM_FASE[l.fase]} tamanho="sm">{l.rotulo}</StatusPill>
                {l.fase === "TESTE" && l.testeAte && <div className="text-xs text-ink-muted mt-0.5">até {dataBR(l.testeAte)}</div>}
                {l.diasAtraso > 0 && <div className="text-xs text-ink-muted mt-0.5">{l.diasAtraso} {l.diasAtraso === 1 ? "dia" : "dias"} de atraso</div>}
              </div>
              <div className="row-start-3 md:row-start-auto text-ink min-w-0">
                <span className="md:hidden text-xs text-ink-muted">Plano: </span>{l.planoNome ?? "—"}
                {l.valorCentavos != null && l.fase !== "ISENTA" && <div className="text-xs text-ink-muted">{reais(l.valorCentavos)}{l.formaPagamento ? ` · ${ROTULO_FORMA[l.formaPagamento as FormaPagamento] ?? ""}` : ""}</div>}
              </div>
              <div className="row-start-4 md:row-start-auto text-ink tabular-nums">
                <span className="md:hidden text-xs text-ink-muted">Próxima fatura: </span>{l.proximoVencimento ? dataBR(l.proximoVencimento) : "—"}
              </div>
              <div className="col-start-2 row-start-1 md:col-start-auto md:row-start-auto flex justify-end">
                <MenuAcoes rotulo={`Ações de ${l.nome}`}>
                  {(fechar) => (
                    <>
                      {l.fase === "ISENTA"
                        ? <ItemMenu id="tirar-isencao" icone={RotateCcw} onClick={() => { fechar(); acao(l, "tirar-isencao"); }}>Tirar isenção</ItemMenu>
                        : <ItemMenu id="isentar" icone={Ban} onClick={() => { fechar(); acao(l, "isentar"); }}>Isentar</ItemMenu>}
                      {(l.fase === "SEM_ASSINATURA" || (l.fase === "EM_DIA" && !l.planoNome)) && planoDeTeste && (
                        <ItemMenu id="dar-teste" icone={Gift} onClick={() => { fechar(); acao(l, "iniciar-teste"); }}>Dar teste grátis</ItemMenu>
                      )}
                    </>
                  )}
                </MenuAcoes>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

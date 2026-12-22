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
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);

  async function salvar() {
    setSalvando(true);
    try {
      const r = await fetch(`/api/admin/assinaturas/planos/${ordem}`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nome, valor, diasTeste: Number(dias), ativo }),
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
        <FormField label="Valor por mês (R$)" error={erros.valor} hint="Vazio = a definir.">
          <Input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="A definir" data-plano-valor />
        </FormField>
        <FormField label="Dias de teste grátis" error={erros.diasTeste}>
          <Input type="number" min={0} max={MAX_DIAS_TESTE} value={dias} onChange={(e) => setDias(e.target.value)} data-plano-dias />
        </FormField>
      </div>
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
      "iniciar-teste": { titulo: `Dar teste grátis a ${l.nome}?`, mensagem: `Plano ${planoDeTeste?.nome ?? ""}, ${planoDeTeste?.diasTeste ?? 0} dias a partir de hoje.`, confirmarTexto: "Dar teste" },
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

      <section className="bg-white border border-surface-border rounded-card shadow-card overflow-x-auto" data-empresas-assinatura>
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wide text-ink-muted">
            <tr className="border-b border-surface-border">
              <th className="px-4 py-2 font-medium">Empresa</th>
              <th className="px-4 py-2 font-medium">Situação</th>
              <th className="px-4 py-2 font-medium">Plano</th>
              <th className="px-4 py-2 font-medium">Próxima fatura</th>
              <th className="px-4 py-2" aria-label="Ações" />
            </tr>
          </thead>
          <tbody className="divide-y divide-surface-border">
            {linhas.map((l) => (
              <tr key={l.empresaId} data-linha-empresa={l.empresaId}>
                <td className="px-4 py-2.5">
                  <div className="font-medium text-ink">{l.nome}</div>
                  <div className="text-xs text-ink-muted tabular-nums">{l.cnpj}{!l.ativa && " · inativa"}</div>
                </td>
                <td className="px-4 py-2.5">
                  <StatusPill tom={TOM_FASE[l.fase]} tamanho="sm">{l.rotulo}</StatusPill>
                  {l.fase === "TESTE" && l.testeAte && <div className="text-xs text-ink-muted mt-0.5">até {dataBR(l.testeAte)}</div>}
                  {l.diasAtraso > 0 && <div className="text-xs text-ink-muted mt-0.5">{l.diasAtraso} {l.diasAtraso === 1 ? "dia" : "dias"} de atraso</div>}
                </td>
                <td className="px-4 py-2.5 text-ink">
                  {l.planoNome ?? "—"}
                  {l.valorCentavos != null && l.fase !== "ISENTA" && <div className="text-xs text-ink-muted">{reais(l.valorCentavos)}{l.formaPagamento ? ` · ${ROTULO_FORMA[l.formaPagamento as FormaPagamento] ?? ""}` : ""}</div>}
                </td>
                <td className="px-4 py-2.5 text-ink tabular-nums">{l.proximoVencimento ? dataBR(l.proximoVencimento) : "—"}</td>
                <td className="px-4 py-2.5 text-right">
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
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

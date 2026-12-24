"use client";

import { useGravarConfig } from "@/lib/ao-mesmo-tempo/gravar";
import { useEffect, useState } from "react";
import { Scale } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/avisos";
import { MODOS, REGRA_PADRAO, type ModoRetencao, type RegraRetencao } from "@/lib/financeiro/regra-retencao";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

const AJUDA =
  "Decide sozinha quando reter IR, PIS, COFINS e CSLL no faturamento, pelo regime do cliente (no cadastro dele: Simples, Regime normal ou Órgão público), como no Conta Azul. Cliente do Simples não sofre PIS, COFINS e CSLL. Órgão público retém o IRRF com a alíquota de órgão público. A alíquota do serviço, quando ele tem, vale no lugar das alíquotas da regra. O \"reter\" marcado no cadastro do serviço continua valendo por cima (exceção manual). ISS e INSS seguem o serviço e a cidade. Faturas já feitas não mudam.";

type Rascunho = {
  ativa: boolean;
  csrfModo: ModoRetencao; csrfLimite: string; irrfModo: ModoRetencao; irrfLimite: string;
  pis: string; cofins: string; csll: string; ir: string; irOrgaoPublico: string;
};
const txt = (n: number) => String(n).replace(".", ",");
const doRegistro = (r: RegraRetencao): Rascunho => ({
  ativa: r.ativa, csrfModo: r.csrf.modo, csrfLimite: txt(r.csrf.limite), irrfModo: r.irrf.modo, irrfLimite: txt(r.irrf.limite),
  pis: txt(r.aliquotas.pis), cofins: txt(r.aliquotas.cofins), csll: txt(r.aliquotas.csll), ir: txt(r.aliquotas.ir), irOrgaoPublico: txt(r.aliquotas.irOrgaoPublico),
});
const SELECT = "h-10 rounded-lg border border-surface-campo bg-white px-2 text-sm text-ink focus-visible:ring-2 focus-visible:ring-acento";

const paraGravar = (form: Rascunho) => ({
  ativa: form.ativa,
  csrf: { modo: form.csrfModo, limite: form.csrfLimite }, irrf: { modo: form.irrfModo, limite: form.irrfLimite },
  aliquotas: { pis: form.pis, cofins: form.cofins, csll: form.csll, ir: form.ir, irOrgaoPublico: form.irOrgaoPublico },
});

/**
 * 17/12, item 3: a regra automática de retenção da empresa, dentro dos Dados fiscais. Desligada por padrão (nada muda
 * para quem já usa); ligada, vale para as faturas novas.
 */
export function RegraRetencaoEmpresa() {
  const [form, setForm] = useState<Rascunho | null>(null);
  const [simples, setSimples] = useState(false);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [falhou, setFalhou] = useState(false);
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    void (async () => {
      setFalhou(false);
      const r = await fetch("/api/fiscal/regra-retencao").catch(() => null);
      if (!r?.ok) { setFalhou(true); return; }
      const j = await r.json();
      setForm(doRegistro(j?.regra ?? REGRA_PADRAO));
      setSimples(j?.regimeEmitente === "SIMPLES_NACIONAL" || j?.regimeEmitente === "MEI");
    })();
  }, [tentativa]);
  const gravar = useGravarConfig("/api/fiscal/regra-retencao", form && paraGravar(form));
  if (falhou && !form) return <ErroAoCarregar compacto oque="a regra de retenção" onTentar={() => setTentativa((n) => n + 1)} />;
  if (!form) return null;
  const mudar = <K extends keyof Rascunho>(k: K, v: Rascunho[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));

  async function salvar() {
    if (!form) return;
    setOcupado(true); setErro("");
    const corpo = paraGravar(form);
    const r = await gravar(corpo).catch(() => null);
    setOcupado(false);
    const j = await r?.json().catch(() => null);
    if (!r?.ok) { setErro(j?.erro ?? "Não foi possível salvar. Tente de novo."); return; }
    setForm(doRegistro(j.regra));
    toast(j.regra.ativa ? "Regra de retenção ligada: vale para as faturas novas." : "Regra de retenção salva (desligada).");
  }

  const aliquota = (k: "pis" | "cofins" | "csll" | "ir" | "irOrgaoPublico", rotulo: string) => (
    <label className="flex flex-col gap-1 text-xs font-medium text-ink">
      {rotulo}
      <span className="flex items-center gap-1">
        <Input value={form[k]} onChange={(e) => mudar(k, e.target.value)} inputMode="decimal" className="w-20 text-right" disabled={!form.ativa} data-aliquota-regra={k} />
        <span className="text-ink-muted">%</span>
      </span>
    </label>
  );
  const linha = (titulo: string, modo: "csrfModo" | "irrfModo", limite: "csrfLimite" | "irrfLimite", rotuloLimite: string, id: string) => (
    <div className="flex flex-wrap items-end gap-3" data-linha-regra={id}>
      <label className="flex flex-col gap-1 text-sm font-medium text-ink min-w-[12rem]">
        {titulo}
        <select className={SELECT} value={form[modo]} onChange={(e) => mudar(modo, e.target.value as ModoRetencao)} disabled={!form.ativa} data-modo-regra={id}>
          {MODOS.map((m) => <option key={m.id} value={m.id}>{m.rotulo}</option>)}
        </select>
      </label>
      {form[modo] === "ACIMA_LIMITE" && (
        <label className="flex flex-col gap-1 text-xs font-medium text-ink">
          {rotuloLimite}
          <span className="flex items-center gap-1">
            <span className="text-ink-muted">R$</span>
            <Input value={form[limite]} onChange={(e) => mudar(limite, e.target.value)} inputMode="decimal" className="w-24 text-right" disabled={!form.ativa} data-limite-regra={id} />
          </span>
        </label>
      )}
    </div>
  );

  return (
    <section data-regra-retencao aria-labelledby="regra-retencao-titulo" className="space-y-3">
      <h3 id="regra-retencao-titulo" className="text-sm font-semibold text-ink flex items-center gap-1.5">
        <Scale className="h-4 w-4 text-ink-muted" /> Retenção automática (IR, PIS, COFINS, CSLL)
        <Dica rotulo="Retenção automática" texto={AJUDA} />
      </h3>
      <label className="flex items-start gap-2 text-sm text-ink cursor-pointer">
        <input type="checkbox" className="mt-0.5 w-4 h-4 accent-acento" checked={form.ativa} onChange={(e) => mudar("ativa", e.target.checked)} data-regra-ativa />
        <span>
          Reter pelo regime do cliente
          <span className="block text-xs text-ink-muted">Desligada: só o &ldquo;reter&rdquo; do cadastro do serviço decide, como antes.</span>
        </span>
      </label>
      {simples && form.ativa && (
        <p className="text-xs text-atencao-texto" data-aviso-simples>
          Empresa no Simples Nacional: em regra, o cliente não retém PIS, COFINS, CSLL nem IR. Confira com o contador.
        </p>
      )}
      <div className={form.ativa ? "space-y-3" : "space-y-3 opacity-60"}>
        {linha("PIS, COFINS e CSLL (juntos)", "csrfModo", "csrfLimite", "Valor da nota acima de", "csrf")}
        {linha("IRRF", "irrfModo", "irrfLimite", "Imposto acima de", "irrf")}
        <div className="flex flex-wrap gap-3">
          {aliquota("pis", "PIS")}{aliquota("cofins", "COFINS")}{aliquota("csll", "CSLL")}{aliquota("ir", "IRRF")}{aliquota("irOrgaoPublico", "IRRF órgão público")}
        </div>
      </div>
      {erro && <p role="alert" className="text-xs text-atrasado-texto" data-erro-regra>{erro}</p>}
      <div className="flex justify-end">
        <Button size="sm" onClick={salvar} disabled={ocupado} data-salvar-regra>Salvar regra</Button>
      </div>
    </section>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { Tags } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/avisos";
import { classTribsDoCst, cstComTributacao, cstDe, nomeCst, rotuloClassTrib, rotuloIndOp } from "@/lib/nfse/classificacao-ibscbs";
import { CSTS_IBSCBS, INDICADORES_OPERACAO, PUBLICACAO_CCLASSTRIB } from "@/lib/nfse/tabelas-ibscbs";
import { ANCORA_IBSCBS_PADRAO } from "@/lib/navegacao/configuracoes";

const AJUDA = "A classificação que a NFS-e do Padrão Nacional leva a partir de 2027 (Nota Técnica 009) para todo serviço que não tiver a sua. Ajuste no cadastro do serviço só o que for diferente. Os códigos são os das tabelas oficiais (cClassTrib da tabela da Receita e do Comitê Gestor; cIndOp do Anexo VII da NFS-e Nacional). Quem calcula o IBS e a CBS é a Sefin. Confirme a classificação com o contador.";
/** O formulário do emitente (Dados fiscais) avisa que salvou: o cartão relê o regime */
export const EVENTO_DADOS_FISCAIS_SALVOS = "frivo:dados-fiscais-salvos";
const dataPt = (iso: string) => iso.split("-").reverse().join("/");
const AJUDA_ALIQUOTAS = "Para o painel da NFS-e mostrar o IBS e a CBS de quem apura pelo regime regular. Os valores são só destaque: não entram no líquido, na fatura nem no boleto. O valor oficial é o que a Sefin Nacional calcula na autorização. Confirme as alíquotas com o contador.";
/** A lei, só como referência para quem preenche (o Frivo não usa estes números: usa o que a empresa informar) */
const REFERENCIA_LEI = "Referência da LC 214/2025 para 2027 e 2028: IBS de 0,05% estadual e 0,05% municipal (art. 344); CBS: a alíquota de referência menos 0,1 ponto percentual (art. 347).";
const AJUDA_SN_REGIME_REGULAR = "Se a empresa optar pelo regime regular do IBS/CBS (campo “Regime regular do IBS/CBS”, no alto desta tela), as alíquotas aparecem aqui.";
const CAMPOS_ALIQUOTA = [
  { chave: "ibsUf", rotulo: "IBS estadual" },
  { chave: "ibsMun", rotulo: "IBS municipal" },
  { chave: "cbs", rotulo: "CBS" },
] as const;
type ChaveAliquota = (typeof CAMPOS_ALIQUOTA)[number]["chave"];
const textoAliquota = (v: number | null | undefined) => (v == null ? "" : v.toLocaleString("pt-BR", { maximumFractionDigits: 4, useGrouping: false }));

/**
 * Reforma tributária: a classificação do IBS/CBS padrão da empresa, dentro dos Dados fiscais (como a regra de retenção).
 * CST → cClassTrib (só os do CST) e o cIndOp; vazio = ainda não definida (a nota sai sem o grupo IBS/CBS).
 */
export function ClassificacaoIbsCbsPadrao() {
  const [carregado, setCarregado] = useState(false);
  const [cst, setCst] = useState("");
  const [classTrib, setClassTrib] = useState("");
  const [indOp, setIndOp] = useState("");
  const [proprios, setProprios] = useState(0);
  // Parte 4: a empresa destaca o IBS e a CBS (regime regular)? E as alíquotas em % (texto do campo)
  const [destaca, setDestaca] = useState(false);
  const [regime, setRegime] = useState<string | null>(null);
  const [aliquotas, setAliquotas] = useState<Record<ChaveAliquota, string>>({ ibsUf: "", ibsMun: "", cbs: "" });
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const secao = useRef<HTMLElement>(null);

  useEffect(() => {
    const carregar = async () => {
      const r = await fetch("/api/fiscal/ibscbs-padrao").catch(() => null);
      const j = r?.ok ? await r.json() : null;
      setClassTrib(j?.classTrib ?? ""); setCst(cstDe(j?.classTrib) ?? ""); setIndOp(j?.indOp ?? "");
      setProprios(j?.servicosComClassificacaoPropria ?? 0);
      setDestaca(!!j?.destaca); setRegime(j?.regime ?? null);
      setAliquotas({ ibsUf: textoAliquota(j?.aliquotas?.ibsUf), ibsMun: textoAliquota(j?.aliquotas?.ibsMun), cbs: textoAliquota(j?.aliquotas?.cbs) });
      setCarregado(true);
    };
    void carregar();
    // o regime (e o "Regime regular do IBS/CBS") é salvo no formulário de cima: relê para mostrar ou esconder as alíquotas
    window.addEventListener(EVENTO_DADOS_FISCAIS_SALVOS, carregar);
    return () => window.removeEventListener(EVENTO_DADOS_FISCAIS_SALVOS, carregar);
  }, []);
  // o atalho do cadastro de serviço abre os Dados fiscais já aqui
  useEffect(() => { if (carregado && window.location.hash === `#${ANCORA_IBSCBS_PADRAO}`) secao.current?.scrollIntoView?.({ block: "start" }); }, [carregado]);
  if (!carregado) return null;

  async function salvar() {
    if (cst && !classTrib) { setErro("Escolha a classificação tributária do CST escolhido."); return; }
    setOcupado(true); setErro("");
    const r = await fetch("/api/fiscal/ibscbs-padrao", {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ classTrib, indOp, ...(destaca ? { aliquotas } : {}) }),
    }).catch(() => null);
    setOcupado(false);
    const j = await r?.json().catch(() => null);
    if (!r?.ok) { setErro(j?.erro ?? "Não foi possível salvar."); return; }
    setClassTrib(j.classTrib ?? ""); setCst(cstDe(j.classTrib) ?? ""); setIndOp(j.indOp ?? "");
    setAliquotas({ ibsUf: textoAliquota(j.aliquotas?.ibsUf), ibsMun: textoAliquota(j.aliquotas?.ibsMun), cbs: textoAliquota(j.aliquotas?.cbs) });
    toast(destaca ? "Classificação e alíquotas do IBS/CBS salvas." : "Classificação padrão do IBS/CBS salva.");
  }

  return (
    <section ref={secao} id={ANCORA_IBSCBS_PADRAO} data-ibscbs-padrao className="space-y-3 scroll-mt-4" aria-labelledby="ibscbs-padrao-titulo">
      <h3 id="ibscbs-padrao-titulo" className="text-sm font-semibold text-ink flex items-center gap-1.5">
        <Tags className="h-4 w-4 text-ink-muted" /> Classificação do IBS/CBS (padrão da empresa)
        <Dica rotulo="Classificação do IBS/CBS" texto={AJUDA} />
      </h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
        <FormField label="CST">
          <Select value={cst} placeholder="Escolha…" name="ibscbsCstPadrao"
            onChange={(e) => { setCst(e.target.value); if (cstDe(classTrib) !== e.target.value) setClassTrib(""); setErro(""); }}>
            {CSTS_IBSCBS.map((c) => <option key={c.cst} value={c.cst}>{c.cst} – {c.nome}</option>)}
          </Select>
        </FormField>
        <FormField label="Classificação tributária (cClassTrib)">
          <Select value={classTrib} placeholder={cst ? "Escolha…" : "Escolha o CST antes"} name="ibscbsClassTribPadrao" disabled={!cst}
            onChange={(e) => { setClassTrib(e.target.value); setErro(""); }}>
            {classTribsDoCst(cst).map((c) => <option key={c.codigo} value={c.codigo} title={c.nome}>{rotuloClassTrib(c.codigo)}</option>)}
          </Select>
        </FormField>
        <div className="sm:col-span-2">
          <FormField label="Indicador da operação (cIndOp)">
            <Select value={indOp} placeholder="Escolha…" name="ibscbsIndOpPadrao" onChange={(e) => { setIndOp(e.target.value); setErro(""); }}>
              {INDICADORES_OPERACAO.map((i) => <option key={i.codigo} value={i.codigo} title={i.caracteristica}>{rotuloIndOp(i.codigo)}</option>)}
            </Select>
          </FormField>
        </div>
      </div>
      <p className="text-xs text-ink-muted" data-ibscbs-padrao-resumo>
        {cst ? `CST ${cst}: ${nomeCst(cst)}. ` : ""}
        {cst && !cstComTributacao(cst) ? "Sem tributação a declarar: a nota vai sem o indicador da operação. " : ""}
        {proprios > 0 ? `${proprios} ${proprios === 1 ? "serviço tem" : "serviços têm"} classificação própria. ` : "Nenhum serviço tem classificação própria. "}
        Tabela oficial de {dataPt(PUBLICACAO_CCLASSTRIB)}.
      </p>
      <div className="space-y-2 border-t border-surface-border pt-3" data-ibscbs-aliquotas={destaca ? "regular" : "sem-destaque"}>
        <h4 className="text-sm font-medium text-ink flex items-center gap-1.5">
          Alíquotas do IBS e da CBS <Dica rotulo="Alíquotas do IBS e da CBS" texto={AJUDA_ALIQUOTAS} />
        </h4>
        {destaca ? <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-3">
            {CAMPOS_ALIQUOTA.map((c) => (
              <FormField key={c.chave} label={`${c.rotulo} (%)`}>
                <input inputMode="decimal" name={`aliquota-${c.chave}`} className="input-base text-right" placeholder="0,0000" value={aliquotas[c.chave]}
                  onChange={(e) => { setAliquotas((a) => ({ ...a, [c.chave]: e.target.value.replace(/[^\d,.]/g, "") })); setErro(""); }} data-aliquota-ibscbs={c.chave} />
              </FormField>
            ))}
          </div>
          <p className="text-xs text-ink-muted" data-ibscbs-referencia-lei>{REFERENCIA_LEI} Sem as três, a nota não mostra os valores.</p>
        </> : (
          <p className="text-xs text-ink-muted" data-ibscbs-sem-destaque>
            {regime === "SIMPLES_NACIONAL"
              ? <>Simples Nacional sem o regime regular: a nota vai só com a classificação, sem os valores do IBS e da CBS. <Dica rotulo="Regime regular do IBS/CBS" texto={AJUDA_SN_REGIME_REGULAR} /></>
              : regime === "MEI"
                ? "MEI: a nota vai só com a classificação, sem os valores do IBS e da CBS."
                : "Informe o regime de tributação no alto desta tela: as alíquotas só valem para quem apura pelo regime regular."}
          </p>
        )}
      </div>
      {erro && <p role="alert" className="text-xs text-atrasado-texto" data-erro-ibscbs-padrao>{erro}</p>}
      <div className="flex justify-end">
        <Button size="sm" onClick={salvar} disabled={ocupado} data-salvar-ibscbs-padrao>{destaca ? "Salvar classificação e alíquotas" : "Salvar classificação"}</Button>
      </div>
    </section>
  );
}

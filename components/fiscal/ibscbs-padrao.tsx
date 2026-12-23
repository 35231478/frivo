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
import { ErroAoCarregar } from "@/components/ui/sem-dado";

const AJUDA = "A classificação que a NFS-e do Padrão Nacional leva a partir de 2027 (Nota Técnica 009) para todo serviço que não tiver a sua. Ajuste no cadastro do serviço só o que for diferente. Os códigos são os das tabelas oficiais (cClassTrib da tabela da Receita e do Comitê Gestor; cIndOp do Anexo VII da NFS-e Nacional). Quem calcula o IBS e a CBS é a Sefin. Confirme a classificação com o contador.";
const dataPt = (iso: string) => iso.split("-").reverse().join("/");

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
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [falhou, setFalhou] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const secao = useRef<HTMLElement>(null);

  useEffect(() => {
    void (async () => {
      setFalhou(false);
      const r = await fetch("/api/fiscal/ibscbs-padrao").catch(() => null);
      if (!r?.ok) { setFalhou(true); return; }
      const j = await r.json();
      setClassTrib(j?.classTrib ?? ""); setCst(cstDe(j?.classTrib) ?? ""); setIndOp(j?.indOp ?? "");
      setProprios(j?.servicosComClassificacaoPropria ?? 0);
      setCarregado(true);
    })();
  }, [tentativa]);
  // o atalho do cadastro de serviço abre os Dados fiscais já aqui
  useEffect(() => { if (carregado && window.location.hash === `#${ANCORA_IBSCBS_PADRAO}`) secao.current?.scrollIntoView?.({ block: "start" }); }, [carregado]);
  if (!carregado) return null;

  async function salvar() {
    if (cst && !classTrib) { setErro("Escolha a classificação tributária do CST escolhido."); return; }
    setOcupado(true); setErro("");
    const r = await fetch("/api/fiscal/ibscbs-padrao", {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ classTrib, indOp }),
    }).catch(() => null);
    setOcupado(false);
    const j = await r?.json().catch(() => null);
    if (!r?.ok) { setErro(j?.erro ?? "Não foi possível salvar. Tente de novo."); return; }
    setClassTrib(j.classTrib ?? ""); setCst(cstDe(j.classTrib) ?? ""); setIndOp(j.indOp ?? "");
    toast("Classificação padrão do IBS/CBS salva.");
  }

  return (
    <section ref={secao} id={ANCORA_IBSCBS_PADRAO} data-ibscbs-padrao className="space-y-3 scroll-mt-4" aria-labelledby="ibscbs-padrao-titulo">
      <h3 id="ibscbs-padrao-titulo" className="text-sm font-semibold text-ink flex items-center gap-1.5">
        <Tags className="h-4 w-4 text-ink-muted" /> Classificação do IBS/CBS (padrão da empresa)
        <Dica rotulo="Classificação do IBS/CBS" texto={AJUDA} />
      </h3>
      {falhou ? <ErroAoCarregar compacto oque="a classificação" onTentar={() => setTentativa((n) => n + 1)} /> : <>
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
      {erro && <p role="alert" className="text-xs text-atrasado-texto" data-erro-ibscbs-padrao>{erro}</p>}
      <div className="flex justify-end">
        <Button size="sm" onClick={salvar} disabled={ocupado} data-salvar-ibscbs-padrao>Salvar classificação</Button>
      </div>
      </>}
    </section>
  );
}

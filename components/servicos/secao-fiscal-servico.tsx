"use client";

import { AvisoIssAlto } from "@/components/fiscal/aviso-iss-alto";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { CampoCadastroForm, type GrupoFormProps } from "@/components/cadastros/cadastro-padrao";
import { FormField } from "@/components/ui/form-field";
import { Dica } from "@/components/ui/dica";
import { Input } from "@/components/ui/input";
import { RETENCOES_FEDERAIS_SERVICO, type CampoCadastro } from "@/lib/cadastros/registro";
import { LISTA_LC116 } from "@/lib/nfse/lc116";
import { opcoesCodigoMunicipal } from "@/lib/nfse/busca-codigo";
import { formatarCnae } from "@/lib/nfse/servico";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { ServicoMunicipios } from "@/components/servicos/servico-municipios";
import { hrefIbsCbsPadrao, hrefIssPorMunicipio } from "@/lib/navegacao/configuracoes";
import { Select } from "@/components/ui/select";
import { classTribsDoCst, cstDe, nomeCst, rotuloClassTrib, rotuloIndOp, cstComTributacao } from "@/lib/nfse/classificacao-ibscbs";
import { CSTS_IBSCBS, INDICADORES_OPERACAO } from "@/lib/nfse/tabelas-ibscbs";

const DICA_IBSCBS_SERVICO = "CST, classificação tributária (cClassTrib) e indicador da operação (cIndOp) que a NFS-e do Padrão Nacional leva a partir de 2027 (Nota Técnica 009). Quem calcula o IBS e a CBS é a Sefin.";
const DICA_IND_OP = "Onde a operação acontece para o IBS/CBS (Anexo VII da NFS-e Nacional, LC 214/2025, art. 11). Confirme com o contador.";

/** O que o serviço herda da empresa + os códigos municipais já usados (GET /api/fiscal/apoio-servico) */
export interface ApoioFiscal {
  cnaeEmpresa: string | null;
  issEmpresa: number | null;
  servicos: { codigoMunicipal: string | null; nome: string }[];
  /** Reforma tributária: a classificação do IBS/CBS padrão da empresa (Dados fiscais) */
  ibscbsPadrao?: { classTrib: string | null; indOp: string | null };
}

export function useApoioFiscal() {
  const [apoio, setApoio] = useState<ApoioFiscal | null>(null);
  useEffect(() => {
    let vivo = true;
    fetch("/api/fiscal/apoio-servico").then((r) => (r.ok ? r.json() : null)).then((d) => { if (vivo && d) setApoio(d); }).catch(() => {});
    return () => { vivo = false; };
  }, []);
  return apoio;
}

const percentual = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function Bloco({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="space-y-3" aria-label={titulo}>
      <h5 className="text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">{titulo}</h5>
      {children}
    </section>
  );
}

/**
 * Reforma tributária (NT 009): a classificação do IBS/CBS do serviço. Marcado (o padrão): usa a da empresa,
 * mostrada aqui como vai na nota. Desmarcado: CST → cClassTrib (só os do CST, da tabela oficial para a NFS-e)
 * e o cIndOp; o cIndOp pode ficar "Padrão da empresa" mesmo com a classificação própria.
 */
function BlocoIbsCbs({ valores, mudar, travado, apoio, podeFiscal }: {
  valores: Record<string, string>; mudar: (k: string, v: string) => void; travado: boolean; apoio: ApoioFiscal | null; podeFiscal: boolean;
}) {
  const [proprio, setProprio] = useState(!!(valores.ibscbsClassTrib || valores.ibscbsIndOp));
  const [cst, setCst] = useState(cstDe(valores.ibscbsClassTrib) ?? "");
  const padrao = apoio?.ibscbsPadrao;
  function usarDaEmpresa(sim: boolean) {
    setProprio(!sim);
    if (sim) { mudar("ibscbsClassTrib", ""); mudar("ibscbsIndOp", ""); setCst(""); }
  }
  return (
    <Bloco titulo="Reforma tributária (IBS/CBS)">
      <div className="flex items-center gap-1">
        <label className="flex items-start gap-2 text-sm text-ink cursor-pointer" data-campo="ibscbsPadrao">
          <input type="checkbox" className="mt-0.5 w-4 h-4 accent-acento" checked={!proprio} disabled={travado} onChange={(e) => usarDaEmpresa(e.target.checked)} />
          <span>Usar a classificação padrão da empresa</span>
        </label>
        <Dica texto={DICA_IBSCBS_SERVICO} rotulo="Reforma tributária (IBS/CBS)" lado="direita" />
      </div>
      {!proprio ? (
        <p className="text-xs text-ink-muted flex flex-wrap items-center gap-x-3 gap-y-1" data-ibscbs-herdado>
          {padrao?.classTrib ? (
            <span>
              Na nota: <span className="font-mono font-semibold text-ink">CST {cstDe(padrao.classTrib)}</span>
              {" · "}<span className="font-mono font-semibold text-ink">{padrao.classTrib}</span>
              {padrao.indOp && <>{" · "}<span className="font-mono font-semibold text-ink">cIndOp {padrao.indOp}</span></>}
            </span>
          ) : (
            <span>A empresa ainda não definiu a classificação padrão do IBS/CBS.</span>
          )}
          {podeFiscal && (
            <a href={hrefIbsCbsPadrao()} target="_blank" rel="noopener" className="font-medium text-primary-700 hover:underline" data-atalho-ibscbs-padrao>
              Classificação padrão
            </a>
          )}
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3" data-grupo-colunas>
          <FormField label="CST">
            <Select value={cst} placeholder="Escolha…" name="ibscbsCst" disabled={travado}
              onChange={(e) => {
                setCst(e.target.value);
                if (cstDe(valores.ibscbsClassTrib) !== e.target.value) mudar("ibscbsClassTrib", "");
                // CST sem tributação a declarar: a nota vai sem o cIndOp, então o campo some e não guarda valor
                if (!cstComTributacao(e.target.value) && valores.ibscbsIndOp) mudar("ibscbsIndOp", "");
              }}>
              {CSTS_IBSCBS.map((c) => <option key={c.cst} value={c.cst}>{c.cst} – {c.nome}</option>)}
            </Select>
          </FormField>
          <FormField label="Classificação tributária (cClassTrib)">
            <Select value={valores.ibscbsClassTrib ?? ""} placeholder={cst ? "Escolha…" : "Escolha o CST antes"} name="ibscbsClassTrib" disabled={travado || !cst}
              onChange={(e) => mudar("ibscbsClassTrib", e.target.value)}>
              {classTribsDoCst(cst).map((c) => <option key={c.codigo} value={c.codigo} title={c.nome}>{rotuloClassTrib(c.codigo)}</option>)}
            </Select>
          </FormField>
          {(!cst || cstComTributacao(cst)) && <div className="sm:col-span-2">
            <FormField label="Indicador da operação (cIndOp)" dica={DICA_IND_OP}>
              <Select value={valores.ibscbsIndOp ?? ""} name="ibscbsIndOp" disabled={travado} onChange={(e) => mudar("ibscbsIndOp", e.target.value)}>
                <option value="">{padrao?.indOp ? `Padrão da empresa (${padrao.indOp})` : "Padrão da empresa"}</option>
                {INDICADORES_OPERACAO.map((i) => <option key={i.codigo} value={i.codigo} title={i.caracteristica}>{rotuloIndOp(i.codigo)}</option>)}
              </Select>
            </FormField>
          </div>}
          {cst && <p className="sm:col-span-2 text-xs text-ink-muted" data-ibscbs-cst-nome>CST {cst}: {nomeCst(cst)}.{!cstComTributacao(cst) && " Sem tributação a declarar: a nota vai sem o indicador da operação."}</p>}
        </div>
      )}
    </Bloco>
  );
}

/**
 * Seção "Dados fiscais (NFS-e)" do cadastro de serviço, compacta: quatro blocos (Classificação do
 * serviço · Tributação · Retenções na fonte · Discriminação), duas colunas onde cabe (uma no celular). Os campos e a
 * validação continuam os do registro (lib/cadastros/registro.ts); aqui só muda o desenho, mais:
 * - CNAE: "Usar o CNAE principal da empresa" (padrão) ou um CNAE próprio (vazio = herda);
 * - código municipal: busca nos códigos já usados nos serviços + LC 116 de apoio;
 * - Retenções na fonte: "ISS retido" + "Reter" IR/PIS/COFINS/CSLL/INSS com a alíquota ao lado
 *   (o faturamento herda; Simples Nacional = federais desmarcados).
 */
export function SecaoFiscalServico({ campos, valores, mudar, bloqueado, item, aposCriar }: GrupoFormProps) {
  const apoio = useApoioFiscal();
  // Dados fiscais pedem Financeiro › Fiscal: sem ela, o atalho não aparece (a legenda, sim)
  const podeFiscal = usePermissoes().pode("financeiro", "fiscal");
  const campo =(key: string) => campos.find((c) => c.key === key) as CampoCadastro;
  const travado = (key: string) => bloqueado(campo(key));
  const props = (key: string) => ({ campo: campo(key), valores, mudar, bloqueado: travado(key) });

  const opcoesMunicipais = useMemo(() => opcoesCodigoMunicipal(apoio?.servicos ?? [], LISTA_LC116), [apoio]);
  const municipal = { ...campo("codigoMunicipal"), opcoesCodigo: opcoesMunicipais };
  const iss = campo("aliquotaISS");
  const aliquota = apoio?.issEmpresa != null ? { ...iss, placeholder: `Em branco: ${percentual(apoio.issEmpresa)} (empresa)` } : iss;

  // CNAE: vazio = herda o da empresa. A caixa começa marcada quando o serviço não tem CNAE próprio.
  const [cnaeProprio, setCnaeProprio] = useState(!!valores.cnae);
  const cnaeEmpresa = apoio?.cnaeEmpresa ? formatarCnae(apoio.cnaeEmpresa) : null;
  function usarDaEmpresa(sim: boolean) {
    setCnaeProprio(!sim);
    if (sim) mudar("cnae", "");
  }

  return (
    <div className="space-y-5" data-secao-fiscal>
      <Bloco titulo="Classificação do serviço">
        <CampoCadastroForm {...props("codigoLc116")} />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3" data-grupo-colunas>
          <CampoCadastroForm {...props("codigoMunicipal")} campo={municipal} />
          <div className="flex flex-col gap-1.5" data-campo="cnae">
            <span className="text-sm font-medium text-ink flex items-center gap-1">
              CNAE<Dica texto={campo("cnae").ajuda} rotulo="CNAE" lado="direita" />
            </span>
            <label className="flex items-start gap-2 text-sm text-ink cursor-pointer">
              <input
                type="checkbox" className="mt-0.5 w-4 h-4 accent-acento" checked={!cnaeProprio} disabled={travado("cnae")}
                onChange={(e) => usarDaEmpresa(e.target.checked)}
              />
              <span>Usar o CNAE principal da empresa</span>
            </label>
            {cnaeProprio ? (
              <FormField label="CNAE próprio" className="[&>label]:sr-only">
                <Input
                  value={valores.cnae ?? ""} onChange={(e) => mudar("cnae", e.target.value)} disabled={travado("cnae")}
                  placeholder={campo("cnae").placeholder} inputMode="numeric" maxLength={12} autoFocus={!valores.cnae}
                />
              </FormField>
            ) : (
              <p className="text-xs text-ink-muted" data-cnae-herdado>
                {cnaeEmpresa
                  ? <>CNAE na nota: <span className="font-mono font-semibold text-ink">{cnaeEmpresa}</span></>
                  : "Empresa sem CNAE principal. Informe em Configurações › Dados da empresa."}
              </p>
            )}
          </div>
        </div>
      </Bloco>

      <Bloco titulo="Tributação">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3" data-grupo-colunas>
          <CampoCadastroForm {...props("nfseTributacao")} />
          <CampoCadastroForm {...props("aliquotaISS")} campo={aliquota} />
        </div>
        <AvisoIssAlto valor={valores.aliquotaISS} />
        {/* 17/12, item 2: onde o ISS é devido. Padrão: município do prestador (LC 116, art. 3º); marcado: o local */}
        <div className="flex items-center gap-1">
          <label className="flex items-start gap-2 text-sm text-ink cursor-pointer" data-campo="issDevidoNoLocal">
            <input
              type="checkbox" className="mt-0.5 w-4 h-4 accent-acento" checked={valores.issDevidoNoLocal === "true"} disabled={travado("issDevidoNoLocal")}
              onChange={(e) => mudar("issDevidoNoLocal", e.target.checked ? "true" : "false")}
            />
            <span>ISS devido no local da prestação</span>
          </label>
          <Dica
            texto="Desmarcado (o padrão): o ISS é devido no município do prestador, a regra geral da LC 116, art. 3º, que vale para manutenção e instalação de climatização. Marque só quando a lei deste serviço mandar recolher no local (exceções do art. 3º, como execução de obra)."
            rotulo="ISS devido no local da prestação" lado="direita"
          />
        </div>
        {/* Anotações 01/12 (B): o que está aqui é o PADRÃO; a cidade do local de prestação com regra própria vale por
            cima. A legenda fica à vista, e o atalho leva aos Dados fiscais já na seção (só para quem pode abrir). */}
        <p className="text-xs text-ink-muted flex flex-wrap items-center gap-x-3 gap-y-1" data-padrao-municipio>
          <span>Alíquota e ISS retido: prevalece a cidade onde o ISS é devido (abaixo, ou em ISS por município).</span>
          {podeFiscal && (
            <a href={hrefIssPorMunicipio()} target="_blank" rel="noopener" className="font-medium text-primary-700 hover:underline" data-atalho-iss-municipio>
              ISS por município
            </a>
          )}
        </p>
      </Bloco>

      <Bloco titulo="Retenções na fonte">
        <p className="text-xs text-ink-muted -mt-1">O faturamento já sai com o que estiver marcado. Simples Nacional: deixe os federais desmarcados.</p>
        <div className="flex items-center gap-1">
          <label className="flex items-start gap-2 text-sm text-ink cursor-pointer" data-campo="issRetido">
            <input
              type="checkbox" className="mt-0.5 w-4 h-4 accent-acento" checked={valores.issRetido === "true"} disabled={travado("issRetido")}
              onChange={(e) => mudar("issRetido", e.target.checked ? "true" : "false")}
            />
            <span>ISS retido pelo tomador</span>
          </label>
          <Dica texto="Marque quando o tomador (cliente) retém e recolhe o ISS desta nota. Usa a alíquota de ISS acima." rotulo="ISS retido pelo tomador" lado="direita" />
        </div>
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
          {RETENCOES_FEDERAIS_SERVICO.map((r) => {
            const marcado = valores[r.reter] === "true";
            return (
              <li key={r.reter} className="flex items-center gap-2 min-w-0" data-campo={r.reter}>
                <label className="flex items-center gap-2 text-sm text-ink cursor-pointer flex-1 min-w-0">
                  <input
                    type="checkbox" className="w-4 h-4 accent-acento" checked={marcado} disabled={travado(r.reter)}
                    onChange={(e) => mudar(r.reter, e.target.checked ? "true" : "false")}
                  />
                  <span className="truncate">Reter {r.rotulo}</span>
                </label>
                <input
                  inputMode="decimal" aria-label={`Alíquota ${r.rotulo} (%)`} placeholder={r.exemplo}
                  className="input-base w-20 text-right py-1" value={valores[r.aliquota] ?? ""} disabled={travado(r.aliquota)}
                  onChange={(e) => mudar(r.aliquota, e.target.value.replace(/[^\d,.]/g, ""))} data-aliquota={r.aliquota}
                />
                <span className="text-xs text-ink-muted shrink-0">%</span>
              </li>
            );
          })}
        </ul>
      </Bloco>

      {/* Frente F, item 7: a regra deste serviço por cidade (Financeiro › Fiscal, como ISS por município) */}
      {podeFiscal && (
        <Bloco titulo="Impostos municipais">
          <ServicoMunicipios key={item?.id ?? "novo"} servicoId={item?.id ?? null} aposCriar={aposCriar} aoMudarNovas={(n) => mudar("_cidadesNovas", n ? String(n) : "")} />
        </Bloco>
      )}

      <BlocoIbsCbs valores={valores} mudar={mudar} travado={travado("ibscbsClassTrib")} apoio={apoio} podeFiscal={podeFiscal} />

      <Bloco titulo="Discriminação">
        <CampoCadastroForm {...props("discriminacaoPadrao")} />
      </Bloco>
    </div>
  );
}

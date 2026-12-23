"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import { CadastroPadrao } from "@/components/cadastros/cadastro-padrao";
import { SeletorCadastro } from "@/components/cadastros/seletor-cadastro";
import { Tabs } from "@/components/ui/tabs";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { rotuloClassTrib } from "@/lib/nfse/classificacao-ibscbs";
import { CSOSNS, CSTS_PIS_COFINS, formatarNcm, type Tributacao } from "@/lib/nfe/fiscal-produto";
import { MOTIVO_PRODUCAO_BLOQUEADA, ROTULO_AMBIENTE_NFE, formatarNumeroNfe, type AmbienteNfe } from "@/lib/nfe/serie-nfe";

type Aba = "naturezas" | "regras" | "conferir" | "series";
const ABAS: { id: Aba; label: string }[] = [
  { id: "naturezas", label: "Naturezas de operação" },
  { id: "regras", label: "Regras fiscais" },
  { id: "conferir", label: "Conferir regra" },
  { id: "series", label: "Série e numeração" },
];

const nomeCsosn = (c: string) => `${c} – ${CSOSNS.find((x) => x.codigo === c)?.nome ?? ""}`;
const nomeCst = (c: string) => `${c} – ${CSTS_PIS_COFINS.find((x) => x.codigo === c)?.nome ?? ""}`;

type Item = Record<string, unknown>;
const nomeDe = (v: unknown) => (v && typeof v === "object" ? String((v as { nome?: string }).nome ?? "") : "");

/** "Vale para": o produto, o NCM (o começo dele) ou todos */
function valePara(r: Item) {
  if (r.produto) return nomeDe(r.produto);
  if (r.ncm) return `NCM ${String(r.ncm).length === 8 ? formatarNcm(String(r.ncm)) : `${r.ncm}…`}`;
  return "Todos os produtos";
}

/**
 * NF-e de produto (PR1): naturezas de operação, regras fiscais e a conferência "qual regra vale". Uma lista por vez
 * (cada cadastro guarda a busca e a página na URL).
 */
export function NfeProdutoConfig({ podeEditar }: { podeEditar: boolean }) {
  // Caçada FC3-9: os links das pendências da emissão ("Abrir as regras fiscais", "Abrir Série e numeração") chegam
  // com ?nfe=regras|series (o ?aba= é da página de Configurações); antes a gaveta abria sempre em Naturezas
  const pedida = useSearchParams()?.get("nfe");
  const [aba, setAba] = useState<Aba>(ABAS.some((x) => x.id === pedida) ? (pedida as Aba) : "naturezas");
  return (
    <Tabs tabs={ABAS} active={aba} onChange={(id) => setAba(id as Aba)}>
      {(a) => (
        <div className="pt-4" data-aba-nfe={a}>
          {a === "naturezas" && (
            <CadastroPadrao
              entidade="naturezas-operacao"
              ajuda="A natureza diz o que a nota faz (venda, remessa, devolução) e o CFOP para dentro e para fora do estado. Inativar tira a natureza das novas notas."
            />
          )}
          {a === "regras" && (
            <CadastroPadrao
              entidade="regras-fiscais"
              ajuda="A regra diz como o produto sai na nota: CFOP, CSOSN, PIS, COFINS e IBS/CBS. Vale para um produto, para um NCM ou para todos. Quando mais de uma serve, vale a de maior prioridade e, no empate, a mais específica."
              celula={(col, r) => {
                if (col === "produto") return <span data-vale-para>{valePara(r)}</span>;
                if (col === "natureza") return <span>{nomeDe(r.natureza) || "Todas"}</span>;
                if (col === "cfop") return <span className="tabular-nums">{r.cfop ? String(r.cfop) : "O da natureza"}</span>;
                return undefined;
              }}
            />
          )}
          {a === "conferir" && <ConferirRegra irParaRegras={() => setAba("regras")} podeEditar={podeEditar} />}
          {a === "series" && <SeriesNfe />}
        </div>
      )}
    </Tabs>
  );
}

/** NF-e de produto (PR2): a série e o próximo número. Só homologação por enquanto: o aviso fica no alto da aba. */
function SeriesNfe() {
  return (
    <div className="space-y-4" data-series-nfe>
      <div className="rounded-lg border border-atencao/20 bg-atencao-claro p-3 text-sm" data-ambiente-nfe>
        <p className="font-medium text-ink">Ambiente: {ROTULO_AMBIENTE_NFE.HOMOLOGACAO}</p>
        <p className="text-ink-muted">{MOTIVO_PRODUCAO_BLOQUEADA}</p>
      </div>
      <CadastroPadrao
        entidade="series-nfe"
        ajuda="Cada série tem a sua sequência. A emissão usa a série padrão. O número de teste não gasta o de produção. Série inativa não numera nota nova."
        celula={(col, r) => {
          if (col === "proximoNumero") return <span className="tabular-nums" data-proximo-numero>{formatarNumeroNfe(Number(r.proximoNumero ?? 1))}</span>;
          // Na coluna, o nome curto (o aviso no alto da aba diz que é teste)
          if (col === "ambiente") return <span>{r.ambiente === "HOMOLOGACAO" ? "Homologação" : ROTULO_AMBIENTE_NFE[r.ambiente as AmbienteNfe] ?? String(r.ambiente ?? "")}</span>;
          if (col === "padrao") return <span data-serie-padrao={r.padrao ? "sim" : "nao"}>{r.padrao ? "Padrão" : "–"}</span>;
          return undefined;
        }}
      />
    </div>
  );
}

type Resultado = { produto: { nome: string; ncm: string | null }; natureza: { nome: string }; tributacao: Tributacao };

function ConferirRegra({ irParaRegras, podeEditar }: { irParaRegras: () => void; podeEditar: boolean }) {
  const [produtoId, setProdutoId] = useState("");
  const [naturezaId, setNaturezaId] = useState("");
  const [destino, setDestino] = useState<"dentro" | "fora">("dentro");
  const [carregando, setCarregando] = useState(false);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [erro, setErro] = useState<{ texto: string; corrigir?: "produto" | "regra"; produtoNome?: string } | null>(null);

  async function conferir() {
    setCarregando(true); setErro(null); setResultado(null);
    try {
      const q = new URLSearchParams({ produtoId, naturezaId, destino });
      const r = await fetch(`/api/fiscal/nfe-regra?${q}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setErro({ texto: j.erro ?? "Não deu para conferir agora. Tente de novo.", corrigir: j.corrigir, produtoNome: j.produtoNome });
      else setResultado(j as Resultado);
    } catch {
      setErro({ texto: "Sem conexão. Tente de novo." });
    } finally {
      setCarregando(false);
    }
  }

  const t = resultado?.tributacao;
  return (
    <div className="space-y-4" data-conferir-regra>
      <p className="text-sm text-ink-muted">Escolha um produto e a natureza para ver como ele sai na nota.</p>
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField label="Produto">
          <SeletorCadastro entidade="produtos" id="conferir-produto" valor={produtoId} onChange={(v) => setProdutoId(v)} placeholder="Escolha o produto" semCriar />
        </FormField>
        <FormField label="Natureza de operação">
          <SeletorCadastro entidade="naturezas-operacao" id="conferir-natureza" valor={naturezaId} onChange={(v) => setNaturezaId(v)} placeholder="Escolha a natureza" semCriar />
        </FormField>
        <FormField label="Destino">
          <Select id="conferir-destino" value={destino} onChange={(e) => setDestino(e.target.value as "dentro" | "fora")}>
            <option value="dentro">Dentro do estado</option>
            <option value="fora">Outro estado</option>
          </Select>
        </FormField>
      </div>
      <Button onClick={conferir} disabled={!produtoId || !naturezaId || carregando} data-conferir>
        {carregando ? "Conferindo…" : "Conferir"}
      </Button>

      {erro && (
        <div className="rounded-lg border border-atrasado/30 bg-atrasado-claro p-3 text-sm text-atrasado" role="alert" data-conferir-erro>
          <p>{erro.texto}</p>
          {/* O atalho para corrigir: o produto (sem NCM) ou as regras (nenhuma serve) */}
          {erro.corrigir === "regra" && podeEditar && (
            <button type="button" className="mt-2 font-semibold underline" onClick={irParaRegras} data-corrigir="regra">Abrir as regras fiscais</button>
          )}
          {erro.corrigir === "produto" && (
            <Link href={`${hrefSecaoConfig("produtos")}&q=${encodeURIComponent(erro.produtoNome ?? "")}`} className="mt-2 inline-block font-semibold underline" data-corrigir="produto">
              Abrir o produto
            </Link>
          )}
        </div>
      )}

      {resultado && t && (
        <dl className="grid gap-3 rounded-lg border border-surface-border p-4 sm:grid-cols-2" data-conferir-resultado>
          <Linha rotulo="Regra que vale" valor={t.regra.nome} />
          <Linha rotulo="CFOP" valor={t.cfop} />
          <Linha rotulo="CSOSN" valor={nomeCsosn(t.csosn)} />
          {t.aliquotaCreditoSn != null && <Linha rotulo="Crédito de ICMS" valor={`${t.aliquotaCreditoSn.toLocaleString("pt-BR")}%`} />}
          <Linha rotulo="PIS" valor={nomeCst(t.cstPis)} />
          <Linha rotulo="COFINS" valor={nomeCst(t.cstCofins)} />
          <Linha rotulo="IBS/CBS" valor={t.ibscbsClassTrib ? rotuloClassTrib(t.ibscbsClassTrib) : "Padrão da empresa"} />
          <Linha rotulo="NCM do produto" valor={formatarNcm(resultado.produto.ncm)} />
          {t.observacao && <Linha rotulo="Observação na nota" valor={t.observacao} largo />}
        </dl>
      )}
    </div>
  );
}

function Linha({ rotulo, valor, largo }: { rotulo: string; valor: string; largo?: boolean }) {
  return (
    <div className={largo ? "sm:col-span-2" : undefined}>
      <dt className="text-xs text-ink-muted">{rotulo}</dt>
      <dd className="text-sm text-ink break-words" data-valor={rotulo}>{valor}</dd>
    </div>
  );
}

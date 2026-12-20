"use client";

import { useRef, useState } from "react";
import { AlertTriangle, FileText, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import { formatarCpfCnpj, formatarMoeda } from "@/lib/utils";
import { descricaoDaLeitura, ROTULO_CAMPO, type CampoDocumento } from "@/lib/financeiro/documento-despesa";
import type { LeituraCompleta } from "@/lib/financeiro/documento-despesa-server";
import type { CampoDestacavel, DestaqueCampo, PreenchimentoDocumento } from "@/components/financeiro/lancamento/form-lancamento";

const ORIGEM: Record<LeituraCompleta["leitura"]["origem"], string> = {
  xml_nfe: "do XML da NF-e", boleto: "da linha digitável do boleto", ia: "do documento",
};
export const TEXTO_CONFERENCIA = "Conferi o valor e o vencimento com o documento";
export const ERRO_CONFERENCIA = "Confira o valor e o vencimento com o documento e marque a conferência.";

const diaBr = (iso: string) => iso.split("-").reverse().join("/");

/**
 * O que a leitura vira na Nova despesa: cada campo lido entra preenchido e marcado; o que o documento não trazia fica
 * vazio e marcado (nunca um valor inventado); valor e vencimento lidos ficam "a conferir". O fornecedor só entra
 * quando está cadastrado na empresa (o cadastro do não cadastrado é proposto na própria tela, num passo seguinte).
 */
export function preenchimentoDaLeitura(lc: LeituraCompleta): PreenchimentoDocumento {
  const l = lc.leitura;
  const marca = (lido: boolean, conferir = false): DestaqueCampo => (!lido ? "naoLido" : conferir ? "conferir" : "lido");
  const destaques: Partial<Record<CampoDestacavel, DestaqueCampo>> = {
    dataCompetencia: marca(!!l.dataEmissao),
    descricao: "lido",
    valor: marca(l.valor != null, true),
    codigoReferencia: marca(!!l.numeroDocumento),
    dataVencimento: marca(!!l.vencimento, true),
  };
  // O fornecedor: cadastrado entra marcado; lido e não cadastrado fica em branco (o aviso diz qual é); não lido, marcado
  if (lc.fornecedor) destaques.contraparte = "lido";
  else if (!l.fornecedorDocumento && !l.fornecedorNome) destaques.contraparte = "naoLido";
  const boleto = l.tipo === "BOLETO" && !!l.linhaDigitavel;
  if (boleto) destaques.forma = "lido";
  return {
    campos: {
      contraparteId: lc.fornecedor?.id ?? "",
      competencia: l.dataEmissao ?? "",
      descricao: descricaoDaLeitura(l),
      valor: l.valor,
      codigoReferencia: l.numeroDocumento ?? "",
      vencimento: l.vencimento,
      ...(boleto && { forma: "BOLETO" }),
    },
    parcelas: l.parcelas.length >= 2 ? l.parcelas.map((p) => ({ vencimento: p.vencimento, valor: p.valor })) : undefined,
    destaques,
  };
}

const lista = (cs: readonly CampoDocumento[]) => cs.map((c) => ROTULO_CAMPO[c]).join(", ");

/**
 * LER DOCUMENTO (Frivo IA, Fase 2), no alto da Nova despesa: o XML da NF-e ou a linha digitável do boleto, lidos sem IA.
 * Lê e preenche a tela; quem grava é o Salvar de sempre.
 */
export function LerDocumento({ leitura, onLido }: { leitura: LeituraCompleta | null; onLido: (l: LeituraCompleta) => void }) {
  const arquivoRef = useRef<HTMLInputElement>(null);
  const [linha, setLinha] = useState("");
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function ler(corpo: FormData) {
    setLendo(true); setErro(null);
    try {
      const r = await fetch("/api/contas-pagar/ler-documento", { method: "POST", body: corpo });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(typeof d?.erro === "string" ? d.erro : "Não foi possível ler o documento."); return; }
      setLinha("");
      onLido(d as LeituraCompleta);
    } catch { setErro("Erro de conexão."); } finally { setLendo(false); }
  }
  const lerArquivo = (f: File | undefined) => { if (!f) return; const fd = new FormData(); fd.append("arquivo", f); void ler(fd); };
  const lerLinha = () => { if (!linha.trim()) return; const fd = new FormData(); fd.append("texto", linha.trim()); void ler(fd); };

  const l = leitura?.leitura;
  return (
    <section className="bg-white rounded-card shadow-card border border-surface-border p-5 sm:p-6 space-y-4" aria-labelledby="titulo-ler-documento" data-ler-documento>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="titulo-ler-documento" className="text-base font-semibold text-ink">Ler documento</h2>
          <p className="text-sm text-ink-muted">Envie o XML da NF-e ou cole a linha do boleto: os campos vêm preenchidos para conferir e salvar.</p>
        </div>
        <input ref={arquivoRef} type="file" accept=".xml,text/xml,application/xml" className="sr-only" aria-label="Arquivo do documento" data-arquivo-documento
          onChange={(e) => { lerArquivo(e.target.files?.[0]); e.target.value = ""; }} />
        <Button type="button" variant="outline" onClick={() => arquivoRef.current?.click()} disabled={lendo} data-enviar-xml>
          <FileText className="w-4 h-4" /> Enviar XML da NF-e
        </Button>
      </div>
      <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
        <div className="flex-1">
          <FormField label="Linha digitável do boleto">
            <Input value={linha} onChange={(e) => setLinha(e.target.value)} inputMode="numeric" autoComplete="off" spellCheck={false}
              placeholder="Cole a linha digitável ou o código de barras" maxLength={200} data-linha-documento
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); lerLinha(); } }} />
          </FormField>
        </div>
        <Button type="button" variant="secondary" onClick={lerLinha} loading={lendo} disabled={!linha.trim()} data-ler-linha>
          <ScanLine className="w-4 h-4" /> Ler boleto
        </Button>
      </div>
      {erro && <p role="alert" className="text-sm text-atrasado" data-erro-leitura>{erro}</p>}

      {leitura && l && (
        <div className="rounded-lg bg-acento-claro/60 border border-acento/20 p-4 space-y-2 text-sm" role="status" data-resumo-leitura>
          <p className="font-medium text-ink">
            Lido {ORIGEM[l.origem]}{l.valor != null && <>: {formatarMoeda(l.valor)}</>}
            {l.parcelas.length >= 2 && <> em {l.parcelas.length} parcelas</>}
            {l.vencimento && <>, {l.parcelas.length >= 2 ? "1º vencimento" : "vencimento"} {diaBr(l.vencimento)}</>}.
          </p>
          {leitura.lidos.length > 0 && <p className="text-ink-muted" data-campos-lidos>Preenchido: {lista(leitura.lidos)}.</p>}
          {leitura.naoLidos.length > 0 && (
            <p className="text-atencao-texto" data-campos-nao-lidos>Não encontrado no documento (deixado em branco): {lista(leitura.naoLidos)}.</p>
          )}
          {l.chaveNfe && <p className="text-ink-muted break-all" data-chave-nfe>Chave da NF-e: {l.chaveNfe}</p>}
          {!leitura.fornecedor && l.fornecedorDocumento && (
            <p className="text-atencao-texto" data-fornecedor-nao-cadastrado>
              {l.fornecedorNome ?? "O fornecedor"} ({formatarCpfCnpj(l.fornecedorDocumento)}) não está cadastrado: escolha o fornecedor ou cadastre-o no campo Fornecedor.
            </p>
          )}
          {leitura.avisos.map((a) => (
            <p key={a} className="flex items-start gap-1.5 text-atencao-texto" data-aviso-leitura>
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />{a}
            </p>
          ))}
          <p className="text-ink-muted">Nada foi gravado: confira os campos marcados e salve.</p>
        </div>
      )}
    </section>
  );
}

/** A conferência obrigatória do valor e do vencimento (embaixo da condição de pagamento, onde eles estão) */
export function ConferenciaDocumento({ marcado, onChange }: { marcado: boolean; onChange: (v: boolean) => void }) {
  return (
    <FormField label={TEXTO_CONFERENCIA} name="conferencia" valor={marcado} rotuloOculto>
      <label className="flex items-start gap-2 text-sm text-ink cursor-pointer w-fit" data-conferencia-documento>
        <input type="checkbox" className="mt-0.5" checked={marcado} onChange={(e) => onChange(e.target.checked)} />
        <span>{TEXTO_CONFERENCIA}</span>
      </label>
    </FormField>
  );
}

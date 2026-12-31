"use client";

import { useEffect, useMemo, useState } from "react";
import { ComboboxCodigo } from "@/components/ui/combobox-codigo";
import { FormField } from "@/components/ui/form-field";
import { descricaoNbs, foraDaCorrelacao, opcoesNbs, type TabelaNbsTela } from "@/lib/nfse/nbs";
import { normalizarLc116 } from "@/lib/nfse/servico";

const dataPt = (iso: string) => iso.split("-").reverse().join("/");
export const DICA_NBS = "Código da Nomenclatura Brasileira de Serviços, exigido na NFS-e do Padrão Nacional que leva o IBS e a CBS (regra E0322). A lista sugere os códigos da correlação oficial com o item da LC 116 e busca na tabela inteira. A correlação é só referência: a escolha precisa da confirmação do contador.";

/** A tabela oficial (100 KB) só é buscada quando um campo de NBS aparece; "falhou" = o campo fica só para digitar */
export function useTabelaNbs() {
  const [tabela, setTabela] = useState<TabelaNbsTela | null>(null);
  const [falhou, setFalhou] = useState(false);
  useEffect(() => {
    let vivo = true;
    fetch("/api/fiscal/nbs").then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((t) => { if (vivo) { if (t?.tabela) setTabela(t); else setFalhou(true); } });
    return () => { vivo = false; };
  }, []);
  return { tabela, falhou };
}

/**
 * A NBS de um serviço ou de um item da LC 116: a busca começa pelas sugestões da correlação oficial do item e segue pela
 * tabela inteira. O campo nunca vem preenchido pela sugestão: a pessoa escolhe e salva.
 */
export function CampoNbs({ item, valor, onChange, disabled, erro }: {
  item: string | null | undefined; valor: string; onChange: (v: string) => void; disabled?: boolean; erro?: string;
}) {
  const { tabela, falhou } = useTabelaNbs();
  const opcoes = useMemo(() => opcoesNbs(tabela, item), [tabela, item]);
  const lc = normalizarLc116(item).codigo;
  const sugestoes = lc ? tabela?.correlacao[lc]?.length ?? 0 : 0;
  const descricao = descricaoNbs(tabela, valor);
  return (
    <div className="space-y-1" data-campo-nbs>
      <FormField label="NBS" dica={DICA_NBS} name="codigoNbs" valor={valor} hint={descricao ?? undefined} error={erro}>
        <ComboboxCodigo value={valor} onChange={onChange} opcoes={opcoes} disabled={disabled} placeholder="Busque pelo código ou pela descrição"
          semResultado={tabela ? "Nenhum código encontrado na tabela NBS." : falhou ? "Tabela NBS indisponível. Digite o código com 9 dígitos." : "Carregando a tabela NBS…"} />
      </FormField>
      {foraDaCorrelacao(tabela, item, valor) && (
        <p className="text-xs text-atencao-texto" data-nbs-fora-da-correlacao>Código fora da correlação oficial do item {lc}. Confirme com o contador.</p>
      )}
      {tabela && (
        <p className="text-xs text-ink-muted" data-nbs-fonte>
          {sugestoes > 0 && !valor ? `${sugestoes} ${sugestoes === 1 ? "sugestão" : "sugestões"} para o item ${lc}. ` : ""}
          Tabela NBS {tabela.versao}, de {dataPt(tabela.data)}.
        </p>
      )}
    </div>
  );
}

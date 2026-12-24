"use client";

import { useEffect, useState } from "react";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { InputNumero } from "@/components/ui/input-numero";
import { SelectCadastroRapido } from "@/components/ui/select-cadastro-rapido";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { CONTATO } from "@/components/cadastro-rapido/definicoes";
import { LIMITE_ACRESCIMO } from "@/lib/contratos/acrescimos";
import type { ContratoPublicoEntrada } from "@/lib/contratos/publico";
import { formatarMoeda } from "@/lib/utils";

export interface ContatoDoOrgao { id: string; nome: string; cargo?: string | null; matricula?: string | null }

const CAMPOS_CONTATO = [
  ...CONTATO.campos.slice(0, 2), { nome: "matricula", label: "Matrícula", colunas: 3 as const }, ...CONTATO.campos.slice(2),
];
const porNome = (l: ContatoDoOrgao[]) => [...l].sort((a, b) => a.nome.localeCompare(b.nome));

/**
 * O bloco "Contrato público" do formulário: o que só o contrato com órgão público ou Sistema S tem. O fiscal e o gestor
 * são contatos do cliente, escolhidos (ou criados) aqui, sem digitar o nome duas vezes.
 */
export function ContratoPublicoCampos({ clienteId, valor: p, onChange, ligado, somaDasCobrancas, gravados, comReajuste, diasDePrazo }: {
  clienteId: string;
  valor: ContratoPublicoEntrada;
  onChange: (p: ContratoPublicoEntrada) => void;
  ligado: boolean;
  /** A soma das cobranças da vigência: vale como valor global enquanto ele estiver vazio */
  somaDasCobrancas: number | null;
  /** O Reajuste anual está ligado: a data-base vale para ele */
  comReajuste: boolean;
  /** Os "Dias após a geração" do contrato: o prazo que passa a contar do ateste */
  diasDePrazo: number;
  /** O fiscal e o gestor já gravados: continuam na lista mesmo inativos */
  gravados: ContatoDoOrgao[];
}) {
  const [contatos, setContatos] = useState<ContatoDoOrgao[]>(gravados);
  const mudar = (x: Partial<ContratoPublicoEntrada>) => onChange({ ...p, ...x });
  useEffect(() => {
    if (!clienteId || !ligado) return;
    let vale = true;
    fetch(`/api/clientes/${clienteId}/contatos`).then((r) => (r.ok ? r.json() : [])).then((d) => {
      if (!vale || !Array.isArray(d)) return;
      setContatos(porNome([...(d as ContatoDoOrgao[]), ...gravados.filter((g) => !(d as ContatoDoOrgao[]).some((c) => c.id === g.id))]));
    }).catch(() => {});
    return () => { vale = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clienteId, ligado]);

  const pessoa = (campo: "fiscalContatoId" | "gestorContatoId", label: string, dica: string) => (
    <FormField label={label} name={campo} valor={p[campo] ?? ""} dica={dica}>
      <SelectCadastroRapido
        value={p[campo] ?? ""} onChange={(v) => mudar({ [campo]: v || null })}
        opcoes={contatos.map((c) => ({ value: c.id, label: [c.nome, c.cargo, c.matricula ? `matrícula ${c.matricula}` : null].filter(Boolean).join(" · ") }))}
        entidade={{ singular: "contato", plural: "contatos" }} campos={CAMPOS_CONTATO} permissao={CONTATO.permissao} campoBusca="nome" placeholder="Selecione"
        disabled={!clienteId} textoDesabilitado="Selecione o cliente primeiro." linkCadastroCompleto={clienteId ? `/clientes/${clienteId}/editar` : undefined}
        criar={async (v) => {
          const r = await fetch(`/api/clientes/${clienteId}/contatos`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(v) });
          const c = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(c.erro ?? "Não foi possível cadastrar o contato. Tente de novo.");
          setContatos((l) => porNome([...l, c]));
          return { value: c.id, label: c.nome };
        }}
        edicao={CONTATO.edicao(clienteId, contatos, (c) => setContatos((l) => porNome(l.map((x) => (x.id === c.id ? { ...x, ...c } : x)))), CAMPOS_CONTATO)}
      />
    </FormField>
  );

  return (
    <div className="space-y-4" data-contrato-publico-campos>
      <ToggleSwitch
        label="Contrato com órgão público ou Sistema S" description=""
        dica="Mostra a execução do contrato, os documentos da fatura e o aviso do limite de acréscimo. Desligado, o contrato fica como um particular."
        checked={ligado} onChange={(v) => mudar({ contratoPublico: v })}
      />
      {ligado && (
        <>
          <FormGrid>
            <FormField label="Nº do contrato no órgão" name="numeroOrgao" dica="Sai na fatura e na descrição da nota fiscal.">
              <Input value={p.numeroOrgao ?? ""} onChange={(e) => mudar({ numeroOrgao: e.target.value })} maxLength={60} placeholder="Ex.: 12/2027" name="numeroOrgao" />
            </FormField>
            <FormField label="Processo" name="processoOrgao" dica="O processo administrativo do contrato. Sai na fatura e na descrição da nota fiscal.">
              <Input value={p.processoOrgao ?? ""} onChange={(e) => mudar({ processoOrgao: e.target.value })} maxLength={60} placeholder="Ex.: 23080.001234/2027-11" name="processoOrgao" />
            </FormField>
            <FormField label="Valor global (R$)" name="valorGlobal" hint={p.valorGlobal == null && somaDasCobrancas ? `Vazio: a soma das cobranças, ${formatarMoeda(somaDasCobrancas)}` : undefined}
              dica="O valor assinado do contrato. O saldo a executar é contado sobre ele.">
              <InputNumero valor={p.valorGlobal} onChange={(n) => mudar({ valorGlobal: n })} placeholder="0,00" name="valorGlobal" data-valor-global />
            </FormField>
            <FormField label="Limite de acréscimo (%)" name="limiteAcrescimo" hint={`Vazio: ${LIMITE_ACRESCIMO}%`} dica="O limite que está no contrato ou no regulamento do órgão. O Frivo avisa perto dele e nunca trava.">
              <InputNumero valor={p.limiteAcrescimo} onChange={(n) => mudar({ limiteAcrescimo: n })} placeholder={String(LIMITE_ACRESCIMO)} name="limiteAcrescimo" data-limite-acrescimo />
            </FormField>
            {pessoa("fiscalContatoId", "Fiscal do contrato", "Quem confere e atesta a fatura no órgão. O nome vai na fatura e já vem preenchido no link de aprovação.")}
            {pessoa("gestorContatoId", "Gestor do contrato", "Quem cuida do contrato no órgão: prazos, aditivos e reajuste.")}
            <FormField label="Data-base do reajuste" name="reajusteDataBase" hint={!comReajuste && p.reajusteDataBase ? "Vale com o Reajuste anual ligado" : undefined}
              dica="A data da proposta ou do orçamento. O reajuste vem 12 meses depois dela. Vazia, conta do início do contrato.">
              <InputData value={p.reajusteDataBase ?? ""} onChange={(v) => mudar({ reajusteDataBase: v || null })} aria-label="Data-base do reajuste" />
            </FormField>
          </FormGrid>
          <ToggleSwitch label="Prazo de pagamento contado do ateste" description={`Vence ${diasDePrazo} dias depois da fatura aprovada.`}
            dica="A quantidade de dias é a de Vencer sempre no, em Dias após a geração. Até a aprovação, a fatura mostra um vencimento estimado."
            checked={p.vencimentoDoAteste} onChange={(v) => mudar({ vencimentoDoAteste: v })} />
        </>
      )}
    </div>
  );
}

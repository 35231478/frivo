"use client";

import { useState } from "react";
import { CampoCep } from "@/components/ui/campo-cep";
import { FormField } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { Input } from "@/components/ui/input";
import { Modal, RodapeJanela } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import type { DadosDeFaturamento, TelaAssinatura } from "@/lib/assinatura/servidor";

/** "Rua X, 10, Sala 2, Centro, Campinas/SP, 13010-000", só com o que existe. */
export function enderecoEmLinha(d: DadosDeFaturamento): string {
  const cidade = [d.cidade, d.estado].filter(Boolean).join("/");
  return [d.endereco, d.numero, d.complemento, d.bairro, cidade, d.cep].map((x) => x.trim()).filter(Boolean).join(", ");
}

/** Aba Dados de faturamento: quem é cobrado e quem recebe a cobrança, com Editar. */
export function DadosFaturamento({ dados, onSalvo }: { dados: DadosDeFaturamento; onSalvo: (t: TelaAssinatura) => void }) {
  const [editando, setEditando] = useState(false);
  return (
    <section className="bg-white border border-surface-border rounded-card shadow-card" data-dados-faturamento>
      <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b border-surface-border">
        <h2 className="font-display text-lg font-semibold text-ink">Dados de faturamento</h2>
        <button type="button" className="btn-secondary" onClick={() => setEditando(true)} data-editar-faturamento>Editar</button>
      </div>
      <dl className="grid gap-4 p-4 sm:p-5 sm:grid-cols-2 text-sm">
        {([
          ["nome", "Razão social", dados.nome], ["cnpj", "CNPJ", dados.cnpj], ["endereco", "Endereço", enderecoEmLinha(dados)],
          ["email", "E-mail que recebe a cobrança", dados.emailCobranca],
        ] as const).map(([id, rotulo, valor]) => (
          <div key={id} data-faturamento={id}>
            <dt className="text-ink-muted">{rotulo}</dt>
            <dd className="mt-0.5 text-ink break-words">{valor || "Não informado"}</dd>
          </div>
        ))}
      </dl>
      {editando && <Edicao dados={dados} onFechar={() => setEditando(false)} onSalvo={(t) => { setEditando(false); onSalvo(t); }} />}
    </section>
  );
}

function Edicao({ dados, onFechar, onSalvo }: { dados: DadosDeFaturamento; onFechar: () => void; onSalvo: (t: TelaAssinatura) => void }) {
  const [d, setD] = useState(dados);
  const [salvando, setSalvando] = useState(false);
  const erros = useErrosDoFormulario({});
  const muda = (campo: keyof DadosDeFaturamento) => (e: { target: { value: string } }) => setD((a) => ({ ...a, [campo]: e.target.value }));

  async function salvar() {
    if (!erros.validar({
      ...(d.nome.trim().length < 2 ? { nome: "Informe a razão social." } : {}),
      ...(!d.cnpj.trim() ? { cnpj: "Informe o CNPJ." } : {}),
      ...(!d.emailCobranca.trim() ? { emailCobranca: "Informe o e-mail." } : {}),
    })) return;
    setSalvando(true);
    try {
      const r = await fetch("/api/assinatura", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "dados-faturamento", ...d }) });
      const c = await r.json().catch(() => ({}));
      if (!r.ok) { erros.erroDaApi(c, "Não foi possível salvar. Tente de novo."); return; }
      toast("Dados de faturamento salvos.");
      onSalvo(c as TelaAssinatura);
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); }
    finally { setSalvando(false); }
  }

  return (
    <Modal aberto onFechar={onFechar} titulo="Editar dados de faturamento" tamanho="media">
      <ErrosDoFormulario valor={erros}>
        <form ref={erros.ref} noValidate onSubmit={(e) => { e.preventDefault(); void salvar(); }} className="space-y-4" data-form-faturamento>
          <ResumoDeErros />
          <p className="rounded-lg bg-atencao-claro px-3 py-2 text-sm text-atencao-texto" data-aviso-cadastro>
            Razão social, CNPJ e endereço mudam também em Dados da empresa e nas próximas notas.
          </p>
          <div className="grid gap-3 sm:grid-cols-6">
            <FormField label="Razão social" name="nome" required className="sm:col-span-4"><Input value={d.nome} onChange={muda("nome")} maxLength={150} /></FormField>
            <FormField label="CNPJ" name="cnpj" formato="cnpj" required className="sm:col-span-2"><Input value={d.cnpj} onChange={muda("cnpj")} maxLength={20} inputMode="numeric" /></FormField>
            <FormField label="E-mail que recebe a cobrança" name="emailCobranca" formato="email" required className="sm:col-span-6">
              <Input type="email" value={d.emailCobranca} onChange={muda("emailCobranca")} maxLength={150} />
            </FormField>
            <CampoCep className="sm:col-span-2" nome="cep" valor={d.cep} onValor={(cep) => setD((a) => ({ ...a, cep }))}
              onEndereco={(e) => setD((a) => ({ ...a, endereco: e.logradouro || a.endereco, bairro: e.bairro || a.bairro, cidade: e.cidade, estado: e.estado }))} />
            <FormField label="Endereço" name="endereco" className="sm:col-span-4"><Input value={d.endereco} onChange={muda("endereco")} maxLength={150} /></FormField>
            <FormField label="Número" name="numero" className="sm:col-span-2"><Input value={d.numero} onChange={muda("numero")} maxLength={20} /></FormField>
            <FormField label="Complemento" name="complemento" className="sm:col-span-4"><Input value={d.complemento} onChange={muda("complemento")} maxLength={100} /></FormField>
            <FormField label="Bairro" name="bairro" className="sm:col-span-2"><Input value={d.bairro} onChange={muda("bairro")} maxLength={100} /></FormField>
            <FormField label="Cidade" name="cidade" className="sm:col-span-3"><Input value={d.cidade} onChange={muda("cidade")} maxLength={100} /></FormField>
            <FormField label="UF" name="estado" className="sm:col-span-1"><Input value={d.estado} onChange={(e) => setD((a) => ({ ...a, estado: e.target.value.toUpperCase() }))} maxLength={2} /></FormField>
          </div>
          <RodapeJanela>
            <button type="button" className="btn-secondary" disabled={salvando} onClick={onFechar}>Cancelar</button>
            <button type="submit" className="btn-primary" disabled={salvando} data-salvar-faturamento>{salvando ? "Salvando..." : "Salvar"}</button>
          </RodapeJanela>
        </form>
      </ErrosDoFormulario>
    </Modal>
  );
}

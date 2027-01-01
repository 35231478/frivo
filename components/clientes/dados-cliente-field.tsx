"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LogoUpload } from "@/components/forms/logo-upload";
import { MarcadoresOs, type Marcador } from "@/components/os/ficha/marcadores-os";
import { toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { PhoneInput } from "@/components/ui/phone-input";
import { useAvisoSairSemSalvar } from "@/components/ui/proteger-saida";
import { Textarea } from "@/components/ui/textarea";
import { CAMPOS_DA_GERAL, camposMudados, corpoDaGeral, documentoDaGeral, errosDaGeral, valoresDaGeral, type CampoDaGeral, type ClienteDaGeral } from "@/lib/clientes/dados-geral";
import { lerErroDaApi, type ErrosDeCampo } from "@/lib/forms/erros";
import { NOME_CLIENTE_MAX } from "@/lib/validations";
import { marcarFormularioSalvo } from "@/lib/ui/sair-sem-salvar";

/**
 * O bloco "Dados do cliente" da Geral, como no Field: a imagem (Trocar e Excluir gravam na hora), os marcadores (gravam
 * na hora) e, editáveis ali mesmo, o nome, o CPF/CNPJ, o telefone, o celular, o e-mail e as observações (linha 112).
 * Mudou algum, aparecem Cancelar e Salvar; grava só o que mudou (PATCH, com as mesmas conferências do cadastro completo).
 * O resto (fiscal, endereço, cobrança) continua no "Editar" do cabeçalho. Sem a permissão, os dados são só texto.
 */
export function DadosDoClienteField({ cliente, podeEditar }: {
  cliente: ClienteDaGeral & { id: string; logo?: string | null; marcadores?: { marcador: Marcador }[] | null };
  podeEditar: boolean;
}) {
  const nome = cliente.nomeFantasia || cliente.nome;
  return (
    <section className="rounded-card border border-surface-border bg-white p-4 sm:p-5 space-y-4" data-dados-cliente-field>
      <h2 className="text-sm font-semibold text-ink">Dados do cliente</h2>
      {/* A imagem e, ao lado, os marcadores: no Field, o que é da imagem também fica à direita dela. No celular, um
          embaixo do outro (a lista de marcadores abre na largura da tela) */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-8" data-imagem-e-marcadores>
        {podeEditar ? <LogoUpload aoLado clienteId={cliente.id} logoInicial={cliente.logo ?? null} /> : cliente.logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cliente.logo} alt={`Imagem de ${nome}`} className="w-20 h-20 shrink-0 object-contain rounded-lg border border-surface-border bg-white p-1" />
        ) : null}
        {/* Os marcadores, como as etiquetas do Field: entre a imagem e o nome; gravam na hora */}
        <MarcadoresOs osId={null} rota={`/api/clientes/${cliente.id}/marcadores`} iniciais={(cliente.marcadores ?? []).map((v) => v.marcador)} podeEditar={podeEditar} className="min-w-0 sm:flex-1" />
      </div>
      {podeEditar ? <CamposDaGeral cliente={cliente} /> : <TextoDaGeral cliente={cliente} />}
    </section>
  );
}

function CamposDaGeral({ cliente }: { cliente: ClienteDaGeral & { id: string } }) {
  const router = useRouter();
  const caixa = useRef<HTMLDivElement>(null);
  const [base, setBase] = useState(() => valoresDaGeral(cliente));
  const [valores, setValores] = useState(base);
  const [erros, setErros] = useState<ErrosDeCampo>({});
  const [salvando, setSalvando] = useState(false);
  useAvisoSairSemSalvar(caixa);

  const mudancas = camposMudados(base, valores);
  const mudou = Object.keys(mudancas).length > 0;
  // O cadastro mudou por fora (o "Editar", outra pessoa): a tela acompanha, sem perder o que está sendo digitado
  const deFora = JSON.stringify(valoresDaGeral(cliente));
  const mexendo = useRef(false);
  mexendo.current = mudou;
  useEffect(() => {
    if (mexendo.current) return;
    const novo = JSON.parse(deFora) as typeof base;
    setBase(novo); setValores(novo);
  }, [deFora]);

  const trocar = (campo: CampoDaGeral) => (e: { target: { value: string } }) => {
    const v = e.target.value;
    setValores((a) => ({ ...a, [campo]: v }));
    setErros((a) => { const { [campo]: _, ...resto } = a; return resto; });
  };
  function cancelar() { setValores(base); setErros({}); marcarFormularioSalvo(); }

  async function salvar() {
    if (!mudou || salvando) return;
    const locais = errosDaGeral(cliente.tipoPessoa, mudancas);
    if (Object.keys(locais).length) { setErros(locais); return; }
    const corpo = corpoDaGeral(cliente.tipoPessoa, mudancas);
    setSalvando(true);
    try {
      const res = await fetch(`/api/clientes/${cliente.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      const resposta = await res.json().catch(() => null);
      if (!res.ok) {
        const e = lerErroDaApi(resposta);
        const { nomeFantasia, ...campos } = e.campos;
        setErros(nomeFantasia ? { ...campos, nome: nomeFantasia } : campos);
        if (!Object.keys(e.campos).length) toast(e.geral ?? "Não foi possível salvar. Tente de novo.", "erro");
        return;
      }
      // Volta como o servidor gravou (o nome com a caixa certa)
      const gravado = valoresDaGeral({ ...cliente, ...corpo, ...resposta });
      setBase(gravado); setValores(gravado); setErros({});
      marcarFormularioSalvo();
      toast("Cliente atualizado.", "sucesso");
      router.refresh();
    } catch {
      toast("Sem conexão: nada foi salvo. Tente de novo.", "erro");
    } finally { setSalvando(false); }
  }

  const doc = documentoDaGeral(cliente.tipoPessoa);
  const comum = (campo: CampoDaGeral) => ({ value: valores[campo], onChange: trocar(campo), "data-campo-cliente": campo });
  return (
    // Este bloco fica dentro do formulário da ficha: o Enter salva daqui, sem enviar o de fora
    <div ref={caixa} className="space-y-4" data-campos-geral
      onKeyDown={(e) => { if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") { e.preventDefault(); void salvar(); } }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Nome" required error={erros.nome}><Input {...comum("nome")} maxLength={NOME_CLIENTE_MAX} caixa="nome" /></FormField>
        <FormField label={doc.rotulo} formato={doc.formato} error={erros.cpfCnpj}>
          <Input {...comum("cpfCnpj")} maxLength={40} inputMode={doc.formato ? "numeric" : undefined} />
        </FormField>
      </div>
      <div className="grid gap-4 sm:grid-cols-[1fr_1fr_1.5fr]" data-contato-do-cadastro>
        <FormField label="Telefone" formato="telefone" error={erros.telefone}><PhoneInput {...comum("telefone")} inputMode="tel" /></FormField>
        <FormField label="Celular" formato="telefone" error={erros.celular}><PhoneInput {...comum("celular")} inputMode="tel" /></FormField>
        <FormField label="E-mail" formato="email" error={erros.email}><Input {...comum("email")} type="email" inputMode="email" /></FormField>
      </div>
      <FormField label="Observações" error={erros.observacoes}><Textarea {...comum("observacoes")} rows={valores.observacoes ? 3 : 2} /></FormField>
      {mudou && (
        <div className="flex items-center justify-end gap-2 border-t border-surface-border bg-white pt-3 max-lg:sticky max-lg:bottom-0 max-lg:z-10 max-lg:[&_button]:min-h-[44px] max-lg:-mx-4 max-lg:px-4 max-lg:pb-3" data-salvar-geral>
          <Button type="button" variant="secondary" onClick={cancelar} disabled={salvando}>Cancelar</Button>
          <Button type="button" onClick={() => void salvar()} loading={salvando}>Salvar</Button>
        </div>
      )}
    </div>
  );
}

/** Quem não edita clientes vê os dados como texto, sem caixa de campo */
function TextoDaGeral({ cliente }: { cliente: ClienteDaGeral }) {
  const valores = valoresDaGeral(cliente);
  const rotulos: Record<CampoDaGeral, string> = {
    nome: "Nome", cpfCnpj: documentoDaGeral(cliente.tipoPessoa).rotulo, telefone: "Telefone", celular: "Celular", email: "E-mail", observacoes: "Observações",
  };
  return (
    <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2" data-texto-geral>
      {CAMPOS_DA_GERAL.map((c) => (
        <div key={c} className={c === "observacoes" ? "min-w-0 sm:col-span-2" : "min-w-0"}>
          <dt className="text-xs text-ink-muted">{rotulos[c]}</dt>
          <dd className="text-sm text-ink break-words whitespace-pre-wrap" data-campo-cliente={c}>{valores[c] || <span className="text-ink-subtle">—</span>}</dd>
        </div>
      ))}
    </dl>
  );
}

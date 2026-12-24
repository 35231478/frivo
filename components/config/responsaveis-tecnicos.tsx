"use client";

import { useRouter } from "next/navigation";
/**
 * Configurações › Dados da empresa: a LISTA de responsáveis técnicos (anotação do Edione, 08/12). Mesmo padrão da lista
 * de endereços do cliente: nome com o selo Principal, a linha de baixo com o registro, e as ações ao lado.
 *
 * - Os responsáveis são os colaboradores marcados como RT; o principal é o RT da empresa (`responsavelTecnicoId`), o
 *   padrão de todo documento novo (orçamento, contrato, PMOC, ART). Cada documento escolhe entre os da lista.
 * - Adicionar: uma pessoa nova (vira colaborador, como no cadastro rápido) ou um colaborador que já existe.
 * - Remover tira só a função de RT: o colaborador continua, e o que já foi emitido com ele não muda. O principal não sai.
 * - Tornar principal grava na hora (PUT /api/empresa); o resto grava pela rota do colaborador (PATCH /api/tecnicos/[id]).
 * - Além do registro, cada um tem e-mail, RNP e a UF do registro (anotação do Edione, 16/12); nenhum é obrigatório.
 */
import { useState } from "react";
import { Check, Pencil, Plus, UserCheck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PhoneInput } from "@/components/ui/phone-input";
import { Select } from "@/components/ui/select";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { confirmar, toast } from "@/components/ui/avisos";
import { formatarCpfCnpj } from "@/lib/utils";
import { UFS } from "@/lib/admissao/admissao";
import {
  CONSELHOS, CONSELHO_PADRAO, MSG_RNP, RNP_DIGITOS, comporRegistro, detalhesRt, limparRnp, nomeComFormacao, ordenarRts, separarRegistro,
  type ResponsavelTecnicoItem,
} from "@/lib/rt/registro";
import { PrimeiraVez } from "@/components/ui/sem-dado";

type Item = ResponsavelTecnicoItem;
type Erros = Partial<Record<"nome" | "cpf" | "telefone" | "numero" | "formacao" | "email" | "rnp" | "registroUf" | "colaboradorId" | "geral", string>>;
interface Form {
  colaboradorId: string; nome: string; cpf: string; telefone: string; formacao: string; conselho: string; numero: string;
  email: string; rnp: string; registroUf: string;
}

const NOVA_PESSOA = "";
const FORM_VAZIO: Form = { colaboradorId: NOVA_PESSOA, nome: "", cpf: "", telefone: "", formacao: "", conselho: CONSELHO_PADRAO, numero: "", email: "", rnp: "", registroUf: "" };
const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function lerErro(res: Response, reserva: string): Promise<{ erro: string; campos: Record<string, string> }> {
  const j = await res.json().catch(() => null);
  return { erro: (j && typeof j.erro === "string" && j.erro) || reserva, campos: (j && j.campos) || {} };
}

export function ResponsaveisTecnicos({ inicial, podeEditar, podePrincipal }: {
  inicial: Item[];
  /** Adicionar, editar e remover: é o cadastro do colaborador (Equipes › gerenciar) */
  podeEditar: boolean;
  /** Tornar principal: é dado da empresa (Configurações › gerenciar) */
  podePrincipal: boolean;
}) {
  const router = useRouter();
  const [lista, setLista] = useState<Item[]>(() => ordenarRts(inicial));
  const [editando, setEditando] = useState<"novo" | string | null>(null);
  const [form, setForm] = useState<Form>(FORM_VAZIO);
  const [erros, setErros] = useState<Erros>({});
  const [salvando, setSalvando] = useState(false);
  const [colaboradores, setColaboradores] = useState<{ id: string; nome: string; crea: string | null }[] | null>(null);

  const mudar = (k: keyof Form, v: string) => { setForm((f) => ({ ...f, [k]: v })); setErros((e) => ({ ...e, [k]: undefined, geral: undefined })); };

  function abrirNovo() {
    setForm(FORM_VAZIO); setErros({}); setEditando("novo");
    // Os colaboradores que ainda não são RT, para quem já está cadastrado (carrega uma vez)
    if (!colaboradores) {
      fetch("/api/tecnicos").then((r) => (r.ok ? r.json() : [])).then((l: { id: string; nome: string; tipo: string; crea: string | null }[]) => {
        setColaboradores(Array.isArray(l) ? l.filter((c) => c.tipo !== "RESPONSAVEL_TECNICO").map(({ id, nome, crea }) => ({ id, nome, crea })) : []);
      }).catch(() => setColaboradores([]));
    }
  }

  function abrirEditar(t: Item) {
    const r = separarRegistro(t.crea);
    setForm({
      ...FORM_VAZIO, nome: t.nome, formacao: t.formacao ?? "", conselho: r.conselho ?? CONSELHO_PADRAO, numero: r.numero,
      email: t.email ?? "", rnp: t.rnp ?? "", registroUf: t.registroUf ?? "",
    });
    setErros({}); setEditando(t.id);
  }

  function escolherColaborador(id: string) {
    const c = colaboradores?.find((x) => x.id === id);
    const r = separarRegistro(c?.crea);
    setForm((f) => ({ ...f, colaboradorId: id, ...(c && r.numero ? { conselho: r.conselho ?? CONSELHO_PADRAO, numero: r.numero } : {}) }));
    setErros({});
  }

  const cancelar = () => { setEditando(null); setErros({}); };

  async function salvar() {
    const crea = comporRegistro(form.conselho, form.numero);
    const novo = editando === "novo";
    const pessoaNova = novo && form.colaboradorId === NOVA_PESSOA;
    // O que a tela já sabe que falta (o servidor confere de novo)
    const daTela: Erros = {};
    if (pessoaNova || !novo) { if (form.nome.trim().length < 2) daTela.nome = "Informe o nome."; }
    if (pessoaNova) {
      if (form.cpf.replace(/\D/g, "").length !== 11) daTela.cpf = "CPF deve ter 11 dígitos.";
      if (form.telefone.replace(/\D/g, "").length < 10) daTela.telefone = "Informe o telefone.";
    }
    if (!crea) daTela.numero = "Informe o número do registro.";
    if (form.email.trim() && !RE_EMAIL.test(form.email.trim())) daTela.email = "E-mail inválido: confira o endereço.";
    if (form.rnp && form.rnp.length !== RNP_DIGITOS) daTela.rnp = MSG_RNP;
    if (Object.keys(daTela).length) { setErros(daTela); return; }

    setSalvando(true);
    try {
      const formacao = form.formacao.trim();
      const email = form.email.trim();
      // Editar grava os três como estão (vazio apaga). Ao adicionar, só vai o que foi preenchido: quem já é colaborador
      // mantém o e-mail da ficha, que esta tela nem mostrou.
      const tres = { email, rnp: form.rnp, registroUf: form.registroUf };
      const extras = novo ? Object.fromEntries(Object.entries(tres).filter(([, v]) => v)) : tres;
      const res = pessoaNova
        ? await fetch("/api/tecnicos", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ nome: form.nome, cpf: formatarCpfCnpj(form.cpf.replace(/\D/g, "")), telefone: form.telefone, tipo: "RESPONSAVEL_TECNICO", crea, formacao, ...extras }),
          })
        : await fetch(`/api/tecnicos/${novo ? form.colaboradorId : editando}`, {
            method: "PATCH", headers: { "Content-Type": "application/json" },
            body: JSON.stringify(novo ? { rt: true, crea, formacao, ...extras } : { nome: form.nome, crea, formacao, ...extras }),
          });
      if (!res.ok) {
        const { erro, campos } = await lerErro(res, "Não foi possível salvar o responsável técnico. Tente de novo.");
        setErros({
          ...(campos.crea && { numero: campos.crea }), ...(campos.cpf && { cpf: campos.cpf }), ...(campos.nome && { nome: campos.nome }),
          ...(campos.telefone && { telefone: campos.telefone }), ...(campos.email && { email: campos.email }), geral: erro,
        });
        return;
      }
      const t = await res.json();
      const item: Item = {
        id: t.id, nome: t.nome, crea: t.crea ?? crea, formacao: t.formacao ?? (formacao || null), ativo: t.ativo ?? true,
        principal: lista.find((x) => x.id === t.id)?.principal ?? false,
        email: t.email ?? (email || null), rnp: t.rnp ?? (form.rnp || null), registroUf: t.registroUf ?? (form.registroUf || null),
      };
      setLista((l) => ordenarRts([...l.filter((x) => x.id !== item.id), item]));
      setEditando(null);
      toast(novo ? "Responsável técnico adicionado." : "Responsável técnico atualizado.");
      router.refresh();
      // Gravou, mas com ressalva (e-mail repetido entre colaboradores, login de painel que não muda): avisa como a ficha
      for (const a of Array.isArray(t.avisos) ? t.avisos : []) if (typeof a === "string") toast(a, "info");
      // O primeiro da lista já nasce principal (a empresa não fica sem o padrão dos documentos)
      if (novo && podePrincipal && !lista.some((x) => x.principal)) await tornarPrincipal(item.id, true);
    } catch {
      setErros({ geral: "Sem conexão. Tente de novo." });
    } finally {
      setSalvando(false);
    }
  }

  async function tornarPrincipal(id: string, silencioso = false) {
    const res = await fetch("/api/empresa", {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ responsavelTecnicoId: id }),
    }).catch(() => null);
    if (!res?.ok) { toast(res ? (await lerErro(res, "Não foi possível tornar este o principal. Tente de novo.")).erro : "Sem conexão. Tente de novo.", "erro"); return; }
    setLista((l) => ordenarRts(l.map((x) => ({ ...x, principal: x.id === id }))));
    router.refresh();
    if (!silencioso) toast("Responsável técnico principal alterado.");
  }

  async function remover(t: Item) {
    const ok = await confirmar({
      titulo: "Remover da lista",
      // A explicação inteira está no ⓘ da seção (DICA_RTS); aqui, o essencial
      mensagem: `${t.nome} sai da lista. O colaborador continua, e o que já foi emitido não muda.`,
      confirmarTexto: "Remover", perigo: true,
    });
    if (!ok) return;
    const res = await fetch(`/api/tecnicos/${t.id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rt: false }),
    }).catch(() => null);
    if (!res?.ok) { toast(res ? (await lerErro(res, "Não foi possível remover. Tente de novo.")).erro : "Sem conexão. Tente de novo.", "erro"); return; }
    setLista((l) => l.filter((x) => x.id !== t.id));
    toast("Responsável técnico removido da lista.");
    router.refresh();
  }

  function renderForm() {
    const novo = editando === "novo";
    const pessoaNova = novo && form.colaboradorId === NOVA_PESSOA;
    return (
      <div className="border border-frivo-200 bg-frivo-50/30 rounded-lg p-4 space-y-4" data-form-rt>
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-semibold text-frivo-800">{novo ? "Novo responsável técnico" : "Editar responsável técnico"}</h4>
          <button type="button" onClick={cancelar} className="text-ink-muted hover:text-ink" aria-label="Fechar"><X className="w-4 h-4" /></button>
        </div>
        {erros.geral && <div className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2" data-erro-rt>{erros.geral}</div>}

        {novo && (
          <FormField label="Quem" dica="Uma pessoa nova vira colaborador, como no cadastro rápido. Quem já é colaborador só ganha a função de responsável técnico.">
            <Select value={form.colaboradorId} onChange={(e) => escolherColaborador(e.target.value)} className="max-w-md" data-rt-quem>
              <option value={NOVA_PESSOA}>Pessoa nova</option>
              {(colaboradores ?? []).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </Select>
          </FormField>
        )}

        {(pessoaNova || !novo) && (
          <FormField label="Nome completo" required error={erros.nome}>
            <Input value={form.nome} onChange={(e) => mudar("nome", e.target.value)} caixa="nome" maxLength={120} data-rt-nome />
          </FormField>
        )}
        {pessoaNova && (
          <FormGrid>
            <FormField label="CPF" required error={erros.cpf}>
              <Input value={form.cpf} onChange={(e) => mudar("cpf", formatarCpfCnpj(e.target.value.replace(/\D/g, "").slice(0, 11)))} inputMode="numeric" placeholder="000.000.000-00" data-rt-cpf />
            </FormField>
            <FormField label="Telefone" required error={erros.telefone}>
              <PhoneInput value={form.telefone} onChange={(e) => mudar("telefone", e.target.value)} data-rt-telefone />
            </FormField>
          </FormGrid>
        )}
        <FormGrid>
          <FormField label="Título ou formação" error={erros.formacao}>
            <Input value={form.formacao} onChange={(e) => mudar("formacao", e.target.value)} placeholder="Ex.: Engenheiro mecânico" maxLength={80} data-rt-formacao />
          </FormField>
          <FormField label="E-mail" error={erros.email}>
            <Input type="email" value={form.email} onChange={(e) => mudar("email", e.target.value)} caixa="email" maxLength={120} data-rt-email />
          </FormField>
        </FormGrid>
        <FormGrid cols={3}>
          <FormField label="Conselho">
            <Select value={form.conselho} onChange={(e) => mudar("conselho", e.target.value)} data-rt-conselho>
              {CONSELHOS.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
          </FormField>
          <FormField label="Número do registro" required error={erros.numero} className="sm:col-span-2">
            <Input value={form.numero} onChange={(e) => mudar("numero", e.target.value)} placeholder="Ex.: SP-5061234567" maxLength={50} data-rt-numero />
          </FormField>
        </FormGrid>
        <FormGrid cols={3}>
          <FormField label="UF do registro" error={erros.registroUf}>
            <Select value={form.registroUf} onChange={(e) => mudar("registroUf", e.target.value)} data-rt-uf>
              <option value="">Não informada</option>
              {UFS.map((uf) => <option key={uf} value={uf}>{uf}</option>)}
            </Select>
          </FormField>
          <FormField label="RNP" dica="Registro Nacional Profissional: os 10 dígitos da carteira do Confea." error={erros.rnp} className="sm:col-span-2">
            <Input value={form.rnp} onChange={(e) => mudar("rnp", limparRnp(e.target.value))} inputMode="numeric" placeholder="Ex.: 2612345678" data-rt-rnp />
          </FormField>
        </FormGrid>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={cancelar}>Cancelar</Button>
          <Button type="button" loading={salvando} onClick={salvar} data-salvar-rt><Check className="w-4 h-4" /> Salvar</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3" data-sem-aviso data-lista-rt>
      {lista.length === 0 && editando !== "novo" && (
        <PrimeiraVez frase="Nenhum responsável técnico cadastrado." data-rt-vazio />
      )}

      {lista.length > 0 && (
        <ul className="rounded-lg border border-surface-border divide-y divide-surface-border bg-white">
          {lista.map((t) => {
            if (editando === t.id) return <li key={t.id} className="p-2">{renderForm()}</li>;
            const detalhes = detalhesRt(t);
            return (
              <li key={t.id} className="flex flex-col sm:flex-row sm:items-center gap-2 px-4 py-3" data-rt={t.id}>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 flex-wrap text-sm font-semibold text-ink">
                    <UserCheck className="w-4 h-4 text-ink-muted shrink-0" aria-hidden />
                    <span data-rt-nome-linha>{nomeComFormacao(t)}</span>
                    {t.principal && <span className="text-[10px] font-semibold uppercase tracking-wider text-acento bg-acento-claro rounded px-1.5 py-0.5" data-rt-principal>Principal</span>}
                    {!t.ativo && <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted bg-surface-alt rounded px-1.5 py-0.5">Inativo</span>}
                  </p>
                  <p className="text-sm mt-0.5 sm:pl-6 text-ink-muted break-words" data-rt-registro>{detalhes ?? "Sem registro"}</p>
                </div>
                {(podeEditar || (podePrincipal && !t.principal)) && (
                  <div className="flex items-center gap-1 flex-wrap shrink-0 sm:justify-end">
                    {podeEditar && (
                      <Button type="button" variant="ghost" onClick={() => abrirEditar(t)} className="min-h-[44px] text-sm" data-editar-rt={t.id}>
                        <Pencil className="w-4 h-4" aria-hidden /> Editar
                      </Button>
                    )}
                    {!t.principal && podePrincipal && t.ativo && (
                      <Button type="button" variant="ghost" onClick={() => tornarPrincipal(t.id)} className="min-h-[44px] text-sm" data-tornar-principal-rt={t.id}>
                        Tornar principal
                      </Button>
                    )}
                    {!t.principal && podeEditar && (
                      <Button type="button" variant="ghost" onClick={() => remover(t)} className="min-h-[44px] text-sm" data-remover-rt={t.id}>
                        Remover
                      </Button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {editando === "novo" && renderForm()}

      {!editando && podeEditar && (
        <Button type="button" variant="secondary" onClick={abrirNovo} className="min-h-[44px]" data-novo-rt>
          <Plus className="w-4 h-4" /> Adicionar responsável técnico
        </Button>
      )}
    </div>
  );
}

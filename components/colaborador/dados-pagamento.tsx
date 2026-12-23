"use client";

import { useEffect, useRef, useState } from "react";
import { Landmark, Loader2, ShieldAlert } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { FormField } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { toast } from "@/components/ui/avisos";
import { formatarDataHora } from "@/lib/utils";
import {
  normalizarChavePix, MSG_CHAVE, ROTULO_TIPO_CHAVE, ROTULO_TIPO_CONTA, TIPOS_CHAVE_PIX, TIPOS_CONTA, type TipoChavePix,
} from "@/lib/reembolso/pagamento";
import type { ErrosDeCampo } from "@/lib/forms/erros";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

interface Dados {
  pixTipo: string | null; pixChave: string | null; banco: string | null; agencia: string | null; conta: string | null; contaTipo: string | null;
  titularNome: string | null; titularDocumento: string | null;
}
interface Evento { id: string; em: string; detalhes: string; pixTrocado: boolean; por: string | null }
type Form = Record<keyof Dados, string>;

const VAZIO: Form = { pixTipo: "", pixChave: "", banco: "", agencia: "", conta: "", contaTipo: "", titularNome: "", titularDocumento: "" };
const doServidor = (d: Dados): Form => Object.fromEntries(Object.keys(VAZIO).map((k) => [k, d[k as keyof Dados] ?? ""])) as Form;

/** O que a tela confere antes de mandar (o servidor confere de novo, pelo mesmo schema) */
export function errosDosDados(f: Form): ErrosDeCampo {
  const e: ErrosDeCampo = {};
  if (!!f.pixTipo !== !!f.pixChave.trim()) e[f.pixTipo ? "pixChave" : "pixTipo"] = f.pixTipo ? "Informe a chave PIX." : "Escolha o tipo da chave.";
  else if (f.pixTipo && !normalizarChavePix(f.pixTipo as TipoChavePix, f.pixChave)) e.pixChave = MSG_CHAVE[f.pixTipo as TipoChavePix];
  const conta = [f.banco, f.agencia, f.conta].filter((x) => x.trim()).length;
  if (conta > 0 && conta < 3) for (const k of ["banco", "agencia", "conta"] as const) if (!f[k].trim()) e[k] = "Banco, agência e conta vão juntos.";
  if (!!f.titularNome.trim() !== !!f.titularDocumento.trim()) e[f.titularNome.trim() ? "titularDocumento" : "titularNome"] = "O titular vai com o nome e o CPF/CNPJ.";
  return e;
}

/**
 * Ficha do colaborador › DADOS DE PAGAMENTO (reembolso das despesas): chave PIX (com o tipo) ou banco/agência/conta,
 * e o titular quando não é o próprio colaborador. Dado sensível: a página só monta esta seção para quem pode
 * (Financeiro › Fluxo de caixa ou Custo de pessoal); o servidor confere de novo. Cada troca fica na trilha (mascarada);
 * trocar a chave PIX avisa o gestor.
 */
export function DadosPagamento({ colaboradorId }: { colaboradorId: string }) {
  const [form, setForm] = useState<Form | null>(null);
  const [inicial, setInicial] = useState<Form>(VAZIO);
  const [trilha, setTrilha] = useState<Evento[]>([]);
  const [salvando, setSalvando] = useState(false);
  const [falhou, setFalhou] = useState(false);
  const erros = useErrosDoFormulario();
  const secao = useRef<HTMLElement | null>(null);

  async function carregar() {
    const r = await fetch(`/api/tecnicos/${colaboradorId}/pagamento`, { cache: "no-store" }).catch(() => null);
    if (!r?.ok) { setFalhou(true); return; }
    const d = await r.json();
    const f = doServidor(d.dados);
    setForm(f); setInicial(f); setTrilha(d.trilha ?? []); setFalhou(false);
  }
  useEffect(() => { void carregar(); }, [colaboradorId]); // eslint-disable-line react-hooks/exhaustive-deps

  // O aviso de troca de PIX abre a ficha em ?secao=pagamento: rola até aqui
  useEffect(() => {
    if (!form || typeof window === "undefined") return;
    if (new URLSearchParams(window.location.search).get("secao") === "pagamento") secao.current?.scrollIntoView({ block: "start" });
  }, [!!form]); // eslint-disable-line react-hooks/exhaustive-deps

  const muda = (k: keyof Form) => (v: string) => { setForm((f) => (f ? { ...f, [k]: v } : f)); erros.limpar(k); };
  const mudou = !!form && JSON.stringify(form) !== JSON.stringify(inicial);

  async function salvar() {
    if (!form || !erros.validar(errosDosDados(form))) return;
    setSalvando(true);
    try {
      const corpo = { ...form, pixTipo: form.pixTipo || null, contaTipo: form.contaTipo || null };
      const r = await fetch(`/api/tecnicos/${colaboradorId}/pagamento`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      const d = await r.json().catch(() => null);
      if (!r.ok) { erros.erroDaApi(d, "Não foi possível salvar os dados de pagamento. Tente de novo."); return; }
      toast(d?.pixTrocado ? "Dados de pagamento salvos. A troca da chave PIX foi registrada e avisada." : d?.mudou === false ? "Nada mudou." : "Dados de pagamento salvos.");
      await carregar();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setSalvando(false); }
  }

  return (
    <section ref={secao} id="pagamento" className="card-padded mt-6 scroll-mt-20" data-dados-pagamento>
      <h2 className="card-title mb-4 flex items-center gap-2">
        <Landmark className="w-4 h-4 text-primary-600" aria-hidden /> Dados de pagamento
        <Dica rotulo="Dados de pagamento" texto="Para onde vai o reembolso. Só o financeiro e o RH veem; o colaborador vê os dele no app." />
      </h2>
      {falhou && <ErroAoCarregar compacto oque="os dados de pagamento" onTentar={() => void carregar()} data-dados-pagamento-erro />}
      {!form && !falhou && <Loader2 className="w-5 h-5 animate-spin text-ink-subtle" aria-label="Carregando" />}
      {form && (
        <ErrosDoFormulario valor={erros}>
          <div ref={erros.ref} className="space-y-4">
            {erros.temErros && <ResumoDeErros />}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <FormField label="Tipo da chave PIX" name="pixTipo">
                <Select value={form.pixTipo} onChange={(e) => muda("pixTipo")(e.target.value)} placeholder="Sem PIX" aria-label="Tipo da chave PIX" data-pix-tipo>
                  {TIPOS_CHAVE_PIX.map((t) => <option key={t} value={t}>{ROTULO_TIPO_CHAVE[t]}</option>)}
                </Select>
              </FormField>
              <div className="sm:col-span-2">
                <FormField label="Chave PIX" name="pixChave">
                  <Input value={form.pixChave} onChange={(e) => muda("pixChave")(e.target.value)} maxLength={77} autoComplete="off" aria-label="Chave PIX" data-pix-chave className="min-h-[44px]" />
                </FormField>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <FormField label="Banco" name="banco">
                <Input value={form.banco} onChange={(e) => muda("banco")(e.target.value)} maxLength={60} placeholder="Ex.: 341" aria-label="Banco" data-banco className="min-h-[44px]" />
              </FormField>
              <FormField label="Agência" name="agencia">
                <Input value={form.agencia} onChange={(e) => muda("agencia")(e.target.value)} maxLength={10} inputMode="numeric" aria-label="Agência" data-agencia className="min-h-[44px]" />
              </FormField>
              <FormField label="Conta" name="conta">
                <Input value={form.conta} onChange={(e) => muda("conta")(e.target.value)} maxLength={20} placeholder="12345-6" aria-label="Conta" data-conta className="min-h-[44px]" />
              </FormField>
              <FormField label="Tipo de conta" name="contaTipo">
                <Select value={form.contaTipo} onChange={(e) => muda("contaTipo")(e.target.value)} placeholder="—" aria-label="Tipo de conta" data-conta-tipo>
                  {TIPOS_CONTA.map((t) => <option key={t} value={t}>{ROTULO_TIPO_CONTA[t]}</option>)}
                </Select>
              </FormField>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Titular" name="titularNome" hint="Vazio = o próprio colaborador">
                <Input value={form.titularNome} onChange={(e) => muda("titularNome")(e.target.value)} maxLength={120} aria-label="Nome do titular" data-titular-nome className="min-h-[44px]" />
              </FormField>
              <FormField label="CPF/CNPJ do titular" name="titularDocumento" formato="cpfCnpj" valor={form.titularDocumento}>
                <Input value={form.titularDocumento} onChange={(e) => muda("titularDocumento")(e.target.value)} maxLength={20} inputMode="numeric" aria-label="CPF ou CNPJ do titular" data-titular-documento className="min-h-[44px]" />
              </FormField>
            </div>
            <div className="flex justify-end">
              <Button onClick={salvar} loading={salvando} disabled={!mudou} className="min-h-[44px]" data-salvar-pagamento>Salvar dados de pagamento</Button>
            </div>
          </div>
        </ErrosDoFormulario>
      )}
      {trilha.length > 0 && (
        <div className="mt-5 pt-4 border-t border-surface-linha" data-trilha-pagamento>
          <h3 className="text-xs font-semibold text-ink-muted uppercase tracking-wider mb-2">Alterações</h3>
          <ul className="space-y-2">
            {trilha.map((t) => (
              <li key={t.id} className="text-sm" data-evento-pagamento={t.pixTrocado ? "pix" : "dados"}>
                <p className="text-xs text-ink-muted">{[formatarDataHora(t.em), t.por].filter(Boolean).join(" · ")}</p>
                {t.pixTrocado && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-atencao-texto bg-atencao-claro rounded-full px-2 py-0.5 my-0.5" data-pix-trocado>
                    <ShieldAlert className="w-3.5 h-3.5" aria-hidden /> Chave PIX trocada
                  </span>
                )}
                <p className="text-ink break-words">{t.detalhes}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

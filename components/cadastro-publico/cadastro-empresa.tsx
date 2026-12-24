"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { Check, Loader2, Mail, Search } from "lucide-react";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { errosDoCadastro, mascararEmail, VALIDADE_LINK_HORAS } from "@/lib/cadastro-publico/regras";
import { reais } from "@/lib/assinatura/regras";

export interface PlanoCartao {
  id: string; nome: string; descricao: string | null; valorCentavos: number; diasTeste: number;
  limiteTecnicos: number | null; limiteUsuariosEscritorio: number | null; frivoIa: boolean; licitacoes: boolean;
}

const mascaraCnpj = (v: string) => {
  const d = v.replace(/\D/g, "").slice(0, 14);
  return d.replace(/^(\d{2})(\d)/, "$1.$2").replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d)/, ".$1/$2").replace(/(\d{4})(\d)/, "$1-$2");
};

const vagas = (n: number | null, nome: string) => (n == null ? `${nome}: sem limite` : `${nome}: até ${n}`);

/** Os itens de cada plano, curtos: equipe, escritório e os recursos que só alguns planos têm. */
function itensDoPlano(p: PlanoCartao) {
  return [
    vagas(p.limiteTecnicos, "Técnicos"),
    vagas(p.limiteUsuariosEscritorio, "Usuários de escritório"),
    p.frivoIa ? "Frivo IA" : null,
    p.licitacoes ? "Licitações" : null,
  ].filter((x): x is string => !!x);
}

type Campos = {
  cnpj: string; razaoSocial: string; nomeFantasia: string; emailEmpresa: string; telefone: string; nome: string; email: string; cupom: string;
};

/**
 * Cadastro público da empresa (/teste-gratis): o plano, a empresa (a Receita preenche pelo CNPJ) e o responsável.
 * Ao enviar, o link de confirmação vai ao e-mail do responsável; nada é criado antes de confirmar.
 */
export function CadastroEmpresa({ planos, carimbo, cupomInicial }: { planos: PlanoCartao[]; carimbo: string; cupomInicial?: string }) {
  const erros = useErrosDoFormulario();
  const [planoId, setPlanoId] = useState(planos.length === 1 ? planos[0].id : planos.find((p) => p.frivoIa)?.id ?? planos[0]?.id ?? "");
  const [c, setC] = useState<Campos>({ cnpj: "", razaoSocial: "", nomeFantasia: "", emailEmpresa: "", telefone: "", nome: "", email: "", cupom: cupomInicial ?? "" });
  const [aceite, setAceite] = useState(false);
  const [site, setSite] = useState("");
  const [comCupom, setComCupom] = useState(!!cupomInicial);
  const [consultando, setConsultando] = useState(false);
  const [consultado, setConsultado] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState<{ email: string; linkDeTeste?: string } | null>(null);

  const mudar = (k: keyof Campos) => (e: React.ChangeEvent<HTMLInputElement>) => setC((v) => ({ ...v, [k]: k === "cnpj" ? mascaraCnpj(e.target.value) : e.target.value }));

  async function consultarCnpj(valor = c.cnpj) {
    const d = valor.replace(/\D/g, "");
    if (d.length !== 14 || d === consultado) return;
    const erro = errosDoCadastro({ cnpj: d }).cnpj;
    if (erro) { erros.definirCampo("cnpj", erro); return; }
    setConsultando(true);
    try {
      const r = await fetch(`/api/publico/cadastro/cnpj/${d}`);
      const dados = await r.json().catch(() => ({}));
      if (!r.ok) { erros.definirCampo("cnpj", dados.erro ?? "Não foi possível consultar o CNPJ."); return; }
      setConsultado(d);
      erros.definirCampo("cnpj", null);
      setC((v) => ({
        ...v,
        razaoSocial: dados.nome || v.razaoSocial,
        nomeFantasia: dados.nomeFantasia || v.nomeFantasia,
        emailEmpresa: (dados.email || v.emailEmpresa).toLowerCase(),
        telefone: dados.telefone || v.telefone,
      }));
    } catch {
      erros.definirCampo("cnpj", "Sem conexão. Tente de novo.");
    } finally { setConsultando(false); }
  }

  const corpo = () => ({
    cnpj: c.cnpj, razaoSocial: c.razaoSocial, nomeFantasia: c.nomeFantasia || null, emailEmpresa: c.emailEmpresa, telefone: c.telefone || null,
    nome: c.nome, email: c.email, planoId, cupom: comCupom && c.cupom.trim() ? c.cupom : null, aceite: aceite || undefined, site: site || null, carimbo,
  });

  async function enviar(e?: React.FormEvent) {
    e?.preventDefault();
    if (!erros.validar(errosDoCadastro(corpo()))) return;
    setEnviando(true);
    try {
      const r = await fetch("/api/publico/cadastro", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo()) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { erros.erroDaApi(d, "Não foi possível enviar o cadastro."); return; }
      setEnviado({ email: c.email, linkDeTeste: d.linkDeTeste });
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setEnviando(false); }
  }

  // O botão fica no fim do formulário: no celular, o aviso que entra no lugar dele nascia fora da tela
  const mostrarAviso = useCallback((el: HTMLDivElement | null) => {
    el?.scrollIntoView?.({ block: "center" });
    el?.focus({ preventScroll: true });
  }, []);

  if (enviado) {
    return (
      <div ref={mostrarAviso} tabIndex={-1} role="status" className="outline-none mx-auto max-w-lg rounded-card border border-surface-border bg-white p-6 shadow-card sm:p-8" data-cadastro-enviado>
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-acento/10 text-acento"><Mail className="h-5 w-5" aria-hidden /></span>
        <h2 className="mt-4 font-display text-xl font-bold text-ink">Confira o e-mail</h2>
        <p className="mt-2 text-[15px] leading-relaxed text-ink-muted">
          O link para confirmar e criar a senha foi para <strong className="text-ink">{mascararEmail(enviado.email)}</strong>. Ele vale {VALIDADE_LINK_HORAS} horas.
        </p>
        <p className="mt-2 text-sm text-ink-muted">Sem o e-mail na caixa de entrada, confira o spam ou envie de novo.</p>
        <div className="mt-5 flex flex-col gap-3 sm:flex-row">
          <button type="button" onClick={() => { setEnviado(null); void enviar(); }} className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-surface-border px-4 text-sm font-semibold text-ink hover:bg-surface-page" data-enviar-de-novo>
            Enviar de novo
          </button>
          {enviado.linkDeTeste && (
            <a href={enviado.linkDeTeste} className="inline-flex min-h-[44px] items-center justify-center rounded-lg px-4 text-sm font-semibold text-acento hover:underline" data-link-de-teste>
              Abrir o link (ambiente de teste)
            </a>
          )}
        </div>
      </div>
    );
  }

  return (
    <ErrosDoFormulario valor={erros}>
      <form ref={erros.ref} onSubmit={enviar} noValidate className="space-y-8" data-cadastro-empresa>
        <ResumoDeErros className="py-2.5 px-3" />

        <fieldset data-planos>
          <legend className="font-display text-lg font-semibold text-ink">Plano</legend>
          <div className="mt-3 grid gap-4 sm:grid-cols-2" role="radiogroup" aria-label="Plano">
            {planos.map((p) => {
              const marcado = p.id === planoId;
              return (
                <button
                  key={p.id} type="button" role="radio" aria-checked={marcado} onClick={() => { setPlanoId(p.id); erros.definirCampo("planoId", null); }}
                  data-plano={p.nome}
                  className={`rounded-card border-2 bg-white p-5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-acento ${marcado ? "border-acento" : "border-surface-border hover:border-acento/40"}`}
                >
                  <span className="flex items-start justify-between gap-3">
                    <span className="font-display text-lg font-bold text-ink">{p.nome}</span>
                    <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${marcado ? "border-acento bg-acento text-white" : "border-surface-border"}`}>
                      {marcado && <Check className="h-3.5 w-3.5" aria-hidden />}
                    </span>
                  </span>
                  <span className="mt-1 block text-2xl font-bold tabular-nums text-ink">{reais(p.valorCentavos)}<span className="text-sm font-medium text-ink-muted"> por mês, depois do teste</span></span>
                  <span className="mt-1 block text-sm font-semibold text-acento">{p.diasTeste} dias grátis, sem cartão</span>
                  {p.descricao && <span className="mt-2 block text-sm text-ink-muted">{p.descricao}</span>}
                  <ul className="mt-3 space-y-1">
                    {itensDoPlano(p).map((i) => (
                      <li key={i} className="flex items-center gap-2 text-sm text-ink"><Check className="h-4 w-4 shrink-0 text-acento" aria-hidden /> {i}</li>
                    ))}
                  </ul>
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-sm text-ink-muted" data-fim-do-teste>No fim do teste, nada é cobrado sem a escolha da forma de pagamento.</p>
          {erros.erroDe("planoId") && <p className="mt-2 text-sm text-atrasado-texto" role="alert">{erros.erroDe("planoId")}</p>}
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="font-display text-lg font-semibold text-ink">Empresa</legend>
          <FormField label="CNPJ" name="cnpj" required dica="A Receita Federal preenche a razão social, o e-mail e o telefone.">
            <div className="flex gap-2">
              <Input value={c.cnpj} onChange={mudar("cnpj")} onBlur={() => void consultarCnpj()} inputMode="numeric" autoComplete="off" placeholder="00.000.000/0000-00" className="min-h-[44px]" data-campo-cnpj />
              <button type="button" onClick={() => void consultarCnpj()} disabled={consultando} className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg border border-surface-border bg-white px-3 text-sm font-semibold text-ink hover:bg-surface-page disabled:opacity-60" data-consultar-cnpj>
                {consultando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Search className="h-4 w-4" aria-hidden />} Consultar
              </button>
            </div>
          </FormField>
          <FormField label="Razão social" name="razaoSocial" required>
            <Input value={c.razaoSocial} onChange={mudar("razaoSocial")} autoComplete="organization" className="min-h-[44px]" />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Nome fantasia" name="nomeFantasia">
              <Input value={c.nomeFantasia} onChange={mudar("nomeFantasia")} className="min-h-[44px]" />
            </FormField>
            <FormField label="Telefone" name="telefone">
              <Input value={c.telefone} onChange={mudar("telefone")} inputMode="tel" autoComplete="tel" className="min-h-[44px]" />
            </FormField>
          </div>
          <FormField label="E-mail da empresa" name="emailEmpresa" required>
            <Input type="email" value={c.emailEmpresa} onChange={mudar("emailEmpresa")} autoComplete="email" className="min-h-[44px]" />
          </FormField>
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="font-display text-lg font-semibold text-ink">Responsável</legend>
          <FormField label="Nome" name="nome" required>
            <Input value={c.nome} onChange={mudar("nome")} autoComplete="name" className="min-h-[44px]" data-campo-responsavel />
          </FormField>
          <FormField label="E-mail de acesso" name="email" required dica="O link de confirmação vai para este e-mail, que passa a ser o login do administrador da empresa.">
            <Input type="email" value={c.email} onChange={mudar("email")} autoComplete="email" className="min-h-[44px]" data-campo-email-acesso />
          </FormField>
          {comCupom ? (
            <FormField label="Cupom" name="cupom">
              <Input value={c.cupom} onChange={mudar("cupom")} autoComplete="off" className="min-h-[44px] uppercase" data-campo-cupom />
            </FormField>
          ) : (
            <button type="button" onClick={() => setComCupom(true)} className="text-sm font-semibold text-acento hover:underline" data-tenho-cupom>Tenho um cupom</button>
          )}
        </fieldset>

        {/* Campo escondido contra robô: gente não vê, não alcança com Tab nem o leitor de tela anuncia */}
        <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
          <label>Site<input tabIndex={-1} autoComplete="off" value={site} onChange={(e) => setSite(e.target.value)} name="site" /></label>
        </div>

        <div>
          <label className="flex items-start gap-3 text-sm text-ink" data-aceite>
            <input type="checkbox" checked={aceite} onChange={(e) => { setAceite(e.target.checked); erros.definirCampo("aceite", null); }} className="mt-0.5 h-5 w-5 shrink-0 rounded border-surface-border accent-acento" />
            <span>
              Li e aceito os <Link href="/termos" target="_blank" className="font-semibold text-acento hover:underline">termos de uso</Link> e a{" "}
              <Link href="/privacidade" target="_blank" className="font-semibold text-acento hover:underline">política de privacidade</Link>.
            </span>
          </label>
          {erros.erroDe("aceite") && <p className="mt-2 text-sm text-atrasado-texto" role="alert">{erros.erroDe("aceite")}</p>}
        </div>

        <button type="submit" disabled={enviando} className="inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-lg bg-acento px-6 text-base font-semibold text-white hover:bg-acento-hover disabled:opacity-60 sm:w-auto" data-comecar-teste>
          {enviando && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />} Começar teste grátis
        </button>
      </form>
    </ErrosDoFormulario>
  );
}

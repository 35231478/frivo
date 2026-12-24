"use client";

import { useState } from "react";
import { AlertCircle, Ban, ChevronDown, Copy, KeyRound, Link2, Mail, MessageCircle, RefreshCw, ShieldCheck, Unlock, X } from "lucide-react";
import { confirmar, toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { RequisitosSenha } from "@/components/auth/requisitos-senha";
import { problemaSenha } from "@/lib/acesso/senha";
import {
  VALIDADE_CONVITE_HORAS, rotuloDaSituacao, mensagemDoConvite, type EstadoConvite, type SituacaoAcesso,
} from "@/lib/acesso/convite-estado";
import { formatarDataHora, whatsappLink } from "@/lib/utils";

/**
 * ACESSO POR CONVITE — o componente ÚNICO de dar acesso (Acesso ao app do colaborador e Configurações › Usuários).
 *
 * O caminho padrão é "Enviar convite": o Frivo manda um e-mail com um link de uso único (72 h) e a pessoa cria a
 * própria senha. Também "Copiar link" e "Enviar pelo WhatsApp" para quem não lê e-mail. A situação fica à vista
 * (sem acesso, convite enviado — quando, por quem, expira em —, convite expirado, ativo, bloqueado) com as ações
 * de cada uma: reenviar, cancelar o convite, bloquear, desbloquear. "Definir senha manualmente" fica recolhido em
 * "Avançado" (só onde a tela permite).
 *
 * Por segurança o Frivo NÃO guarda o link (só o hash do token): o link existe na memória desta tela logo depois de
 * gerado. Fora disso, copiar/WhatsApp gera um link novo e o anterior deixa de valer (avisado antes).
 *
 * A API (a do colaborador ou a do usuário) fala o mesmo protocolo:
 *  GET  → EstadoAcesso
 *  POST { acao: "convidar", canal: "email" | "link" } → EstadoAcesso + { link, expiraEm, emailEnviado, erroEmail? }
 *  POST { acao: "cancelar" } → EstadoAcesso
 *  PUT  { acessoAtivo, senha? } → EstadoAcesso   (bloquear / desbloquear / senha manual — só com `bloquear`/`avancado`)
 */
export interface EstadoAcesso extends EstadoConvite {
  email: string | null;
  temLogin: boolean;
  acessoAtivo: boolean;
  role: string | null;
}

export interface LinkNaMemoria { link: string; expiraEm: string; emailEnviado: boolean; erroEmail?: string }

interface Props {
  /** A API de acesso desta pessoa (ex.: /api/tecnicos/{id}/acesso ou /api/usuarios/{id}/acesso) */
  endpoint: string;
  nome: string;
  /** E-mail SALVO (é o login). Sem e-mail, nada de convite (o aviso diz onde preencher). */
  email: string | null;
  /** Celular para o "Enviar pelo WhatsApp" (sem número, o WhatsApp abre para escolher o contato) */
  telefone?: string | null;
  empresaNome?: string | null;
  inicial: EstadoAcesso;
  /** O link recém-gerado (ex.: o convite que saiu ao criar o usuário) */
  linkInicial?: LinkNaMemoria | null;
  /** Onde o e-mail se preenche, para o aviso de "sem e-mail" */
  ondeEmail?: string;
  /** A dica do campo "E-mail de login" (padrão: onde trocar) */
  dicaEmail?: string;
  /** Mostra Bloquear/Desbloquear (PUT acessoAtivo). Em Usuários, bloquear é o Inativar da lista. */
  bloquear?: boolean;
  /** Mostra "Avançado › Definir senha manualmente" (PUT senha). */
  avancado?: boolean;
  /** O que o acesso abre, no texto da situação ATIVO (ex.: "no app") */
  destino?: string;
  onMudou?: (e: EstadoAcesso) => void;
  /** Sem e-mail salvo, ele se digita aqui e vai junto com o convite (a API grava na ficha) */
  emailNaHora?: boolean;
  /** false: a empresa não tem e-mail configurado; o WhatsApp vem primeiro e "Enviar convite" não aparece */
  emailSai?: boolean;
}

const TOM: Record<SituacaoAcesso, TomStatus> = {
  SEM_ACESSO: "previsto", CONVITE_ENVIADO: "acento", CONVITE_EXPIRADO: "atencao", ATIVO: "ok", BLOQUEADO: "atrasado",
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

type Acao = "convidar" | "link" | "whatsapp" | "cancelar" | "bloquear" | "desbloquear" | "senha" | null;

export function AcessoPorConvite({
  endpoint, nome, email: emailBruto, telefone, empresaNome, inicial, linkInicial = null, ondeEmail = "Dados pessoais", dicaEmail,
  bloquear = false, avancado = false, destino = "no Frivo", onMudou, emailNaHora = false, emailSai = true,
}: Props) {
  const [estado, setEstado] = useState<EstadoAcesso>(inicial);
  const [memoria, setMemoria] = useState<LinkNaMemoria | null>(linkInicial);
  const [acao, setAcao] = useState<Acao>(null);
  const [copiado, setCopiado] = useState(false);
  const [abrirAvancado, setAbrirAvancado] = useState(false);
  const [senha, setSenha] = useState("");
  const erros = useErrosDoFormulario();

  const [digitado, setDigitado] = useState("");
  const salvo = ((emailBruto ?? "").trim() || (emailNaHora ? estado.email ?? "" : "")).trim();
  const digitar = emailNaHora && !salvo;
  const email = salvo || (digitar ? digitado.trim().toLowerCase() : "");
  const semEmail = !salvo && !digitar;
  const s = estado.situacao;
  const comConvite = s === "CONVITE_ENVIADO" || s === "CONVITE_EXPIRADO";
  // O link só existe enquanto o convite que o gerou vale (cancelado / usado / bloqueado, some)
  const link = s === "CONVITE_ENVIADO" ? memoria : null;

  function aplicar(d: EstadoAcesso) {
    const novo: EstadoAcesso = {
      email: d.email ?? null, temLogin: !!d.temLogin, acessoAtivo: !!d.acessoAtivo, role: d.role ?? null,
      situacao: d.situacao, convite: d.convite ?? null, podeConvidar: d.podeConvidar !== false,
    };
    setEstado(novo);
    onMudou?.(novo);
  }

  async function chamar(metodo: "POST" | "PUT", corpo: Record<string, unknown>, qual: Acao) {
    erros.limparTudo();
    setAcao(qual);
    try {
      const r = await fetch(endpoint, { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { erros.erroDaApi(d, "Não foi possível concluir. Tente de novo."); return null; }
      aplicar(d);
      return d as EstadoAcesso & Partial<LinkNaMemoria>;
    } catch {
      erros.definirGeral("Sem conexão. Tente de novo."); erros.focar();
      return null;
    } finally { setAcao(null); }
  }

  /** Gera um convite (e-mail ou só o link). Já com um convite valendo, avisa que o link anterior para de valer. */
  async function convidar(canal: "email" | "link", qual: Acao): Promise<LinkNaMemoria | null> {
    if (digitar && !erros.validar(EMAIL.test(email) ? {} : { email: "Informe o e-mail de login." })) return null;
    if (s === "CONVITE_ENVIADO" && !(await confirmar({
      titulo: canal === "email" ? "Reenviar convite" : "Gerar um link novo",
      mensagem: canal === "email"
        ? `Mandar um convite novo para ${email}? O link do convite anterior deixa de valer.`
        : "O Frivo não guarda o link. Um link novo invalida o anterior, inclusive o do e-mail.",
      confirmarTexto: canal === "email" ? "Reenviar" : "Gerar link novo",
    }))) return null;
    const d = await chamar("POST", { acao: "convidar", canal, ...(digitar && { email }) }, qual);
    if (!d?.link) return null;
    const novo = { link: d.link, expiraEm: d.expiraEm!, emailEnviado: !!d.emailEnviado, ...(d.erroEmail && { erroEmail: d.erroEmail }) };
    setMemoria(novo); setCopiado(false);
    if (canal === "email") toast(novo.emailEnviado ? `Convite enviado para ${email}.` : "Convite criado. O e-mail não saiu: copie o link ou envie pelo WhatsApp.", novo.emailEnviado ? "sucesso" : "info");
    return novo;
  }

  async function copiar() {
    const l = link ?? (await convidar("link", "link"));
    if (!l) return;
    try { await navigator.clipboard.writeText(l.link); setCopiado(true); toast("Link do convite copiado."); }
    catch { setCopiado(false); toast("Selecione o link abaixo e copie.", "info"); }
  }

  async function whatsapp() {
    // Abre a janela já no clique (o navegador bloqueia janela aberta depois de esperar a rede)
    const janela = typeof window !== "undefined" ? window.open("", "_blank") : null;
    const l = link ?? (await convidar("link", "whatsapp"));
    if (!l) { janela?.close(); return; }
    const texto = mensagemDoConvite({ nome, empresa: empresaNome, link: l.link, expiraEm: l.expiraEm });
    const url = telefone ? whatsappLink(telefone, texto) : `https://wa.me/?text=${encodeURIComponent(texto)}`;
    if (janela) janela.location.href = url; else window.open(url, "_blank");
  }

  async function cancelar() {
    if (!(await confirmar({
      titulo: "Cancelar convite", perigo: true, confirmarTexto: "Cancelar convite", cancelarTexto: "Voltar",
      mensagem: `O link enviado para ${nome} deixa de valer. Sem a senha criada, fica sem acesso até um novo convite.`,
    }))) return;
    if (await chamar("POST", { acao: "cancelar" }, "cancelar")) { setMemoria(null); toast("Convite cancelado."); }
  }

  async function mudarBloqueio(ativo: boolean) {
    if (!ativo && !(await confirmar({
      titulo: "Bloquear acesso", perigo: true, confirmarTexto: "Bloquear",
      mensagem: `${nome} deixa de entrar no sistema. Os dados ficam, e o acesso pode ser desbloqueado depois.`,
    }))) return;
    if (await chamar("PUT", { acessoAtivo: ativo }, ativo ? "desbloquear" : "bloquear")) { setMemoria(null); toast(ativo ? "Acesso desbloqueado." : "Acesso bloqueado."); }
  }

  async function definirSenha() {
    const p = senha ? problemaSenha(senha) : "Digite a senha.";
    if (!erros.validar(p ? { senha: p } : {})) return;
    if (await chamar("PUT", { acessoAtivo: true, senha }, "senha")) {
      setSenha(""); setAbrirAvancado(false); setMemoria(null);
      toast("Senha definida. A pessoa troca no primeiro acesso.");
    }
  }

  const c = estado.convite;
  const detalhe: Record<SituacaoAcesso, React.ReactNode> = {
    SEM_ACESSO: <>Envie um convite: {nome.split(" ")[0]} recebe um link {emailSai ? "por e-mail" : "pelo WhatsApp"} e cria a própria senha.</>,
    CONVITE_ENVIADO: c && <>
      Enviado em <strong>{formatarDataHora(c.enviadoEm)}</strong>{c.enviadoPor ? <> por <strong>{c.enviadoPor}</strong></> : null}
      {c.emailEnviado ? <> para {email}</> : memoria?.erroEmail ? null : <> (só o link, sem e-mail)</>}. Expira em <strong>{formatarDataHora(c.expiraEm)}</strong>.
    </>,
    CONVITE_EXPIRADO: c && <>O convite de {formatarDataHora(c.enviadoEm)} venceu em {formatarDataHora(c.expiraEm)} sem ser usado. Reenvie para gerar um link novo.</>,
    ATIVO: estado.podeConvidar
      ? <>O login existe, mas {nome.split(" ")[0]} ainda não entrou. Envie um convite para criar a própria senha.</>
      : <>Entra {destino} com o e-mail <strong>{email || "—"}</strong> e a própria senha. Esqueceu? “Esqueci minha senha”, na tela de login.</>,
    BLOQUEADO: <>Não consegue entrar. Nada foi apagado: {bloquear ? "desbloqueie" : "reative na lista"} para devolver o acesso.</>,
  };

  const ocupado = acao !== null;
  // QA-03: o e-mail não saiu: o caminho que funciona (copiar o link / WhatsApp) vem primeiro e em destaque
  const emailFalhou = s === "CONVITE_ENVIADO" && !!memoria?.erroEmail;
  // ATIVO que nunca entrou (login antigo, com senha do gestor): também dá para mandar o convite
  const whatsappPrimeiro = !emailSai && !comConvite;
  const podeConvidar = !semEmail && estado.podeConvidar && s !== "BLOQUEADO";

  return (
    <ErrosDoFormulario valor={erros}>
    <div ref={erros.ref} className="space-y-4" data-acesso-convite data-sem-aviso data-situacao={s}>
      {/* A situação */}
      <div className="rounded-lg border border-surface-border bg-white p-4 space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusPill tom={TOM[s]} data-acesso-situacao={s}>{rotuloDaSituacao(estado)}</StatusPill>
          {emailFalhou && <StatusPill tom="atencao" data-acesso-email-falhou>E-mail não enviado</StatusPill>}
        </div>
        <p className="text-sm text-ink-muted" data-acesso-detalhe>{detalhe[s]}</p>
        {s === "CONVITE_ENVIADO" && memoria?.erroEmail && (
          <p className="text-xs text-atencao-texto flex items-start gap-1.5"><AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" /> O e-mail não saiu ({memoria.erroEmail.replace(/\.$/, "")}). Copie o link ou envie pelo WhatsApp.</p>
        )}
      </div>

      {/* O e-mail é o login (não se edita aqui); o erro do servidor sobre ele cai neste campo */}
      <FormField label="E-mail de login" name="email" required={digitar} hint={digitar ? undefined : dicaEmail ?? `É o e-mail de ${ondeEmail}. Para trocar, altere lá e salve.`}>
        {digitar
          ? <Input type="email" caixa="email" value={digitado} onChange={(e) => setDigitado(e.target.value)} data-acesso-email placeholder="colaborador@empresa.com.br" />
          : <Input value={email} readOnly data-acesso-email className="bg-surface-linha text-ink-muted" placeholder={`Sem e-mail — preencha em ${ondeEmail}`} />}
      </FormField>

      {semEmail && (
        <p className="flex items-start gap-1.5 text-sm text-atencao-texto" data-acesso-sem-email>
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> Sem e-mail, o convite não é possível: o e-mail é o login. Preencha em {ondeEmail} e salve.
        </p>
      )}
      {!estado.podeConvidar && (s === "SEM_ACESSO" || comConvite) && (
        <p className="text-xs text-ink-muted">Esta pessoa já criou a senha dela: o link do convite não volta para quem convida.</p>
      )}

      <ResumoDeErros />

      {/* As ações da situação */}
      <div className="flex flex-wrap gap-2">
        {podeConvidar && whatsappPrimeiro && (
          <Button type="button" onClick={whatsapp} loading={acao === "whatsapp"} disabled={ocupado} data-acesso-whatsapp>
            <MessageCircle className="w-4 h-4" /> Enviar convite pelo WhatsApp
          </Button>
        )}
        {podeConvidar && !emailFalhou && emailSai && (
          <Button type="button" onClick={() => convidar("email", "convidar")} loading={acao === "convidar"} disabled={ocupado} data-acesso-convidar>
            {comConvite ? <><RefreshCw className="w-4 h-4" /> Reenviar convite</> : <><Mail className="w-4 h-4" /> Enviar convite</>}
          </Button>
        )}
        {podeConvidar && (
          <>
            <Button type="button" variant={emailFalhou ? "primary" : "secondary"} onClick={copiar} loading={acao === "link"} disabled={ocupado} data-acesso-copiar>
              <Copy className="w-4 h-4" /> {copiado ? "Link copiado" : "Copiar link do convite"}
            </Button>
            {!whatsappPrimeiro && (
              <Button type="button" variant="secondary" onClick={whatsapp} loading={acao === "whatsapp"} disabled={ocupado} data-acesso-whatsapp>
                <MessageCircle className="w-4 h-4" /> Enviar pelo WhatsApp
              </Button>
            )}
          </>
        )}
        {podeConvidar && emailFalhou && (
          <Button type="button" variant="secondary" onClick={() => convidar("email", "convidar")} loading={acao === "convidar"} disabled={ocupado} data-acesso-convidar>
            <RefreshCw className="w-4 h-4" /> Reenviar convite
          </Button>
        )}
        {comConvite && (
          <Button type="button" variant="ghost" onClick={cancelar} loading={acao === "cancelar"} disabled={ocupado} data-acesso-cancelar>
            <X className="w-4 h-4" /> Cancelar convite
          </Button>
        )}
        {bloquear && s === "ATIVO" && (
          <Button type="button" variant="secondary" onClick={() => mudarBloqueio(false)} loading={acao === "bloquear"} disabled={ocupado} data-acesso-bloquear>
            <Ban className="w-4 h-4" /> Bloquear acesso
          </Button>
        )}
        {bloquear && s === "BLOQUEADO" && (
          <Button type="button" onClick={() => mudarBloqueio(true)} loading={acao === "desbloquear"} disabled={ocupado} data-acesso-desbloquear>
            <Unlock className="w-4 h-4" /> Desbloquear acesso
          </Button>
        )}
      </div>

      {/* O link recém-gerado: à vista para copiar à mão se a área de transferência falhar */}
      {link && (
        <FormField label="Link do convite" name="link" hint={`Uso único, sem senha. Vale até ${formatarDataHora(link.expiraEm)} (${VALIDADE_CONVITE_HORAS} h).`}>
          <div className="flex gap-2">
            <Input readOnly value={link.link} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} aria-label="Link do convite" data-acesso-link />
            <Button type="button" variant="secondary" onClick={copiar} aria-label="Copiar link"><Link2 className="w-4 h-4" /></Button>
          </div>
        </FormField>
      )}

      {/* Avançado: a senha definida pelo gestor (o caminho antigo, recolhido) */}
      {avancado && !semEmail && !digitar && (
        <div className="border-t border-surface-linha pt-3">
          <button type="button" onClick={() => setAbrirAvancado((v) => !v)} aria-expanded={abrirAvancado}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink min-h-[44px]" data-acesso-avancado>
            <ChevronDown className={`w-4 h-4 transition-transform ${abrirAvancado ? "rotate-180" : ""}`} /> Avançado
          </button>
          {abrirAvancado && (
            <div className="mt-2 space-y-3 rounded-lg bg-surface-page border border-surface-border p-4">
              <p className="text-sm text-ink flex items-start gap-2"><KeyRound className="w-4 h-4 mt-0.5 shrink-0 text-ink-subtle" /> <span><strong>Definir senha manualmente.</strong> Só sem convite: a senha é repassada e trocada no 1º acesso.</span></p>
              <FormField label={estado.temLogin ? "Nova senha" : "Senha inicial"} name="senha">
                <Input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="new-password" placeholder="Defina a senha" data-acesso-senha />
                <RequisitosSenha senha={senha} className="pt-1.5" />
              </FormField>
              <div className="flex justify-end">
                <Button type="button" variant="secondary" onClick={definirSenha} loading={acao === "senha"} disabled={ocupado} data-acesso-definir-senha>
                  <ShieldCheck className="w-4 h-4" /> Definir senha
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
    </ErrosDoFormulario>
  );
}

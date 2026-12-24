"use client";

import { aVista } from "@/components/ui/a-vista";
import { useEffect, useState } from "react";
import { CheckCircle2, XCircle, Plug, Copy, MessageCircle, Send, AlertTriangle, Unplug, KeyRound } from "lucide-react";
import { confirmar, toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { erroDaResposta } from "@/components/config/permissao-config";
import { formatarDataHora } from "@/lib/utils";
import type { ContaTela } from "@/lib/whatsapp/conta-server";
import { ConectarWhatsapp } from "@/components/config/whatsapp-conectar";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

type Passo = { passo: string; ok: boolean; detalhe?: string };

const COMO_OBTER =
  "No painel da Meta (developers.facebook.com › seu app › WhatsApp › Configuração da API) ficam o Phone number ID e o WhatsApp Business Account ID. O token de acesso permanente é o do usuário do sistema do Gerenciador de Negócios. O passo a passo completo está em docs/whatsapp-conectar-numero.md.";

/**
 * Configurações › WhatsApp — o número de WhatsApp da empresa, configurado à mão (Fase 1). Só abre com o módulo
 * Atendimento WhatsApp ligado e para quem tem "Atendimento pelo WhatsApp › Gerenciar" (o servidor confere de novo).
 * Segredos nunca voltam: o token aparece só como "…1234"; o verify token aparece UMA vez, quando é gerado.
 */
export function WhatsappConfigClient() {
  const [carregando, setCarregando] = useState(true);
  const [falhouCarga, setFalhouCarga] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [conta, setConta] = useState<ContaTela | null>(null);
  const [appDoFrivo, setAppDoFrivo] = useState(false);
  /** PR 5: os ids públicos do Embedded Signup (null = o botão "Conectar WhatsApp" não aparece) */
  const [es, setEs] = useState<{ appId: string; configId: string } | null>(null);

  const [phoneNumberId, setPhoneNumberId] = useState("");
  const [wabaId, setWabaId] = useState("");
  const [token, setToken] = useState("");
  const [appSecret, setAppSecret] = useState("");
  const [usarAppDoFrivo, setUsarAppDoFrivo] = useState(false);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");

  const [salvando, setSalvando] = useState(false);
  const [testando, setTestando] = useState(false);
  const [passos, setPassos] = useState<Passo[] | null>(null);
  const [verifyToken, setVerifyToken] = useState<string | null>(null);
  const [para, setPara] = useState("");
  const [enviando, setEnviando] = useState(false);

  function aplicar(c: ContaTela | null) {
    setConta(c);
    if (c) { setPhoneNumberId(c.phoneNumberId); setWabaId(c.wabaId); setUsarAppDoFrivo(!c.appProprio); }
  }

  useEffect(() => {
    setCarregando(true); setFalhouCarga(false);
    fetch("/api/configuracoes/whatsapp").then((r) => (r.ok ? r.json() : Promise.reject())).then((d) => {
      setAppDoFrivo(!!d.appDoFrivo);
      setEs(d.embeddedSignup ?? null);
      aplicar(d.conta ?? null);
      if (!d.conta) setUsarAppDoFrivo(false);
    }).catch(() => setFalhouCarga(true)).finally(() => setCarregando(false));
  }, [tentativa]);

  async function salvar(gerarVerifyToken = false) {
    setSalvando(true); setMsg(""); setErros({});
    try {
      const corpo: Record<string, unknown> = { phoneNumberId, wabaId, usarAppDoFrivo: appDoFrivo && usarAppDoFrivo, gerarVerifyToken };
      if (token) corpo.token = token;
      if (appSecret && !(appDoFrivo && usarAppDoFrivo)) corpo.appSecret = appSecret;
      const res = await fetch("/api/configuracoes/whatsapp", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (d.campo) setErros({ [d.campo]: d.erro }); else setMsg(d.erro ?? "Não foi possível salvar. Tente de novo.");
        return;
      }
      aplicar(d.conta);
      setToken(""); setAppSecret(""); setPassos(null);
      if (d.verifyToken) setVerifyToken(d.verifyToken);
      toast(gerarVerifyToken ? "Verify token novo gerado. Copie agora: ele não aparece de novo." : "Número salvo. Agora teste a conexão.");
    } catch { setMsg("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  async function testar() {
    setTestando(true); setPassos(null); setMsg("");
    try {
      const res = await fetch("/api/configuracoes/whatsapp/testar", { method: "POST" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setMsg(d.erro ?? "Não foi possível testar. Tente de novo."); return; }
      setPassos(d.passos); aplicar(d.conta);
    } catch { setMsg("Sem conexão. Tente de novo."); } finally { setTestando(false); }
  }

  async function desconectar() {
    if (!(await confirmar({
      titulo: "Desconectar o WhatsApp?",
      mensagem: "O Frivo deixa de receber e enviar por este número. Nada é apagado; salvar de novo reconecta.",
      perigo: true, confirmarTexto: "Desconectar",
    }))) return;
    const res = await fetch("/api/configuracoes/whatsapp", { method: "DELETE" });
    if (res.ok) { setConta((c) => (c ? { ...c, ativo: false } : c)); toast("WhatsApp desconectado."); }
    else setMsg(await erroDaResposta(res, "Não foi possível desconectar. Tente de novo."));
  }

  async function enviarTeste() {
    setEnviando(true); setErros({}); setMsg("");
    try {
      const res = await fetch("/api/configuracoes/whatsapp/teste-envio", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ para }) });
      const d = await res.json().catch(() => ({}));
      if (res.ok) toast("Mensagem de teste enviada. Responda pelo celular para ver a conversa chegar.");
      else if (d.campo) setErros({ [d.campo]: d.erro });
      else setMsg(d.erro ?? "Não foi possível enviar. Tente de novo.");
    } catch { setMsg("Sem conexão. Tente de novo."); } finally { setEnviando(false); }
  }

  const copiar = (texto: string, o: string) => { navigator.clipboard?.writeText(texto).then(() => toast(`${o} copiado.`)).catch(() => {}); };

  if (carregando) return <p className="text-sm text-ink-subtle text-center py-8">Carregando…</p>;
  if (falhouCarga) return <ErroAoCarregar oque="a conexão do WhatsApp" onTentar={() => setTentativa((n) => n + 1)} />;

  const conectada = !!conta?.ativo;
  const appProprioNaTela = !(appDoFrivo && usarAppDoFrivo);

  return (
    <div className="space-y-6" data-whatsapp-config>
      {/* A situação, sempre no topo */}
      <div className="flex items-start gap-3 rounded-lg border border-surface-border bg-surface-alt p-4" data-situacao-whatsapp={!conta ? "sem-numero" : conectada ? "conectado" : "desconectado"}>
        <div className={`p-2.5 rounded-lg ${conectada ? "bg-success-50" : "bg-atencao-claro"}`}>
          <MessageCircle className={`w-5 h-5 ${conectada ? "text-success-700" : "text-atencao-texto"}`} aria-hidden />
        </div>
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-semibold text-ink">
            {!conta ? "Nenhum número conectado" : conectada ? (conta.numeroExibicao ?? "Número salvo") : "WhatsApp desconectado"}
            {conta?.nomeVerificado && <span className="font-normal text-ink-muted"> · {conta.nomeVerificado}</span>}
          </p>
          <p className="text-ink-muted">
            {!conta && "Preencha os dados do número da empresa na Meta, salve e teste a conexão."}
            {conta && conta.ultimoTesteOk === true && conta.ultimoTesteEm && <>Conexão testada em {formatarDataHora(conta.ultimoTesteEm)}.</>}
            {conta && conta.ultimoTesteOk === false && <span className="text-atrasado-texto">Último teste falhou: {conta.ultimoTesteErro}</span>}
            {conta && conta.ultimoTesteOk == null && "Conexão ainda não testada."}
            {conta && <> {conta.ultimoWebhookEm ? <>Último aviso da Meta em {formatarDataHora(conta.ultimoWebhookEm)}.</> : "Nenhum aviso da Meta recebido ainda."}</>}
          </p>
        </div>
      </div>

      {es && (
        <ConectarWhatsapp appId={es.appId} configId={es.configId} aoConectar={(c, avisos) => {
          aplicar(c); setPassos(null); setMsg(avisos.join(" "));
          toast(avisos.length ? "Número conectado, com pendências: veja o aviso." : "WhatsApp conectado.");
        }} />
      )}

      {/* Com o botão "Conectar WhatsApp", os códigos da Meta são o caminho avançado: fechados até alguém precisar */}
      <details open={!es || !!conta || undefined} data-whatsapp-avancado>
        <summary className={es && !conta ? "cursor-pointer select-none text-sm font-semibold text-acento" : "hidden"}>Avançado: conectar com os dados da Meta</summary>
        <div className="space-y-6 pt-3">
      <FormGrid>
        <FormField label="Phone number ID" error={erros.phoneNumberId} dica={COMO_OBTER}>
          <Input value={phoneNumberId} onChange={(e) => setPhoneNumberId(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="Ex.: 106540352242922" data-campo="phoneNumberId" />
        </FormField>
        <FormField label="WhatsApp Business Account ID (WABA)" error={erros.wabaId}>
          <Input value={wabaId} onChange={(e) => setWabaId(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="Ex.: 102290129340398" data-campo="wabaId" />
        </FormField>
      </FormGrid>
      <FormField
        label="Token de acesso" error={erros.token}
        hint={conta?.temToken ? `Salvo${conta.tokenFinal ? ` (termina em ${conta.tokenFinal.replace("…", "")})` : ""}. Deixe em branco para manter.` : "Guardado cifrado; nunca aparece de novo, nem para quem configurou."}
      >
        <Input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} placeholder={conta?.temToken ? "••••••••" : "Cole o token permanente"} data-campo="token" />
      </FormField>

      {appDoFrivo && (
        <label className="flex items-start gap-2 text-sm text-ink">
          <input type="checkbox" className="mt-1" checked={usarAppDoFrivo} onChange={(e) => setUsarAppDoFrivo(e.target.checked)} data-campo="usarAppDoFrivo" />
          <span>O número está no <strong>app do Frivo</strong> na Meta (os avisos são assinados pelo Frivo; não é preciso o segredo do app).</span>
        </label>
      )}
      {appProprioNaTela && (
        <FormField
          label="Segredo do app (App Secret)" error={erros.appSecret}
          hint={conta?.appProprio ? "Salvo. Deixe em branco para manter." : "Em Configurações do app › Básico, no painel da Meta. Confere a assinatura de cada aviso do webhook."}
        >
          <Input type="password" autoComplete="off" value={appSecret} onChange={(e) => setAppSecret(e.target.value)} placeholder={conta?.appProprio ? "••••••••" : "App Secret do app da Meta"} data-campo="appSecret" />
        </FormField>
      )}
        </div>
      </details>

      {msg && <div ref={aVista} role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2" data-erro-whatsapp>{msg}</div>}

      {passos && (
        <ul className="space-y-1.5 text-sm" data-passos-teste>
          {passos.map((p) => (
            <li key={p.passo} className={`flex items-start gap-2 rounded-lg px-3 py-2 ${p.ok ? "bg-success-50 text-success-700" : "bg-atrasado-claro text-atrasado-texto"}`}>
              {p.ok ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden /> : <XCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />}
              <span><strong>{p.passo}</strong>{p.detalhe ? ` — ${p.detalhe}` : ""}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="flex items-center justify-between gap-2 flex-wrap pt-2 border-t border-surface-border">
        <div className="flex gap-2 flex-wrap">
          {conta && <Button type="button" variant="secondary" loading={testando} onClick={testar} data-testar-whatsapp><Plug className="w-4 h-4" aria-hidden /> Testar conexão</Button>}
          {conectada && <Button type="button" variant="ghost" onClick={desconectar} data-desconectar-whatsapp><Unplug className="w-4 h-4" aria-hidden /> Desconectar</Button>}
        </div>
        <Button type="button" loading={salvando} onClick={() => salvar(false)} data-salvar-whatsapp>{conta && !conectada ? "Salvar e reconectar" : "Salvar"}</Button>
      </div>

      {/* Pelo botão "Conectar WhatsApp", os avisos chegam pelo webhook do app do Frivo: nada a colar na Meta */}
      {conta && conta.origem !== "EMBEDDED_SIGNUP" && (
        <div className="bg-surface-alt border border-surface-border rounded-lg p-4 text-sm space-y-3" data-webhook-whatsapp>
          <p className="font-semibold text-ink">Webhook (cole no app da Meta: WhatsApp › Configuração)</p>
          <div className="space-y-1">
            <p className="text-xs text-ink-muted">URL de retorno de chamada</p>
            <div className="flex items-center gap-2 min-w-0">
              <code className="flex-1 min-w-0 block text-xs break-all select-all bg-white border border-surface-border rounded px-2 py-1.5" data-url-webhook>{conta.urlWebhook}</code>
              <Button type="button" variant="secondary" className="shrink-0 text-xs py-1.5 px-2.5" onClick={() => copiar(conta.urlWebhook, "Endereço")} aria-label="Copiar a URL"><Copy className="w-3.5 h-3.5" aria-hidden /></Button>
            </div>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-ink-muted">Verify token (Token de verificação)</p>
            {verifyToken ? (
              <div className="bg-atencao-claro border border-atencao/20 rounded-lg p-3 space-y-1.5" data-verify-token>
                <p className="text-xs font-semibold text-atencao-texto flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" aria-hidden /> Copie agora: ele não é mostrado de novo.</p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 text-xs break-all select-all">{verifyToken}</code>
                  <Button type="button" variant="secondary" className="shrink-0 text-xs py-1.5 px-2.5" onClick={() => copiar(verifyToken, "Verify token")} aria-label="Copiar o verify token"><Copy className="w-3.5 h-3.5" aria-hidden /></Button>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-ink-muted">{conta.temVerifyToken ? "Gerado (não é mostrado de novo)." : "Ainda não gerado."}</span>
                <Button type="button" variant="secondary" className="text-xs py-1.5 px-2.5" loading={salvando} onClick={() => salvar(true)} data-gerar-verify-token>
                  <KeyRound className="w-3.5 h-3.5" aria-hidden /> Gerar novo
                </Button>
              </div>
            )}
          </div>
          <p className="text-xs text-ink-muted">No app da Meta, assine o campo <strong>messages</strong>. Depois, o &ldquo;Testar conexão&rdquo; liga os avisos deste número.</p>
        </div>
      )}

      {conectada && (
        <div className="border border-surface-border rounded-lg p-4 space-y-3" data-teste-envio>
          <p className="text-sm font-semibold text-ink">Enviar mensagem de teste</p>
          <p className="text-xs text-ink-muted">Manda o modelo &ldquo;hello_world&rdquo;. No número de teste, o destino precisa estar na lista da Meta.</p>
          <div className="flex items-start gap-2 flex-wrap">
            <div className="flex-1 min-w-[12rem]">
              <FormField label="Celular com DDD" error={erros.para}>
                <Input value={para} onChange={(e) => setPara(e.target.value)} inputMode="tel" placeholder="(62) 99999-0000" data-campo="para" />
              </FormField>
            </div>
            <Button type="button" variant="secondary" className="mt-6" loading={enviando} onClick={enviarTeste} data-enviar-teste><Send className="w-4 h-4" aria-hidden /> Enviar</Button>
          </div>
        </div>
      )}
    </div>
  );
}

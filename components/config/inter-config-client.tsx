"use client";

import { confirmar, toast } from "@/components/ui/avisos";
import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { CheckCircle2, XCircle, Upload, AlertTriangle, Plug } from "lucide-react";
import { SomenteLeitura, erroDaResposta, usePodeGerenciarConfig } from "@/components/config/permissao-config";
import { ErroAoCarregar } from "@/components/cadastros/cadastro-padrao";

const COMO_OBTER = "Em developers.inter.co, crie uma aplicação na conta PJ com os escopos Cobrança (boleto) e Webhook. Copie o Client ID e o Client Secret e baixe o certificado e a chave. Teste em Sandbox antes de Produção.";
const CODIGO_INTER = "077";

type Situacao = { tom: TomStatus; texto: string; codigo: string; causa?: string } | null;
interface ContaDaTela { id: string; nome: string; banco: string; codigoBanco: string | null }

/** "hoje, 10:42" / "ontem, 16:05" / "02/12, 09:10" (horário de Brasília) */
export function quandoFoi(iso: string, agora: Date = new Date()): string {
  const fuso = { timeZone: "America/Sao_Paulo" } as const;
  const dia = (d: Date) => d.toLocaleDateString("pt-BR", fuso);
  const d = new Date(iso);
  const hora = d.toLocaleTimeString("pt-BR", { ...fuso, hour: "2-digit", minute: "2-digit" });
  if (dia(d) === dia(agora)) return `hoje, ${hora}`;
  if (dia(d) === dia(new Date(agora.getTime() - 86_400_000))) return `ontem, ${hora}`;
  return `${d.toLocaleDateString("pt-BR", { ...fuso, day: "2-digit", month: "2-digit" })}, ${hora}`;
}

/** O que a tela diz de uma conta sem a integração (um cartão por conta) */
export function textoContaSemIntegracao(c: { codigoBanco: string | null }): string {
  return c.codigoBanco === CODIGO_INTER
    ? "Não emite boleto. Para o boleto cair nesta conta, ligue “Emite boleto” nela em Contas financeiras."
    : "Sem integração. Este banco ainda não emite boleto pelo sistema.";
}

/**
 * Configurações › Integração bancária: um cartão por conta bancária ativa. A conta ligada em "Emite boleto" traz a
 * integração do Banco Inter: situação, último aviso do banco, credenciais, certificado e o aviso de pagamento
 * (webhook). Só quem tem Configurações › gerenciar grava, testa, liga/desliga e gera o aviso (o servidor recusa de
 * qualquer jeito); sem ela, a tela é só leitura. Segredos nunca voltam do servidor: "Salvo. Não é mostrado." e Trocar.
 * Emitir boleto é outra permissão (Financeiro › Contas a receber). Os avisos de segurança ficam VISÍVEIS na tela.
 */
export function InterConfigClient() {
  const podeEditar = usePodeGerenciarConfig();
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [testando, setTestando] = useState(false);
  const [resultadoTeste, setResultadoTeste] = useState<{ ok: boolean; erro?: string } | null>(null);
  const [msg, setMsg] = useState("");

  const [ativo, setAtivo] = useState(false);
  const [ambiente, setAmbiente] = useState("SANDBOX");
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [contaCorrente, setContaCorrente] = useState("");
  const [certificado, setCertificado] = useState("");
  const [chavePrivada, setChavePrivada] = useState("");
  const [temSecret, setTemSecret] = useState(false);
  const [temCert, setTemCert] = useState(false);
  const [temChave, setTemChave] = useState(false);
  const [temWebhook, setTemWebhook] = useState(false);
  // "Trocar" abre o campo do segredo; "Enviar novos" abre os dois arquivos
  const [trocandoSecret, setTrocandoSecret] = useState(false);
  const [trocandoCert, setTrocandoCert] = useState(false);
  // A validade lida do certificado salvo (o arquivo nunca volta)
  const [situacaoCert, setSituacaoCert] = useState<{ texto: string; tom: "ok" | "atencao" | "atrasado" } | null>(null);
  const [gerandoWebhook, setGerandoWebhook] = useState(false);
  // A URL completa (com o segredo) só existe aqui logo depois de gerar — não volta em leitura nenhuma
  const [webhookUrl, setWebhookUrl] = useState("");
  // Resultado do registro automático no Inter (null = ainda não gerou nesta visita)
  const [registroInter, setRegistroInter] = useState<{ ok: boolean; pendente: string | null } | null>(null);
  // O cartão: a conta ligada, a situação, o último aviso do banco e as outras contas
  const [contas, setContas] = useState<ContaDaTela[]>([]);
  const [contaId, setContaId] = useState<string | null>(null);
  const [situacao, setSituacao] = useState<Situacao>(null);
  const [ultimoAviso, setUltimoAviso] = useState<{ em: string; texto: string | null } | null>(null);

  const certRef = useRef<HTMLInputElement>(null);
  const chaveRef = useRef<HTMLInputElement>(null);

  // auditoria 05/12, C4: falha na leitura é ERRO (mensagem + Tentar de novo), não "integração não configurada" —
  // com o formulário no padrão, o Salvar gravaria por cima da configuração real
  const [erroCarga, setErroCarga] = useState("");
  function aplicar(d: any) {
    setAtivo(d.ativo); setAmbiente(d.ambiente); setClientId(d.clientId ?? "");
    setContaCorrente(d.contaCorrente ?? "");
    setTemSecret(d.temClientSecret); setTemCert(d.temCertificado); setTemChave(d.temChavePrivada);
    setTemWebhook(!!d.temWebhookSecret);
    setSituacaoCert(d.certificadoTexto ? { texto: d.certificadoTexto, tom: d.certificadoTom } : null);
    setContas(Array.isArray(d.contas) ? d.contas : []); setContaId(d.contaBancariaId ?? null);
    setSituacao(d.situacao ?? null); setUltimoAviso(d.ultimoAviso ?? null);
  }
  async function carregar() {
    setCarregando(true); setErroCarga("");
    try {
      const r = await fetch("/api/integracoes/inter");
      if (!r.ok) { setErroCarga(await erroDaResposta(r, "Não foi possível carregar a integração bancária.")); return; }
      aplicar(await r.json());
    } catch { setErroCarga("Erro de conexão ao carregar a integração bancária."); } finally { setCarregando(false); }
  }
  /** Depois de gravar ou testar: a situação, o certificado e o último erro vêm de novo do servidor */
  async function reler() {
    const r = await fetch("/api/integracoes/inter").catch(() => null);
    const d = r?.ok ? await r.json().catch(() => null) : null;
    if (d) aplicar(d);
  }
  useEffect(() => { void carregar(); }, []);

  function lerArquivo(e: React.ChangeEvent<HTMLInputElement>, set: (v: string) => void) {
    const file = e.target.files?.[0];
    if (e.target) e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => set(typeof reader.result === "string" ? reader.result : "");
    reader.readAsText(file);
  }

  async function gravar(body: Record<string, unknown>, aviso: string): Promise<boolean> {
    setSalvando(true); setMsg(""); setRegistroInter(null);
    try {
      const res = await fetch("/api/integracoes/inter", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!res.ok) { setMsg(await erroDaResposta(res, "Não foi possível salvar.")); return false; }
      // Com a integração ligada, gravar a conexão registra o aviso de pagamento no banco: o resultado fica na tela
      const d = await res.json().catch(() => null);
      if (d && typeof d.registradoNoInter === "boolean") setRegistroInter({ ok: d.registradoNoInter, pendente: d.registroPendente ?? null });
      toast(aviso);
      return true;
    } catch { setMsg("Sem conexão. Tente de novo."); return false; } finally { setSalvando(false); }
  }

  async function salvar() {
    const body: any = { ativo, ambiente, clientId, contaCorrente };
    if (clientSecret) body.clientSecret = clientSecret;
    if (certificado) body.certificado = certificado;
    if (chavePrivada) body.chavePrivada = chavePrivada;
    if (!(await gravar(body, "Configuração do Banco Inter salva."))) return;
    if (clientSecret) setTemSecret(true);
    if (certificado) setTemCert(true);
    if (chavePrivada) setTemChave(true);
    setClientSecret(""); setCertificado(""); setChavePrivada(""); setTrocandoSecret(false); setTrocandoCert(false);
    await reler();
  }

  /** Desligar: os boletos param de sair (e a conferência diária para) até ligar de novo; nada é apagado */
  async function ligarDesligar(liga: boolean) {
    if (!liga && !(await confirmar({
      titulo: "Desligar a integração?",
      mensagem: "Os boletos param de sair por esta conta até ligar de novo. As credenciais e o certificado ficam salvos.",
      perigo: true, confirmarTexto: "Desligar",
    }))) return;
    if (!(await gravar({ ativo: liga }, liga ? "Integração ligada." : "Integração desligada."))) return;
    setAtivo(liga);
    await reler();
  }

  /** Gira o segredo do webhook (o link antigo para de valer, a URL nova aparece UMA vez)
   *  e tenta registrar a URL nova no Inter na hora. */
  async function gerarWebhook() {
    if (temWebhook && !(await confirmar({
      titulo: "Gerar novo aviso de pagamento?",
      mensagem: "A URL atual para de funcionar na hora; com a integração ativa, a nova é registrada no Inter automaticamente.",
      perigo: true, confirmarTexto: "Gerar novo",
    }))) return;
    setGerandoWebhook(true); setMsg(""); setRegistroInter(null);
    try {
      const res = await fetch("/api/integracoes/inter", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ regerarWebhook: true }),
      });
      const d = await res.json();
      if (res.ok && d.webhookUrl) {
        setWebhookUrl(d.webhookUrl); setTemWebhook(true);
        setRegistroInter({ ok: !!d.registradoNoInter, pendente: d.registroPendente ?? null });
        toast("URL do webhook gerada. Copie agora: ela não é mostrada de novo.");
      }
      else setMsg(d.erro ?? "Não foi possível gerar a URL do webhook.");
    } catch { setMsg("Sem conexão. Tente de novo."); } finally { setGerandoWebhook(false); }
  }

  async function testar() {
    setTestando(true); setResultadoTeste(null);
    try {
      const res = await fetch("/api/integracoes/inter", { method: "POST" });
      setResultadoTeste(await res.json());
      await reler();
    } catch { setResultadoTeste({ ok: false, erro: "Sem conexão. Tente de novo." }); } finally { setTestando(false); }
  }

  if (carregando) return <p className="text-sm text-ink-subtle text-center py-8">Carregando…</p>;
  if (erroCarga) return <ErroAoCarregar mensagem={erroCarga} onTentar={() => void carregar()} />;

  const StatusArquivo = ({ tem, novo }: { tem: boolean; novo: string }) =>
    novo ? <span className="text-xs text-success-600">Novo arquivo carregado</span>
      : tem ? <span className="text-xs text-ink-muted">Salvo. Não é mostrado.</span>
      : <span className="text-xs text-ink-subtle">Nenhum arquivo</span>;

  const conta = contas.find((c) => c.id === contaId) ?? null;
  const outras = contas.filter((c) => c.id !== contaId);
  const tomCert = situacaoCert?.tom === "atrasado" ? "text-atrasado-texto" : situacaoCert?.tom === "atencao" ? "text-atencao-texto" : "text-ink-muted";

  return (
    <div className="space-y-4" data-integracao-bancaria>
      <section className="bg-white border border-surface-border rounded-card" data-inter-config>
        <header className="flex items-start justify-between gap-3 px-4 sm:px-5 py-4 border-b border-surface-border">
          <div className="min-w-0">
            <p className="text-base text-ink">
              <span className="font-semibold">{conta?.nome ?? "Banco Inter"}</span>
              <span className="text-ink-muted"> · {conta?.banco || "077 · Banco Inter"}</span>
            </p>
            {!conta && (
              <p className="text-xs text-atencao-texto mt-0.5" data-sem-conta>
                Nenhuma conta ligada: ligue “Emite boleto” na conta do Inter em{" "}
                <Link href="/financeiro/contas-financeiras" className="underline">Contas financeiras</Link>.
              </p>
            )}
            <p className="text-xs text-ink-muted mt-0.5" data-ultimo-aviso>
              {ultimoAviso ? `Último aviso do banco: ${quandoFoi(ultimoAviso.em)}${ultimoAviso.texto ? ` (${ultimoAviso.texto})` : ""}` : "Nenhum aviso do banco ainda."}
            </p>
            {situacao?.codigo === "ERRO" && situacao.causa && (
              <p className="text-xs text-atrasado-texto mt-0.5" data-causa-erro>Causa: {situacao.causa}</p>
            )}
          </div>
          {situacao && <StatusPill tom={situacao.tom} tamanho="sm" className="whitespace-normal text-right" data-situacao-integracao={situacao.codigo}>{situacao.texto}</StatusPill>}
        </header>

        <div className="px-4 sm:px-5 py-4 space-y-4">
          {ambiente === "SANDBOX" && ativo && (
            <div className="inline-flex items-center gap-1.5 bg-atencao-claro text-atencao-texto text-xs font-bold px-3 py-1.5 rounded-full" data-aviso-sandbox>
              <AlertTriangle className="w-3.5 h-3.5" aria-hidden /> Modo sandbox: boletos de teste, sem valor real
            </div>
          )}

          <fieldset disabled={!podeEditar} className="space-y-4 min-w-0">
            <FormGrid>
              <FormField label="Ambiente">
                <Select value={ambiente} onChange={(e) => setAmbiente(e.target.value)}>
                  <option value="SANDBOX">Sandbox (testes)</option>
                  <option value="PRODUCAO">Produção</option>
                </Select>
              </FormField>
              <FormField label="Client ID" dica={COMO_OBTER}>
                <Input value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="Client ID da aplicação Inter"
                  name="banco-id-aplicacao" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} data-1p-ignore data-lpignore="true" />
              </FormField>
            </FormGrid>
            <FormField label="Conta corrente no Inter" hint="O número da conta PJ, como o Inter pede nas chamadas.">
              {/* O navegador não preenche com e-mail salvo (nome neutro, sem autocomplete); só dígitos */}
              <Input value={contaCorrente} onChange={(e) => setContaCorrente(e.target.value.replace(/\D/g, ""))} placeholder="Ex: 123456789"
                name="banco-numero-conta" inputMode="numeric" pattern="[0-9]*" autoComplete="off" data-1p-ignore data-lpignore="true" data-conta-corrente />
            </FormField>

            <div className="border border-surface-border rounded-lg divide-y divide-surface-border">
              <div className="flex items-center justify-between gap-3 px-3 py-3" data-linha-secret>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-ink">Client Secret</p>
                  {trocandoSecret || !temSecret
                    ? <Input type="password" value={clientSecret} onChange={(e) => setClientSecret(e.target.value)} placeholder={temSecret ? "Digite o novo" : "Cole o segredo do banco"} className="mt-1.5" aria-label="Client Secret"
                        name="banco-segredo-aplicacao" autoComplete="new-password" data-1p-ignore data-lpignore="true" />
                    : <p className="text-xs text-ink-muted">Salvo. Não é mostrado.</p>}
                </div>
                {temSecret && podeEditar && !trocandoSecret && <Button type="button" variant="secondary" onClick={() => setTrocandoSecret(true)} data-trocar-secret>Trocar</Button>}
              </div>

              <div className="px-3 py-3 space-y-2" data-linha-certificado>
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm text-ink">Certificado e chave</p>
                    {situacaoCert && !certificado
                      ? <p className={`text-xs ${tomCert}`} data-situacao-certificado={situacaoCert.tom}>{situacaoCert.texto}</p>
                      : <p className="text-xs text-ink-muted">{temCert ? "Salvo. Não é mostrado." : "Nenhum enviado."}</p>}
                  </div>
                  {podeEditar && !trocandoCert && (temCert || temChave) && <Button type="button" variant="secondary" onClick={() => setTrocandoCert(true)} data-enviar-certificado>Enviar novos</Button>}
                </div>
                {(trocandoCert || !(temCert || temChave)) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <input ref={certRef} type="file" accept=".crt,.pem,.cer,.txt" onChange={(e) => lerArquivo(e, setCertificado)} className="hidden" />
                      <div className="flex items-center gap-2">
                        <Button type="button" variant="secondary" onClick={() => certRef.current?.click()} className="text-xs py-1.5 px-3"><Upload className="w-3.5 h-3.5" /> Certificado (.crt)</Button>
                        <StatusArquivo tem={temCert} novo={certificado} />
                      </div>
                    </div>
                    <div>
                      <input ref={chaveRef} type="file" accept=".key,.pem,.txt" onChange={(e) => lerArquivo(e, setChavePrivada)} className="hidden" />
                      <div className="flex items-center gap-2">
                        <Button type="button" variant="secondary" onClick={() => chaveRef.current?.click()} className="text-xs py-1.5 px-3"><Upload className="w-3.5 h-3.5" /> Chave (.key)</Button>
                        <StatusArquivo tem={temChave} novo={chavePrivada} />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-3 px-3 py-3" data-linha-aviso-pagamento>
                <div className="min-w-0">
                  <p className="text-sm text-ink">Aviso de pagamento</p>
                  <p className="text-xs text-ink-muted">
                    {temWebhook ? "Gerado. A URL não é mostrada de novo. A conferência diária cobre o aviso que não chegar." : "Não gerado: os pagamentos só baixam na conferência diária."}
                  </p>
                </div>
                {podeEditar && (
                  <Button type="button" variant="secondary" loading={gerandoWebhook} onClick={gerarWebhook} data-gerar-webhook>
                    {temWebhook ? "Gerar novo" : "Gerar"}
                  </Button>
                )}
              </div>
            </div>
          </fieldset>

          {webhookUrl && (
            <div className="bg-atencao-claro border border-atencao/20 rounded-lg p-3 space-y-1.5" data-webhook-url>
              <p className="text-xs font-semibold text-atencao-texto">Copie agora: esta URL contém o segredo e não será mostrada de novo.</p>
              <code className="block text-xs break-all select-all">{webhookUrl}</code>
              <button type="button" className="text-xs font-semibold text-primary-700 hover:underline"
                onClick={() => (navigator.clipboard?.writeText(webhookUrl) ?? Promise.reject()).then(() => toast("URL copiada."), () => toast("Não foi possível copiar. Selecione a URL e copie.", "erro"))}
                data-copiar-webhook>Copiar</button>
            </div>
          )}
          {registroInter?.ok && (
            <div className="flex items-start gap-2 bg-success-50 border border-success-200 text-success-700 text-sm rounded-lg px-3 py-2" data-webhook-registrado>
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>Aviso de pagamento <strong>registrado no Inter</strong> ({ambiente === "PRODUCAO" ? "Produção" : "Sandbox"}): os pagamentos dão baixa sozinhos.</span>
            </div>
          )}
          {registroInter && !registroInter.ok && (
            <div className="flex items-start gap-2 bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2" data-webhook-pendente>
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                <strong>Aviso de pagamento PENDENTE no Inter:</strong> o banco ainda não sabe para onde avisar os pagamentos.
                Motivo: {registroInter.pendente ?? "erro desconhecido"}.
                {" "}Corrija e salve de novo (o registro é refeito ao salvar). Até lá, a baixa sai na conferência diária ou em &ldquo;Conferir boleto no banco&rdquo;.
              </span>
            </div>
          )}

          {msg && <div role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2" data-erro-inter>{msg}</div>}
          {resultadoTeste && (
            <div className={`flex items-center gap-2 text-sm rounded-lg px-3 py-2 ${resultadoTeste.ok ? "bg-success-50 text-success-700" : "bg-atrasado-claro text-atrasado-texto"}`} data-resultado-teste>
              {resultadoTeste.ok ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
              {resultadoTeste.ok ? "Conexão estabelecida com o Banco Inter." : `Falha: ${resultadoTeste.erro}`}
            </div>
          )}

          {podeEditar ? (
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <Button type="button" variant="secondary" loading={testando} onClick={testar} data-testar-inter><Plug className="w-4 h-4" aria-hidden /> Testar conexão</Button>
              <div className="flex items-center gap-2">
                {ativo
                  ? <Button type="button" variant="outline" className="text-atrasado" disabled={salvando} onClick={() => void ligarDesligar(false)} data-desligar-inter>Desligar</Button>
                  : <Button type="button" variant="secondary" disabled={salvando} onClick={() => void ligarDesligar(true)} data-ligar-inter>Ligar</Button>}
                <Button type="button" loading={salvando} onClick={salvar} data-salvar-inter>Salvar</Button>
              </div>
            </div>
          ) : (
            <SomenteLeitura />
          )}
        </div>
      </section>

      {outras.map((c) => (
        <section key={c.id} className="bg-white border border-surface-border rounded-card px-4 sm:px-5 py-4 flex items-start justify-between gap-3" data-conta-sem-integracao={c.id}>
          <div className="min-w-0">
            <p className="text-base text-ink"><span className="font-semibold">{c.nome}</span>{c.banco && <span className="text-ink-muted"> · {c.banco}</span>}</p>
            <p className="text-xs text-ink-muted mt-0.5">{textoContaSemIntegracao(c)}</p>
          </div>
          <span className="text-sm text-ink-muted shrink-0">Desligada</span>
        </section>
      ))}

      <div className="text-xs text-ink-muted space-y-0.5" data-nota-integracao>
        <p>Segredos nunca voltam para a tela depois de salvos.</p>
        <p>Quem configura o banco (Configurações › Gerenciar) não é quem emite boleto (Financeiro › Contas a receber).</p>
      </div>
    </div>
  );
}

"use client";

import { confirmar, toast } from "@/components/ui/avisos";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Drawer } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Dica } from "@/components/ui/dica";
import { FormField, FormGrid, FormSection } from "@/components/ui/form-field";
import { StatusPill } from "@/components/ui/status-pill";
import { Upload, Plug, AlertTriangle } from "lucide-react";
import { SomenteLeitura, erroDaResposta, usePodeGerenciarConfig } from "@/components/config/permissao-config";
import { ErroAoCarregar } from "@/components/cadastros/cadastro-padrao";
import { EmissaoInter } from "@/components/config/bancos/emissao-inter";
import { CODIGO_INTER } from "@/lib/financeiro/bancos";
import { formatarData } from "@/lib/utils";
import type { SituacaoBanco } from "@/lib/bancos/registro";

const DICA_CREDENCIAIS = "No Internet Banking PJ do Inter, em Soluções para sua empresa › Nova integração, crie uma aplicação com Cobrança (boleto e Pix) e Webhook. Copie o Client ID e o Client Secret e baixe o certificado (.crt) e a chave (.key). Use o ambiente Teste (Sandbox, no Inter) antes de Produção.";
const DICA_CONTA_CORRENTE = "O número da conta PJ no Inter, só os dígitos. Vai em toda chamada ao banco.";
const DICA_CONTA_FRIVO = "A conta de Contas financeiras em que o dinheiro do boleto entra quando o banco confirma o pagamento.";
const DICA_AVISO = "O endereço para o banco avisar os pagamentos na hora. Fica registrado no banco ao salvar com a integração ligada. Se um aviso não chegar, a conferência diária dá a baixa.";
const DICA_SEGREDOS = "Os segredos, o certificado e a chave ficam cifrados por empresa e nunca voltam para a tela.";

interface Leitura {
  ativo: boolean; ambiente: "SANDBOX" | "PRODUCAO"; clientId: string; contaCorrente: string;
  temClientSecret: boolean; temCertificado: boolean; temChavePrivada: boolean; temWebhookSecret: boolean;
  certificadoValidoAte: string | null; certificadoTexto: string | null; certificadoTom: "ok" | "atencao" | "atrasado" | null;
  contaBancariaId: string | null; situacaoBanco: SituacaoBanco; webhookRegistradoEm: string | null;
  contas: { id: string; nome: string; banco: string; codigoBanco: string | null }[];
}

/**
 * Integrações bancárias › Banco Inter: a gaveta de configuração (ambiente, credenciais, certificado, a conta do
 * Frivo, o aviso de pagamento, ligar/desligar e Testar conexão). Só quem tem Configurações › gerenciar grava; o
 * servidor recusa de qualquer jeito. Segredos nunca voltam: "Salvo" e Trocar.
 */
export function GavetaInter({ aberto, onFechar, onMudou }: { aberto: boolean; onFechar: () => void; onMudou: () => void }) {
  const podeEditar = usePodeGerenciarConfig();
  const [d, setD] = useState<Leitura | null>(null);
  const [erroCarga, setErroCarga] = useState("");
  const [ambiente, setAmbiente] = useState<"SANDBOX" | "PRODUCAO">("SANDBOX");
  const [clientId, setClientId] = useState("");
  const [contaCorrente, setContaCorrente] = useState("");
  const [contaId, setContaId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [certificado, setCertificado] = useState("");
  const [chavePrivada, setChavePrivada] = useState("");
  const [trocandoSecret, setTrocandoSecret] = useState(false);
  const [trocandoCert, setTrocandoCert] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [testando, setTestando] = useState(false);
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState("");
  const [teste, setTeste] = useState<{ ok: boolean; erro?: string } | null>(null);
  // A URL completa (com o segredo) só existe aqui logo depois de gerar: não volta em leitura nenhuma
  const [webhookUrl, setWebhookUrl] = useState("");
  const certRef = useRef<HTMLInputElement>(null);
  const chaveRef = useRef<HTMLInputElement>(null);

  function aplicar(x: Leitura) {
    setD(x); setAmbiente(x.ambiente); setClientId(x.clientId ?? ""); setContaCorrente(x.contaCorrente ?? ""); setContaId(x.contaBancariaId ?? "");
    setClientSecret(""); setCertificado(""); setChavePrivada(""); setTrocandoSecret(false); setTrocandoCert(false);
  }
  async function carregar() {
    setErroCarga("");
    try {
      const r = await fetch("/api/integracoes/inter");
      if (!r.ok) { setErroCarga(await erroDaResposta(r, "Não foi possível carregar a integração.")); return; }
      aplicar(await r.json());
    } catch { setErroCarga("Sem conexão ao carregar a integração."); }
  }
  useEffect(() => {
    if (!aberto) return;
    setD(null); setErro(""); setTeste(null); setWebhookUrl("");
    void carregar();
  }, [aberto]);

  const contasInter = (d?.contas ?? []).filter((c) => c.codigoBanco === CODIGO_INTER);
  const alterado = !!d && (ambiente !== d.ambiente || clientId !== (d.clientId ?? "") || contaCorrente !== (d.contaCorrente ?? "")
    || contaId !== (d.contaBancariaId ?? "") || !!clientSecret || !!certificado || !!chavePrivada);

  function lerArquivo(e: React.ChangeEvent<HTMLInputElement>, set: (v: string) => void) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => set(typeof reader.result === "string" ? reader.result : "");
    reader.readAsText(file);
  }

  async function gravar(body: Record<string, unknown>): Promise<{ ok: boolean; dados?: any }> {
    setErro("");
    try {
      const res = await fetch("/api/integracoes/inter", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!res.ok) { setErro(await erroDaResposta(res, "Não foi possível salvar.")); return { ok: false }; }
      return { ok: true, dados: await res.json().catch(() => ({})) };
    } catch { setErro("Sem conexão. Tente de novo."); return { ok: false }; }
  }
  async function depoisDeGravar(r: { dados?: any }, aviso: string) {
    const pendente = r.dados && r.dados.registradoNoInter === false ? r.dados.registroPendente : null;
    toast(pendente ? `${aviso} Aviso de pagamento não registrado no banco: ${pendente}` : aviso, pendente ? "erro" : "sucesso");
    await carregar();
    onMudou();
  }

  async function salvar() {
    if (!d) return;
    setSalvando(true);
    const body: Record<string, unknown> = { ambiente, clientId, contaCorrente };
    // A conta de recebimento só vai quando mudou (a ligada hoje continua como está)
    if (contaId !== (d.contaBancariaId ?? "")) body.contaBancariaId = contaId || null;
    if (clientSecret) body.clientSecret = clientSecret;
    if (certificado) body.certificado = certificado;
    if (chavePrivada) body.chavePrivada = chavePrivada;
    const r = await gravar(body);
    setSalvando(false);
    if (r.ok) await depoisDeGravar(r, "Integração do Banco Inter salva.");
  }

  async function ligarDesligar(liga: boolean) {
    if (!liga && !(await confirmar({
      titulo: "Desligar o Banco Inter?",
      mensagem: "Os boletos param de sair por este banco até ligar de novo. As credenciais e o certificado ficam salvos.",
      perigo: true, confirmarTexto: "Desligar",
    }))) return;
    setSalvando(true);
    const r = await gravar({ ativo: liga });
    setSalvando(false);
    if (r.ok) await depoisDeGravar(r, liga ? "Banco Inter ligado." : "Banco Inter desligado.");
  }

  async function gerarAviso() {
    if (d?.temWebhookSecret && !(await confirmar({
      titulo: "Gerar novo endereço de aviso?",
      mensagem: "O endereço atual para de valer na hora. Com a integração ligada, o novo é registrado no banco.",
      perigo: true, confirmarTexto: "Gerar novo",
    }))) return;
    setGerando(true);
    const r = await gravar({ regerarWebhook: true });
    setGerando(false);
    if (!r.ok) return;
    if (r.dados?.webhookUrl) setWebhookUrl(r.dados.webhookUrl);
    await depoisDeGravar(r, "Endereço de aviso gerado.");
  }

  async function testar() {
    setTestando(true); setTeste(null);
    try {
      const res = await fetch("/api/integracoes/inter", { method: "POST" });
      setTeste(await res.json().catch(() => ({ ok: false, erro: "Resposta inválida." })));
    } catch { setTeste({ ok: false, erro: "Sem conexão. Tente de novo." }); }
    setTestando(false);
    await carregar();
    onMudou();
  }

  const s = d?.situacaoBanco;
  const rodape = d && podeEditar ? (
    <div className="flex items-center justify-between gap-2 w-full">
      <Button type="button" variant="secondary" loading={testando} disabled={alterado} onClick={testar} data-testar-inter>
        <Plug className="w-4 h-4" aria-hidden /> Testar conexão
      </Button>
      <div className="flex items-center gap-2">
        {d.ativo
          ? <Button type="button" variant="outline" className="text-atrasado" disabled={salvando} onClick={() => void ligarDesligar(false)} data-desligar-inter>Desligar</Button>
          : <Button type="button" variant="secondary" disabled={salvando || alterado} onClick={() => void ligarDesligar(true)} data-ligar-inter>Ligar</Button>}
        <Button type="button" loading={salvando} disabled={!alterado} onClick={salvar} data-salvar-inter>Salvar</Button>
      </div>
    </div>
  ) : undefined;

  return (
    <Drawer aberto={aberto} onFechar={onFechar} titulo="Banco Inter" rodape={rodape} alteracoesNaoSalvas={alterado} largura="w-full sm:max-w-xl">
      {erroCarga ? <ErroAoCarregar mensagem={erroCarga} onTentar={() => void carregar()} />
        : !d ? <p className="text-sm text-ink-subtle text-center py-8">Carregando…</p>
        : (
          <div className="space-y-6" data-gaveta-inter>
            <div className="flex items-center justify-between gap-3" data-situacao-banco={s?.codigo}>
              <div className="min-w-0">
                {s?.motivo && <p className={`text-sm ${s.codigo === "ERRO" ? "text-atrasado-texto" : "text-ink-muted"}`} data-motivo-situacao>{s.motivo}</p>}
                {s?.alerta && <p className="text-sm text-atencao-texto" data-alerta-situacao>{s.alerta}</p>}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {ambiente === "SANDBOX" && (
                  <span className="inline-flex items-center gap-1 bg-atencao-claro text-atencao-texto text-xs font-semibold px-2.5 py-1 rounded-full" data-aviso-sandbox>
                    <AlertTriangle className="w-3.5 h-3.5" aria-hidden /> Teste
                  </span>
                )}
                {s && <StatusPill tom={s.tom} tamanho="sm">{s.texto}</StatusPill>}
              </div>
            </div>

            {teste && (
              <p role="status" className={`text-sm rounded-lg px-3 py-2 ${teste.ok ? "bg-success-50 text-success-700" : "bg-atrasado-claro text-atrasado-texto"}`} data-resultado-teste>
                {teste.ok ? "Conexão com o banco funcionando." : `Falhou: ${teste.erro ?? "erro desconhecido"}`}
              </p>
            )}
            {erro && <p role="alert" className="text-sm bg-atrasado-claro text-atrasado-texto rounded-lg px-3 py-2" data-erro-inter>{erro}</p>}

            <fieldset disabled={!podeEditar} className="space-y-6 min-w-0">
              <FormSection title="Conexão" dica={DICA_SEGREDOS}>
                <FormGrid>
                  <FormField label="Ambiente">
                    <Select value={ambiente} onChange={(e) => setAmbiente(e.target.value as "SANDBOX" | "PRODUCAO")} data-ambiente>
                      <option value="SANDBOX">Teste</option>
                      <option value="PRODUCAO">Produção</option>
                    </Select>
                  </FormField>
                  <FormField label="Conta corrente no Inter" dica={DICA_CONTA_CORRENTE}>
                    <Input value={contaCorrente} onChange={(e) => setContaCorrente(e.target.value.replace(/\D/g, ""))} placeholder="Ex.: 123456789"
                      name="banco-numero-conta" inputMode="numeric" pattern="[0-9]*" autoComplete="off" data-1p-ignore data-lpignore="true" data-conta-corrente />
                  </FormField>
                </FormGrid>
                <FormField label="Client ID" dica={DICA_CREDENCIAIS}>
                  <Input value={clientId} onChange={(e) => setClientId(e.target.value)}
                    name="banco-id-aplicacao" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} data-1p-ignore data-lpignore="true" data-client-id />
                </FormField>
                <FormField label="Client Secret">
                  {trocandoSecret || !d.temClientSecret ? (
                    <Input type="password" value={clientSecret} onChange={(e) => setClientSecret(e.target.value)} placeholder={d.temClientSecret ? "Digite o novo" : ""}
                      name="banco-segredo-aplicacao" autoComplete="new-password" data-1p-ignore data-lpignore="true" data-client-secret />
                  ) : (
                    <div className="flex items-center justify-between gap-3 h-10">
                      <span className="text-sm text-ink-muted" data-secret-salvo>Salvo</span>
                      {podeEditar && <Button type="button" variant="ghost" onClick={() => setTrocandoSecret(true)} data-trocar-secret>Trocar</Button>}
                    </div>
                  )}
                </FormField>
              </FormSection>

              <FormSection title="Certificado">
                <div className="flex items-center justify-between gap-3" data-linha-certificado>
                  <div className="min-w-0 text-sm">
                    {certificado || chavePrivada
                      ? <span className="text-success-700" data-arquivos-novos>{[certificado && "Certificado", chavePrivada && "Chave"].filter(Boolean).join(" e ")} carregado{certificado && chavePrivada ? "s" : ""}. Salve para enviar.</span>
                      : d.certificadoValidoAte
                        ? <span className={d.certificadoTom === "atrasado" ? "text-atrasado-texto" : d.certificadoTom === "atencao" ? "text-atencao-texto" : "text-ink"} data-situacao-certificado={d.certificadoTom}>
                            Válido até {formatarData(d.certificadoValidoAte)}
                          </span>
                        : <span className="text-ink-muted">{d.temCertificado ? "Salvo" : "Nenhum enviado"}</span>}
                  </div>
                  {podeEditar && !trocandoCert && (d.temCertificado || d.temChavePrivada) && (
                    <Button type="button" variant="ghost" onClick={() => setTrocandoCert(true)} data-enviar-certificado>Trocar</Button>
                  )}
                </div>
                {(trocandoCert || !(d.temCertificado || d.temChavePrivada)) && (
                  <div className="flex flex-wrap gap-2">
                    <input ref={certRef} type="file" accept=".crt,.pem,.cer,.txt" onChange={(e) => lerArquivo(e, setCertificado)} className="hidden" data-arquivo-certificado />
                    <input ref={chaveRef} type="file" accept=".key,.pem,.txt" onChange={(e) => lerArquivo(e, setChavePrivada)} className="hidden" data-arquivo-chave />
                    <Button type="button" variant="secondary" onClick={() => certRef.current?.click()}><Upload className="w-4 h-4" aria-hidden /> Certificado (.crt)</Button>
                    <Button type="button" variant="secondary" onClick={() => chaveRef.current?.click()}><Upload className="w-4 h-4" aria-hidden /> Chave (.key)</Button>
                  </div>
                )}
              </FormSection>

              <FormSection title="Recebimento">
                <FormField label="Conta de recebimento" dica={DICA_CONTA_FRIVO}>
                  {contasInter.length ? (
                    <Select value={contaId} onChange={(e) => setContaId(e.target.value)} data-conta-frivo>
                      <option value="">Nenhuma</option>
                      {contasInter.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                    </Select>
                  ) : (
                    <div className="flex items-center justify-between gap-3 h-10" data-sem-conta-inter>
                      <span className="text-sm text-ink-muted">Nenhuma conta do Inter cadastrada</span>
                      <Link href="/financeiro/contas-financeiras" className="text-sm font-medium text-acento hover:text-acento-hover">Cadastrar conta</Link>
                    </div>
                  )}
                </FormField>
                <div className="flex items-center justify-between gap-3" data-linha-aviso-pagamento>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink flex items-center gap-1">Aviso de pagamento <Dica rotulo="Aviso de pagamento" texto={DICA_AVISO} /></p>
                    {/* Integração de antes desta tela: o aviso foi gerado, mas a data do registro no banco não era guardada */}
                    <p className={`text-sm ${d.temWebhookSecret ? "text-ink-muted" : "text-atencao-texto"}`} data-aviso-registrado={d.webhookRegistradoEm ? "sim" : d.temWebhookSecret ? "gerado" : "nao"}>
                      {d.webhookRegistradoEm ? `Registrado no banco em ${formatarData(d.webhookRegistradoEm)}` : d.temWebhookSecret ? "Gerado" : "Não gerado"}
                    </p>
                  </div>
                  {podeEditar && (
                    <Button type="button" variant="secondary" loading={gerando} disabled={alterado} onClick={gerarAviso} data-gerar-webhook>
                      {d.temWebhookSecret ? "Gerar novo" : "Gerar"}
                    </Button>
                  )}
                </div>
                {webhookUrl && (
                  <div className="bg-surface-alt rounded-lg p-3 space-y-1.5" data-webhook-url>
                    <p className="text-xs font-semibold text-ink-muted flex items-center gap-1">Endereço gerado <Dica rotulo="Endereço gerado" texto="Contém o segredo do aviso e não é mostrado de novo. Copie só se precisar cadastrar à mão no banco." /></p>
                    <code className="block text-xs break-all select-all">{webhookUrl}</code>
                    <button type="button" className="text-xs font-semibold text-acento hover:text-acento-hover"
                      onClick={() => (navigator.clipboard?.writeText(webhookUrl) ?? Promise.reject()).then(() => toast("Endereço copiado."), () => toast("Não foi possível copiar. Selecione e copie.", "erro"))}
                      data-copiar-webhook>Copiar</button>
                  </div>
                )}
              </FormSection>
            </fieldset>
            <EmissaoInter versao={`${d.ativo}|${d.ambiente}|${d.clientId}|${d.contaCorrente}`} alterado={alterado} />
            {!podeEditar && <SomenteLeitura />}
          </div>
        )}
    </Drawer>
  );
}

"use client";

import { confirmar, toast } from "@/components/ui/avisos";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Drawer } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { FormField, FormGrid, FormSection } from "@/components/ui/form-field";
import { StatusPill } from "@/components/ui/status-pill";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { Upload, Plug, AlertTriangle, Copy } from "lucide-react";
import { SomenteLeitura, erroDaResposta, usePodeGerenciarConfig } from "@/components/config/permissao-config";
import { ErroAoCarregar } from "@/components/cadastros/cadastro-padrao";
import { formatarData } from "@/lib/utils";
import type { SituacaoBanco } from "@/lib/bancos/registro";
import { proximoPassoItau } from "@/lib/bancos/itau-passos";

const DICA_AMBIENTE = "Em Teste, o Itaú confere cada boleto e não registra nada: o cliente não recebe cobrança. Em Produção, o boleto é registrado de verdade.";
const DICA_CREDENCIAIS = "O Client ID vem no e-mail de implantação do Itaú; o Client Secret vem na resposta do certificado.";
const DICA_CERTIFICADO = "O certificado da aplicação (.crt, vale 1 ano) e a chave gerada junto (.key), usados na conexão segura com o banco.";
const DICA_BENEFICIARIO = "A agência (4 números) e a conta PJ com o dígito em que a cobrança está contratada, e a carteira (109). Só números.";
const DICA_NOSSO_NUMERO = "O número de cada boleto na carteira, gerado pelo Frivo em sequência. Se a empresa já emitiu boletos no Itaú por outro sistema, comece acima do último usado.";
const DICA_CONTA_FRIVO = "A conta de Contas financeiras em que o dinheiro do boleto entra quando o banco confirma o pagamento.";
const DICA_SEGREDOS = "Os segredos, o certificado e a chave ficam cifrados por empresa e nunca voltam para a tela.";
const DICA_TOKEN = "O token temporário vem no e-mail do Itaú junto com o Client ID e vale 7 dias, uma vez só. O Frivo gera a chave e o pedido do certificado, envia ao Itaú e guarda cifrados o certificado, a chave e o Client Secret. O token não fica guardado.";
const DICA_PIX = "O boleto sai com o QR Pix: o cliente paga pelo código de barras ou pelo Pix, e a baixa é a mesma. É um serviço à parte do Itaú (Pix Bolecode): peça ao gerente para ativar na conta antes de ligar aqui.";
const DICA_CHAVE_PIX = "A chave Pix da empresa cadastrada na mesma conta do Itaú (CNPJ, e-mail, celular ou chave aleatória). Ela aparece no próprio QR do boleto.";
const DICA_AVISO = "Ao ligar em Produção, o Frivo registra no Itaú o aviso de pagamento: o boleto pago é baixado na hora. Sem ele, a conferência diária baixa.";

/** O passo a passo do certificado (guia oficial do Itaú), com os comandos prontos para copiar */
const CMD_CSR = 'openssl req -new -subj "/CN=SEU_CLIENT_ID/OU=EMPRESA/L=CIDADE/ST=UF/C=BR" -out itau.csr -nodes -sha512 -newkey rsa:2048 -keyout itau.key';
const CMD_ENVIO = 'curl -X POST https://sts.itau.com.br/seguranca/v1/certificado/solicitacao -H "Content-Type: text/plain" -H "Authorization: Bearer TOKEN_TEMPORARIO" --data-binary @itau.csr';

interface Leitura {
  emite: boolean; ativo: boolean; ambiente: "SANDBOX" | "PRODUCAO"; clientId: string; agencia: string; conta: string; carteira: string;
  temClientSecret: boolean; temCertificado: boolean; temChavePrivada: boolean;
  certificadoValidoAte: string | null; certificadoTom: "ok" | "atencao" | "atrasado" | null;
  contaBancariaId: string | null; situacaoBanco: SituacaoBanco; nossoNumeroProximo: number; avisoRegistradoEm: string | null;
  contas: { id: string; nome: string }[];
  pixNoBoleto: boolean; pixChave: string; certificadoPedidoEm: string | null;
  /** Banco simulado ligado (nada vai ao Itaú): o texto do aviso; null = Itaú de verdade */
  simulado: string | null;
}

const soDigitos = (v: string) => v.replace(/\D/g, "");

/**
 * Integrações bancárias › Itaú: a gaveta de configuração (modo, credenciais, certificado com o passo a passo,
 * beneficiário, nosso número e a conta de recebimento), no molde da do Inter: Testar conexão, Ligar/Desligar e Salvar.
 * Segredos nunca voltam: "Salvo" e Trocar.
 */
export function GavetaItau({ aberto, onFechar, onMudou }: { aberto: boolean; onFechar: () => void; onMudou: () => void }) {
  const podeEditar = usePodeGerenciarConfig();
  const [d, setD] = useState<Leitura | null>(null);
  const [erroCarga, setErroCarga] = useState("");
  const [ambiente, setAmbiente] = useState<"SANDBOX" | "PRODUCAO">("SANDBOX");
  const [clientId, setClientId] = useState("");
  const [agencia, setAgencia] = useState("");
  const [conta, setConta] = useState("");
  const [carteira, setCarteira] = useState("");
  const [nossoNumero, setNossoNumero] = useState("");
  const [testando, setTestando] = useState(false);
  const [teste, setTeste] = useState<{ ok: boolean; erro?: string } | null>(null);
  const [passos, setPassos] = useState(false);
  const [contaId, setContaId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [certificado, setCertificado] = useState("");
  const [chavePrivada, setChavePrivada] = useState("");
  const [trocandoSecret, setTrocandoSecret] = useState(false);
  const [trocandoCert, setTrocandoCert] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [pixNoBoleto, setPixNoBoleto] = useState(false);
  const [pixChave, setPixChave] = useState("");
  const [tokenTemporario, setTokenTemporario] = useState("");
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState("");
  /** O erro de gerar o certificado aparece junto do botão, no meio da gaveta */
  const [erroCertificado, setErroCertificado] = useState("");
  const certRef = useRef<HTMLInputElement>(null);
  const chaveRef = useRef<HTMLInputElement>(null);

  function aplicar(x: Leitura) {
    setD(x); setAmbiente(x.ambiente); setClientId(x.clientId ?? ""); setAgencia(x.agencia ?? ""); setConta(x.conta ?? ""); setCarteira(x.carteira ?? "");
    setNossoNumero(String(x.nossoNumeroProximo ?? 1));
    setPixNoBoleto(!!x.pixNoBoleto); setPixChave(x.pixChave ?? "");
    setContaId(x.contaBancariaId ?? ""); setClientSecret(""); setCertificado(""); setChavePrivada(""); setTrocandoSecret(false); setTrocandoCert(false);
  }
  async function carregar() {
    setErroCarga("");
    try {
      const r = await fetch("/api/integracoes/bancos/itau");
      if (!r.ok) { setErroCarga(await erroDaResposta(r, "Não foi possível carregar a integração.")); return null; }
      const x: Leitura = await r.json();
      aplicar(x);
      return x;
    } catch { setErroCarga("Sem conexão ao carregar a integração."); return null; }
  }
  useEffect(() => {
    if (!aberto) return;
    setD(null); setErro(""); setErroCertificado(""); setTokenTemporario(""); setTeste(null); setPassos(false);
    void carregar();
  }, [aberto]);

  const alterado = !!d && (ambiente !== d.ambiente || clientId !== (d.clientId ?? "") || agencia !== (d.agencia ?? "") || conta !== (d.conta ?? "")
    || carteira !== (d.carteira ?? "") || nossoNumero !== String(d.nossoNumeroProximo ?? 1) || contaId !== (d.contaBancariaId ?? "") || !!clientSecret || !!certificado || !!chavePrivada
    || pixNoBoleto !== !!d.pixNoBoleto || pixChave !== (d.pixChave ?? ""));
  // Gerar o certificado só sem outra mudança por salvar (a gaveta recarrega depois); o Client ID vai junto
  const alteradoAlemDoClientId = alterado && !(clientId !== (d?.clientId ?? "") && ambiente === d?.ambiente && agencia === (d?.agencia ?? "") && conta === (d?.conta ?? "")
    && carteira === (d?.carteira ?? "") && nossoNumero === String(d?.nossoNumeroProximo ?? 1) && contaId === (d?.contaBancariaId ?? "") && !clientSecret && !certificado && !chavePrivada
    && pixNoBoleto === !!d?.pixNoBoleto && pixChave === (d?.pixChave ?? ""));

  function lerArquivo(e: React.ChangeEvent<HTMLInputElement>, set: (v: string) => void) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => set(typeof reader.result === "string" ? reader.result : "");
    reader.readAsText(file);
  }

  async function gravar(body: Record<string, unknown>, aviso: string) {
    setSalvando(true); setErro("");
    try {
      const res = await fetch("/api/integracoes/bancos/itau", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!res.ok) { setErro(await erroDaResposta(res, "Não foi possível salvar.")); setSalvando(false); return; }
      const r = await res.json().catch(() => ({}));
      const pendente = r?.avisoRegistrado === false ? r.avisoPendente : null;
      toast(pendente ? `${aviso} Aviso de pagamento não registrado no Itaú: ${pendente}` : aviso, pendente ? "erro" : "sucesso");
      await carregar();
      onMudou();
    } catch { setErro("Sem conexão. Tente de novo."); }
    setSalvando(false);
  }

  async function salvar() {
    if (!d) return;
    const body: Record<string, unknown> = { ambiente, clientId, agencia, conta, carteira };
    const nn = Number(nossoNumero);
    if (nossoNumero !== String(d.nossoNumeroProximo ?? 1)) body.nossoNumeroProximo = Number.isFinite(nn) ? nn : 0;
    if (contaId !== (d.contaBancariaId ?? "")) body.contaBancariaId = contaId || null;
    if (clientSecret) body.clientSecret = clientSecret;
    if (certificado) body.certificado = certificado;
    if (chavePrivada) body.chavePrivada = chavePrivada;
    if (pixNoBoleto !== !!d.pixNoBoleto) body.pixNoBoleto = pixNoBoleto;
    if (pixChave !== (d.pixChave ?? "")) body.pixChave = pixChave || null;
    await gravar(body, "Integração do Itaú salva.");
  }

  async function gerarCertificado() {
    setGerando(true); setErro(""); setErroCertificado("");
    try {
      const res = await fetch("/api/integracoes/bancos/itau/certificado", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clientId, tokenTemporario }) });
      if (!res.ok) { setErroCertificado(await erroDaResposta(res, "O certificado não foi gerado.")); setGerando(false); return; }
      const r = await res.json().catch(() => ({}));
      setTokenTemporario("");
      const x = await carregar();
      toast(`Certificado gerado e salvo${r?.validoAte ? `, válido até ${formatarData(r.validoAte)}` : ""}.${x?.temClientSecret ? " O Client Secret veio junto e também ficou salvo." : ""}`, "sucesso");
      onMudou();
    } catch { setErroCertificado("Sem conexão. Feche e abra a gaveta para ver se o certificado foi salvo antes de tentar de novo."); }
    setGerando(false);
  }

  async function ligarDesligar(liga: boolean) {
    if (!liga && !(await confirmar({
      titulo: "Desligar o Itaú?",
      mensagem: "Os boletos param de sair por este banco até ligar de novo. As credenciais e o certificado ficam salvos.",
      perigo: true, confirmarTexto: "Desligar",
    }))) return;
    await gravar({ ativo: liga }, liga ? "Itaú ligado." : "Itaú desligado.");
  }

  async function testar() {
    setTestando(true); setTeste(null);
    try {
      const res = await fetch("/api/integracoes/bancos/itau", { method: "POST" });
      setTeste(await res.json().catch(() => ({ ok: false, erro: "Resposta inválida." })));
    } catch { setTeste({ ok: false, erro: "Sem conexão. Tente de novo." }); }
    setTestando(false);
    await carregar();
    onMudou();
  }

  function copiar(t: string) {
    void navigator.clipboard?.writeText(t).then(() => toast("Comando copiado.", "sucesso"), () => toast("Não foi possível copiar.", "erro"));
  }

  const s = d?.situacaoBanco;
  const passo = d && podeEditar ? proximoPassoItau(d) : null;
  const rodape = d && podeEditar ? (
    <div className="flex items-center justify-between gap-2 w-full">
      <Button type="button" variant="secondary" loading={testando} disabled={alterado || (s?.codigo === "PENDENTE" && s.motivo !== "Desligado")} onClick={testar} data-testar-itau>
        <Plug className="w-4 h-4" aria-hidden /> Testar conexão
      </Button>
      <div className="flex items-center gap-2">
        {d.ativo
          ? <Button type="button" variant="outline" className="text-atrasado" disabled={salvando} onClick={() => void ligarDesligar(false)} data-desligar-itau>Desligar</Button>
          : <Button type="button" variant="secondary" disabled={salvando || alterado} onClick={() => void ligarDesligar(true)} data-ligar-itau>Ligar</Button>}
        <Button type="button" loading={salvando} disabled={!alterado} onClick={salvar} data-salvar-itau>Salvar</Button>
      </div>
    </div>
  ) : undefined;

  return (
    <Drawer aberto={aberto} onFechar={onFechar} titulo="Itaú" rodape={rodape} alteracoesNaoSalvas={alterado} largura="w-full sm:max-w-xl">
      {erroCarga ? <ErroAoCarregar mensagem={erroCarga} onTentar={() => void carregar()} />
        : !d ? <p className="text-sm text-ink-subtle text-center py-8">Carregando…</p>
        : (
          <div className="space-y-6" data-gaveta-itau>
            <div className="flex items-center justify-between gap-3" data-situacao-banco={s?.codigo}>
              <div className="min-w-0">
                {s?.motivo && !(passo && s.codigo === "PENDENTE" && s.motivo !== "Desligado") && (
                  <p className={`text-sm flex items-center gap-1 ${s.codigo === "ERRO" ? "text-atrasado-texto" : "text-ink-muted"}`} data-motivo-situacao>
                    {s.motivo}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {ambiente === "SANDBOX" && (
                  <span className="inline-flex items-center gap-1 bg-atencao-claro text-atencao-texto text-xs font-semibold px-2.5 py-1 rounded-full" data-aviso-sandbox>
                    <AlertTriangle className="w-3.5 h-3.5" aria-hidden /> Modo teste
                  </span>
                )}
                {s && <StatusPill tom={s.tom} tamanho="sm">{s.texto}</StatusPill>}
              </div>
            </div>

            {passo && (
              <p className="text-sm rounded-lg px-3 py-2 bg-surface-alt text-ink" data-proximo-passo><strong className="font-semibold">Próximo passo:</strong> {passo}</p>
            )}
            {d.simulado && (
              <p className="text-sm rounded-lg px-3 py-2 bg-previsto-claro text-previsto-texto" data-aviso-simulado>{d.simulado}</p>
            )}
            {teste && (
              <p role="status" className={`text-sm rounded-lg px-3 py-2 ${teste.ok ? "bg-success-50 text-success-700" : "bg-atrasado-claro text-atrasado-texto"}`} data-resultado-teste>
                {teste.ok ? "Conexão com o Itaú funcionando." : `Falhou: ${teste.erro ?? "erro desconhecido"}`}
              </p>
            )}
            {erro && <p role="alert" className="text-sm bg-atrasado-claro text-atrasado-texto rounded-lg px-3 py-2" data-erro-itau>{erro}</p>}

            <fieldset disabled={!podeEditar} className="space-y-6 min-w-0">
              <FormSection title="Conexão" dica={DICA_SEGREDOS}>
                <FormField label="Modo" dica={DICA_AMBIENTE}>
                  <Select value={ambiente} onChange={(e) => setAmbiente(e.target.value as "SANDBOX" | "PRODUCAO")} data-ambiente>
                    <option value="SANDBOX">Teste (o banco confere e não registra)</option>
                    <option value="PRODUCAO">Produção</option>
                  </Select>
                </FormField>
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

              <FormSection title="Certificado" dica={DICA_CERTIFICADO}>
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
                  <div className="space-y-2 rounded-lg border border-surface-border p-3" data-gerar-certificado>
                    <FormField label="Token temporário" dica={DICA_TOKEN}>
                      <Input type="password" value={tokenTemporario} onChange={(e) => setTokenTemporario(e.target.value)} placeholder="Cole o token do e-mail do Itaú"
                        name="banco-token-temporario" autoComplete="new-password" data-1p-ignore data-lpignore="true" data-token-temporario />
                    </FormField>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs text-ink-muted" data-dica-gerar>
                        {!clientId.trim() ? "Preencha o Client ID acima." : alteradoAlemDoClientId ? "Salve as outras mudanças antes de gerar." : "O Frivo gera a chave, pede o certificado e salva tudo cifrado."}
                      </span>
                      <Button type="button" loading={gerando} disabled={!clientId.trim() || tokenTemporario.trim().length < 8 || alteradoAlemDoClientId || salvando}
                        onClick={() => void gerarCertificado()} data-gerar-certificado-itau>
                        Gerar certificado
                      </Button>
                    </div>
                    {erroCertificado && <p role="alert" className="text-sm bg-atrasado-claro text-atrasado-texto rounded-lg px-3 py-2" data-erro-certificado>{erroCertificado}</p>}
                  </div>
                )}
                {(trocandoCert || !(d.temCertificado || d.temChavePrivada)) && (
                  <div className="text-sm" data-passos-certificado>
                    <button type="button" className="font-medium text-acento hover:text-acento-hover" aria-expanded={passos} onClick={() => setPassos((v) => !v)} data-abrir-passos>
                      Ou gere no computador e envie os arquivos
                    </button>
                    {passos && (
                      <ol className="mt-2 space-y-2 list-decimal pl-5 text-ink-muted" data-lista-passos>
                        <li>Pegue no e-mail do Itaú o Client ID e o token temporário (vale 7 dias).</li>
                        <li>
                          No computador, gere a chave e o pedido, trocando SEU_CLIENT_ID, EMPRESA, CIDADE e UF:
                          <Comando texto={CMD_CSR} onCopiar={copiar} />
                        </li>
                        <li>
                          Envie o pedido com o token temporário:
                          <Comando texto={CMD_ENVIO} onCopiar={copiar} />
                        </li>
                        <li>A resposta traz o Client Secret na primeira linha e o certificado depois: salve o certificado como itau.crt.</li>
                        <li>Envie aqui o itau.crt e o itau.key e cole o Client Secret.</li>
                      </ol>
                    )}
                  </div>
                )}
                {(trocandoCert || !(d.temCertificado || d.temChavePrivada)) && (
                  <div className="flex flex-wrap gap-2">
                    <input ref={certRef} type="file" accept=".crt,.pem,.cer,.txt" onChange={(e) => lerArquivo(e, setCertificado)} className="hidden" data-arquivo-certificado />
                    <input ref={chaveRef} type="file" accept=".key,.pem,.txt" onChange={(e) => lerArquivo(e, setChavePrivada)} className="hidden" data-arquivo-chave />
                    <Button type="button" variant="secondary" onClick={() => certRef.current?.click()}><Upload className="w-4 h-4" aria-hidden /> Certificado (.crt)</Button>
                    <Button type="button" variant="secondary" onClick={() => chaveRef.current?.click()}><Upload className="w-4 h-4" aria-hidden /> Chave (.key)</Button>
                  </div>
                )}
              </FormSection>

              <FormSection title="Beneficiário" dica={DICA_BENEFICIARIO}>
                <FormGrid cols={3}>
                  <FormField label="Agência">
                    <Input value={agencia} onChange={(e) => setAgencia(soDigitos(e.target.value))} inputMode="numeric" maxLength={10}
                      name="banco-agencia" autoComplete="off" data-1p-ignore data-lpignore="true" data-agencia />
                  </FormField>
                  <FormField label="Conta com dígito">
                    <Input value={conta} onChange={(e) => setConta(soDigitos(e.target.value))} inputMode="numeric" maxLength={20}
                      name="banco-numero-conta" autoComplete="off" data-1p-ignore data-lpignore="true" data-conta-banco />
                  </FormField>
                  <FormField label="Carteira">
                    <Input value={carteira} onChange={(e) => setCarteira(soDigitos(e.target.value))} inputMode="numeric" maxLength={10} placeholder="Ex.: 109"
                      name="banco-carteira" autoComplete="off" data-1p-ignore data-lpignore="true" data-carteira />
                  </FormField>
                </FormGrid>
                <FormField label="Próximo nosso número" dica={DICA_NOSSO_NUMERO}>
                  <Input value={nossoNumero} onChange={(e) => setNossoNumero(soDigitos(e.target.value).slice(0, 8))} inputMode="numeric" maxLength={8}
                    name="banco-nosso-numero" autoComplete="off" data-1p-ignore data-lpignore="true" data-nosso-numero className="max-w-[12rem]" />
                </FormField>
              </FormSection>

              <FormSection title="Recebimento">
                <FormField label="Conta de recebimento" dica={DICA_CONTA_FRIVO}>
                  {d.contas.length ? (
                    <Select value={contaId} onChange={(e) => setContaId(e.target.value)} data-conta-frivo>
                      <option value="">Nenhuma</option>
                      {d.contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                    </Select>
                  ) : (
                    <div className="flex items-center justify-between gap-3 h-10" data-sem-conta-banco>
                      <span className="text-sm text-ink-muted">Nenhuma conta do Itaú cadastrada</span>
                      <Link href="/financeiro/contas-financeiras" className="text-sm font-medium text-acento hover:text-acento-hover">Cadastrar conta</Link>
                    </div>
                  )}
                </FormField>
                <ToggleSwitch checked={pixNoBoleto} onChange={setPixNoBoleto} label="Pix no boleto" dica={DICA_PIX} disabled={!podeEditar} />
                {pixNoBoleto && (
                  <FormField label="Chave PIX" dica={DICA_CHAVE_PIX}>
                    <Input value={pixChave} onChange={(e) => setPixChave(e.target.value)} placeholder="CNPJ, e-mail, celular ou chave aleatória" maxLength={77}
                      name="banco-chave-pix" autoComplete="off" data-1p-ignore data-lpignore="true" data-chave-pix />
                  </FormField>
                )}
                {d.ativo && d.ambiente === "PRODUCAO" && (
                  <FormField label="Aviso de pagamento" dica={DICA_AVISO}>
                    <p className="text-sm h-10 flex items-center" data-aviso-itau={d.avisoRegistradoEm ? "registrado" : "pendente"}>
                      {d.avisoRegistradoEm
                        ? <span className="text-ink">Registrado no Itaú em {formatarData(d.avisoRegistradoEm)}</span>
                        : <span className="text-atencao-texto">Não registrado: os pagos são baixados na conferência diária</span>}
                    </p>
                  </FormField>
                )}
              </FormSection>
            </fieldset>
            {!podeEditar && <SomenteLeitura />}
          </div>
        )}
    </Drawer>
  );
}

/** Um comando do passo a passo, com o botão de copiar */
function Comando({ texto, onCopiar }: { texto: string; onCopiar: (t: string) => void }) {
  return (
    <div className="mt-1 flex items-start gap-2 rounded-lg bg-surface-alt border border-surface-border px-2.5 py-2" data-comando>
      <code className="flex-1 min-w-0 break-all text-xs text-ink font-mono">{texto}</code>
      <button type="button" onClick={() => onCopiar(texto)} className="shrink-0 text-ink-subtle hover:text-ink" aria-label="Copiar comando" title="Copiar">
        <Copy className="w-4 h-4" aria-hidden />
      </button>
    </div>
  );
}

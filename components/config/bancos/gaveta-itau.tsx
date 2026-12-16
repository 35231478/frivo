"use client";

import { toast } from "@/components/ui/avisos";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Drawer } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Dica } from "@/components/ui/dica";
import { FormField, FormGrid, FormSection } from "@/components/ui/form-field";
import { StatusPill } from "@/components/ui/status-pill";
import { Upload, AlertTriangle } from "lucide-react";
import { SomenteLeitura, erroDaResposta, usePodeGerenciarConfig } from "@/components/config/permissao-config";
import { ErroAoCarregar } from "@/components/cadastros/cadastro-padrao";
import { formatarData } from "@/lib/utils";
import type { SituacaoBanco } from "@/lib/bancos/registro";

const DICA_CREDENCIAIS = "No portal de desenvolvedores do Itaú, crie a aplicação de Cobrança (boleto com Pix) e copie o Client ID e o Client Secret. Teste em Sandbox antes de Produção.";
const DICA_CERTIFICADO = "O certificado dinâmico da aplicação e a chave gerada junto, usados na conexão segura com o banco.";
const DICA_BENEFICIARIO = "A agência e a conta PJ do Itaú em que a cobrança está contratada, e a carteira de cobrança (ex.: 109). Só números.";
const DICA_CONTA_FRIVO = "A conta de Contas financeiras em que o dinheiro do boleto entra quando o banco confirma o pagamento.";
const DICA_SEGREDOS = "Os segredos, o certificado e a chave ficam cifrados por empresa e nunca voltam para a tela.";
const DICA_EM_BREVE = "A configuração fica salva. Os boletos continuam saindo pelo banco ligado até a emissão pelo Itaú ser liberada.";

interface Leitura {
  emite: boolean; ativo: boolean; ambiente: "SANDBOX" | "PRODUCAO"; clientId: string; agencia: string; conta: string; carteira: string;
  temClientSecret: boolean; temCertificado: boolean; temChavePrivada: boolean;
  certificadoValidoAte: string | null; certificadoTom: "ok" | "atencao" | "atrasado" | null;
  contaBancariaId: string | null; situacaoBanco: SituacaoBanco;
  contas: { id: string; nome: string }[];
}

const soDigitos = (v: string) => v.replace(/\D/g, "");

/**
 * Integrações bancárias › Itaú: a gaveta de configuração (ambiente, credenciais, certificado, beneficiário e a conta
 * de recebimento), no molde da do Inter. Enquanto a emissão pelo Itaú não é liberada, não há Ligar nem Testar
 * conexão: só salvar. Segredos nunca voltam: "Salvo" e Trocar.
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
  const [contaId, setContaId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [certificado, setCertificado] = useState("");
  const [chavePrivada, setChavePrivada] = useState("");
  const [trocandoSecret, setTrocandoSecret] = useState(false);
  const [trocandoCert, setTrocandoCert] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const certRef = useRef<HTMLInputElement>(null);
  const chaveRef = useRef<HTMLInputElement>(null);

  function aplicar(x: Leitura) {
    setD(x); setAmbiente(x.ambiente); setClientId(x.clientId ?? ""); setAgencia(x.agencia ?? ""); setConta(x.conta ?? ""); setCarteira(x.carteira ?? "");
    setContaId(x.contaBancariaId ?? ""); setClientSecret(""); setCertificado(""); setChavePrivada(""); setTrocandoSecret(false); setTrocandoCert(false);
  }
  async function carregar() {
    setErroCarga("");
    try {
      const r = await fetch("/api/integracoes/bancos/itau");
      if (!r.ok) { setErroCarga(await erroDaResposta(r, "Não foi possível carregar a integração.")); return; }
      aplicar(await r.json());
    } catch { setErroCarga("Sem conexão ao carregar a integração."); }
  }
  useEffect(() => {
    if (!aberto) return;
    setD(null); setErro("");
    void carregar();
  }, [aberto]);

  const alterado = !!d && (ambiente !== d.ambiente || clientId !== (d.clientId ?? "") || agencia !== (d.agencia ?? "") || conta !== (d.conta ?? "")
    || carteira !== (d.carteira ?? "") || contaId !== (d.contaBancariaId ?? "") || !!clientSecret || !!certificado || !!chavePrivada);

  function lerArquivo(e: React.ChangeEvent<HTMLInputElement>, set: (v: string) => void) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => set(typeof reader.result === "string" ? reader.result : "");
    reader.readAsText(file);
  }

  async function salvar() {
    if (!d) return;
    setSalvando(true); setErro("");
    const body: Record<string, unknown> = { ambiente, clientId, agencia, conta, carteira };
    if (contaId !== (d.contaBancariaId ?? "")) body.contaBancariaId = contaId || null;
    if (clientSecret) body.clientSecret = clientSecret;
    if (certificado) body.certificado = certificado;
    if (chavePrivada) body.chavePrivada = chavePrivada;
    try {
      const res = await fetch("/api/integracoes/bancos/itau", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!res.ok) { setErro(await erroDaResposta(res, "Não foi possível salvar.")); setSalvando(false); return; }
      toast("Integração do Itaú salva.", "sucesso");
      await carregar();
      onMudou();
    } catch { setErro("Sem conexão. Tente de novo."); }
    setSalvando(false);
  }

  const s = d?.situacaoBanco;
  const rodape = d && podeEditar ? (
    <div className="flex items-center justify-end gap-2 w-full">
      <Button type="button" loading={salvando} disabled={!alterado} onClick={salvar} data-salvar-itau>Salvar</Button>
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
                {s?.motivo && (
                  <p className={`text-sm flex items-center gap-1 ${s.codigo === "ERRO" ? "text-atrasado-texto" : "text-ink-muted"}`} data-motivo-situacao>
                    {s.motivo}{s.codigo === "AGUARDANDO" && <Dica rotulo="Emissão em breve" texto={DICA_EM_BREVE} />}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {ambiente === "SANDBOX" && (
                  <span className="inline-flex items-center gap-1 bg-atencao-claro text-atencao-texto text-xs font-semibold px-2.5 py-1 rounded-full" data-aviso-sandbox>
                    <AlertTriangle className="w-3.5 h-3.5" aria-hidden /> Sandbox
                  </span>
                )}
                {s && <StatusPill tom={s.tom} tamanho="sm">{s.texto}</StatusPill>}
              </div>
            </div>

            {erro && <p role="alert" className="text-sm bg-atrasado-claro text-atrasado-texto rounded-lg px-3 py-2" data-erro-itau>{erro}</p>}

            <fieldset disabled={!podeEditar} className="space-y-6 min-w-0">
              <FormSection title="Conexão" dica={DICA_SEGREDOS}>
                <FormField label="Ambiente">
                  <Select value={ambiente} onChange={(e) => setAmbiente(e.target.value as "SANDBOX" | "PRODUCAO")} data-ambiente>
                    <option value="SANDBOX">Sandbox (testes)</option>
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
              </FormSection>
            </fieldset>
            {!podeEditar && <SomenteLeitura />}
          </div>
        )}
    </Drawer>
  );
}

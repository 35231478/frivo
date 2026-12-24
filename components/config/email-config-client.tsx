"use client";

import { useGravarConfig } from "@/lib/ao-mesmo-tempo/gravar";
import { VoltarAoPadrao } from "@/components/config/voltar-ao-padrao";
import { PADRAO_AVISOS_EMAIL } from "@/lib/config/padroes";
import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { Mail, CheckCircle2, XCircle, Send, FileText, Trash2 } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { confirmar, toast } from "@/components/ui/avisos";
import { SomenteLeitura, erroDaResposta, usePodeGerenciarConfig } from "@/components/config/permissao-config";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import { plural } from "@/lib/texto/plural";

// D5 (Edione, 07/12): só as notificações que o sistema envia de verdade. Relatório/medição ao gerar, lembrete de
// vencimento, cobrança vencida, OS aberta e contrato para assinatura saíram da tela (as colunas ficam no banco).
// CF-06 (Edione, 17/12): "OS concluída" também saiu: o envio do relatório ao concluir é uma escolha só, em Envio do relatório.
// "Orçamento enviado" também saiu (24/12): quem envia escolhe o canal no próprio orçamento, e a opção não mudava nada.
const NOTIFS: { key: string; label: string; desc: string }[] = [
  { key: "notifBoletoEmitido", label: "Enviar boleto ao emitir", desc: "Envia o boleto por e-mail no momento da emissão." },
  { key: "notifConfirmacaoPagamento", label: "Confirmação de pagamento", desc: "Enviado quando a conta é quitada, com recebimento de até 5 dias atrás. Várias contas do mesmo cliente saem em um e-mail. Conta importada por planilha não avisa." },
];

const LEMBRETES_ORC: { key: string; label: string; desc: string }[] = [
  { key: "lembreteOrcNaoRespondido", label: "Orçamento não respondido", desc: "Enviado sem resposta do cliente, a cada prazo configurado, até o máximo de lembretes." },
  { key: "lembreteOrcVencendo", label: "Orçamento vencendo", desc: "Enviado uma vez, com a antecedência configurada antes do fim da validade." },
  { key: "lembreteOrcVencido", label: "Orçamento vencido", desc: "Enviado uma vez, quando a validade vence sem resposta." },
  { key: "lembreteOrcAprovadoSemOs", label: "Aprovado sem OS gerada", desc: "Enviado a cada prazo configurado sem OS vinculada ao orçamento aprovado." },
];

const COMO_CONFIGURAR = "Em resend.com, gere uma API Key com acesso total (Full access) e verifique o domínio (registros SPF e DKIM no DNS). Use um remetente desse domínio, cole a chave aqui, ative e teste. A chave só de envio também envia, mas não mostra o e-mail de cobrança devolvido.";

/** O que a tela grava: sem as colunas do sistema */
function paraGravar({ temApiKey: _tem, id: _id, empresaId: _emp, criadoEm: _criado, atualizadoEm: _atual, apiKey: _chave, ...c }: Record<string, any>): Record<string, unknown> { return c; }

/**
 * Configurações › E-mails automáticos: servidor de envio (Resend), notificações e lembretes. Só quem tem
 * Configurações › gerenciar grava e testa (o servidor recusa de qualquer jeito); sem ela, a tela é só
 * leitura. A chave da API nunca volta do servidor: o campo só troca a que está guardada.
 */
export function EmailConfigClient() {
  const podeEditar = usePodeGerenciarConfig();
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [testando, setTestando] = useState(false);
  const [resultado, setResultado] = useState<{ ok: boolean; erro?: string } | null>(null);
  const [msg, setMsg] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [temApiKey, setTemApiKey] = useState(false);
  const [removendo, setRemovendo] = useState(false);
  const [c, setC] = useState<Record<string, any>>({
    ativo: false, remetente: "", nomeRemetente: "", replyTo: "",
    diasLembreteOrcamento: 3, diasLembreteOrcamentoVencendo: 3, diasAposAprovacaoSemOs: 5, maxLembretesOrcamento: 3, pararSeVisualizado: true,
  });
  const set = (k: string, v: any) => setC((p) => ({ ...p, [k]: v }));

  // Erro de leitura: a tela não abre o formulário com os padrões (o Salvar gravaria por cima do que está guardado).
  const [erroLeitura, setErroLeitura] = useState("");
  const [lido, setLido] = useState(false);

  const gravar = useGravarConfig("/api/email/config", paraGravar(c), { pronto: lido });

  const carregar = useCallback(async () => {
    setCarregando(true); setErroLeitura("");
    try {
      const r = await fetch("/api/email/config");
      if (!r.ok) { setErroLeitura(await erroDaResposta(r, "Não foi possível carregar a configuração de e-mail. Tente de novo.")); return; }
      const d = await r.json();
      setTemApiKey(!!d.temApiKey); setC((p) => ({ ...p, ...d })); setLido(true);
    } catch { setErroLeitura("Sem conexão. Tente de novo."); } finally { setCarregando(false); }
  }, []);

  useEffect(() => { void carregar(); }, [carregar]);

  async function salvar() {
    setSalvando(true); setMsg("");
    const body = { ...paraGravar(c), ...(apiKey && { apiKey }) };
    try {
      const res = await gravar(body);
      if (!res.ok) { setMsg(await erroDaResposta(res, "Não foi possível salvar. Tente de novo.")); return; }
      toast("Configuração de e-mail salva.");
      if (apiKey) { setTemApiKey(true); setApiKey(""); }
    } catch { setMsg("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  /** Remove a chave guardada na hora (o campo vazio quer dizer "manter a atual"); o que está preenchido na tela fica */
  async function removerChave() {
    if (!(await confirmar({
      titulo: "Remover a chave do Resend?",
      mensagem: "Nenhum e-mail automático sai até uma nova chave ser salva. O remetente e os avisos ficam como estão.",
      perigo: true, confirmarTexto: "Remover chave",
    }))) return;
    setRemovendo(true); setMsg("");
    try {
      const res = await fetch("/api/email/config", { method: "DELETE" });
      if (!res.ok) { setMsg(await erroDaResposta(res, "Não foi possível remover a chave. Tente de novo.")); return; }
      setTemApiKey(false); setApiKey(""); setResultado(null);
      toast("Chave do Resend removida.");
    } catch { setMsg("Sem conexão. Tente de novo."); } finally { setRemovendo(false); }
  }

  async function testar() {
    setTestando(true); setResultado(null);
    try { const res = await fetch("/api/email/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }); setResultado(await res.json()); }
    catch { setResultado({ ok: false, erro: "Sem conexão. Tente de novo." }); } finally { setTestando(false); }
  }

  if (carregando) return <p className="text-sm text-ink-subtle text-center py-8">Carregando…</p>;
  if (erroLeitura) {
    return (
      <div className="flex flex-col items-center gap-3 py-8 text-center" data-email-config-erro>
        <p className="flex items-start gap-2 text-sm text-atrasado-texto"><XCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden /> {erroLeitura}</p>
        <Button type="button" variant="secondary" onClick={() => void carregar()} data-tentar-de-novo>Tentar de novo</Button>
      </div>
    );
  }

  return (
    <div className="space-y-8" data-email-config>
      <fieldset disabled={!podeEditar} className="space-y-8 min-w-0">
      {/* Servidor */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Mail className="w-5 h-5 text-primary-600" aria-hidden /><h2 className="section-title">Remetente</h2>
        </div>
        <ToggleSwitch checked={!!c.ativo} onChange={(v) => set("ativo", v)} label="E-mails ativos" dica="Inativo, nenhum e-mail sai pelo sistema: avisos, documentos enviados pelos botões, convites e recuperação de senha." />
        {(!c.ativo || !temApiKey) && (
          <p className="text-sm text-atencao-texto" role="status" data-email-inativo>Sem envio de e-mail, a recuperação de senha e os convites também não saem.</p>
        )}
        <FormGrid>
          <FormField label="E-mail remetente"><Input value={c.remetente ?? ""} onChange={(e) => set("remetente", e.target.value)} placeholder="contato@suaempresa.com.br" /></FormField>
        </FormGrid>
        <FormGrid>
          <FormField label="Nome remetente" dica="Quem o cliente vê como remetente. Em branco, vale o nome da empresa."><Input value={c.nomeRemetente ?? ""} onChange={(e) => set("nomeRemetente", e.target.value)} placeholder="Sua Empresa" /></FormField>
          <FormField label="E-mail de resposta"><Input value={c.replyTo ?? ""} onChange={(e) => set("replyTo", e.target.value)} placeholder="financeiro@suaempresa.com.br" /></FormField>
        </FormGrid>
        <details className="rounded-lg border border-surface-border px-4 py-3" open={!temApiKey || !!resultado || undefined} data-email-avancado>
          <summary className="cursor-pointer select-none text-sm font-semibold text-acento">Avançado: conexão de envio</summary>
          <div className="space-y-4 pt-4">
            <FormField label="Chave do Resend (API Key)" dica={COMO_CONFIGURAR} hint={temApiKey ? "Deixe em branco para manter a atual" : undefined}>
            <Input type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={temApiKey ? "••••••••" : "re_..."} />
          </FormField>
        {resultado && (
          <div className={`flex items-center gap-2 text-sm rounded-lg px-3 py-2 ${resultado.ok ? "bg-success-50 text-success-700" : "bg-atrasado-claro text-atrasado-texto"}`}>
            {resultado.ok ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
            {resultado.ok ? "E-mail de teste enviado. Confira a caixa de entrada." : `Falha: ${resultado.erro}`}
          </div>
        )}
        {podeEditar && (
          <div className="flex items-center gap-x-3 gap-y-1 flex-wrap">
            <Button type="button" variant="secondary" loading={testando} onClick={testar} data-testar-email><Send className="w-4 h-4" aria-hidden /> Testar configuração</Button>
            {temApiKey && <Button type="button" variant="secondary" loading={removendo} onClick={() => void removerChave()} data-remover-chave-email><Trash2 className="w-4 h-4" aria-hidden /> Remover chave</Button>}
            {/* O teste usa a configuração gravada (lib/email.ts enviarEmailTeste), não os campos acima */}
            <p className="text-xs text-ink-muted" data-aviso-testar-email>O teste usa a configuração salva. Salve antes de testar.</p>
          </div>
        )}
          </div>
        </details>
      </section>

      {/* Notificações automáticas */}
      <section className="space-y-1 border-t border-surface-border pt-6">
        <h2 className="section-title mb-2">Avisos automáticos ao cliente</h2>
        <div className="divide-y divide-surface-border">
          {NOTIFS.map((n) => <ToggleSwitch key={n.key} checked={!!c[n.key]} onChange={(v) => set(n.key, v)} label={n.label} dica={n.desc} />)}
        </div>
        <p className="text-sm text-ink-muted pt-2" data-link-envio-relatorio>
          O relatório ao concluir a OS fica em{" "}
          <Link href={hrefSecaoConfig("envio-relatorio")} scroll={false} className="font-semibold text-primary-600 hover:text-primary-700">Envio do relatório</Link>.
        </p>
      </section>

      {/* Lembretes de orçamentos */}
      <section className="space-y-1 border-t border-surface-border pt-6">
        <h2 className="section-title mb-2">Lembretes de orçamentos</h2>
        <div className="divide-y divide-surface-border">
          {LEMBRETES_ORC.map((n) => <ToggleSwitch key={n.key} checked={!!c[n.key]} onChange={(v) => set(n.key, v)} label={n.label} dica={n.desc} />)}
          <ToggleSwitch checked={!!c.pararSeVisualizado} onChange={(v) => set("pararSeVisualizado", v)} label="Parar se o cliente visualizou" dica="Os lembretes deixam de ser enviados quando o cliente abre o orçamento." />
        </div>
        <FormGrid cols={3}>
          <FormField label="Não respondido (dias após envio)">
            <Select value={String(c.diasLembreteOrcamento ?? 3)} onChange={(e) => set("diasLembreteOrcamento", Number(e.target.value))}>{[1, 2, 3, 5, 7].map((d) => <option key={d} value={d}>{plural(d, "dia", "dias")}</option>)}</Select>
          </FormField>
          <FormField label="Vencendo (dias antes)" dica="Também define a partir de quando Orçamentos, Pendências e o sino mostram o orçamento como vencendo, mesmo com os e-mails desligados.">
            <Select value={String(c.diasLembreteOrcamentoVencendo ?? 3)} onChange={(e) => set("diasLembreteOrcamentoVencendo", Number(e.target.value))}>{[1, 2, 3, 5, 7].map((d) => <option key={d} value={d}>{plural(d, "dia", "dias")}</option>)}</Select>
          </FormField>
          <FormField label="Aprovado sem OS (dias após)">
            <Select value={String(c.diasAposAprovacaoSemOs ?? 5)} onChange={(e) => set("diasAposAprovacaoSemOs", Number(e.target.value))}>{[1, 3, 5, 7].map((d) => <option key={d} value={d}>{plural(d, "dia", "dias")}</option>)}</Select>
          </FormField>
          <FormField label="Máximo de lembretes por orçamento" dica="Soma os quatro tipos. Atingido o máximo, nenhum outro lembrete sai para o orçamento, nem o de vencido.">
            <Select value={String(c.maxLembretesOrcamento ?? 3)} onChange={(e) => set("maxLembretesOrcamento", Number(e.target.value))}>{[1, 2, 3].map((d) => <option key={d} value={d}>{d}</option>)}</Select>
          </FormField>
        </FormGrid>
      </section>

      </fieldset>

      {msg && <div role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-4 py-3" data-erro-email>{msg}</div>}
      <div className="flex items-center justify-between gap-3 flex-wrap pt-4 border-t border-surface-border">
        <Link href={hrefSecaoConfig("email-templates")} scroll={false} className="inline-flex items-center gap-2 text-sm font-semibold text-primary-600 hover:text-primary-700"><FileText className="w-4 h-4" aria-hidden /> Modelos de e-mail</Link>
        {podeEditar ? <span className="flex flex-wrap justify-end gap-2">
          <VoltarAoPadrao aplicar={() => { setC((p) => ({ ...p, ...PADRAO_AVISOS_EMAIL })); setMsg(""); }} fica="O remetente e a conexão ficam como estão." />
          <Button type="button" loading={salvando} onClick={salvar} data-salvar-email>Salvar</Button>
        </span> : <SomenteLeitura />}
      </div>
    </div>
  );
}

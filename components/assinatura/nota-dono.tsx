"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, RotateCcw, Search } from "lucide-react";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { StatusPill } from "@/components/ui/status-pill";
import { Textarea } from "@/components/ui/textarea";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { confirmar, toast } from "@/components/ui/avisos";
import { dataBR, reais } from "@/lib/assinatura/regras";
import { ROTULO_REGIME, SITUACOES_PIS_COFINS, type CampoNota, type ConfigNota } from "@/lib/assinatura/nota-regras";
import type { NotaPendente, PainelNota } from "@/lib/assinatura/nota-servidor";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

const URL_NOTA = "/api/admin/assinaturas/nota";
type Campos = Record<CampoNota, string>;

const CAMPOS_NUMERO: CampoNota[] = ["aliquotaIss", "retencaoPis", "retencaoCofins", "retencaoCsll", "retencaoInss", "retencaoIr", "operacaoPis", "operacaoCofins"];
const paraCampos = (c: ConfigNota): Campos => Object.fromEntries(Object.entries(c).map(([k, v]) => [
  k, v === null ? "" : typeof v === "boolean" ? (v ? "sim" : "nao") : CAMPOS_NUMERO.includes(k as CampoNota) ? String(v).replace(".", ",") : String(v),
])) as Campos;

const TIPO: Record<NotaPendente["tipo"], { rotulo: string; tom: "atrasado" | "atencao" }> = {
  RECUSADA: { rotulo: "Recusada", tom: "atrasado" }, SEM_NOTA: { rotulo: "Sem nota", tom: "atencao" }, ESTORNADA: { rotulo: "Estornada", tom: "atencao" },
};

/** Área do dono do Frivo: a nota fiscal da mensalidade, automática pelo Asaas (configuração, chave e as notas com problema). */
export function NotaDono({ inicial, aoMudar }: { inicial?: PainelNota; aoMudar?: (comProblema: number) => void }) {
  const [painel, setPainel] = useState<PainelNota | null>(inicial ?? null);
  const [campos, setCampos] = useState<Campos | null>(inicial ? paraCampos(inicial.config) : null);
  const [erros, setErros] = useState<Partial<Record<CampoNota, string>>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [servicos, setServicos] = useState<{ id: string; descricao: string }[] | null>(null);

  const [tentativa, setTentativa] = useState(0);
  const receber = useCallback((p: PainelNota) => {
    setPainel(p);
    aoMudar?.(p.pendentes.length + p.assinaturasComErro.length);
  }, [aoMudar]);

  useEffect(() => {
    if (inicial) return;
    let vivo = true;
    (async () => {
      const r = await fetch(URL_NOTA).catch(() => null);
      const d = r ? await r.json().catch(() => null) : null;
      if (!vivo) return;
      if (!r?.ok || !d) { setErro(d?.erro ?? "Não foi possível carregar a nota fiscal. Tente de novo."); return; }
      setPainel(d);
      setCampos(paraCampos(d.config));
    })();
    return () => { vivo = false; };
  }, [inicial, tentativa]);

  if (erro) return <ErroAoCarregar oque="a nota fiscal" motivo={erro} onTentar={() => { setErro(null); setTentativa((n) => n + 1); }} />;
  if (!painel || !campos) return <p className="text-sm text-ink-muted" aria-busy="true">Carregando a nota fiscal.</p>;

  const mudou = JSON.stringify(campos) !== JSON.stringify(paraCampos(painel.config));
  const semChave = painel.modo === "desligado";
  const podeLigar = !semChave && !painel.faltaSql && painel.faltas.length === 0 && !mudou;
  const mudar = (campo: CampoNota) => (e: { target: { value: string } }) => { setCampos({ ...campos, [campo]: e.target.value }); setErros((x) => ({ ...x, [campo]: undefined })); };

  async function pedir(chave: string, metodo: "PUT" | "POST", corpo: unknown): Promise<PainelNota | null> {
    setEnviando(chave);
    try {
      const r = await fetch(URL_NOTA, { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { if (d.erros) setErros(d.erros); toast(d.erro ?? "Não foi possível concluir. Tente de novo.", "erro"); return null; }
      receber(d);
      return d;
    } catch {
      toast("Não foi possível concluir. Confira a conexão.", "erro");
      return null;
    } finally {
      setEnviando(null);
    }
  }

  async function salvar() {
    const p = await pedir("salvar", "PUT", campos);
    if (p) { setCampos(paraCampos(p.config)); setErros({}); toast("Configuração salva."); }
  }

  async function ligar(quer: boolean) {
    const ok = await confirmar(quer
      ? { titulo: "Ligar a nota fiscal automática?", mensagem: "O Asaas passa a emitir a nota de cada mensalidade depois do pagamento. As faturas já pagas não ganham nota.", confirmarTexto: "Ligar" }
      : { titulo: "Desligar a nota fiscal automática?", mensagem: "As próximas mensalidades ficam sem nota e o Asaas cancela as agendadas. As emitidas não mudam.", confirmarTexto: "Desligar", perigo: true });
    if (!ok) return;
    const p = await pedir("ligar", "POST", { acao: quer ? "ligar" : "desligar" });
    if (p) toast(quer ? "Nota fiscal automática ligada." : "Nota fiscal automática desligada.");
  }

  async function tentar(n: NotaPendente) {
    const p = await pedir(n.cobrancaId, "POST", { acao: "tentar", cobrancaId: n.cobrancaId });
    if (p) { toast("Nota enviada ao Asaas."); return; }
    // A recusa na hora muda o motivo da linha
    const r = await fetch(URL_NOTA).catch(() => null);
    if (r?.ok) receber(await r.json());
  }

  async function buscar() {
    setEnviando("buscar");
    try {
      const r = await fetch(`${URL_NOTA}?servico=${encodeURIComponent(busca)}`).catch(() => null);
      const d = r ? await r.json().catch(() => ({})) : {};
      if (!r?.ok) { toast(d.erro ?? "Não foi possível consultar. Tente de novo.", "erro"); return; }
      setServicos(d.servicos ?? []);
    } finally {
      setEnviando(null);
    }
  }

  const percentual = (campo: CampoNota, rotulo: string, hint?: string) => (
    <FormField key={campo} label={rotulo} error={erros[campo]} hint={hint}>
      <Input inputMode="decimal" value={campos[campo]} onChange={mudar(campo)} data-nota-campo={campo} />
    </FormField>
  );
  const texto = (campo: CampoNota, rotulo: string, max: number, extra: { hint?: string; dica?: string } = {}) => (
    <FormField key={campo} label={rotulo} error={erros[campo]} {...extra}>
      <Input value={campos[campo]} maxLength={max} onChange={mudar(campo)} data-nota-campo={campo} />
    </FormField>
  );

  return (
    <section className="space-y-4" data-nota-dono>
      {painel.faltaSql && (
        <p className="text-sm rounded-card border border-atencao/30 bg-atencao-claro text-atencao-texto px-3 py-2" role="status" data-falta-sql>
          Falta aplicar o SQL da nota fiscal: a configuração não salva.
        </p>
      )}

      <div className="bg-white border border-surface-border rounded-card shadow-card px-4 sm:px-5 py-2" data-chave-nota={painel.ligada ? "ligada" : "desligada"}>
        <ToggleSwitch checked={painel.ligada} disabled={enviando !== null || (!painel.ligada && !podeLigar)} onChange={ligar} label="Nota fiscal automática"
          description={painel.ligada ? "Emitida pelo Asaas depois do pagamento." : "Desligada. Nenhuma nota é emitida."}
          dica="O Asaas emite a nota de cada mensalidade paga, com o serviço e as alíquotas desta tela. A empresa baixa em Plano e faturamento." />
        {!painel.ligada && (semChave || painel.faltas.length > 0) && (
          <p className="flex items-start gap-2 border-t border-surface-border py-3 text-sm text-atencao-texto" role="status" data-nota-faltas>
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
            <span>
              {semChave && <span className="block" data-nota-sem-chave>Falta a chave do Asaas.</span>}
              {painel.faltas.length > 0 && <span className="block">Falta preencher: {painel.faltas.map((f) => f.rotulo).join(", ")}.</span>}
            </span>
          </p>
        )}
        {!painel.ligada && !semChave && painel.faltas.length === 0 && mudou && <p className="border-t border-surface-border py-3 text-sm text-ink-muted">Salve a configuração antes de ligar.</p>}
      </div>

      {painel.assinaturasComErro.length > 0 && (
        <div className="rounded-card border border-atrasado/30 bg-atrasado-claro px-4 py-3 text-sm text-atrasado-texto space-y-2" role="status" data-nota-assinaturas-erro>
          <p className="font-medium">{painel.assinaturasComErro.length === 1 ? "1 assinatura não recebeu" : `${painel.assinaturasComErro.length} assinaturas não receberam`} a configuração da nota.</p>
          <ul className="space-y-1">{painel.assinaturasComErro.map((a) => <li key={a.empresaId}>{a.empresaNome}: {a.erro}</li>)}</ul>
          <button type="button" className="btn-secondary" disabled={enviando !== null} onClick={() => pedir("reenviar", "POST", { acao: "reenviar" })} data-nota-reenviar>Tentar de novo</button>
        </div>
      )}

      <div className="bg-white border border-surface-border rounded-card shadow-card" data-notas-problema>
        <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b border-surface-border">
          <h3 className="text-sm font-medium text-ink">Notas com problema</h3>
          <span className="text-xs text-ink-muted tabular-nums">{painel.emitidas === 1 ? "1 nota emitida" : `${painel.emitidas} notas emitidas`}</span>
        </div>
        {painel.pendentes.length === 0 ? (
          <PrimeiraVez compacto frase="Nenhuma nota recusada." data-sem-problema />
        ) : (
          <ul className="divide-y divide-surface-border">
            {painel.pendentes.map((n) => (
              <li key={n.cobrancaId} className="px-4 sm:px-5 py-3 flex flex-wrap md:flex-nowrap items-start justify-between gap-x-4 gap-y-2 text-sm" data-nota-pendente={n.tipo}>
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2"><span className="font-medium text-ink">{n.empresaNome}</span><StatusPill tom={TIPO[n.tipo].tom} tamanho="sm">{TIPO[n.tipo].rotulo}</StatusPill></div>
                  <div className="text-xs text-ink-muted tabular-nums">Fatura de {dataBR(n.vencimento)} · {reais(n.valorCentavos)}{n.tentativas > 0 ? ` · ${n.tentativas === 1 ? "1 nova tentativa" : `${n.tentativas} novas tentativas`}` : ""}</div>
                  <p className="text-ink break-words" data-nota-motivo>{n.motivo}</p>
                </div>
                {n.tipo !== "ESTORNADA" && (
                  <button type="button" className="btn-secondary shrink-0 inline-flex items-center gap-1.5" disabled={enviando !== null || painel.faltas.length > 0 || semChave} onClick={() => tentar(n)} data-nota-tentar={n.cobrancaId}>
                    <RotateCcw className="w-4 h-4" aria-hidden />{enviando === n.cobrancaId ? "Enviando..." : "Tentar de novo"}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <form className="bg-white border border-surface-border rounded-card shadow-card p-4 sm:p-5 space-y-6" onSubmit={(e) => { e.preventDefault(); void salvar(); }} data-form-nota>
        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold text-ink mb-3">Serviço</legend>
          {texto("servicoNome", "Nome do serviço", 250, { hint: "Sai na descrição da nota." })}
          <div className="grid gap-3 md:grid-cols-3">
            {texto("servicoCodigo", "Código municipal do serviço", 40, { hint: "Quando a prefeitura não tem lista no Asaas." })}
            {texto("servicoId", "Serviço na lista da prefeitura", 40, { hint: "Preenchido pela consulta. Vale no lugar do código municipal." })}
            {texto("codigoNacional", "Código de tributação nacional", 12, { hint: "6 dígitos, para o Portal Nacional." })}
          </div>
          <div className="space-y-2">
            <FormField label="Consultar a lista da prefeitura">
              <div className="flex gap-2">
                <Input value={busca} maxLength={80} onChange={(e) => setBusca(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void buscar(); } }} data-nota-busca />
                <button type="button" className="btn-secondary shrink-0 inline-flex items-center gap-1.5" disabled={enviando !== null || busca.trim().length < 3 || painel.modo !== "real"} onClick={buscar} data-nota-buscar>
                  <Search className="w-4 h-4" aria-hidden />Consultar
                </button>
              </div>
            </FormField>
            {painel.modo !== "real" && <p className="text-xs text-ink-muted">A consulta usa a chave do Asaas.</p>}
            {servicos && (servicos.length === 0
              ? <p className="text-sm text-ink-muted" data-nota-sem-servico>Nenhum serviço encontrado. Sem lista da prefeitura, preencha o código municipal.</p>
              : (
                <ul className="max-h-56 overflow-y-auto rounded-lg border border-surface-border divide-y divide-surface-border text-sm" data-nota-servicos>
                  {servicos.map((s) => (
                    <li key={s.id}>
                      <button type="button" className="w-full text-left px-3 py-2 hover:bg-surface-alt text-ink"
                        onClick={() => { setCampos({ ...campos, servicoId: s.id, servicoNome: campos.servicoNome || s.descricao.slice(0, 250) }); setServicos(null); }}>{s.descricao}</button>
                    </li>
                  ))}
                </ul>
              ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-sm font-semibold text-ink mb-3">Impostos</legend>
          <div className="grid gap-3 grid-cols-2 md:grid-cols-4">
            <FormField label="Regime tributário" error={erros.regime}>
              <Select value={campos.regime} onChange={mudar("regime")} data-nota-campo="regime">
                <option value="">Selecione</option>
                {Object.entries(ROTULO_REGIME).map(([v, r]) => <option key={v} value={v}>{r}</option>)}
              </Select>
            </FormField>
            {percentual("aliquotaIss", "Alíquota do ISS (%)")}
            <FormField label="ISS retido" error={erros.issRetido}>
              <Select value={campos.issRetido} onChange={mudar("issRetido")} data-nota-campo="issRetido">
                <option value="">Selecione</option><option value="nao">Não</option><option value="sim">Sim</option>
              </Select>
            </FormField>
          </div>
          <p className="mt-4 mb-2 text-sm text-ink-muted">Retenções na nota. Sem retenção, informe 0.</p>
          <div className="grid gap-3 grid-cols-2 md:grid-cols-5">
            {percentual("retencaoPis", "PIS retido (%)")}
            {percentual("retencaoCofins", "COFINS retida (%)")}
            {percentual("retencaoCsll", "CSLL retida (%)")}
            {percentual("retencaoInss", "INSS retido (%)")}
            {percentual("retencaoIr", "IR retido (%)")}
          </div>
          {campos.regime === "NORMAL" && (
            <div className="mt-4 grid gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]" data-nota-regime-normal>
              <FormField label="Situação do PIS/COFINS" error={erros.pisCofinsSituacao}>
                <Select value={campos.pisCofinsSituacao} onChange={mudar("pisCofinsSituacao")} data-nota-campo="pisCofinsSituacao">
                  <option value="">Selecione</option>
                  {SITUACOES_PIS_COFINS.map((s) => <option key={s.valor} value={s.valor}>{s.rotulo}</option>)}
                </Select>
              </FormField>
              {percentual("operacaoPis", "PIS da operação (%)")}
              {percentual("operacaoCofins", "COFINS da operação (%)")}
            </div>
          )}
        </fieldset>

        <fieldset>
          <legend className="text-sm font-semibold text-ink mb-3">Opcionais</legend>
          <div className="grid gap-3 grid-cols-2 md:grid-cols-4">
            {texto("codigoNbs", "Código NBS", 20)}
            {texto("ibsCbsSituacao", "Situação do IBS/CBS", 10)}
            {texto("ibsCbsClassificacao", "Classificação do IBS/CBS", 10)}
            {texto("indicadorOperacao", "Indicador da operação", 10)}
          </div>
          <div className="mt-3">
            <FormField label="Observações da nota" error={erros.observacoes}>
              <Textarea rows={2} maxLength={500} value={campos.observacoes} onChange={mudar("observacoes")} data-nota-campo="observacoes" />
            </FormField>
          </div>
        </fieldset>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-ink-muted" data-nota-conferir>Confirme os códigos e as alíquotas com a contabilidade antes de ligar.</p>
          <button type="submit" className="btn-primary" disabled={enviando !== null || !mudou || painel.faltaSql} data-salvar-nota>{enviando === "salvar" ? "Salvando..." : "Salvar"}</button>
        </div>
      </form>
    </section>
  );
}

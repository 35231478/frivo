"use client";

import { toast } from "@/components/ui/avisos";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { TEMPLATES_PADRAO, TEMPLATES_PARA_CARREGAR, substituirVariaveis, montarEmailHtml } from "@/lib/email-templates";
import { amostraDoModelo, variaveisDoModelo, variaveisSemValor } from "@/lib/email-variaveis";
import { QUANDO_SAI, TEMPLATE_AUTOMATICO } from "@/lib/relatorio-envio/modelo";
import { Pencil, ArrowLeft, Check, Eye, Plus } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { SomenteLeitura, erroDaResposta, usePodeGerenciarConfig } from "@/components/config/permissao-config";
import { ErroAoCarregar } from "@/components/cadastros/cadastro-padrao";

const EMPRESA_SAMPLE = { nome: "Sua Empresa", telefone: "(11) 99999-0000", email: "contato@empresa.com.br", site: "www.empresa.com.br", endereco: "Av. Exemplo, 100", cidade: "São Paulo", estado: "SP", logo: null };

const AJUDA = "Sem modelo próprio, vale o texto padrão. Modelo inativo: aquele e-mail não é enviado.";

/**
 * Configurações › Modelos de e-mail: lista dos modelos e o editor com a prévia. Só quem tem
 * Configurações › gerenciar edita ou carrega os modelos padrão (o servidor recusa de qualquer jeito);
 * sem ela, abre para leitura — dá para ver o modelo e a prévia, sem Salvar.
 */
export function EmailTemplatesClient() {
  const podeEditar = usePodeGerenciarConfig();
  const [templates, setTemplates] = useState<any[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [editando, setEditando] = useState<any | null>(null);
  const [salvando, setSalvando] = useState(false);

  const [assunto, setAssunto] = useState("");
  const [corpo, setCorpo] = useState("");
  const [ativo, setAtivo] = useState(true);

  // auditoria 05/12, C4: falha na leitura é ERRO (mensagem + Tentar de novo), não "Nenhum modelo próprio"
  const [erroCarga, setErroCarga] = useState("");
  useEffect(() => { void carregar(); }, []);
  async function carregar() {
    setCarregando(true); setErroCarga("");
    try {
      const r = await fetch("/api/email/templates");
      if (!r.ok) { setErroCarga(await erroDaResposta(r, "Não foi possível carregar os modelos de e-mail.")); return; }
      const d = await r.json().catch(() => null);
      if (!Array.isArray(d)) { setErroCarga("Não foi possível carregar os modelos de e-mail."); return; }
      setTemplates(d);
    } catch { setErroCarga("Sem conexão: os modelos de e-mail não foram carregados. Tente de novo."); } finally { setCarregando(false); }
  }

  /** Cria os modelos padrão que ainda não existem (os já editados ficam como estão) */
  async function carregarPadroes() {
    setCarregando(true);
    try {
      const res = await fetch("/api/email/templates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurarPadroes: true }) });
      if (!res.ok) { toast(await erroDaResposta(res, "Não foi possível carregar os modelos padrão."), "erro"); return; }
      const d = await res.json();
      const lista = Array.isArray(d) ? d : [];
      const novos = lista.length - templates.length;
      setTemplates(lista);
      toast(novos > 0 ? `${novos} ${novos === 1 ? "modelo padrão adicionado" : "modelos padrão adicionados"}.` : "Nenhum modelo padrão faltando.");
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setCarregando(false); }
  }

  function abrir(t: any) { setEditando(t); setAssunto(t.assunto); setCorpo(t.corpo); setAtivo(t.ativo); }
  function inserirVar(v: string) { setCorpo((c) => c + ` {{${v}}}`); }

  async function salvar() {
    setSalvando(true);
    try {
      const res = await fetch(`/api/email/templates/${editando.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ assunto, corpo, ativo }) });
      if (res.ok) {
        const t = await res.json();
        setTemplates((p) => p.map((x) => (x.id === t.id ? t : x)));
        setEditando(null);
        toast("Modelo de e-mail salvo.");
      } else {
        // Gravação nunca falha em silêncio (UX-3)
        toast(await erroDaResposta(res, "Não foi possível salvar o modelo."), "erro");
      }
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setSalvando(false); }
  }

  // CE-17: volta o assunto e o texto ao padrão do Frivo; só vale depois do Salvar
  function restaurarPadrao() {
    const p = TEMPLATES_PADRAO.find((t) => t.tipo === editando.tipo);
    if (!p) return;
    setAssunto(p.assunto); setCorpo(p.corpo);
    toast("Texto padrão no editor. Salvar para valer.");
  }

  const def = editando ? TEMPLATES_PADRAO.find((t) => t.tipo === editando.tipo) : undefined;
  // A prévia usa só o que ESTE modelo recebe no envio: a variável de outro modelo aparece em branco, como no e-mail
  const amostra = editando ? amostraDoModelo(editando.tipo) : {};
  const semValor = editando ? variaveisSemValor(editando.tipo, `${assunto} ${corpo}`) : [];
  const previewHtml = editando ? montarEmailHtml({
    empresa: EMPRESA_SAMPLE, corpoHtml: substituirVariaveis(corpo, amostra),
    botaoLabel: def?.botaoVar ? def.botaoLabel : undefined, botaoUrl: def?.botaoVar ? amostra[def.botaoVar] : undefined,
  }) : "";

  if (carregando) return <p className="text-sm text-ink-subtle text-center py-8">Carregando…</p>;
  if (erroCarga) return <ErroAoCarregar mensagem={erroCarga} onTentar={() => void carregar()} />;

  if (editando) {
    return (
      <div className="space-y-4" data-editor-modelo>
        <button type="button" onClick={() => setEditando(null)} className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink"><ArrowLeft className="w-4 h-4" aria-hidden /> Voltar</button>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="space-y-4">
            <h3 className="font-bold text-ink flex items-center gap-1.5">{editando.nome}{QUANDO_SAI[editando.tipo] && <Dica texto={QUANDO_SAI[editando.tipo]} rotulo={editando.nome} />}</h3>
            {!podeEditar && <SomenteLeitura />}
            <fieldset disabled={!podeEditar} className="space-y-4 min-w-0">
            <ToggleSwitch checked={ativo} onChange={setAtivo} label="Modelo ativo" dica={editando.tipo === TEMPLATE_AUTOMATICO ? "Inativo, o envio automático usa o Relatório de serviço ao cliente." : "Inativo, este e-mail não é enviado."} />
            <FormField label="Assunto"><Input value={assunto} onChange={(e) => setAssunto(e.target.value)} /></FormField>
            <FormField label="Corpo (HTML)"><Textarea value={corpo} onChange={(e) => setCorpo(e.target.value)} rows={10} className="font-mono text-xs" /></FormField>
            <div>
              <p className="text-[11px] font-semibold text-ink-muted uppercase tracking-wider mb-1.5 flex items-center gap-1">Variáveis disponíveis
                <Dica texto="Clique para inserir no fim do corpo. No envio, cada variável vira o dado do cliente ou do documento." rotulo="Variáveis disponíveis" />
              </p>
              <div className="flex flex-wrap gap-1.5">
                {variaveisDoModelo(editando.tipo).map((v) => (
                  <button key={v} type="button" onClick={() => inserirVar(v)} className="text-[11px] font-mono bg-surface-alt hover:bg-surface-border text-ink-muted px-2 py-0.5 rounded transition-colors">{`{{${v}}}`}</button>
                ))}
              </div>
              {semValor.length > 0 && (
                <p className="mt-2 text-xs text-atencao-texto" data-variaveis-sem-valor>Sem valor neste modelo, sai em branco: {semValor.map((v) => `{{${v}}}`).join(", ")}</p>
              )}
            </div>
            </fieldset>
            <div className="flex flex-wrap justify-end gap-2">
              {podeEditar && def && (assunto !== def.assunto || corpo !== def.corpo) && <Button variant="ghost" className="mr-auto" onClick={restaurarPadrao} data-restaurar-email>Voltar ao texto padrão</Button>}
              <Button variant="secondary" onClick={() => setEditando(null)}>{podeEditar ? "Cancelar" : "Fechar"}</Button>
              {podeEditar && <Button loading={salvando} onClick={salvar} data-salvar-modelo-email><Check className="w-4 h-4" aria-hidden /> Salvar</Button>}
            </div>
          </div>
          <div>
            <p className="text-[11px] font-semibold text-ink-muted uppercase tracking-wider mb-1.5">Prévia</p>
            {/* O assunto também tem variáveis: a prévia mostra como chega na caixa do cliente */}
            <p className="text-sm text-ink mb-2 truncate" title={substituirVariaveis(assunto, amostra)} data-previa-assunto>
              <span className="text-ink-muted">Assunto: </span>{substituirVariaveis(assunto, amostra)}
            </p>
            <iframe title="Prévia do e-mail" srcDoc={previewHtml} className="w-full h-[520px] rounded-lg border border-surface-border bg-white" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-modelos-email>
      {templates.length === 0 ? (
        <div className="text-center py-10 border border-dashed border-surface-border rounded-xl space-y-3" data-sem-modelos>
          <p className="text-sm text-ink-muted">Nenhum modelo próprio: os e-mails saem com o texto padrão.</p>
          {podeEditar ? <Button onClick={carregarPadroes} data-carregar-padroes><Plus className="w-4 h-4" aria-hidden /> Carregar modelos padrão</Button> : <SomenteLeitura className="justify-center" />}
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <p className="text-sm text-ink-muted flex items-center gap-1" data-total-modelos-email>{templates.length} {templates.length === 1 ? "modelo" : "modelos"} <Dica texto={AJUDA} rotulo="Modelos de e-mail" /></p>
            {podeEditar && TEMPLATES_PARA_CARREGAR.some((p) => !templates.some((t) => t.tipo === p.tipo)) && (
              <Button variant="secondary" onClick={carregarPadroes} data-carregar-padroes><Plus className="w-4 h-4" aria-hidden /> Carregar modelos que faltam</Button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {templates.map((t) => (
              <button key={t.id} type="button" onClick={() => abrir(t)} data-modelo-email={t.id} className="text-left border border-surface-border rounded-lg p-4 hover:border-primary-300 hover:shadow-card transition-all">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-ink truncate">{t.nome}</p>
                  <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${t.ativo ? "bg-success-50 text-success-700" : "bg-surface-alt text-ink-muted"}`}>{t.ativo ? "Ativo" : "Inativo"}</span>
                </div>
                <p className="text-xs text-ink-muted mt-1 truncate">{t.assunto}</p>
                <span className="inline-flex items-center gap-1 text-xs text-primary-600 mt-2">{podeEditar ? <><Pencil className="w-3 h-3" aria-hidden /> Editar</> : <><Eye className="w-3 h-3" aria-hidden /> Ver</>}</span>
              </button>
            ))}
          </div>
          {!podeEditar && <SomenteLeitura />}
        </>
      )}
    </div>
  );
}

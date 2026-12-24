"use client";

import { useMemo, useRef, useState } from "react";
import { AlertTriangle, History, RotateCcw, Send, Trash2 } from "lucide-react";
import { confirmar, toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { Drawer } from "@/components/ui/drawer";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { SomenteLeitura } from "@/components/config/permissao-config";
import { BotaoVariaveis, Contador, GavetaVariaveis, eventosDoCursor, useInserirNoCursor } from "@/components/config/variaveis-mensagem";
import { motivoNaoUsarRemetente } from "@/lib/email-remetente";
import { MODELOS_DE_ACESSO, MSG_MODELO_DE_ACESSO, TEMPLATES_PADRAO, montarEmailHtml, substituirVariaveis, substituirVariaveisHtml } from "@/lib/email-templates";
import { htmlParaTexto, limiteDoCorpo, listarPerdas, textoParaHtml } from "@/lib/email-texto";
import { amostraParaLer, variaveisDaGaveta, variaveisMalEscritas, variaveisSemValor } from "@/lib/email-variaveis";
import { QUANDO_SAI, TEMPLATE_AUTOMATICO } from "@/lib/relatorio-envio/modelo";

export interface ModeloEmail {
  id: string; tipo: string; nome: string; assunto: string; corpo: string; ativo: boolean;
  remetenteEmail?: string | null; corpoAnterior?: string | null; criadoEm?: string; atualizadoEm?: string;
}
/** O remetente de Configurações › E-mail (null = ainda não se sabe) */
export type RemetenteDaEmpresa = { email: string | null; nome: string | null } | null;

const EMPRESA_EXEMPLO = { nome: "Sua Empresa", telefone: "(11) 99999-0000", email: "contato@empresa.com.br", site: "www.empresa.com.br", endereco: "Av. Exemplo, 100", cidade: "São Paulo", estado: "SP", logo: null };
const PARA_EXEMPLO = "joao.silva@exemplo.com.br";

/** Os textos da tela (fora do JSX: a régua de despoluição pede textos longos em constantes) */
const TEXTO = {
  corpo: "Quebras de linha são preservadas.",
  botao: (rotulo: string) => `Quebras de linha são preservadas. O botão "${rotulo}" entra sozinho depois do texto.`,
  salvar: "Ao salvar, o remetente, o assunto e o corpo são regravados juntos.",
  antigo: (perdas: string) => `Este modelo tem ${perdas}, que o texto comum não mostra. Ele fica como está e continua saindo assim.`,
  reescrever: (perdas: string) => `Sai do modelo: ${perdas}. O modelo de hoje fica guardado, em Recuperar o texto anterior.`,
  excluir: "O texto da empresa sai de vez. O e-mail passa a sair com o texto padrão.",
  excluirAutomatico: "O texto da empresa sai de vez. O envio automático passa a usar o Relatório de serviço ao cliente.",
  excluirInativo: "O texto da empresa sai de vez. O modelo está inativo: sem ele, o e-mail volta a ser enviado, com o texto padrão.",
  padrao: "Texto padrão no editor. Vale depois de salvar.",
  anterior: "Texto anterior no editor. Vale depois de salvar.",
  semSalvar: "O teste leva o que está na tela, salvo ou não, com os dados de exemplo. Vai só para o e-mail de quem está logado.",
};

/** O que está no editor: o corpo em texto (com o HTML de onde ele saiu) ou o modelo antigo, que só se lê */
interface Corpo { modo: "texto" | "antigo"; base: string; texto: string; perdas: string[] }
function abrirCorpo(html: string): Corpo {
  const { texto, perdas } = htmlParaTexto(html);
  return { modo: perdas.length ? "antigo" : "texto", base: html, texto, perdas };
}

/**
 * O editor de um modelo de e-mail, em texto comum (como no Conta Azul): Remetente, Assunto e Corpo com contador; as
 * variáveis numa gaveta; a pré-visualização embaixo, preenchida com o exemplo; Voltar ao padrão e Enviar um teste.
 * O HTML do envio não aparece: a tela converte na abertura e de volta ao salvar (lib/email-texto). O modelo que o texto
 * não consegue mostrar por inteiro abre só para leitura, com o aviso, e continua saindo como está.
 */
export function EditorModeloEmail({ modelo, remetente, podeEditar, onFechar, onSalvar, onExcluir }: {
  modelo: ModeloEmail; remetente: RemetenteDaEmpresa; podeEditar: boolean; onFechar: () => void;
  /** Grava; devolve o erro para mostrar (null = gravou) */
  onSalvar: (dados: { assunto: string; corpo: string; ativo: boolean; remetenteEmail: string | null }) => Promise<{ erro: string; campo?: string } | null>;
  /** Exclui o modelo da empresa (o e-mail volta ao texto padrão). false = não excluiu */
  onExcluir: () => Promise<boolean>;
}) {
  const def = TEMPLATES_PADRAO.find((t) => t.tipo === modelo.tipo);
  const [assunto, setAssunto] = useState(modelo.assunto);
  const [corpo, setCorpo] = useState<Corpo>(() => abrirCorpo(modelo.corpo));
  const [ativo, setAtivo] = useState(modelo.ativo);
  const [excluindo, setExcluindo] = useState(false);
  const [fixo, setFixo] = useState(!!modelo.remetenteEmail);
  const [emailFixo, setEmailFixo] = useState(modelo.remetenteEmail ?? "");
  const [erros, setErros] = useState<{ assunto?: string; corpo?: string; remetenteEmail?: string }>({});
  const [gaveta, setGaveta] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [testando, setTestando] = useState(false);
  const [altura, setAltura] = useState(420);
  const campoAssunto = useRef<HTMLInputElement>(null);
  const campoCorpo = useRef<HTMLTextAreaElement>(null);
  const cursor = useInserirNoCursor();

  const emTexto = corpo.modo === "texto";
  const [limite] = useState(() => limiteDoCorpo(htmlParaTexto(modelo.corpo).texto));
  const html = useMemo(() => (emTexto ? textoParaHtml(corpo.texto, corpo.base) : corpo.base), [emTexto, corpo.texto, corpo.base]);
  const remetenteEmail = fixo ? emailFixo.trim() : null;
  const alterado = assunto !== modelo.assunto || html !== modelo.corpo || ativo !== modelo.ativo || (remetenteEmail ?? null) !== (modelo.remetenteEmail ?? null);

  const exemplos = useMemo(() => amostraParaLer(modelo.tipo), [modelo.tipo]);
  const tudo = `${assunto} ${html}`;
  const semValor = variaveisSemValor(modelo.tipo, tudo), malEscritas = variaveisMalEscritas(`${assunto} ${corpo.texto}`);
  const previa = montarEmailHtml({
    empresa: EMPRESA_EXEMPLO, corpoHtml: substituirVariaveisHtml(html, exemplos),
    botaoLabel: def?.botaoVar ? def.botaoLabel : undefined, botaoUrl: def?.botaoVar ? "#" : undefined,
  });
  const de = remetenteEmail || remetente?.email || "";

  const mudarAssunto = (v: string) => { setAssunto(v); setErros((e) => ({ ...e, assunto: undefined })); };
  const mudarTexto = (v: string) => { setCorpo((c) => ({ ...c, texto: v })); setErros((e) => ({ ...e, corpo: undefined })); };
  const inserir = (marca: string) => {
    setGaveta(false);
    cursor.inserir(marca, emTexto ? campoCorpo : campoAssunto, (campo, texto) => (campo === campoAssunto.current ? mudarAssunto(texto) : mudarTexto(texto)));
  };

  /** Confere o que está na tela; devolve os dados ou null (com os erros nos campos) */
  function conferir() {
    const e: typeof erros = {};
    if (!assunto.trim()) e.assunto = "Informe o assunto.";
    if (emTexto && !corpo.texto.trim()) e.corpo = "Informe o corpo do e-mail.";
    else if (emTexto && corpo.texto.length > limite) e.corpo = `O corpo passa de ${limite} caracteres.`;
    // O e-mail fixo que já estava gravado não trava o salvar de quem só mexeu no texto
    if (remetenteEmail !== null && remetenteEmail !== modelo.remetenteEmail && (remetente || !remetenteEmail)) {
      e.remetenteEmail = motivoNaoUsarRemetente(remetenteEmail, remetente?.email) ?? undefined;
    }
    setErros(e);
    return Object.values(e).some(Boolean) ? null : { assunto: assunto.trim(), corpo: html, remetenteEmail };
  }

  async function salvar() {
    const dados = conferir();
    if (!dados || salvando) return;
    setSalvando(true);
    const falha = await onSalvar({ ...dados, ativo });
    setSalvando(false);
    if (falha?.campo === "remetenteEmail") setErros({ remetenteEmail: falha.erro });
    else if (falha) toast(falha.erro, "erro");
  }

  async function testar() {
    const dados = conferir();
    if (!dados || testando) return;
    setTestando(true);
    try {
      const r = await fetch(`/api/email/templates/${modelo.id}/teste`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(dados) });
      const j = await r.json().catch(() => ({}));
      if (r.ok) toast(`Teste enviado para ${j.para}.`);
      else if (j.campo === "remetenteEmail") setErros({ remetenteEmail: j.erro });
      else toast(j.erro ?? "Não foi possível enviar o teste. Tente de novo.", "erro");
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setTestando(false); }
  }

  function voltarAoPadrao() {
    if (!def) return;
    setAssunto(def.assunto); setCorpo(abrirCorpo(def.corpo)); setFixo(false); setEmailFixo(""); setErros({});
    toast(TEXTO.padrao);
  }
  function recuperarAnterior() {
    if (!modelo.corpoAnterior) return;
    setCorpo(abrirCorpo(modelo.corpoAnterior)); setErros({});
    toast(TEXTO.anterior);
  }
  async function reescrever() {
    const ok = await confirmar({ titulo: "Passar para texto comum", mensagem: TEXTO.reescrever(listarPerdas(corpo.perdas)), confirmarTexto: "Passar para texto" });
    // Sem o corpo de antes como base: o que o texto não mostra não pode voltar escondido
    if (ok) setCorpo((c) => ({ modo: "texto", base: "", texto: c.texto, perdas: [] }));
  }
  async function excluir() {
    const ok = await confirmar({
      titulo: `Excluir o modelo ${modelo.nome}?`,
      mensagem: modelo.tipo === TEMPLATE_AUTOMATICO ? TEXTO.excluirAutomatico : modelo.ativo ? TEXTO.excluir : TEXTO.excluirInativo,
      confirmarTexto: "Excluir", cancelarTexto: "Voltar", perigo: true,
    });
    if (!ok) return;
    setExcluindo(true);
    try { await onExcluir(); } finally { setExcluindo(false); }
  }
  const noPadrao = !!def && assunto === def.assunto && html === def.corpo && !fixo;
  const temAnterior = !!modelo.corpoAnterior && modelo.corpoAnterior !== html;

  return (
    <Drawer aberto onFechar={onFechar} tamanho="grande" alteracoesNaoSalvas={podeEditar && alterado} titulo={modelo.nome}
      rodape={
        <>
          <Button type="button" variant="secondary" onClick={onFechar}>{podeEditar ? "Cancelar" : "Fechar"}</Button>
          {podeEditar && <Button type="button" loading={salvando} onClick={() => void salvar()} data-salvar-modelo-email>Salvar</Button>}
        </>
      }>
      <div className="space-y-6" data-editor-modelo={modelo.tipo}>
        <section className="space-y-4">
          <h4 className="section-title flex items-center gap-1.5">Modelo de e-mail {QUANDO_SAI[modelo.tipo] && <Dica texto={QUANDO_SAI[modelo.tipo]} rotulo={modelo.nome} lado="direita" />}</h4>
          {!podeEditar && <SomenteLeitura />}
          {!emTexto && (
            <div role="status" className="flex items-start gap-2 rounded-lg border border-atencao bg-atencao-claro px-3 py-2.5 text-sm text-atencao-texto" data-modelo-antigo>
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />
              <div className="min-w-0 space-y-1.5">
                <p>{TEXTO.antigo(listarPerdas(corpo.perdas))}</p>
                {podeEditar && <button type="button" onClick={() => void reescrever()} className="font-semibold underline" data-passar-para-texto>Passar para texto comum</button>}
              </div>
            </div>
          )}
          <fieldset disabled={!podeEditar} className="space-y-4 min-w-0">
            <ToggleSwitch checked={ativo} onChange={setAtivo} label="Modelo ativo" disabled={MODELOS_DE_ACESSO.has(modelo.tipo)} dica={MODELOS_DE_ACESSO.has(modelo.tipo) ? MSG_MODELO_DE_ACESSO : modelo.tipo === TEMPLATE_AUTOMATICO ? "Inativo, o envio automático usa o Relatório de serviço ao cliente." : "Inativo, este e-mail não é enviado."} />
            <div className="space-y-2" role="radiogroup" aria-label="Remetente" data-remetente>
              <p className="text-sm font-medium text-ink">Remetente <span className="text-atrasado" aria-hidden>*</span></p>
              <label className="flex items-start gap-2.5 text-sm cursor-pointer">
                <input type="radio" name={`remetente-${modelo.id}`} checked={!fixo} onChange={() => { setFixo(false); setErros((e) => ({ ...e, remetenteEmail: undefined })); }} className="mt-0.5 accent-current" data-remetente-padrao />
                <span className="min-w-0"><span className="block text-ink">E-mail da empresa</span><span className="block text-xs text-ink-muted [overflow-wrap:anywhere]">Padrão. {remetente?.email ? `Hoje, ${remetente.email}.` : "O de Configurações › E-mail."}</span></span>
              </label>
              <label className="flex items-start gap-2.5 text-sm cursor-pointer">
                <input type="radio" name={`remetente-${modelo.id}`} checked={fixo} onChange={() => setFixo(true)} className="mt-0.5 accent-current" data-remetente-fixo />
                <span className="min-w-0"><span className="block text-ink">E-mail fixo</span><span className="block text-xs text-ink-muted">Só deste modelo, no mesmo domínio. As respostas vão para ele.</span></span>
              </label>
              {fixo && (
                <FormField label="E-mail do remetente" error={erros.remetenteEmail} required className="max-w-md">
                  <Input type="email" inputMode="email" value={emailFixo} onChange={(e) => { setEmailFixo(e.target.value); setErros((x) => ({ ...x, remetenteEmail: undefined })); }} data-email-fixo />
                </FormField>
              )}
            </div>
            <FormField label="Assunto" required error={erros.assunto} hint="Aceita variáveis.">
              <Input ref={campoAssunto} value={assunto} maxLength={300} onChange={(e) => mudarAssunto(e.target.value)} {...eventosDoCursor(cursor.guardar)} data-assunto-modelo />
            </FormField>
            {emTexto && (
              <div>
                <FormField label="Corpo do e-mail" required error={erros.corpo}>
                  <Textarea ref={campoCorpo} rows={12} value={corpo.texto} onChange={(e) => mudarTexto(e.target.value)} {...eventosDoCursor(cursor.guardar)} data-corpo-modelo />
                </FormField>
                <div className="mt-1 flex items-start justify-between gap-3">
                  <p className="text-xs text-ink-muted">{def?.botaoVar && def.botaoLabel ? TEXTO.botao(def.botaoLabel) : TEXTO.corpo}</p>
                  <Contador tamanho={corpo.texto.length} limite={limite} />
                </div>
              </div>
            )}
          </fieldset>
          {semValor.length > 0 && <p className="text-sm text-atencao-texto" data-variaveis-sem-valor>Sem valor neste modelo, sai em branco: {semValor.map((v) => `{{${v}}}`).join(", ")}</p>}
          {malEscritas.length > 0 && <p className="text-sm text-atencao-texto" data-variaveis-mal-escritas>Variável não reconhecida, sai escrita assim: {malEscritas.join(", ")}</p>}
          {podeEditar && <p className="text-xs text-ink-muted">{TEXTO.salvar}</p>}
          <div className="flex flex-wrap gap-2" data-acoes-modelo>
            <BotaoVariaveis onClick={() => setGaveta(true)} />
            {podeEditar && def && (
              <Button type="button" variant="secondary" size="sm" onClick={voltarAoPadrao} disabled={noPadrao} title={noPadrao ? "O modelo já está com o texto padrão" : undefined} data-voltar-ao-padrao>
                <RotateCcw className="w-4 h-4" aria-hidden /> Voltar ao padrão
              </Button>
            )}
            {podeEditar && temAnterior && (
              <Button type="button" variant="secondary" size="sm" onClick={recuperarAnterior} data-recuperar-anterior>
                <History className="w-4 h-4" aria-hidden /> Recuperar o texto anterior
              </Button>
            )}
            {podeEditar && (
              <Button type="button" variant="secondary" size="sm" loading={excluindo} onClick={() => void excluir()} data-excluir-modelo-email>
                <Trash2 className="w-4 h-4" aria-hidden /> Excluir modelo
              </Button>
            )}
          </div>
        </section>

        <section className="space-y-3 border-t border-surface-border pt-5" data-previa-modelo>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="section-title flex items-center gap-1.5">Pré-visualização do e-mail {podeEditar && <Dica texto={TEXTO.semSalvar} rotulo="Enviar um teste para mim" lado="direita" />}</h4>
            {podeEditar && (
              <Button type="button" variant="secondary" size="sm" loading={testando} onClick={() => void testar()} data-enviar-teste>
                <Send className="w-4 h-4" aria-hidden /> Enviar um teste para mim
              </Button>
            )}
          </div>
          <div className="rounded-lg border border-surface-border p-4 space-y-3 min-w-0">
            <div className="text-xs text-ink-muted space-y-0.5 [overflow-wrap:anywhere]">
              <p data-previa-para>Para: {PARA_EXEMPLO}</p>
              <p data-previa-de>De: {de || "definido em Configurações › E-mail"}</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-ink-muted">Assunto</p>
              <p className="text-base font-semibold text-ink [overflow-wrap:anywhere]" data-previa-assunto>{substituirVariaveis(assunto, exemplos) || "—"}</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-ink-muted mb-1.5">Corpo do e-mail</p>
              {/* Sem scripts: o corpo personalizado é só para ver. A altura segue o conteúdo */}
              <iframe title="Prévia do e-mail" sandbox="allow-same-origin" srcDoc={previa} style={{ height: altura }}
                onLoad={(e) => { const h = e.currentTarget.contentDocument?.documentElement?.scrollHeight; if (h) setAltura(Math.min(1200, Math.max(280, h))); }}
                className="w-full rounded-lg border border-surface-border bg-white" />
            </div>
          </div>
        </section>
      </div>
      <GavetaVariaveis aberta={gaveta} onFechar={() => setGaveta(false)} variaveis={variaveisDaGaveta(modelo.tipo)} onInserir={podeEditar ? inserir : undefined} />
    </Drawer>
  );
}

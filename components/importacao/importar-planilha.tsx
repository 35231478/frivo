"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { CompetenciaDaPlanilha } from "@/components/importacao/competencia-da-planilha";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, FileUp, Link2, Loader2, Upload } from "lucide-react";
import { ACEITA_PLANILHA } from "@/lib/folha/aceita";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { Drawer } from "@/components/ui/drawer";
import { DesfazerImportacao } from "@/components/implantacao/importacoes-lotes";
import { cn } from "@/lib/utils";
import { mensagemDaLinha, nomeDaColuna } from "@/lib/importacao/nome-coluna";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";
import { defPara, familiaDe, IMPORTACOES, MODULO_DA_IMPORTACAO, REQUISITO_FAMILIA, type EntidadeImportacao } from "@/lib/importacao/entidades";
import { plural } from "@/lib/texto/plural";
import type { Analise, ColunaImportacao, LigacaoColunas, Ligacoes, LinhaAnalisada, StatusLinha } from "@/lib/importacao/motor";
import { colunasDaLeitura } from "@/lib/importacao/motor";
import { errosPorColuna } from "@/lib/importacao/formato-coluna";
import { comLinhas, ligacaoDaPlanilha, type Ajustes } from "@/lib/importacao/ajustes";
import { localDaLinha, MESMO_DOCUMENTO, planilhaDeLocais } from "@/lib/importacao/locais-da-planilha";
import { CorrigirLinha, ResumoAjustes } from "@/components/importacao/corrigir-linha";
import { semColunaLigada } from "@/lib/importacao/nomes-de-fora";

/** O resumo antes e depois de gravar, com o plural escrito */
const textoNovos = (n: number, feminino: boolean) => (feminino ? (n === 1 ? "nova" : "novas") : n === 1 ? "novo" : "novos");
const textoFora = (n: number) => (n === 1 ? "A linha marcada como de fora não entra (não é erro)." : `As ${n} linhas marcadas como de fora não entram (não é erro).`);
/** Os contadores da prévia (criar, atualizar, com erro, de fora): 4 quebram em 2 + 2 no celular */
const GRADE_CONTADORES: Record<number, string> = { 2: "grid-cols-2", 3: "grid-cols-3", 4: "grid-cols-2 sm:grid-cols-4" };
/** O filtro escolhido ainda tem linha depois da correção? */
const temNoFiltro = (r: Analise["resumo"], f: StatusLinha | "aviso") => (f === "erro" ? r.erros : f === "aviso" ? r.avisos : f === "fora" ? r.fora ?? 0 : r[f]) > 0;
/** Tudo ou nada: com uma linha em erro, nenhuma entra */
export const textoErros = (n: number) => `Nenhuma linha entra enquanto houver erro. Corrija ou retire ${n === 1 ? "a linha marcada" : `as ${n} linhas marcadas`}.`;
const textoFeitos = (n: number, raiz: string, feminino: boolean) => raiz + (feminino ? "a" : "o") + (n === 1 ? "" : "s");
/** O rótulo do contador da prévia: "1 será criada", "4 serão criados" (o gênero da planilha) */
const textoSera = (n: number, raiz: string, feminino: boolean) => `${n === 1 ? "será" : "serão"} ${textoFeitos(n, raiz, feminino)}`;
const textoAvisos = (n: number) => (n === 1 ? "1 linha entra com aviso para revisar." : `${n} linhas entram com aviso para revisar.`);

/**
 * Importação em massa por planilha — o MESMO componente nas listas de clientes, fornecedores,
 * serviços e produtos. Modelo → envio → prévia (nada gravado) → confirmar (o servidor analisa o
 * arquivo de novo e grava tudo ou nada) → resultado. Com erro, a confirmação fica fechada e a planilha com os erros
 * (todas as linhas, com o motivo) volta para corrigir e subir de novo.
 * Clientes abre a família inteira (clientes → unidades → contatos, ligados pelo CNPJ/CPF).
 * "Ligar colunas": a planilha de outro sistema (cabeçalhos diferentes) entra sem renomear nada.
 */

type LinhaPrevia = Omit<LinhaAnalisada, "dados" | "existenteId" | "chave">;
type LinhaErro = Pick<LinhaAnalisada, "linha" | "rotulo" | "erros" | "valores">;
type LinhaAviso = Pick<LinhaAnalisada, "linha" | "rotulo" | "valores"> & { avisos: string[] };
interface Resultado { criados: number; atualizados: number; fora?: Pick<LinhaAnalisada, "linha" | "rotulo" | "erros">[]; observacoes?: string[]; avisos?: LinhaAviso[]; loteId?: string; /** Saldo de estoque: os custos que o desfazer tira */ custosIniciais?: number }

const STATUS: Record<StatusLinha, { rotulo: string; cls: string }> = {
  criar: { rotulo: "Criar", cls: "bg-success-50 text-success-700 border-success-200" },
  atualizar: { rotulo: "Atualizar", cls: "bg-primary-50 text-primary-700 border-primary-200" },
  erro: { rotulo: "Erro", cls: "bg-atrasado-claro text-atrasado-texto border-atrasado/20" },
  // Não entra de propósito (ex.: quem é só fornecedor na planilha de pessoas): não é erro para corrigir
  fora: { rotulo: "Fica de fora", cls: "bg-surface-alt text-ink-muted border-surface-border" },
};

export function ImportarPlanilha({ entidade, onConcluido, className, rotulo, variante = "secondary", atualizarAoFechar = false }: {
  entidade: EntidadeImportacao; onConcluido?: () => void; className?: string;
  /** Texto do botão quando há mais de um na mesma tela (ex.: Implantação); padrão "Importar planilha" */
  rotulo?: string;
  /** Estilo do botão: "primary" quando é a ação principal da tela (ex.: a próxima etapa da Implantação) */
  variante?: "primary" | "secondary";
  /** Botão de lista vazia montada no servidor: a lista só recarrega ao fechar. Recarregar antes tira o botão da tela, e a janela com o resultado some junto */
  atualizarAoFechar?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const roteador = useRouter();
  const gravou = useRef(false);
  const concluido = atualizarAoFechar ? () => { gravou.current = true; } : onConcluido;
  function fechar() {
    setAberto(false);
    if (gravou.current) { gravou.current = false; roteador.refresh(); }
  }
  return (
    <>
      <Button type="button" variant={variante} onClick={() => setAberto(true)} className={cn("shrink-0", className)} data-acao="importar-planilha" data-importar={entidade}>
        <FileUp className="w-4 h-4" /> {rotulo ?? <><span className="sm:hidden">Importar</span><span className="hidden sm:inline">Importar planilha</span></>}
      </Button>
      <GavetaImportacao entidade={entidade} aberto={aberto} onFechar={fechar} onConcluido={concluido} />
    </>
  );
}

/**
 * A gaveta da importação sem o botão: abre de outro lugar (o item "Importar planilha" do menu Mais ações do alto
 * das listas, components/listagem/cabecalho-lista). `pelaNota` (só clientes): a mesma importação pelos XML das NF-e
 * de venda, como o "Importar ▾ Por nota fiscal de venda" do Conta Azul (sem modelo e sem as outras planilhas).
 */
export function GavetaImportacao({ entidade, aberto, onFechar, onConcluido, pelaNota = false }: {
  entidade: EntidadeImportacao; aberto: boolean; onFechar: () => void; onConcluido?: () => void; pelaNota?: boolean;
}) {
  const { pode } = usePermissoes();
  const roteador = useRouter();
  // Sem callback (ex.: lista montada no servidor), a página recarrega os dados ao concluir
  const concluido = onConcluido ?? (() => roteador.refresh());
  const modulos = useModulos();
  // Família (clientes → unidades → contatos → equipamentos): só as planilhas que a pessoa pode
  // importar e cujo módulo a empresa tem ligado
  const familia = familiaDe(entidade).filter((e) => e === entidade
    || ((REQUISITO_FAMILIA[e] ?? []).some(([m, a]) => pode(m, a)) && (!MODULO_DA_IMPORTACAO[e] || modulos.tem(MODULO_DA_IMPORTACAO[e]!))));
  const [atual, setAtual] = useState<EntidadeImportacao>(entidade);
  return (
    <Drawer aberto={aberto} onFechar={onFechar}
      titulo={pelaNota ? `Importar ${IMPORTACOES[entidade].plural} pela nota fiscal de venda` : familia.length > 1 ? "Importar por planilha" : `Importar ${IMPORTACOES[entidade].plural} por planilha`}>
      {aberto && (
        <div className="space-y-4" data-gaveta-importacao={entidade} data-pela-nota={pelaNota || undefined}>
          {!pelaNota && familia.length > 1 && <EscolherPlanilha familia={familia} atual={atual} onEscolher={setAtual} />}
          {/* key: trocar de planilha recomeça o assistente do zero */}
          <AssistenteImportacao key={atual} entidade={pelaNota ? entidade : atual} onConcluido={concluido} pelaNota={pelaNota} />
        </div>
      )}
    </Drawer>
  );
}

/** Clientes, unidades, contatos: qual planilha importar agora (na ordem em que dependem uma da outra). */
function EscolherPlanilha({ familia, atual, onEscolher }: { familia: EntidadeImportacao[]; atual: EntidadeImportacao; onEscolher: (e: EntidadeImportacao) => void }) {
  return (
    <section className="space-y-2" data-escolher-planilha>
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="O que importar">
        {familia.map((e, i) => (
          <button key={e} type="button" role="tab" aria-selected={atual === e} onClick={() => onEscolher(e)} data-importar-o-que={e}
            className={cn("px-3 py-1.5 rounded-full border text-sm font-medium",
              atual === e ? "bg-ink text-white border-ink" : "bg-white text-ink-muted border-surface-border hover:text-ink")}>
            {i + 1}. {IMPORTACOES[e].plural[0].toUpperCase() + IMPORTACOES[e].plural.slice(1)}
          </button>
        ))}
      </div>
      <p className="text-xs text-ink-muted">Importe nesta ordem: {familia.map((e) => IMPORTACOES[e].plural).join(" → ")}. O CNPJ, o CPF ou o nome liga cada uma ao cliente.</p>
    </section>
  );
}

async function baixarErros(entidade: EntidadeImportacao, erros: LinhaErro[], tipo?: "avisos") {
  const r = await fetch(`/api/importacao/${entidade}/erros`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ erros: erros.map(({ linha, erros: e, valores }) => ({ linha, erros: e, valores })), ...(tipo && { tipo }) }),
  });
  if (!r.ok) throw new Error();
  const url = URL.createObjectURL(await r.blob());
  const a = document.createElement("a");
  a.href = url; a.download = `${tipo ?? "erros"}-importacao-${entidade}.xlsx`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * O assistente (modelo → envio → prévia → resultado). Na gaveta do "Importar planilha" e, sozinho, na tela de
 * importação de uma lista (Contas a receber › Importar ▾ › Por planilha manualmente). `depois`: o que aparece junto
 * do resultado (ex.: o link de volta para a lista).
 */
export function AssistenteImportacao({ entidade, onConcluido, depois, pelaNota = false, inicial, continuacao = false }: {
  entidade: EntidadeImportacao; onConcluido?: (r?: { criados: number; atualizados: number }) => void; depois?: ReactNode;
  /** Arquivo já escolhido em outra tela (vários de uma vez): abre direto na conferência */
  inicial?: File;
  /** Segue outra importação (os locais depois dos clientes): só a conferência e o resultado, trazidos para a vista */
  continuacao?: boolean;
  /** Clientes pelos XML das NF-e de venda (lib/importacao/xml-nfe), no lugar da planilha */
  pelaNota?: boolean;
}) {
  const { pode, role } = usePermissoes();
  // O modelo DESTA pessoa: coluna restrita (custo) some para quem não tem a permissão
  const def = defPara(entidade, (m, a) => pode(m, a), role);
  const inputRef = useRef<HTMLInputElement>(null);
  // Clientes pelos XML das NF-e de venda (vários de uma vez; lib/importacao/xml-nfe): o destinatário vira cliente
  const aceitaXml = pelaNota && entidade === "clientes";
  const [arquivos, setArquivos] = useState<File[]>([]);
  const arquivo = arquivos[0] ?? null;
  const ehXml = arquivos.length > 0 && arquivos.every((f) => /\.xml$/i.test(f.name));
  const [xmlRecusados, setXmlRecusados] = useState<{ arquivo: string; motivo: string }[]>([]);
  const [analise, setAnalise] = useState<(Omit<Analise, "linhas"> & { linhas: LinhaPrevia[] }) | null>(null);
  const [podeAtualizar, setPodeAtualizar] = useState(true);
  const [etapa, setEtapa] = useState<"escolher" | "analisando" | "previa" | "gravando" | "feito">("escolher");
  const [erro, setErro] = useState("");
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [filtro, setFiltro] = useState<StatusLinha | "todos" | "aviso">("todos");
  const [baixando, setBaixando] = useState(false);
  // Ligar colunas: o de-para escolhido (vale para a prévia e para a confirmação) e o painel aberto
  const [ligacoes, setLigacoes] = useState<Ligacoes | undefined>(undefined);
  const [ligar, setLigar] = useState<LigacaoColunas | null>(null);
  // O que foi corrigido na prévia (linha acertada ou retirada, coluna com o mesmo valor): vai junto do arquivo
  const [ajustes, setAjustes] = useState<Ajustes>({});
  // A linha de cliente com o CNPJ de outra (o mesmo cliente em dois endereços): vira local, logo depois de importar
  const [paraLocais, setParaLocais] = useState<Record<string, string>[]>([]);
  const [importandoLocais, setImportandoLocais] = useState<File | null>(null);
  const podeLocais = entidade === "clientes" && (REQUISITO_FAMILIA.unidades ?? []).some(([m, a]) => pode(m, a));
  // O dado que o cadastro pede e a planilha tem com outro nome: dizer antes de gravar o que não vai entrar
  const faltaLigar = analise?.colunas ? semColunaLigada(def, analise.colunas.ligadas, analise.colunasIgnoradas) : [];

  // lig: null = sem ligação (arquivo novo); ausente = a ligação atual
  async function enviar(confirmar: boolean, arqs: File[] = arquivos, lig: Ligacoes | null | undefined = ligacoes, aj: Ajustes = ajustes) {
    if (!arqs.length) return;
    setErro("");
    setEtapa(confirmar ? "gravando" : "analisando");
    const fd = new FormData();
    for (const a of arqs) fd.append("arquivo", a);
    fd.append("etapa", confirmar ? "confirmar" : "previa");
    if (lig) fd.append("ligacoes", JSON.stringify(lig));
    if (aj.fixos || aj.linhas) fd.append("ajustes", JSON.stringify(aj));
    try {
      const r = await fetch(`/api/importacao/${entidade}`, { method: "POST", body: fd });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        // Faltou coluna obrigatória: em vez de só recusar, abre o "Ligar colunas" com a planilha dela
        if (d.ligar) { setLigar(d.ligar); setAnalise(null); setEtapa("escolher"); return; }
        setXmlRecusados(d.xmlRecusados ?? []);
        // O cadastro mudou depois da prévia e uma linha passou a ter erro: a prévia nova mostra qual
        if (d.analise) { setAnalise(d.analise); setFiltro("erro"); }
        setErro(d.erro ?? "Não foi possível ler a planilha. Tente de novo."); setEtapa(confirmar || aj.linhas ? "previa" : "escolher"); return;
      }
      if (confirmar) { setResultado(d); setEtapa("feito"); onConcluido?.(d); }
      else { setXmlRecusados(d.xmlRecusados ?? []); setAnalise(d.analise); setLigar(null); setPodeAtualizar(d.podeAtualizar !== false); setFiltro((f) => (aj.linhas && f !== "todos" && temNoFiltro(d.analise.resumo, f) ? f : "todos")); setEtapa("previa"); }
    } catch {
      setErro("Sem conexão. Tente de novo.");
      setEtapa(confirmar || aj.linhas ? "previa" : "escolher");
    }
  }

  const caixa = useRef<HTMLDivElement>(null);
  const pronta = !!analise;
  useEffect(() => { if (continuacao && pronta) caixa.current?.scrollIntoView?.({ behavior: "smooth", block: "start" }); }, [continuacao, pronta]);
  // Arquivo lido: a prévia (ou o Ligar colunas) fica abaixo dos passos 1 e 2, fora da tela. A correção não mexe na rolagem
  const resposta = useRef<HTMLDivElement>(null);
  const respondeu = pronta || !!ligar;
  useEffect(() => { if (!continuacao && respondeu) resposta.current?.scrollIntoView?.({ behavior: "smooth", block: "start" }); }, [continuacao, respondeu]);
  const comecou = useRef(false);
  useEffect(() => {
    if (!inicial || comecou.current) return;
    comecou.current = true;
    escolher([inicial]);
  });
  function escolher(lista: ArrayLike<File> | null | undefined) {
    const fs = Array.from(lista ?? []);
    if (inputRef.current) inputRef.current.value = "";
    if (!fs.length) return;
    // Arquivo novo: a ligação de colunas da planilha anterior não vale para ele
    setArquivos(fs); setAnalise(null); setResultado(null); setLigacoes(undefined); setLigar(null); setXmlRecusados([]); setAjustes({}); setParaLocais([]); setImportandoLocais(null);
    void enviar(false, fs, null, {});
  }

  // Quem configura a empresa desfaz ali mesmo, como na Implantação (o servidor confere de novo)
  const podeDesfazer = pode("configuracoes", "gerenciar");
  function recomecar() {
    setArquivos([]); setXmlRecusados([]); setAnalise(null); setResultado(null); setErro(""); setEtapa("escolher"); setLigacoes(undefined); setLigar(null); setAjustes({}); setParaLocais([]); setImportandoLocais(null);
  }

  function aplicarLigacao(nova: Ligacoes, fixos: Record<string, string>) {
    const aj = { ...ajustes, fixos };
    setLigacoes(nova); setAjustes(aj);
    void enviar(false, arquivos, nova, aj);
  }
  function corrigir(c: NonNullable<Ajustes["linhas"]>) {
    const aj = comLinhas(ajustes, c);
    setAjustes(aj);
    void enviar(false, arquivos, ligacoes, aj);
  }
  function levarParaLocais(l: LinhaPrevia) {
    const primeira = analise?.linhas.find((x) => x.linha === Number(MESMO_DOCUMENTO.exec(l.erros[0])?.[1]));
    setParaLocais((x) => [...x, localDaLinha(l.linha, l.valores, primeira?.valores)]);
    corrigir({ [l.linha]: null });
  }

  async function planilhaErros(erros: LinhaErro[], tipo?: "avisos") {
    setBaixando(true); setErro("");
    try { await baixarErros(entidade, erros, tipo); } catch { setErro(`Não foi possível gerar a planilha de ${tipo ?? "erros"}.`); } finally { setBaixando(false); }
  }

  const obrigatorias = def.colunas.filter((c) => c.obrig).map((c) => nomeDaColuna(c.titulo));
  const titulos = colunasDaLeitura(def).map((c) => c.titulo);
  const gravaveis = analise ? analise.resumo.criar + analise.resumo.atualizar : 0;
  const linhas = analise?.linhas.filter((l) => filtro === "todos" || (filtro === "aviso" ? l.status !== "erro" && !!l.avisos?.length : l.status === filtro)) ?? [];
  const comErro = analise?.linhas.filter((l) => l.status === "erro") ?? [];
  const nAvisos = analise?.resumo.avisos ?? 0;
  // Quase toda linha com erro na mesma coluna: a coluna da planilha é que está trocada
  const colunasTrocadas = analise ? errosPorColuna(analise.linhas, titulos).filter((c) => c.trocada) : [];

  return (
    <div ref={caixa} className="space-y-5 scroll-mt-4" data-importacao={entidade}>
      {/* 1. Pela nota: de onde vêm os XML (no lugar do modelo) */}
      {aceitaXml && (
        <section className="card-padded space-y-2" data-passo-xml>
          <h2 className="card-title flex items-center gap-1">
            1. Separe os XML das notas fiscais de venda
            <Dica rotulo="De onde vêm os XML" lado="direita" texto="O XML de cada NF-e emitida, fornecido pelo emissor de notas ou pela contabilidade. Cada destinatário entra uma vez como cliente, com os dados da nota mais recente." />
          </h2>
          <p className="text-sm text-ink-muted">O destinatário de cada nota vira um cliente.</p>
          <p className="text-xs text-ink-muted">
            Cliente já cadastrado (mesmo <strong>CNPJ/CPF</strong>) é <strong>atualizado</strong>; nada é apagado.
          </p>
        </section>
      )}
      {/* 1. Modelo */}
      {!aceitaXml && !continuacao && <section className="card-padded space-y-3">
        <h2 className="card-title flex items-center gap-1">
          1. Baixe o modelo
          <Dica rotulo="Modelo de importação" lado="direita" texto="O modelo traz uma linha de exemplo e a aba “Instruções”, com a descrição de cada coluna e os valores aceitos." />
        </h2>
        <p className="text-sm text-ink-muted">
          Uma linha por {def.singular}. Obrigatória{obrigatorias.length > 1 ? "s" : ""}: {obrigatorias.map((t, i) => <span key={t}>{i > 0 && ", "}<strong>{t}</strong></span>)}.
        </p>
        {def.soCadastra ? <p className="text-xs text-ink-muted" data-so-cadastra>{def.soCadastra}</p> : (
          <p className="text-xs text-ink-muted">
            {def.plural[0].toUpperCase() + def.plural.slice(1)} existentes (mesmo <strong>{def.chaveDescricao}</strong>) são <strong>{def.feminino ? "atualizadas" : "atualizados"}</strong>. Célula vazia não apaga dado e nada é excluído.
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <a href={`/api/importacao/${entidade}/modelo?formato=xlsx`} className="btn-secondary inline-flex items-center gap-1.5 text-sm" data-acao="baixar-modelo-xlsx">
            <Download className="w-4 h-4" /> Modelo Excel (.xlsx)
          </a>
          <a href={`/api/importacao/${entidade}/modelo?formato=csv`} className="btn-secondary inline-flex items-center gap-1.5 text-sm" data-acao="baixar-modelo-csv">
            <Download className="w-4 h-4" /> Modelo CSV
          </a>
        </div>
        {(def.baixar || entidade === "contratos" || entidade === "pmocs" || (familiaDe("clientes").includes(entidade) && entidade !== "clientes")) && (
          <a href={`/api/importacao/${entidade}/exportar`} className="text-xs font-medium text-primary-700 hover:underline inline-flex items-center gap-1" data-acao="baixar-cadastrados">
            <Download className="w-3.5 h-3.5" /> {def.baixar ?? <>Baixar {def.plural} já cadastrad{def.feminino ? "as" : "os"}{!def.soCadastra && " (para editar em massa)"}</>}
          </a>
        )}
        {/* Onde o "baixar" mora no próprio assistente (def.baixar), a dica de usar o botão da lista não vale */}
        {!def.baixar && !def.soCadastra && <p className="text-xs text-ink-muted flex items-center gap-1" data-dica-exportar>
          Edição em massa de cadastros existentes
          <Dica rotulo="Edição em massa" lado="direita" texto={<>
            Use <strong>Baixar planilha</strong> na lista: o arquivo vem no mesmo formato, com o <strong>id_sistema</strong>
            {def.colunas.some((c) => c.chave === "codigo") ? " e o código" : ""} de cada {def.singular}. Edite e envie aqui: o registro é <strong>atualizado</strong>, sem duplicar.
          </>} />
        </p>}
      </section>}

      {/* 2. Envio */}
      {etapa !== "feito" && !continuacao && (
        <section className="card-padded space-y-3">
          <h2 className="card-title">{aceitaXml ? "2. Envie os XML" : "2. Envie a planilha preenchida"}</h2>
          <input ref={inputRef} type="file" accept={aceitaXml ? ".xml,text/xml,application/xml" : ACEITA_PLANILHA}
            multiple={aceitaXml} className="hidden" onChange={(e) => escolher(e.target.files)} data-campo="arquivo" />
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="secondary" onClick={() => inputRef.current?.click()} disabled={etapa === "analisando" || etapa === "gravando"}>
              <Upload className="w-4 h-4" /> {aceitaXml ? (arquivo ? "Trocar os XML" : "Escolher os XML") : arquivo ? "Trocar arquivo" : "Escolher arquivo"}
            </Button>
            {arquivo && <span className="flex items-center gap-1.5 text-sm text-ink min-w-0"><FileSpreadsheet className="w-4 h-4 text-ink-muted shrink-0" /><span className="truncate" data-arquivos={arquivos.length}>{arquivos.length > 1 ? `${arquivos.length} XML de NF-e` : arquivo.name}</span></span>}
            {etapa === "analisando" && <span className="flex items-center gap-1.5 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" /> Analisando…</span>}
          </div>
          {aceitaXml ? (
            <p className="text-xs text-ink-muted flex items-center gap-1" data-dica-xml>
              Até 500 notas e 5 MB juntos.
              <Dica rotulo="Notas que ficam de fora" lado="direita" texto="Nada é salvo antes da confirmação. Ficam de fora, com o motivo: nota de compra, de outra empresa, para a própria empresa, sem destinatário ou repetida. Arquivo que não é NF-e também fica de fora." />
            </p>
          ) : <p className="text-xs text-ink-muted">Excel (.xlsx ou .xls) ou CSV, até 5 MB e 5.000 linhas. Com erro, nada entra.</p>}
          {xmlRecusados.length > 0 && (
            <div className="text-xs space-y-1" data-xml-recusados>
              <p className="font-medium text-atencao-texto">{xmlRecusados.length === 1 ? "1 arquivo ficou de fora:" : `${xmlRecusados.length} arquivos ficaram de fora:`}</p>
              <ul className="space-y-0.5">{xmlRecusados.slice(0, 20).map((r) => <li key={r.arquivo + r.motivo} className="text-ink-muted break-words"><span className="text-ink">{r.arquivo}</span>: {r.motivo}</li>)}</ul>
              {xmlRecusados.length > 20 && <p className="text-ink-muted">e mais {xmlRecusados.length - 20}.</p>}
            </div>
          )}
        </section>
      )}
      {erro && <p className="flex items-start gap-2 text-sm text-atrasado" role="alert"><AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> {erro}</p>}

      <div ref={resposta} className="scroll-mt-4 !mt-0" data-resposta-planilha />
      {/* Ligar colunas (planilha de outro sistema) */}
      {ligar && etapa !== "feito" && (
        <LigarColunas key={JSON.stringify(ligar.ligadas)} colunas={colunasDaLeitura(def)} ligar={ligar} ocupado={etapa === "analisando"}
          fixos={ajustes.fixos ?? {}} onAplicar={aplicarLigacao} onCancelar={analise ? () => setLigar(null) : undefined} />
      )}

      {/* 3. Prévia */}
      {analise && etapa !== "feito" && (
        <section className="bg-white rounded-card border border-surface-border shadow-card" data-previa>
          <div className="px-4 py-4 border-b border-surface-border space-y-3">
            <h2 className="card-title">{continuacao ? `Confira os ${def.plural}` : "3. Confira a prévia"}</h2>
            {/* A planilha que só cadastra (contratos, PMOCs, receitas) nunca atualiza: sem o contador que seria sempre 0 */}
            <div className={cn("grid gap-2 text-center", GRADE_CONTADORES[(def.soCadastra ? 2 : 3) + (analise.resumo.fora ? 1 : 0)])}>
              <Contador valor={analise.resumo.criar} rotulo={textoSera(analise.resumo.criar, "criad", !!def.feminino)} cls="text-success-700" dado="criar" />
              {!def.soCadastra && <Contador valor={analise.resumo.atualizar} rotulo={textoSera(analise.resumo.atualizar, "atualizad", !!def.feminino)} cls="text-primary-700" dado="atualizar" />}
              <Contador valor={analise.resumo.erros} rotulo="com erro" cls="text-atrasado-texto" dado="erro" />
              {!!analise.resumo.fora && <Contador valor={analise.resumo.fora} rotulo={analise.resumo.fora === 1 ? "fica de fora" : "ficam de fora"} cls="text-ink-muted" dado="fora" />}
            </div>
            <div className="flex flex-wrap gap-2 text-sm" role="tablist">
              {([["todos", `Todas (${analise.resumo.total})`], ["criar", `Criar (${analise.resumo.criar})`],
                ["atualizar", `Atualizar (${analise.resumo.atualizar})`], ["erro", `Com erro (${analise.resumo.erros})`], ["fora", `De fora (${analise.resumo.fora ?? 0})`], ["aviso", `Com aviso (${nAvisos})`]] as const)
                .filter(([k]) => k === "todos" || (k === "criar" ? analise.resumo.criar : k === "atualizar" ? analise.resumo.atualizar : k === "erro" ? analise.resumo.erros : k === "fora" ? analise.resumo.fora ?? 0 : nAvisos) > 0)
                .map(([k, r]) => (
                  <button key={k} type="button" onClick={() => setFiltro(k)} data-filtro={k}
                    className={cn("px-3 py-1 rounded-full border text-xs font-medium", filtro === k ? "bg-ink text-white border-ink" : "bg-white text-ink-muted border-surface-border hover:text-ink")}>
                    {r}
                  </button>
                ))}
            </div>
            {/* Coluna trocada se corrige na ligação: retirar tudo ali perderia a planilha inteira */}
            {comErro.length > 1 && !colunasTrocadas.length && (
              <button type="button" onClick={() => corrigir(Object.fromEntries(comErro.map((l) => [l.linha, null])))} disabled={etapa !== "previa"}
                className="block text-xs font-medium text-primary-700 hover:underline max-md:py-1.5" data-acao="retirar-com-erro">Retirar as {comErro.length} linhas com erro</button>
            )}
            {colunasTrocadas.length > 0 && (
              <div className="rounded-lg border border-atencao bg-atencao-claro px-3 py-2 text-sm text-atencao-texto space-y-1" data-coluna-trocada>
                {colunasTrocadas.map((c) => (
                  <p key={c.coluna}>
                    <strong>{nomeDaColuna(c.coluna)}</strong>: {c.linhas} de {analise.resumo.total} linhas com erro.
                    {analise.colunas.ligadas[c.coluna] && <> Está ligada à coluna “{analise.colunas.ligadas[c.coluna]}” da planilha, que parece ser a errada.</>}
                  </p>
                ))}
                {!ligar && !ehXml && <button type="button" onClick={() => setLigar(analise.colunas)} className="font-medium underline" data-acao="corrigir-ligacao">Corrigir a ligação das colunas</button>}
              </div>
            )}
            {faltaLigar.length > 0 && !ehXml && (
              <div className="rounded-lg border border-atencao bg-atencao-claro px-3 py-2 text-sm text-atencao-texto flex flex-wrap items-center justify-between gap-x-3 gap-y-1" role="status" data-falta-ligar>
                <p><strong>Não {faltaLigar.length === 1 ? "entra" : "entram"}: {faltaLigar.join(", ")}.</strong> Nenhuma coluna da planilha foi reconhecida.</p>
                {!ligar && <button type="button" onClick={() => setLigar(analise.colunas)} className="font-medium underline" data-acao="ligar-o-que-falta">Ligar colunas</button>}
              </div>
            )}
            {!ligar && !ehXml && analise.colunas && <CompetenciaDaPlanilha ligar={analise.colunas} colunas={colunasDaLeitura(def)} linhas={analise.linhas} ocupado={etapa !== "previa"} onTrocar={(l) => { setLigacoes(l); void enviar(false, arquivos, l); }} />}
            {!podeAtualizar && (
              <p className="text-xs text-atencao-texto">Sem permissão para editar {def.plural}: tire da planilha as linhas de quem já existe.</p>
            )}
            <ResumoAjustes ajustes={ajustes} ocupado={etapa !== "previa"} onDesfazer={() => { const aj = { fixos: ajustes.fixos }; setAjustes(aj); setParaLocais([]); void enviar(false, arquivos, ligacoes, aj); }} />
            {paraLocais.length > 0 && <p className="text-xs text-ink-muted" data-para-locais={paraLocais.length}>{plural(paraLocais.length, "linha vira local", "linhas viram local")} do cliente, depois desta importação.</p>}
            {analise.nota && <p className="text-sm text-ink" data-nota-previa>{analise.nota}</p>}
            {def.avisoPrevia && <p className="text-xs text-ink-muted" data-aviso-previa>{def.avisoPrevia}</p>}
            {analise.colunasIgnoradas.length > 0 && (
              <p className="text-xs text-ink-muted">Colunas que não entram: {analise.colunasIgnoradas.join(", ")}. Ligue abaixo a que faltar.</p>
            )}
            {!ligar && !ehXml && (
              <button type="button" onClick={() => setLigar(analise.colunas)} className="text-xs font-medium text-primary-700 hover:underline inline-flex items-center gap-1" data-acao="abrir-ligacao">
                <Link2 className="w-3.5 h-3.5" /> Conferir como as colunas foram ligadas
              </button>
            )}
          </div>
          <ul className="divide-y divide-surface-border">
            {linhas.map((l) => (
              <li key={l.linha} className="px-4 py-3 flex items-start gap-3" data-linha-status={l.status}>
                <span className="text-xs text-ink-subtle tabular-nums w-14 shrink-0 pt-0.5">linha {l.linha}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-ink truncate">{l.rotulo || "(sem nome)"}</p>
                  {l.erros.map((e) => <p key={e} className={cn("text-xs break-words", l.status === "fora" ? "text-ink-muted" : "text-atrasado")}>• {mensagemDaLinha(e, titulos)}</p>)}
                  {l.status !== "erro" && l.avisos?.map((a) => <p key={a} className="text-xs text-atencao-texto break-words" data-linha-aviso>• {a}</p>)}
                  {l.status === "atualizar" && l.muda && <p className="text-xs text-ink-muted break-words" data-linha-muda>{l.muda}</p>}
                  <CorrigirLinha l={l} colunas={colunasDaLeitura(def)} linhas={analise.linhas} ocupado={etapa !== "previa"} onCorrigir={corrigir} />
                  {podeLocais && l.status === "erro" && MESMO_DOCUMENTO.test(l.erros[0] ?? "") && (
                    <button type="button" onClick={() => levarParaLocais(l)} disabled={etapa !== "previa"}
                      className="text-xs font-medium text-primary-700 hover:underline max-md:py-1.5" data-acao="importar-como-local">Importar como local do cliente</button>
                  )}
                </div>
                <span className={cn("text-[11px] font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap", STATUS[l.status].cls)}>{STATUS[l.status].rotulo}</span>
              </li>
            ))}
          </ul>
          {/* Preso embaixo: com 300 linhas, o Confirmar fica à vista sem rolar a lista até o fim */}
          <div className="sticky -bottom-5 z-10 px-4 py-3 border-t border-surface-border bg-white rounded-b-card space-y-3" data-rodape-previa>
            <p className="text-sm text-ink">
              {analise.resumo.erros > 0 ? <span className="text-atrasado-texto" data-bloqueada>{textoErros(analise.resumo.erros)}</span> : gravaveis > 0
                ? <>Serão {def.feminino ? "gravadas" : "gravados"} <strong>{analise.resumo.criar}</strong> {textoNovos(analise.resumo.criar, !!def.feminino)}{!def.soCadastra && <> e <strong>{analise.resumo.atualizar}</strong> {analise.resumo.atualizar === 1 ? "atualização" : "atualizações"}</>}.{!!analise.resumo.fora && <> {textoFora(analise.resumo.fora)}</>}{nAvisos > 0 && <> {textoAvisos(nAvisos)}</>}</>
                : (analise.resumo.fora ?? 0) > 0 ? "Nada a gravar: tudo já está no Frivo." : "Nenhuma linha para gravar."}
            </p>
            <div className="flex flex-wrap gap-2 justify-end">
              {analise.resumo.erros > 0 && (
                <Button type="button" variant="primary" onClick={() => planilhaErros(analise.linhas)} loading={baixando} data-acao="baixar-erros">
                  <Download className="w-4 h-4" /> Planilha com os erros
                </Button>
              )}
              <Button type="button" variant="secondary" onClick={recomecar}>Cancelar</Button>
              <Button type="button" onClick={() => enviar(true)} disabled={gravaveis === 0 || analise.resumo.erros > 0} loading={etapa === "gravando"} data-acao="confirmar-importacao">
                Confirmar importação
              </Button>
            </div>
          </div>
        </section>
      )}

      {/* 4. Resultado */}
      {etapa === "feito" && resultado && (
        <section className="card-padded space-y-3" data-resultado>
          <p className="flex items-center gap-2 text-base font-semibold text-ink"><CheckCircle2 className="w-5 h-5 text-success-600" /> Importação concluída</p>
          <p className="text-sm text-ink" data-resumo-final>
            <strong>{resultado.criados}</strong> {textoFeitos(resultado.criados, "criad", !!def.feminino)}{!def.soCadastra && <>, <strong>{resultado.atualizados}</strong> {textoFeitos(resultado.atualizados, "atualizad", !!def.feminino)}</>}{!!resultado.fora?.length && <>, <strong>{resultado.fora.length}</strong> {resultado.fora.length === 1 ? "ficou" : "ficaram"} de fora</>}.
          </p>
          {!!resultado.observacoes?.length && (
            <ul className="text-sm text-ink-muted space-y-0.5" data-observacoes>
              {resultado.observacoes.map((o) => <li key={o}>{o}</li>)}
            </ul>
          )}
          {!!resultado.avisos?.length && (
            <div className="space-y-1" data-avisos-resultado>
              <p className="text-sm font-medium text-atencao-texto">{plural(resultado.avisos.length, "linha gravada", "linhas gravadas")} com aviso. Revise:</p>
              <ul className="text-xs text-atencao-texto space-y-0.5 max-h-48 overflow-y-auto">
                {resultado.avisos.slice(0, 50).map((a) => <li key={a.linha}>linha {a.linha}{a.rotulo ? ` (${a.rotulo})` : ""}: {a.avisos.join(" ")}</li>)}
                {resultado.avisos.length > 50 && <li>… e mais {resultado.avisos.length - 50} — veja todos na planilha de avisos.</li>}
              </ul>
            </div>
          )}
          {!!resultado.fora?.length && (
            <div className="space-y-1" data-fora-resultado>
              <p className="text-sm font-medium text-ink">Não {resultado.fora.length === 1 ? "entrou" : "entraram"} de propósito (não é erro):</p>
              <ul className="text-xs text-ink-muted space-y-0.5 max-h-32 overflow-y-auto">
                {resultado.fora.slice(0, 50).map((e) => <li key={e.linha}>linha {e.linha}{e.rotulo ? ` (${e.rotulo})` : ""}: {e.erros.join(" ")}</li>)}
                {resultado.fora.length > 50 && <li>… e mais {resultado.fora.length - 50}.</li>}
              </ul>
            </div>
          )}
          {paraLocais.length > 0 && !importandoLocais && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-atencao bg-atencao-claro px-3 py-2" data-falta-locais>
              <p className="text-sm text-atencao-texto">{plural(paraLocais.length, "local ainda não entrou.", "locais ainda não entraram.")}</p>
              <Button type="button" onClick={() => setImportandoLocais(new File([planilhaDeLocais(paraLocais)], "locais-da-planilha-de-clientes.csv", { type: "text/csv" }))} data-acao="importar-locais">
                <FileUp className="w-4 h-4" /> Importar {plural(paraLocais.length, "local", "locais")}
              </Button>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {!!resultado.avisos?.length && (
              <Button type="button" variant="secondary" onClick={() => planilhaErros(resultado.avisos!.map((a) => ({ linha: a.linha, rotulo: a.rotulo, valores: a.valores, erros: a.avisos })), "avisos")} loading={baixando} data-acao="baixar-avisos">
                <Download className="w-4 h-4" /> Baixar avisos (para revisar)
              </Button>
            )}
            <Button type="button" variant="secondary" onClick={recomecar} data-acao="recomecar">Importar outra planilha</Button>
            {resultado.loteId && (resultado.criados > 0 || !!resultado.custosIniciais) && podeDesfazer && (
              <DesfazerImportacao lote={{ id: resultado.loteId, entidade, arquivo: arquivos.map((a) => a.name).join(", "), criadoEm: new Date().toISOString() }}
                onDesfeito={(terminou) => { if (terminou) recomecar(); onConcluido?.(); }} />
            )}
            {depois}
          </div>
        </section>
      )}
      {importandoLocais && <AssistenteImportacao entidade="unidades" inicial={importandoLocais} continuacao onConcluido={() => { setParaLocais([]); onConcluido?.(); }} />}
    </div>
  );
}

/**
 * Ligar colunas: cada coluna do modelo ← uma coluna da planilha (ou "não importar"). Uma coluna da
 * planilha só liga a uma do modelo (escolher de novo tira da anterior). Aplicar refaz a prévia.
 * Com `fixos`, a coluna que a planilha não tem pode receber o mesmo valor em todas as linhas.
 */
const VALOR_FIXO = "*valor-fixo*";
export function LigarColunas({ colunas, ligar: recebida, ocupado, onAplicar, onCancelar, fixos }: {
  colunas: ColunaImportacao[]; ligar: LigacaoColunas; ocupado: boolean; onAplicar: (l: Ligacoes, fixos: Record<string, string>) => void; onCancelar?: () => void;
  /** Os valores já escolhidos para a planilha inteira. Ausente: a tela não oferece o valor fixo */
  fixos?: Record<string, string>;
}) {
  const ligar = ligacaoDaPlanilha(recebida);
  const [iguais, setIguais] = useState<Record<string, string>>(fixos ?? {});
  const [valores, setValores] = useState<Record<string, string | null>>(() => ({ ...ligar.ligadas }));
  const faltando = colunas.filter((c) => c.obrig && !valores[c.chave] && !iguais[c.chave]?.trim());
  function trocar(chave: string, escolha: string | null) {
    const cab = escolha === VALOR_FIXO ? null : escolha;
    setIguais((x) => { const n = { ...x }; if (escolha === VALOR_FIXO) n[chave] = ""; else delete n[chave]; return n; });
    setValores((v) => {
      const novo = { ...v };
      if (cab) for (const k of Object.keys(novo)) if (novo[k] === cab) novo[k] = null;
      novo[chave] = cab;
      return novo;
    });
  }
  return (
    <section className="card-padded space-y-3" data-ligar-colunas>
      <h2 className="card-title flex items-center gap-1">
        Ligar colunas
        <Dica rotulo="Ligar colunas" lado="direita" texto="Para a planilha exportada de outro sistema: diga em qual coluna dela está cada informação. Não é preciso renomear nada na planilha." />
      </h2>
      {ligar.faltando.length > 0 && (
        <p className="text-sm text-atencao-texto">A planilha não tem {ligar.faltando.length > 1 ? "as colunas" : "a coluna"} {ligar.faltando.map((t, i) => <span key={t}>{i > 0 && ", "}<strong>{nomeDaColuna(t)}</strong></span>)} com esse nome. {fixos ? "Escolha a coluna ou o mesmo valor para todas as linhas." : "Escolha a coluna de cada informação."}</p>
      )}
      <div className="divide-y divide-surface-border border border-surface-border rounded-lg">
        {colunas.filter((c) => c.chave !== "id_sistema" || ligar.cabecalho.includes(valores[c.chave] ?? "")).map((c) => (
          <div key={c.chave} className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3 px-3 py-2">
            <span className="sm:w-44 shrink-0 text-sm text-ink">
              {nomeDaColuna(c.titulo)}{c.obrig && <span className="text-atrasado"> *</span>}
            </span>
            <select aria-label={nomeDaColuna(c.titulo)} value={iguais[c.chave] !== undefined ? VALOR_FIXO : valores[c.chave] ?? ""} onChange={(e) => trocar(c.chave, e.target.value || null)} data-ligacao={c.chave}
              className={cn("input-base text-sm min-w-0 flex-1", faltando.includes(c) && "border-atrasado/50")}>
              <option value="">— não importar —</option>
              {fixos && <option value={VALOR_FIXO}>Mesmo valor em todas</option>}
              {ligar.cabecalho.map((h) => <option key={h} value={h}>{h}</option>)}
            </select>
            {iguais[c.chave] !== undefined && (c.opcoes
              ? (
                <select aria-label={`${nomeDaColuna(c.titulo)} de todas as linhas`} value={iguais[c.chave]} onChange={(e) => setIguais((x) => ({ ...x, [c.chave]: e.target.value }))} className="input-base text-sm min-w-0 flex-1" data-valor-fixo={c.chave}>
                  <option value="">Selecione</option>
                  {c.opcoes.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              )
              : <input aria-label={`${nomeDaColuna(c.titulo)} de todas as linhas`} value={iguais[c.chave]} onChange={(e) => setIguais((x) => ({ ...x, [c.chave]: e.target.value }))} placeholder={c.exemplo ? `Ex.: ${c.exemplo}` : undefined} className="input-base text-sm min-w-0 flex-1" data-valor-fixo={c.chave} />)}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 justify-end">
        {onCancelar && <Button type="button" variant="secondary" onClick={onCancelar}>Fechar</Button>}
        <Button type="button" onClick={() => onAplicar(valores, Object.fromEntries(Object.entries(iguais).filter(([, v]) => v.trim())))} disabled={faltando.length > 0} loading={ocupado} data-acao="aplicar-ligacao">
          Aplicar e conferir
        </Button>
      </div>
      {faltando.length > 0 && <p className="text-xs text-ink-muted text-right">Falta ligar: {faltando.map((c) => nomeDaColuna(c.titulo)).join(", ")}.</p>}
    </section>
  );
}

function Contador({ valor, rotulo, cls, dado }: { valor: number; rotulo: string; cls: string; dado: string }) {
  return (
    <div className="rounded-lg border border-surface-border bg-surface-alt/40 px-2 py-2" data-contador={dado}>
      <p className={cn("text-xl font-bold tabular-nums", cls)}>{valor}</p>
      <p className="text-[11px] text-ink-muted">{rotulo}</p>
    </div>
  );
}

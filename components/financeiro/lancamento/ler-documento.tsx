"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Barcode, Camera, Copy as CopyIcon, FileText, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { formatarCpfCnpj, formatarData, formatarMoeda } from "@/lib/utils";
import { descricaoDaLeitura, documentoNaFrase, nomeDoDocumento, nomeLegivel, type CampoDocumento } from "@/lib/financeiro/documento-despesa";
import { dataUrlParaArquivo, reduzirImagem, FOTO_ETIQUETA } from "@/lib/imagem-cliente";
import type { Duplicidade, LeituraCompleta } from "@/lib/financeiro/documento-despesa-server";
import type { CampoDestacavel, DestaqueCampo, PreenchimentoDocumento } from "@/components/financeiro/lancamento/form-lancamento";

/**
 * O que a leitura vira na Nova despesa: cada campo lido entra preenchido e marcado; o que o documento não trazia fica
 * vazio e marcado (nunca um valor inventado); valor e vencimento lidos ficam "a conferir" (o Salvar é a confirmação).
 * O fornecedor só entra quando está cadastrado na empresa; a descrição usa o nome do cadastro. A categoria vem do
 * histórico desse fornecedor (marcada como sugestão, com quantas contas a usaram) e o arquivo lido vai para a aba Anexo.
 * No boleto sem data de emissão, a competência é o vencimento, marcada para conferir.
 */
export function preenchimentoDaLeitura(lc: LeituraCompleta, arquivo?: File | null): PreenchimentoDocumento {
  const l = lc.leitura;
  // Valor e vencimento sempre a conferir; na leitura por IA, também o que ela leu com dúvida
  const conferir = new Set<string>(lc.conferir);
  const marca = (lido: boolean, campo: CampoDocumento): DestaqueCampo => (!lido ? "naoLido" : conferir.has(campo) ? "conferir" : "lido");
  // Boleto sem data de emissão: a competência é o vencimento, a conferir (em vez de ficar em branco)
  const competenciaDoVencimento = l.tipo === "BOLETO" && !l.dataEmissao && !!l.vencimento;
  const destaques: Partial<Record<CampoDestacavel, DestaqueCampo>> = {
    dataCompetencia: competenciaDoVencimento ? "conferir" : marca(!!l.dataEmissao, "dataEmissao"),
    descricao: "lido",
    valor: marca(l.valor != null, "valor"),
    codigoReferencia: marca(!!l.numeroDocumento, "numeroDocumento"),
    dataVencimento: marca(!!l.vencimento, "vencimento"),
  };
  // O fornecedor: cadastrado entra marcado; lido e não cadastrado fica em branco (com o "Cadastrar fornecedor"); não lido, marcado
  if (lc.fornecedor) destaques.contraparte = conferir.has("fornecedor") ? "conferir" : "lido";
  else if (!l.fornecedorDocumento && !l.fornecedorNome) destaques.contraparte = "naoLido";
  const boleto = l.tipo === "BOLETO" && !!l.linhaDigitavel;
  if (boleto) destaques.forma = "lido";
  const cat = lc.categoria;
  if (cat) destaques.categoria = "sugerido";
  return {
    campos: {
      contraparteId: lc.fornecedor?.id ?? "",
      competencia: (competenciaDoVencimento ? l.vencimento : l.dataEmissao) ?? "",
      descricao: descricaoDaLeitura(l, lc.fornecedor?.nome),
      valor: l.valor,
      codigoReferencia: l.numeroDocumento ?? "",
      vencimento: l.vencimento,
      ...(boleto && { forma: "BOLETO" }),
      ...(cat && { categoriaId: cat.id }),
    },
    parcelas: l.parcelas.length >= 2 ? l.parcelas.map((p) => ({ vencimento: p.vencimento, valor: p.valor })) : undefined,
    destaques,
    ...((cat || competenciaDoVencimento) && { dicas: {
      ...(cat && { categoria: dicaDaCategoria(cat.vezes, cat.de) }),
      ...(competenciaDoVencimento && { dataCompetencia: "Igual ao vencimento: confira" }),
    } }),
    ...(arquivo && { arquivo }),
  };
}

/** "Sugerida: usada na última conta do fornecedor", "… nas 4 contas …", "… em 3 de 4 contas do fornecedor" */
export function dicaDaCategoria(vezes: number, de: number): string {
  if (de <= 1) return "Sugerida: usada na última conta do fornecedor";
  return vezes >= de ? `Sugerida: usada nas ${de} contas do fornecedor` : `Sugerida: usada em ${vezes} de ${de} contas do fornecedor`;
}

/** A leitura falhou, mas a foto não se perdeu (o painel do Ler documento e o Conta por foto do menu) */
export const TEXTO_NO_ANEXO = "O arquivo está no Anexo.";

/** O arquivo da foto reduzida, com o nome da original (IMG_2041.heic → IMG_2041.jpg) */
function arquivoDaFoto(envio: Blob, original: File): File {
  if (envio === original) return original;
  const base = (original.name || "documento").replace(/\.[^.]*$/, "") || "documento";
  return new File([envio], `${base}.jpg`, { type: envio.type || "image/jpeg" });
}

/**
 * O corpo da leitura de um arquivo (o botão Ler documento e o chat da Frivo IA): a foto vai reduzida (1600 px, JPEG),
 * como a foto da etiqueta; XML e PDF vão como estão. `arquivo`: o que vai para a aba Anexo da conta.
 */
export async function corpoDaLeitura(f: File): Promise<{ corpo: FormData; arquivo: File }> {
  const corpo = new FormData();
  if (f.type === "application/pdf" || !f.type.startsWith("image/")) { corpo.append("arquivo", f); return { corpo, arquivo: f }; }
  let envio: Blob = f;
  try {
    const { imagem } = await reduzirImagem(f, FOTO_ETIQUETA.ladoMax, FOTO_ETIQUETA.qualidade);
    // Sem fetch: a CSP do site recusa o fetch de data URL, e a foto ia no tamanho original
    envio = dataUrlParaArquivo(imagem.dataUrl, "documento.jpg");
  } catch { /* o navegador não abriu a foto: vai a original e o servidor confere o formato */ }
  corpo.append("arquivo", envio, "documento.jpg");
  return { corpo, arquivo: arquivoDaFoto(envio, f) };
}

/**
 * O fornecedor lido e não cadastrado: o cadastro rápido já abre com a razão social (maiúsculas arrumadas), o CNPJ, o
 * telefone e o e-mail do documento. O cadastro de fornecedor não tem campos de endereço: o do XML vai em Observações.
 */
export function cadastroDoFornecedor(lc: LeituraCompleta): { rotulo: string; valores: Record<string, string>; contexto: string } | null {
  const l = lc.leitura;
  if (lc.fornecedor || !l.fornecedorDocumento) return null;
  const doc = nomeDoDocumento(l);
  return {
    rotulo: "Cadastrar fornecedor",
    contexto: `com os dados ${documentoNaFrase(l, "d")}`,
    valores: {
      nome: nomeLegivel(l.fornecedorNome),
      documento: formatarCpfCnpj(l.fornecedorDocumento),
      ...(l.fornecedorTelefone && { telefone: l.fornecedorTelefone }),
      ...(l.fornecedorEmail && { email: l.fornecedorEmail }),
      ...(l.fornecedorEndereco && { observacoes: `Endereço (${doc}): ${l.fornecedorEndereco}` }),
    },
  };
}

/**
 * LER DOCUMENTO (Frivo IA, Fase 2): o botão no cabeçalho da Nova despesa, ao lado do título, com um painel pequeno:
 * Enviar XML da NF-e e Colar linha do boleto (lidos sem IA) e Foto ou PDF do documento (lido pela IA, com os dígitos
 * conferidos no servidor). Lê e preenche a tela; quem grava é o Salvar de sempre.
 */
export function BotaoLerDocumento<T = LeituraCompleta>({
  onLido, onNaoLido, rota = "/api/contas-pagar/ler-documento", rotuloXml = "Enviar XML da NF-e", comBoleto = true, abrirAoCarregar = false,
}: {
  onLido: (l: T, arquivo: File | null) => void;
  /** A foto ou o PDF que não deu para ler: a tela guarda no Anexo, sem mexer no que já foi digitado (true = guardou) */
  onNaoLido?: (arquivo: File) => boolean;
  /** A rota da leitura: a da Nova despesa (padrão) ou a da Nova receita (/api/contas-receber/ler-documento) */
  rota?: string;
  rotuloXml?: string;
  /** Colar linha do boleto: só na despesa (a receita não paga boleto) */
  comBoleto?: boolean;
  /** Abre o painel ao carregar a tela (o "Preencher com a ajuda da IA" do botão Nova receita) */
  abrirAoCarregar?: boolean;
}) {
  const [aberto, setAberto] = useState(abrirAoCarregar);
  const [colando, setColando] = useState(false);
  const [linha, setLinha] = useState("");
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const caixaRef = useRef<HTMLDivElement>(null);
  const arquivoRef = useRef<HTMLInputElement>(null);
  const fotoRef = useRef<HTMLInputElement>(null);
  const linhaRef = useRef<HTMLInputElement>(null);

  // Fecha ao clicar fora ou com Esc
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (caixaRef.current && !caixaRef.current.contains(e.target as Node)) setAberto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", esc); };
  }, [aberto]);
  useEffect(() => { if (colando) linhaRef.current?.focus(); }, [colando]);

  async function ler(corpo: FormData, arquivo: File | null = null, guardar = false) {
    const noAnexo = () => (guardar && arquivo && onNaoLido?.(arquivo) ? ` ${TEXTO_NO_ANEXO}` : "");
    setLendo(true); setErro(null);
    try {
      const r = await fetch(rota, { method: "POST", body: corpo });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(`${typeof d?.erro === "string" ? d.erro : "Não foi possível ler o documento. Tente de novo."}${noAnexo()}`); return; }
      setLinha(""); setColando(false); setAberto(false);
      onLido(d as T, arquivo);
    } catch { setErro(`Sem conexão. Tente de novo.${noAnexo()}`); } finally { setLendo(false); }
  }
  const lerArquivo = (f: File | undefined) => { if (!f) return; const fd = new FormData(); fd.append("arquivo", f); void ler(fd, f); };
  // Foto: reduzida aqui (1600 px, JPEG) antes de ir para a IA, como a foto da etiqueta; PDF vai como está
  async function lerFoto(f: File | undefined) {
    if (!f) return;
    setLendo(true); setErro(null);
    const { corpo, arquivo } = await corpoDaLeitura(f);
    void ler(corpo, arquivo, true);
  }
  const lerLinha = () => { if (!linha.trim()) return; const fd = new FormData(); fd.append("texto", linha.trim()); void ler(fd); };
  const OPCAO = "flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-ink hover:bg-surface-page disabled:opacity-60";

  return (
    <div ref={caixaRef} className="relative" data-ler-documento>
      <Button type="button" variant="outline" onClick={() => { setAberto((a) => !a); setErro(null); }}
        title="Ler documento" aria-expanded={aberto} aria-haspopup="dialog" data-botao-ler-documento>
        <ScanLine className="w-4 h-4" /><span className="sr-only sm:not-sr-only">Ler documento</span>
      </Button>
      <input ref={arquivoRef} type="file" accept=".xml,text/xml,application/xml" className="sr-only" tabIndex={-1} aria-label={rotuloXml.replace(/^Enviar /, "Arquivo ")}
        data-arquivo-documento onChange={(e) => { lerArquivo(e.target.files?.[0]); e.target.value = ""; }} />
      <input ref={fotoRef} type="file" accept="image/*,application/pdf" className="sr-only" tabIndex={-1} aria-label="Foto ou PDF do documento"
        data-arquivo-foto onChange={(e) => { void lerFoto(e.target.files?.[0]); e.target.value = ""; }} />
      {aberto && (
        <div role="dialog" aria-label="Ler documento" data-painel-ler-documento
          className="absolute right-0 top-full z-30 mt-2 w-[min(22rem,calc(100vw-2rem))] max-sm:fixed max-sm:inset-x-4 max-sm:top-[calc(4.25rem+var(--area-segura-topo))] max-sm:mt-0 max-sm:w-auto rounded-card border border-surface-border bg-white p-2 shadow-card">
          <button type="button" className={OPCAO} onClick={() => arquivoRef.current?.click()} disabled={lendo} data-enviar-xml>
            <FileText className="w-4 h-4 text-acento" aria-hidden /> {rotuloXml}
          </button>
          <button type="button" className={OPCAO} onClick={() => fotoRef.current?.click()} disabled={lendo} data-enviar-foto>
            <Camera className="w-4 h-4 text-acento" aria-hidden /> Foto ou PDF do documento
          </button>
          {comBoleto && <button type="button" className={OPCAO} onClick={() => setColando((c) => !c)} disabled={lendo} aria-expanded={colando} data-colar-linha>
            <Barcode className="w-4 h-4 text-acento" aria-hidden /> Colar linha do boleto
          </button>}
          {comBoleto && colando && (
            <div className="flex gap-2 px-1 pb-1 pt-1">
              <Input ref={linhaRef} value={linha} onChange={(e) => setLinha(e.target.value)} inputMode="numeric" autoComplete="off" spellCheck={false}
                placeholder="Linha digitável ou código de barras" maxLength={200} aria-label="Linha digitável do boleto" data-linha-documento
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); lerLinha(); } }} />
              <Button type="button" size="sm" onClick={lerLinha} loading={lendo} disabled={!linha.trim()} data-ler-linha>Ler</Button>
            </div>
          )}
          {lendo && !colando && <p className="px-3 pb-1 text-xs text-ink-muted" role="status" data-lendo-documento>Lendo o documento…</p>}
          {erro && <p role="alert" className="px-3 pb-1.5 pt-1 text-xs text-atrasado-texto" data-erro-leitura>{erro}</p>}
        </div>
      )}
    </div>
  );
}

/** Depois de ler: uma linha no topo do formulário. Os avisos (outro destinatário, fornecedor inativo) só quando há */
export function AvisoLeitura({ leitura, extras = [] }: { leitura: LeituraCompleta; extras?: string[] }) {
  const l = leitura.leitura;
  // O mesmo texto qualquer que seja a leitura (regra do Edione: sem cara de IA nos textos da tela)
  return (
    <div className="rounded-lg border border-acento/20 bg-acento-claro px-4 py-2.5 text-sm" role="status" data-aviso-leitura>
      <p className="text-ink">Preenchido {documentoNaFrase(l, "pel")}. Confira os campos marcados.</p>
      {[...leitura.avisos, ...extras].map((a) => (
        <p key={a} className="mt-1 flex items-start gap-1.5 text-atencao-texto" data-aviso-leitura-extra>
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />{a}
        </p>
      ))}
      <AvisoDuplicidade duplicadas={leitura.duplicadas ?? []} />
    </div>
  );
}

/** O título do aviso, pelo motivo mais forte (a lista já vem com a chave e o boleto antes do "parecido") */
export function tituloDuplicidade(duplicadas: Duplicidade[]): string | null {
  const d = duplicadas[0];
  if (!d) return null;
  if (d.tipo === "nota") return `Esta NF-e já está em Notas de compras (nº ${d.numero}).`;
  if (d.motivo === "chave") return duplicadas.length > 1 ? "Esta NF-e já foi lançada em outras contas." : "Esta NF-e já foi lançada em outra conta.";
  if (d.motivo === "boleto") return "Este boleto já foi lançado em outra conta.";
  return "Já existe conta deste fornecedor com o mesmo valor e vencimento.";
}

/** "Conta 123 · Peças da NF-e 4521 · R$ 1.749,30 · vence 14/11/2026" */
export function linhaDuplicidade(d: Duplicidade): string {
  if (d.tipo === "nota") return [`NF-e ${d.numero}`, d.descricao, d.valor != null ? formatarMoeda(d.valor) : null].filter(Boolean).join(" · ");
  return [`Conta ${d.numero}`, d.descricao, d.valor != null ? formatarMoeda(d.valor) : null, d.vencimento ? `vence ${formatarData(d.vencimento)}` : null]
    .filter(Boolean).join(" · ");
}

const linkDuplicidade = (d: Duplicidade) => (d.tipo === "nota" ? `/estoque/notas/${d.id}` : `/financeiro/contas-pagar?conta=${encodeURIComponent(d.id)}`);

/** A pergunta do Salvar quando o documento lido já tem conta (nada é gravado sem o sim) */
export function perguntaDuplicidade(duplicadas: Duplicidade[]) {
  const titulo = tituloDuplicidade(duplicadas);
  return {
    titulo: "Possível duplicidade",
    mensagem: `${titulo ?? ""} Salvar mesmo assim?`.trim(),
    confirmarTexto: "Salvar mesmo assim",
    cancelarTexto: "Voltar e conferir",
  };
}

/**
 * PR4: o aviso de duplicidade, no topo do formulário, antes de salvar. Cada conta parecida abre em outra aba (a tela
 * lida não se perde). Só avisa: quem decide é a pessoa, no Salvar.
 */
export function AvisoDuplicidade({ duplicadas }: { duplicadas: Duplicidade[] }) {
  const titulo = tituloDuplicidade(duplicadas);
  if (!titulo) return null;
  return (
    <div className="mt-2 rounded-md border border-atencao/30 bg-atencao-claro px-3 py-2" role="alert" data-aviso-duplicidade>
      <p className="flex items-start gap-1.5 font-medium text-atencao-texto">
        <CopyIcon className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />{titulo}
      </p>
      <ul className="mt-1 space-y-0.5 pl-[1.375rem]">
        {duplicadas.map((d) => (
          <li key={`${d.tipo}-${d.id}`} className="text-ink" data-duplicada={d.motivo}>
            <a href={linkDuplicidade(d)} target="_blank" rel="noopener" className="underline decoration-ink-muted/40 underline-offset-2 hover:text-acento">
              {linhaDuplicidade(d)}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** O documento lido no chat da Frivo IA, em texto (a mensagem fica guardada na aba: nada de objeto, só texto) */
export interface ResumoDocumento {
  /** O id do documento guardado nesta aba (components/financeiro/lancamento/documento-pendente) */
  id: string;
  titulo: string;
  linhas: string[];
  avisos: string[];
}

/**
 * O cartão do chat: o que foi lido, em poucas linhas, com o que faltou dito como faltou ("não encontrado", nunca um
 * valor inventado) e os avisos (duplicidade, outro destinatário, fornecedor inativo). Sem cara de IA: é o documento.
 */
export function resumoDaLeitura(lc: LeituraCompleta, id: string): ResumoDocumento {
  const l = lc.leitura;
  const parcelas = l.parcelas.length >= 2 ? ` · ${l.parcelas.length} parcelas` : "";
  const linhas = [
    `Valor: ${l.valor != null ? formatarMoeda(l.valor) : "não encontrado"}`,
    `Vencimento: ${l.vencimento ? `${formatarData(l.vencimento)}${parcelas}` : "não encontrado"}`,
    ...(l.dataEmissao ? [`Emissão: ${formatarData(l.dataEmissao)}`] : []),
    ...(!lc.fornecedor && l.fornecedorDocumento
      ? [`Fornecedor não cadastrado (${formatarCpfCnpj(l.fornecedorDocumento)}): o cadastro vem preenchido.`] : []),
    ...(lc.categoria ? [`Categoria sugerida: ${lc.categoria.nome}`] : []),
  ];
  const duplicidade = tituloDuplicidade(lc.duplicadas ?? []);
  return { id, titulo: descricaoDaLeitura(l, lc.fornecedor?.nome), linhas, avisos: [...(duplicidade ? [duplicidade] : []), ...lc.avisos] };
}

/** A chave da NF-e lida, no campo dela (só leitura: veio do XML, conferida pelo dígito verificador) */
export function CampoChaveNfe({ chave }: { chave: string }) {
  return (
    <FormField label="Chave da NF-e" name="chaveNfe" hint="Lido do documento" className="[&_textarea]:bg-acento-claro">
      {/* Só leitura; no celular a chave quebra em 2 linhas (blocos de 4) em vez de sair cortada */}
      <Textarea value={chave.replace(/(\d{4})(?=\d)/g, "$1 ")} readOnly rows={1} className="resize-none min-h-0 leading-5 tabular-nums max-sm:h-[3.875rem]" data-chave-nfe />
    </FormField>
  );
}

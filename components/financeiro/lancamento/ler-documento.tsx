"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Barcode, Camera, FileText, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { formatarCpfCnpj } from "@/lib/utils";
import { descricaoDaLeitura, nomeDoDocumento, nomeLegivel, type CampoDocumento } from "@/lib/financeiro/documento-despesa";
import { reduzirImagem, FOTO_ETIQUETA } from "@/lib/imagem-cliente";
import type { LeituraCompleta } from "@/lib/financeiro/documento-despesa-server";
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

/** O arquivo da foto reduzida, com o nome da original (IMG_2041.heic → IMG_2041.jpg) */
function arquivoDaFoto(envio: Blob, original: File): File {
  if (envio === original) return original;
  const base = (original.name || "documento").replace(/\.[^.]*$/, "") || "documento";
  return new File([envio], `${base}.jpg`, { type: envio.type || "image/jpeg" });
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
    contexto: `com os dados da ${doc}`,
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
export function BotaoLerDocumento({ onLido }: { onLido: (l: LeituraCompleta, arquivo: File | null) => void }) {
  const [aberto, setAberto] = useState(false);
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

  async function ler(corpo: FormData, arquivo: File | null = null) {
    setLendo(true); setErro(null);
    try {
      const r = await fetch("/api/contas-pagar/ler-documento", { method: "POST", body: corpo });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(typeof d?.erro === "string" ? d.erro : "Não foi possível ler o documento."); return; }
      setLinha(""); setColando(false); setAberto(false);
      onLido(d as LeituraCompleta, arquivo);
    } catch { setErro("Erro de conexão."); } finally { setLendo(false); }
  }
  const lerArquivo = (f: File | undefined) => { if (!f) return; const fd = new FormData(); fd.append("arquivo", f); void ler(fd, f); };
  // Foto: reduzida aqui (1600 px, JPEG) antes de ir para a IA, como a foto da etiqueta; PDF vai como está
  async function lerFoto(f: File | undefined) {
    if (!f) return;
    if (f.type === "application/pdf" || !f.type.startsWith("image/")) { lerArquivo(f); return; }
    setLendo(true); setErro(null);
    let envio: Blob = f;
    try {
      const { imagem } = await reduzirImagem(f, FOTO_ETIQUETA.ladoMax, FOTO_ETIQUETA.qualidade);
      envio = await (await fetch(imagem.dataUrl)).blob();
    } catch { /* o navegador não abriu a foto: vai a original e o servidor confere o formato */ }
    const fd = new FormData(); fd.append("arquivo", envio, "documento.jpg"); void ler(fd, arquivoDaFoto(envio, f));
  }
  const lerLinha = () => { if (!linha.trim()) return; const fd = new FormData(); fd.append("texto", linha.trim()); void ler(fd); };
  const OPCAO = "flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-ink hover:bg-surface-page disabled:opacity-60";

  return (
    <div ref={caixaRef} className="relative" data-ler-documento>
      <Button type="button" variant="outline" onClick={() => { setAberto((a) => !a); setErro(null); }}
        title="Ler documento" aria-expanded={aberto} aria-haspopup="dialog" data-botao-ler-documento>
        <ScanLine className="w-4 h-4" /><span className="sr-only sm:not-sr-only">Ler documento</span>
      </Button>
      <input ref={arquivoRef} type="file" accept=".xml,text/xml,application/xml" className="sr-only" tabIndex={-1} aria-label="Arquivo XML da NF-e"
        data-arquivo-documento onChange={(e) => { lerArquivo(e.target.files?.[0]); e.target.value = ""; }} />
      <input ref={fotoRef} type="file" accept="image/*,application/pdf" className="sr-only" tabIndex={-1} aria-label="Foto ou PDF do documento"
        data-arquivo-foto onChange={(e) => { void lerFoto(e.target.files?.[0]); e.target.value = ""; }} />
      {aberto && (
        <div role="dialog" aria-label="Ler documento" data-painel-ler-documento
          className="absolute right-0 top-full z-30 mt-2 w-[min(22rem,calc(100vw-2rem))] rounded-card border border-surface-border bg-white p-2 shadow-card">
          <button type="button" className={OPCAO} onClick={() => arquivoRef.current?.click()} disabled={lendo} data-enviar-xml>
            <FileText className="w-4 h-4 text-acento" aria-hidden /> Enviar XML da NF-e
          </button>
          <button type="button" className={OPCAO} onClick={() => fotoRef.current?.click()} disabled={lendo} data-enviar-foto>
            <Camera className="w-4 h-4 text-acento" aria-hidden /> Foto ou PDF do documento
          </button>
          <button type="button" className={OPCAO} onClick={() => setColando((c) => !c)} disabled={lendo} aria-expanded={colando} data-colar-linha>
            <Barcode className="w-4 h-4 text-acento" aria-hidden /> Colar linha do boleto
          </button>
          {colando && (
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
  const nome = nomeDoDocumento(l);
  // "pelo boleto", "pela NF-e 4521", "pelo recibo 12", "pelo documento"
  const artigo = l.tipo === "NFE" || l.tipo === "NFSE" ? "pela" : "pelo";
  const doc = `${artigo} ${l.tipo === "NFE" || l.tipo === "NFSE" ? nome : nome.charAt(0).toLowerCase() + nome.slice(1)}`;
  // O mesmo texto qualquer que seja a leitura (regra do Edione: sem cara de IA nos textos da tela)
  return (
    <div className="rounded-lg border border-acento/20 bg-acento-claro px-4 py-2.5 text-sm" role="status" data-aviso-leitura>
      <p className="text-ink">Preenchido {doc}. Confira os campos marcados.</p>
      {[...leitura.avisos, ...extras].map((a) => (
        <p key={a} className="mt-1 flex items-start gap-1.5 text-atencao-texto" data-aviso-leitura-extra>
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />{a}
        </p>
      ))}
    </div>
  );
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

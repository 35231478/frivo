"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Copy as CopyIcon } from "lucide-react";
import { FormLancamento, type CampoDestacavel, type CamposDaConta, type DestaqueCampo, type PreenchimentoDocumento } from "@/components/financeiro/lancamento/form-lancamento";
import { BotaoLerDocumento } from "@/components/financeiro/lancamento/ler-documento";
import { PageHeader } from "@/components/ui/page-header";
import { AcoesTelaCheia, useTelaCheia } from "@/components/ui/tela-cheia";
import { confirmar } from "@/components/ui/avisos";
import { useModulos } from "@/components/providers/modulos-provider";
import { formatarData, formatarMoeda } from "@/lib/utils";
import { descricaoDaLeituraReceita, nomeDoDocumentoReceita, type CampoReceita } from "@/lib/financeiro/documento-receita";
import type { ContaJaLancada, LeituraReceitaCompleta } from "@/lib/financeiro/documento-receita-server";
import type { RegraRetencao } from "@/lib/financeiro/regra-retencao";
import { TAMANHO_MAX_ANEXO_RECEBER, motivoAnexoRecusado } from "@/lib/financeiro/anexos-receber";
import { itemDaFila, marcarLancado } from "@/components/financeiro/lancamento/fila-importacao";
import { AvisoImportado, comOsDadosDaFila, hrefDeVolta, refDoImportado } from "@/components/financeiro/lancamento/importado";
import type { ImportadoNoFormulario } from "@/lib/importacoes/servidor";
import { URL_IMPORTAR_IA } from "@/lib/financeiro/importacao-ia";

/** O módulo Frivo IA (lib/modulos/catalogo.ts; o mesmo de MODULO_IA, que mora num arquivo do servidor) */
const MODULO_IA = "frivoIa";
export const ROTA_LER_RECEITA = "/api/contas-receber/ler-documento";

/**
 * O que a leitura vira na Nova receita (o espelho do preenchimentoDaLeitura da despesa): cada campo lido entra
 * preenchido e marcado; o que o documento não trazia fica vazio e marcado; valor e vencimento ficam "a conferir". O
 * cliente só entra quando está no cadastro da empresa. O arquivo lido vai para a aba Anexo.
 */
export function preenchimentoDaLeituraReceita(lc: LeituraReceitaCompleta, arquivo?: File | null): PreenchimentoDocumento {
  const l = lc.leitura;
  const conferir = new Set<CampoReceita>(lc.conferir);
  const marca = (lido: boolean, campo: CampoReceita): DestaqueCampo => (!lido ? "naoLido" : conferir.has(campo) ? "conferir" : "lido");
  const destaques: Partial<Record<CampoDestacavel, DestaqueCampo>> = {
    dataCompetencia: marca(!!l.dataEmissao, "dataEmissao"),
    descricao: l.descricao ? marca(true, "descricao") : "lido",
    valor: marca(l.valor != null, "valor"),
    codigoReferencia: marca(!!l.numeroDocumento, "numeroDocumento"),
    dataVencimento: marca(!!l.vencimento, "vencimento"),
  };
  // Cliente cadastrado: marcado; lido e fora do cadastro: em branco, com o aviso; não lido: marcado como não encontrado
  if (lc.cliente) destaques.contraparte = conferir.has("cliente") ? "conferir" : "lido";
  else destaques.contraparte = "naoLido";
  return {
    campos: {
      contraparteId: lc.cliente?.id ?? "",
      competencia: l.dataEmissao ?? "",
      descricao: descricaoDaLeituraReceita(l, lc.cliente?.nome),
      valor: l.valor,
      codigoReferencia: l.numeroDocumento ?? "",
      vencimento: l.vencimento,
    },
    parcelas: l.parcelas.length >= 2 ? l.parcelas.map((p) => ({ vencimento: p.vencimento, valor: p.valor })) : undefined,
    destaques,
    ...(arquivo && { arquivo }),
    ...(lc.cliente && { rotuloContraparte: lc.cliente.nome }),
  };
}

/** O título do aviso de conta já lançada */
export function tituloJaLancada(d: ContaJaLancada[]): string | null {
  if (!d.length) return null;
  if (d[0].motivo === "nota") return d.length > 1 ? "Esta nota já está em outras contas a receber." : "Esta nota já está em uma conta a receber.";
  return "Já existe conta deste cliente com o mesmo número de documento.";
}

const linhaJaLancada = (d: ContaJaLancada) =>
  [`Conta ${d.numero}`, d.descricao, formatarMoeda(d.valor), d.vencimento ? `vence ${formatarData(d.vencimento)}` : null].filter(Boolean).join(" · ");

/** Depois de ler: uma linha no topo do formulário, os avisos e as contas já lançadas (cada uma abre em outra aba) */
export function AvisoLeituraReceita({ leitura, extras = [] }: { leitura: LeituraReceitaCompleta; extras?: string[] }) {
  const l = leitura.leitura;
  const nome = nomeDoDocumentoReceita(l);
  const fiscal = l.tipo === "NFE" || l.tipo === "NFSE";
  const doc = fiscal ? `pela ${nome}` : `pelo ${nome.charAt(0).toLowerCase()}${nome.slice(1)}`;
  const titulo = tituloJaLancada(leitura.duplicadas);
  return (
    <div className="rounded-lg border border-acento/20 bg-acento-claro px-4 py-2.5 text-sm" role="status" data-aviso-leitura>
      <p className="text-ink">Preenchido {doc}. Confira os campos marcados.</p>
      {[...leitura.avisos, ...extras].map((a) => (
        <p key={a} className="mt-1 flex items-start gap-1.5 text-atencao-texto" data-aviso-leitura-extra>
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />{a}
        </p>
      ))}
      {titulo && (
        <div className="mt-2 rounded-md border border-atencao/30 bg-atencao-claro px-3 py-2" role="alert" data-aviso-duplicidade>
          <p className="flex items-start gap-1.5 font-medium text-atencao-texto"><CopyIcon className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />{titulo}</p>
          <ul className="mt-1 space-y-0.5 pl-[1.375rem]">
            {leitura.duplicadas.map((d) => (
              <li key={d.id} className="text-ink" data-duplicada={d.motivo}>
                <a href={`/financeiro/contas-receber?conta=${encodeURIComponent(d.id)}`} target="_blank" rel="noopener"
                  className="underline decoration-ink-muted/40 underline-offset-2 hover:text-acento">{linhaJaLancada(d)}</a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/**
 * NOVA RECEITA com o Ler documento no cabeçalho (o "Preencher com a ajuda da IA" do Conta Azul, prova de 22/12): o XML da
 * nota emitida pela empresa é lido sem IA; a foto ou o PDF (nota, contrato, pedido) pela IA. A leitura troca a tela pelo
 * que foi lido (key); quem grava é o Salvar de sempre. Sem o módulo Frivo IA, ou no Clonar, o botão não aparece.
 */
export function NovaReceita({ contaPadraoId, categoriaInicial, copia, retencao, cabecalho, abrirLeitura = false, importacaoId = null, importado: importadoInicial = null }: {
  contaPadraoId: string | null;
  categoriaInicial: string;
  copia?: CamposDaConta;
  retencao: { aliquotaIss: number | null; regra?: RegraRetencao | null };
  cabecalho: { titulo: string; dica?: string; voltar: string };
  /** Veio do "Preencher com a ajuda da IA" (?ler=1): o painel do Ler documento já abre */
  abrirLeitura?: boolean;
  /** Veio do Importar com ajuda da IA (?importacao=): abre com o documento da fila e o Salvar volta para ela */
  importacaoId?: string | null;
  /** O lançamento da fila de Importações (?importado=): abre preenchida e o Salvar tira o lançamento da fila */
  importado?: ImportadoNoFormulario | null;
}) {
  const modulos = useModulos();
  // Aberta pela fila de Importações: o documento já está lido lá
  const [importado, setImportado] = useState(importadoInicial);
  const comLeitura = !copia && !importadoInicial && modulos.tem(MODULO_IA);
  const [leitura, setLeitura] = useState<LeituraReceitaCompleta | null>(importadoInicial?.receita ?? null);
  const [arquivoLido, setArquivoLido] = useState<File | null>(null);
  const [versao, setVersao] = useState(0);
  const aoLer = (l: LeituraReceitaCompleta, arquivo: File | null) => { setLeitura(l); setArquivoLido(arquivo); setVersao((v) => v + 1); };
  // O documento da fila do Importar com ajuda da IA (na memória da aba); recarregou a página, a Nova abre em branco
  const daFila = comLeitura ? itemDaFila(importacaoId) : null;
  useEffect(() => {
    if (daFila?.estado === "lido" && daFila.leitura) aoLer(daFila.leitura as LeituraReceitaCompleta, daFila.arquivo);
  }, [importacaoId]); // eslint-disable-line react-hooks/exhaustive-deps
  const anexoGrande = !!arquivoLido && arquivoLido.size > TAMANHO_MAX_ANEXO_RECEBER;
  // O anexo da receita aceita PDF e imagem: a foto e o PDF lidos vão para a aba Anexo; o XML da nota, não
  const anexavel = arquivoLido && !anexoGrande && !motivoAnexoRecusado({ name: arquivoLido.name, type: arquivoLido.type, size: arquivoLido.size }) ? arquivoLido : null;
  const avisoAnexo = anexoGrande ? `O arquivo tem mais de ${Math.round(TAMANHO_MAX_ANEXO_RECEBER / 1024 / 1024)} MB e não vai anexado na conta.` : null;
  const titulo = leitura ? tituloJaLancada(leitura.duplicadas) : null;
  const telaCheia = useTelaCheia();
  const lido = leitura ? preenchimentoDaLeituraReceita(leitura, anexavel) : null;
  const botaoLer = comLeitura ? <BotaoLerDocumento<LeituraReceitaCompleta> onLido={aoLer} rota={ROTA_LER_RECEITA}
    rotuloXml="Enviar XML da nota (NF-e ou NFS-e)" comBoleto={false} abrirAoCarregar={abrirLeitura} /> : undefined;

  return (
    <>
      {/* Na tela cheia, o título é da barra dela e o Ler documento vai para a direita da barra (como na Nova despesa) */}
      {telaCheia
        ? botaoLer && <AcoesTelaCheia>{botaoLer}</AcoesTelaCheia>
        : <PageHeader title={cabecalho.titulo} dica={cabecalho.dica} backHref={cabecalho.voltar} actions={botaoLer} />}
      <FormLancamento key={versao} tipo="receita" contaPadraoId={contaPadraoId} categoriaInicial={categoriaInicial} copia={copia} retencao={retencao}
        documento={importado ? comOsDadosDaFila(lido, importado) : lido ?? undefined}
        extras={importado ? refDoImportado(importado) : undefined}
        aoSalvar={() => { setLeitura(null); setArquivoLido(null); setImportado(null); if (daFila) marcarLancado(daFila.id); }}
        voltarPara={daFila ? URL_IMPORTAR_IA.receita : importado ? hrefDeVolta(importado) : undefined}
        encaixes={{ antesDasInformacoes: leitura || importado ? (
          <div className="space-y-2">
            {leitura && <AvisoLeituraReceita leitura={leitura} extras={avisoAnexo ? [avisoAnexo] : undefined} />}
            {importado && <AvisoImportado i={importado} />}
          </div>
        ) : null }}
        confirmarAntesDeSalvar={titulo ? () => confirmar({
          titulo: "Possível duplicidade", mensagem: `${titulo} Salvar mesmo assim?`,
          confirmarTexto: "Salvar mesmo assim", cancelarTexto: "Voltar e conferir",
        }) : undefined} />
    </>
  );
}

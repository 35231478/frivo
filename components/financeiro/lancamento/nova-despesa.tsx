"use client";

import { useEffect, useState } from "react";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { CampoBoleto } from "@/components/financeiro/campo-boleto";
import { CampoChavePix } from "@/components/financeiro/campo-chave-pix";
import { lerChavePix } from "@/lib/financeiro/chave-pix";
import { FormLancamento, type CamposDaConta, type EstadoDoLancamento, type FormLancamentoProps, type PreenchimentoDocumento } from "@/components/financeiro/lancamento/form-lancamento";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";
import { Dica } from "@/components/ui/dica";
import { lerBoleto } from "@/lib/financeiro/boleto";
import { contraparteDaDespesa } from "@/lib/financeiro/lancamento";
import { PageHeader } from "@/components/ui/page-header";
import { AcoesTelaCheia, useTelaCheia } from "@/components/ui/tela-cheia";
import { AvisoLeitura, BotaoLerDocumento, CampoChaveNfe, cadastroDoFornecedor, perguntaDuplicidade, preenchimentoDaLeitura } from "@/components/financeiro/lancamento/ler-documento";
import { confirmar } from "@/components/ui/avisos";
import { documentoPendente } from "@/components/financeiro/lancamento/documento-pendente";
import { itemDaFila, marcarLancado } from "@/components/financeiro/lancamento/fila-importacao";
import { URL_IMPORTAR_IA } from "@/lib/financeiro/importacao-ia";
import type { LeituraCompleta } from "@/lib/financeiro/documento-despesa-server";
import { TAMANHO_MAX_ANEXO_RECEBER } from "@/lib/financeiro/anexos-receber";

/** O módulo Frivo IA (lib/modulos/catalogo.ts; o mesmo de MODULO_IA, que mora num arquivo do servidor) */
const MODULO_IA = "frivoIa";

const AJUDA_VALOR_ESTIMADO = "Para energia, água e cartão: cada conta é criada com o valor previsto, a confirmar. O ajuste vem com o boleto.";

/** Pedido de compra: só quando o fornecedor tem pedido (FIN-36), só os dele e só o número */
function CampoPedidoCompra({ fornecedorId, valor, onChange }: { fornecedorId: string; valor: string; onChange: (v: string) => void }) {
  const [pedidos, setPedidos] = useState<{ id: string; numero: string }[]>([]);
  useEffect(() => {
    if (!fornecedorId) { setPedidos([]); return; }
    let vivo = true;
    fetch(`/api/pedidos-compra?resumo=1&fornecedorId=${encodeURIComponent(fornecedorId)}`)
      .then((r) => r.json()).then((d) => { if (vivo) setPedidos(Array.isArray(d) ? d : []); }).catch(() => {});
    return () => { vivo = false; };
  }, [fornecedorId]);
  // Trocou o fornecedor: o pedido escolhido era do outro
  useEffect(() => { if (valor && !pedidos.some((p) => p.id === valor)) onChange(""); }, [pedidos]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!pedidos.length) return null;
  return (
    <FormField label="Pedido de compra">
      <Select value={valor} onChange={(e) => onChange(e.target.value)} data-pedido-compra>
        <option value="">Nenhum</option>
        {pedidos.map((p) => <option key={p.id} value={p.id}>{p.numero}</option>)}
      </Select>
    </FormField>
  );
}

/** Obra (Projetos O-3): o custo real da obra. `incluir`: a obra que a conta já tem (no Editar, mesmo encerrada) */
export function CampoObra({ valor, onChange, incluir, naLinha = false }: { valor: string; onChange: (v: string) => void; incluir?: string | null; /** Na linha da categoria: a largura é a da coluna */ naLinha?: boolean }) {
  const [obras, setObras] = useState<{ id: string; rotulo: string }[]>([]);
  useEffect(() => {
    fetch(`/api/projetos${incluir ? `?incluir=${encodeURIComponent(incluir)}` : ""}`).then((r) => r.json()).then((d) => setObras(Array.isArray(d) ? d : [])).catch(() => {});
  }, [incluir]);
  return (
    // Um quarto da linha, como os outros campos; ao lado do documento o formulário é estreito, e o quarto não cabe "Sem obra"
    <div className={naLinha ? "w-full" : "w-full lg:w-[max(25%,15rem)] max-w-full"}>
      <FormField label="Obra" name="projetoId">
        <Select value={valor} onChange={(e) => onChange(e.target.value)} data-campo-obra-conta>
          <option value="">Sem obra</option>
          {obras.map((o) => <option key={o.id} value={o.id}>{o.rotulo}</option>)}
        </Select>
      </FormField>
    </div>
  );
}

/**
 * O formulário aberto ao lado de um documento de Importações: a leitura já feita, o que a regra e a pessoa puseram por
 * cima dela e para onde o Salvar volta. O arquivo já está guardado: não sobe outra vez.
 */
export interface DocumentoNoFormulario<L> {
  id: string;
  leitura: L | null;
  campos: PreenchimentoDocumento["campos"];
  painel: NonNullable<FormLancamentoProps["noPainelNova"]>;
}
/** O que foi lido, com os campos do documento de Importações por cima (vazio não apaga o que a leitura achou) */
export function comCamposDoDocumento(p: PreenchimentoDocumento | undefined, d: DocumentoNoFormulario<unknown> | undefined): PreenchimentoDocumento | undefined {
  if (!d) return p;
  const campos = Object.fromEntries(Object.entries(d.campos).filter(([, v]) => v != null && v !== ""));
  return { ...p, destaques: p?.destaques ?? {}, campos: { ...p?.campos, ...campos } };
}

/**
 * NOVA DESPESA (docs/contas-pagar/proposta.md, Parte 1, P1): o formulário comum da Nova receita no tipo despesa.
 * O que só a despesa tem entra pelos encaixes: pedido de compra ao lado do fornecedor, obra no fim das informações e
 * linha digitável abaixo da forma (Boleto, à vista, sem repetir). Repetir lançamento é o bloco comum (P4,
 * lib/financeiro/recorrencia.ts: sempre com fim, com o rateio e o código), o mesmo da receita.
 */
export function NovaDespesa({ contaPadraoId, cartaoId = null, copia, cabecalho, documentoId, importacaoId = null, importacao, lerAoEntrar, manutencao }: {
  contaPadraoId?: string | null;
  /** "Adicionar lançamento" na fatura (?cartao=): a conta já vem com o cartão e o Salvar volta para as faturas dele */
  cartaoId?: string | null;
  copia?: CamposDaConta;
  /** D-44: a manutenção do veículo que esta despesa paga; os campos dela vêm em `copia` e o Salvar volta para a ficha */
  manutencao?: { id: string; veiculo: { id: string; placa: string } };
  /** O documento lido no chat da Frivo IA (?documento=): a tela abre preenchida com ele (documento-pendente) */
  documentoId?: string | null;
  /** Veio do atalho do ícone (?ler=1): abre com as opções do Ler documento à vista */
  lerAoEntrar?: boolean;
  /** O documento da fila do Importar com ajuda da IA (?importacao=): abre preenchida e o Salvar volta para a fila */
  importacaoId?: string | null;
  /** Aberta ao lado de um documento de Importações (Criar despesa) */
  importacao?: DocumentoNoFormulario<LeituraCompleta>;
  /** O cabeçalho da página (título, ⓘ e voltar): aqui, para levar o botão Ler documento ao lado do título */
  cabecalho?: { titulo: string; dica?: string; voltar: string };
}) {
  const { pode } = usePermissoes();
  const modulos = useModulos();
  const comObra = modulos.tem("projetos") && pode("projetos", "visualizar");
  // Ler documento (Frivo IA, Fase 2): só na Nova em branco (não no Clonar) e com o módulo Frivo IA ligado
  const comLeitura = !copia && !importacao && modulos.tem(MODULO_IA);
  const [leitura, setLeitura] = useState<LeituraCompleta | null>(importacao?.leitura ?? null);
  // O arquivo lido vai para a aba Anexo (o PDF acima do limite dos anexos fica de fora, com o aviso)
  const [arquivoLido, setArquivoLido] = useState<File | null>(null);
  const [versaoLeitura, setVersaoLeitura] = useState(0);
  const aoLer = (l: LeituraCompleta, arquivo: File | null) => {
    setLeitura(l); setArquivoLido(arquivo); setVersaoLeitura((v) => v + 1);
    setBoleto(l.leitura.tipo === "BOLETO" ? l.leitura.linhaDigitavel ?? "" : "");
  };
  /** A foto que não deu para ler fica no Anexo; com uma leitura já na tela, ela não troca o documento lido */
  const aoNaoLer = (arquivo: File) => { if (leitura || arquivo.size > TAMANHO_MAX_ANEXO_RECEBER) return false; setArquivoLido(arquivo); return true; };
  // Veio do chat da Frivo IA: a leitura já feita lá abre aqui (a mesma do Ler documento); sem ela, a Nova em branco
  useEffect(() => {
    const d = documentoPendente(documentoId);
    if (d?.leitura && comLeitura) aoLer(d.leitura, d.arquivo);
    // Compartilhado do celular e não lido (lib/compartilhar): a Nova em branco, com o arquivo no Anexo
    else if (d?.arquivo && !d.leitura) { setArquivoLido(d.arquivo); setVersaoLeitura((v) => v + 1); }
  }, [documentoId]); // eslint-disable-line react-hooks/exhaustive-deps
  const daFila = comLeitura ? itemDaFila(importacaoId) : null;
  useEffect(() => {
    if (daFila?.estado === "lido" && daFila.leitura) aoLer(daFila.leitura as LeituraCompleta, daFila.arquivo);
  }, [importacaoId]); // eslint-disable-line react-hooks/exhaustive-deps
  // O PDF lido pode ter até 10 MB; os anexos, até 5 MB (o XML e a foto reduzida sempre cabem)
  const anexoGrande = !!arquivoLido && arquivoLido.size > TAMANHO_MAX_ANEXO_RECEBER;
  const avisoAnexo = anexoGrande ? `O arquivo tem mais de ${Math.round(TAMANHO_MAX_ANEXO_RECEBER / 1024 / 1024)} MB e não vai anexado na conta.` : null;
  const chaveNfe = leitura?.leitura.chaveNfe ?? null;
  const [pedidoCompraId, setPedidoCompraId] = useState("");
  // Salvar e clonar ou criar nova: só a primeira conta é a da manutenção
  const [daManutencao, setDaManutencao] = useState(manutencao);
  const [projetoId, setProjetoId] = useState("");
  const [boleto, setBoleto] = useState(importacao?.leitura?.leitura.linhaDigitavel ?? "");
  // Forma Pix: a chave de quem recebe, para copiar na lista na hora de pagar
  const [chavePix, setChavePix] = useState("");
  const comPix = (e: EstadoDoLancamento) => e.forma === "PIX" && !e.repetindo;
  // Valor a confirmar (energia, água, cartão): só na repetição, como antes (proposta, tabela 1.3)
  const [valorEstimado, setValorEstimado] = useState(false);

  // A linha digitável é de UMA conta: com parcelas ou repetindo, cada conta recebe a dela depois
  const comBoleto = (e: EstadoDoLancamento) => e.forma === "BOLETO" && !e.parcelado && !e.repetindo;

  const telaCheia = useTelaCheia();
  const formulario = (
    // A leitura troca a tela inteira pelo que foi lido (key): os campos entram preenchidos e marcados
    <FormLancamento key={versaoLeitura} tipo="despesa" contaPadraoId={contaPadraoId} contaInicialId={cartaoId} copia={copia}
      documento={comCamposDoDocumento(leitura ? preenchimentoDaLeitura(leitura, anexoGrande ? null : arquivoLido) : undefined, importacao)} noPainelNova={importacao?.painel}
      anexoInicial={!leitura && !anexoGrande ? arquivoLido : null}
      cadastroContraparte={leitura ? cadastroDoFornecedor(leitura) : null}
      aoSalvar={() => { setLeitura(null); setArquivoLido(null); setDaManutencao(undefined); if (daFila) marcarLancado(daFila.id); }}
      voltarPara={daFila ? URL_IMPORTAR_IA.despesa : daManutencao ? `/veiculos/${daManutencao.veiculo.id}/editar?aba=manutencoes` : cartaoId ? `/financeiro/contas-financeiras/${encodeURIComponent(cartaoId)}?aba=faturas` : undefined}
      encaixes={{
        antesDasInformacoes: leitura ? <AvisoLeitura leitura={leitura} extras={avisoAnexo ? [avisoAnexo] : undefined} />
          : daManutencao ? <p className="text-sm text-ink-muted" data-da-manutencao>Manutenção do veículo <span className="font-medium text-ink">{daManutencao.veiculo.placa}</span>. Confira o vencimento e salve.</p>
          : avisoAnexo ? <p className="text-sm text-atencao-texto" role="status" data-aviso-anexo>{avisoAnexo}</p> : null,
        // Pedido de compra é do fornecedor: com um colaborador escolhido, não há o que buscar
        aoLadoDaContraparte: (e) => <CampoPedidoCompra fornecedorId={contraparteDaDespesa(e.contraparteId).fornecedorId ?? ""} valor={pedidoCompraId} onChange={setPedidoCompraId} />,
        // Obra na linha da categoria; quando a conta vem de uma NF-e lida, embaixo, com a chave dela no campo dela
        naLinhaDaCategoria: comObra && !chaveNfe ? <CampoObra valor={projetoId} onChange={setProjetoId} naLinha /> : null,
        fimDasInformacoes: chaveNfe ? (
          <div className="flex flex-wrap gap-4">
            {comObra && <CampoObra valor={projetoId} onChange={setProjetoId} />}
            {/* Os 44 números numa linha só: sem lugar ao lado da obra, a chave desce para a linha dela */}
            <div className="flex-1 min-w-full sm:min-w-[min(100%,28rem)]"><CampoChaveNfe chave={chaveNfe} /></div>
          </div>
        ) : null,
        abaixoDaForma: (e) => comBoleto(e) ? (
          // id: o "Adicionar boleto" do detalhe abre a edição aqui (#boleto)
          <div id="boleto" className="max-w-xl scroll-mt-20">
            <CampoBoleto valor={boleto} onChange={setBoleto} name="boleto" rotulo="Linha digitável" valorParcela={e.valor} vencimentoParcela={e.vencimento} />
          </div>
        ) : comPix(e) ? <div className="max-w-xl"><CampoChavePix valor={chavePix} onChange={setChavePix} fornecedorId={contraparteDaDespesa(e.contraparteId).fornecedorId ?? null} /></div> : null,
        naRepeticao: (
          <label className="flex items-start gap-2 text-sm text-ink cursor-pointer" data-valor-estimado>
            <input type="checkbox" className="mt-0.5" checked={valorEstimado} onChange={(ev) => setValorEstimado(ev.target.checked)} />
            <span className="inline-flex items-center gap-1">
              Valor a confirmar
              <Dica rotulo="Valor a confirmar" texto={AJUDA_VALOR_ESTIMADO} />
            </span>
          </label>
        ),
      }}
      // Duplicidade: o documento lido que já tem conta pergunta antes de gravar
      confirmarAntesDeSalvar={leitura?.duplicadas?.length ? () => confirmar(perguntaDuplicidade(leitura.duplicadas)) : undefined}
      validarEncaixes={(e): Record<string, string> => {
        // O boleto é conferido aqui também (o dígito errado não chega ao servidor)
        if (comPix(e) && chavePix.trim()) { const k = lerChavePix(chavePix); if (!k.ok) return { chavePix: k.erro }; }
        if (!comBoleto(e) || !boleto.replace(/\D/g, "")) return {};
        const b = lerBoleto(boleto);
        return b.ok ? {} : { boleto: `Boleto: ${b.erro}` };
      }}
      extras={(e) => ({
        pedidoCompraId: pedidoCompraId || null,
        ...(comObra && { projetoId: projetoId || null }),
        boleto: comBoleto(e) ? boleto.trim() || null : null,
        ...(comPix(e) && chavePix.trim() && { chavePix: chavePix.trim() }),
        ...(e.repetindo && valorEstimado && { valorEstimado: true }),
        // A chave da NF-e lida vai junto (gravada em cada conta; a repetição não a leva)
        ...(!e.repetindo && chaveNfe && { chaveNfe }),
        ...(importacao && { documentoImportadoId: importacao.id }),
        ...(daManutencao && { veiculoManutencaoId: daManutencao.id }),
      })}
    />
  );
  if (!cabecalho) return formulario;
  // Na tela cheia, o título é da barra dela; o Ler documento vai para a direita da barra
  if (telaCheia) return <>{comLeitura && <AcoesTelaCheia><BotaoLerDocumento onLido={aoLer} onNaoLido={aoNaoLer} abrirAoCarregar={lerAoEntrar} /></AcoesTelaCheia>}{formulario}</>;
  return (
    <>
      <PageHeader title={cabecalho.titulo} dica={cabecalho.dica} backHref={cabecalho.voltar}
        actions={comLeitura ? <BotaoLerDocumento onLido={aoLer} onNaoLido={aoNaoLer} abrirAoCarregar={lerAoEntrar} /> : undefined} />
      {formulario}
    </>
  );
}

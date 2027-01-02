"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Download, ExternalLink, FilePlus2, HelpCircle, Link2, Loader2, PackagePlus, Search, Unlink, XCircle } from "lucide-react";
import { erroJustificativa, JUSTIFICATIVA_MAX, JUSTIFICATIVA_MIN, lerChaves, MAX_CHAVES_REPROCESSAR } from "@/lib/notas-recebidas/nfe";
import { Modal } from "@/components/ui/modal";
import { GATILHO_ACOES_LINHA, ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { confirmar, toast } from "@/components/ui/avisos";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { serieNumero } from "@/lib/notas-recebidas/regras";
import { GerarCompra } from "@/components/fiscal/gerar-compra";
import type { ContaParecida } from "@/lib/notas-recebidas/lancar-server";
import type { NotaRecebidaLinha } from "@/lib/notas-recebidas/servidor";
import { PrimeiraVez, SemResultado, ErroAoCarregar } from "@/components/ui/sem-dado";

const hrefConta = (id: string) => `/financeiro/contas-pagar/${id}`;
const hrefCompra = (id: string) => `/estoque/notas/${id}`;
const nomeNota = (n: NotaRecebidaLinha) => `${n.tipo === "NFE" ? "NF-e" : "NFS-e"} ${serieNumero(n.serie, n.numero)}`;

async function enviar(url: string, init: RequestInit): Promise<{ ok: boolean; dados: Record<string, unknown> }> {
  try {
    const r = await fetch(url, init);
    return { ok: r.ok, dados: await r.json().catch(() => ({})) };
  } catch {
    return { ok: false, dados: { erro: "Sem conexão. Tente de novo." } };
  }
}

/**
 * O menu ⋮ da nota recebida. "A informar": Gerar conta a pagar e Vincular a uma conta (quem lança no financeiro).
 * Com conta: Abrir conta a pagar; a vinculada também Desfazer vínculo. Sempre: Baixar XML e Baixar PDF.
 * A NF-e (PR3/PR4): Gerar compra (vira nota de compra, para conferir e lançar em Estoque › Notas de compra; quem
 * gerencia o estoque), Vincular a uma conta e as manifestações; com a compra, Abrir nota de compra.
 */
export function AcoesRecebida({ n, podeLancar, podeManifestar = false, podeGerarCompra = false, aVista = false }: {
  n: NotaRecebidaLinha; podeLancar: boolean; podeManifestar?: boolean; podeGerarCompra?: boolean;
  /** Notas de compras no computador: Gerar e Vincular são botões na linha, como no Conta Azul, e saem do menu */
  aVista?: boolean;
}) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [vinculando, setVinculando] = useState(false);
  const [naoRealizada, setNaoRealizada] = useState(false);
  const [gerandoCompra, setGerandoCompra] = useState(false);
  // Caçada FC-2: a conta cancelada (o Excluir só cancela) não vale; a nota volta a poder gerar ou vincular
  const semConta = (!n.conta || n.conta.cancelada) && !n.compra;
  const nfse = n.tipo !== "NFE";

  async function gerarCompra() {
    // Quem lança no financeiro escolhe a categoria e o Gerar financeiro na janela; os outros geram com o padrão do fornecedor
    if (podeLancar) { setGerandoCompra(true); return; }
    if (n.parecidas.length) {
      const ok = await confirmar({
        titulo: "Gerar compra",
        mensagem: `A conta ${n.parecidas[0].numero} tem o mesmo fornecedor e o mesmo valor. Gerar a compra mesmo assim?`,
        confirmarTexto: "Gerar compra",
      });
      if (!ok) return;
    }
    setOcupado(true);
    const { ok, dados } = await enviar(`/api/fiscal/recebidas/${n.id}/compra`, { method: "POST" });
    setOcupado(false);
    if (!ok) { toast(String(dados.erro ?? "Não foi possível gerar a compra. Tente de novo."), "erro"); router.refresh(); return; }
    toast(dados.nova ? "Nota de compra criada. Confira os itens e lance." : "Esta NF-e já estava em Notas de compras. As duas foram ligadas.");
    router.push(hrefCompra(String(dados.notaCompraId)));
  }

  async function manifestar(operacao: "CONFIRMACAO" | "DESCONHECIMENTO") {
    const ok = await confirmar(operacao === "CONFIRMACAO"
      ? {
        titulo: "Confirmar operação",
        mensagem: `Confirma o recebimento da ${nomeNota(n)}? Depois disso o fornecedor não pode mais cancelar a nota.`,
        confirmarTexto: "Confirmar operação",
      }
      : {
        titulo: "Desconhecer operação",
        mensagem: `A empresa informa à SEFAZ que não reconhece a ${nomeNota(n)} de ${n.emitenteNome}.`,
        confirmarTexto: "Desconhecer operação",
      });
    if (!ok) return;
    setOcupado(true);
    const { ok: certo, dados } = await enviar(`/api/fiscal/recebidas/${n.id}/manifestar`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ operacao }),
    });
    setOcupado(false);
    if (!certo) { toast(String(dados.erro ?? "Não foi possível enviar a manifestação. Tente de novo."), "erro"); router.refresh(); return; }
    toast("Manifestação enviada à SEFAZ.");
    router.refresh();
  }

  async function gerar() {
    if (n.parecidas.length) {
      const c = n.parecidas[0];
      const ok = await confirmar({
        titulo: "Gerar conta a pagar",
        mensagem: `A conta ${c.numero} tem o mesmo fornecedor e o mesmo valor. Gerar outra conta para esta nota mesmo assim?`,
        confirmarTexto: "Gerar outra conta",
      });
      if (!ok) return;
    }
    setOcupado(true);
    const { ok, dados } = await enviar(`/api/fiscal/recebidas/${n.id}/gerar`, { method: "POST" });
    setOcupado(false);
    if (!ok) { toast(String(dados.erro ?? "Não foi possível gerar a conta. Tente de novo."), "erro"); router.refresh(); return; }
    toast(`Conta ${dados.numero} gerada${dados.fornecedorCriado ? " e fornecedor cadastrado" : ""}.`);
    router.refresh();
  }

  async function desfazer() {
    const ok = await confirmar({
      titulo: "Desfazer vínculo",
      mensagem: `A ${nomeNota(n)} volta para "A informar". A conta ${n.conta?.numero ?? ""} continua como está.`,
      confirmarTexto: "Desfazer vínculo",
    });
    if (!ok) return;
    setOcupado(true);
    const { ok: certo, dados } = await enviar(`/api/fiscal/recebidas/${n.id}/vincular`, { method: "DELETE" });
    setOcupado(false);
    if (!certo) { toast(String(dados.erro ?? "Não foi possível desfazer o vínculo. Tente de novo."), "erro"); return; }
    toast("Vínculo desfeito.");
    router.refresh();
  }

  const naLinha = aVista && semConta && !n.cancelada;
  const gera = nfse ? podeLancar : podeGerarCompra && !n.bloqueioCompra;
  return (
    <>
      {naLinha && gera && (
        <button type="button" className={cn(GATILHO_ACOES_LINHA, "disabled:opacity-60")} disabled={ocupado} title={nfse ? "Gerar conta a pagar" : "Gerar compra"}
          onClick={(e) => { e.stopPropagation(); void (nfse ? gerar() : gerarCompra()); }} data-gerar-na-linha>Gerar</button>
      )}
      {naLinha && podeLancar && (
        <button type="button" className={cn(GATILHO_ACOES_LINHA, "disabled:opacity-60")} disabled={ocupado} title="Vincular a uma conta"
          onClick={(e) => { e.stopPropagation(); setVinculando(true); }} data-vincular-na-linha>Vincular</button>
      )}
      <MenuAcoes ocupado={ocupado}>
        {(fechar) => (
          <>
            {!nfse && semConta && (podeGerarCompra || podeLancar) && (
              <>
                {podeGerarCompra && !(naLinha && gera) && (
                  <ItemMenu icone={PackagePlus} id="gerar-compra" desabilitado={!!n.bloqueioCompra} motivo={n.bloqueioCompra ?? undefined}
                    onClick={() => { fechar(); void gerarCompra(); }} dados={{ "data-gerar-compra": true }}>Gerar compra</ItemMenu>
                )}
                {podeLancar && !naLinha && (
                  <ItemMenu icone={Link2} id="vincular" desabilitado={n.cancelada} motivo="A nota foi cancelada pelo emitente."
                    onClick={() => { fechar(); setVinculando(true); }} dados={{ "data-vincular-conta": true }}>Vincular a uma conta</ItemMenu>
                )}
              </>
            )}
            {n.compra && <ItemMenu icone={ExternalLink} id="abrir-compra" href={hrefCompra(n.compra.id)} dados={{ "data-abrir-compra": true }}>Abrir nota de compra</ItemMenu>}
            {podeManifestar && n.manifestacao && (
              <>
                <ItemMenu icone={CheckCircle2} id="confirmar-operacao" desabilitado={!!n.manifestacao.bloqueio} motivo={n.manifestacao.bloqueio ?? undefined}
                  onClick={() => { fechar(); void manifestar("CONFIRMACAO"); }} dados={{ "data-manifestar": "CONFIRMACAO" }}>Confirmar operação</ItemMenu>
                <ItemMenu icone={HelpCircle} id="desconhecer-operacao" desabilitado={!!n.manifestacao.bloqueio} motivo={n.manifestacao.bloqueio ?? undefined}
                  onClick={() => { fechar(); void manifestar("DESCONHECIMENTO"); }} dados={{ "data-manifestar": "DESCONHECIMENTO" }}>Desconhecer operação</ItemMenu>
                <ItemMenu icone={XCircle} id="nao-realizada" desabilitado={!!n.manifestacao.bloqueio} motivo={n.manifestacao.bloqueio ?? undefined}
                  onClick={() => { fechar(); setNaoRealizada(true); }} dados={{ "data-manifestar": "NAO_REALIZADA" }}>Operação não realizada</ItemMenu>
              </>
            )}
            {!naLinha && podeLancar && semConta && nfse && (
              <>
                <ItemMenu icone={FilePlus2} id="gerar" desabilitado={n.cancelada} motivo="A nota foi cancelada pelo fornecedor."
                  onClick={() => { fechar(); void gerar(); }} dados={{ "data-gerar-conta": true }}>Gerar conta a pagar</ItemMenu>
                <ItemMenu icone={Link2} id="vincular" onClick={() => { fechar(); setVinculando(true); }} dados={{ "data-vincular-conta": true }}>Vincular a uma conta</ItemMenu>
              </>
            )}
            {n.conta && <ItemMenu icone={ExternalLink} id="abrir-conta" href={hrefConta(n.conta.id)} dados={{ "data-abrir-conta": true }}>Abrir conta a pagar</ItemMenu>}
            {podeLancar && n.situacao === "VINCULADA" && n.conta && (
              <ItemMenu icone={Unlink} id="desfazer" onClick={() => { fechar(); void desfazer(); }} dados={{ "data-desfazer-vinculo": true }}>Desfazer vínculo</ItemMenu>
            )}
            <ItemMenu icone={Download} href={`/api/fiscal/recebidas/${n.id}/arquivo?tipo=xml`} download desabilitado={!n.temXml} motivo={nfse ? "O XML desta nota não está guardado. Peça ao fornecedor." : "O XML completo ainda não chegou da SEFAZ."} id="xml">Baixar XML</ItemMenu>
            <ItemMenu icone={Download} href={`/api/fiscal/recebidas/${n.id}/arquivo?tipo=pdf`} novaAba desabilitado={!n.temPdf} motivo="O PDF desta nota não está disponível. Peça ao fornecedor." id="pdf">Baixar PDF</ItemMenu>
          </>
        )}
      </MenuAcoes>
      {gerandoCompra && <GerarCompra nota={n} onFechar={() => setGerandoCompra(false)} />}
      {vinculando && <VincularConta nota={n} onFechar={() => setVinculando(false)} />}
      {naoRealizada && <OperacaoNaoRealizada nota={n} onFechar={() => setNaoRealizada(false)} />}
    </>
  );
}

/** "Operação não realizada": a SEFAZ pede a justificativa (15 a 255 caracteres) */
export function OperacaoNaoRealizada({ nota, onFechar }: { nota: NotaRecebidaLinha; onFechar: () => void }) {
  const router = useRouter();
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const tamanho = texto.trim().length;

  async function enviarManifestacao() {
    const problema = erroJustificativa(texto);
    if (problema) { setErro(problema); return; }
    setSalvando(true);
    setErro("");
    const { ok, dados } = await enviar(`/api/fiscal/recebidas/${nota.id}/manifestar`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ operacao: "NAO_REALIZADA", justificativa: texto.trim() }),
    });
    setSalvando(false);
    if (!ok) { setErro(String(dados.erro ?? "Não foi possível enviar a manifestação. Tente de novo.")); return; }
    toast("Manifestação enviada à SEFAZ.");
    onFechar();
    router.refresh();
  }

  return (
    <Modal aberto onFechar={onFechar} titulo="Operação não realizada" tamanho="md">
      <div className="space-y-3" data-nao-realizada>
        <p className="text-sm text-ink-muted">{nomeNota(nota)} · {nota.emitenteNome} · {formatarMoeda(nota.valor)}</p>
        <label className="block text-sm font-medium text-ink" htmlFor={`just-${nota.id}`}>Justificativa</label>
        <textarea id={`just-${nota.id}`} className="input-base min-h-[96px] w-full" maxLength={JUSTIFICATIVA_MAX} value={texto}
          onChange={(e) => { setTexto(e.target.value); setErro(""); }} placeholder="Ex.: mercadoria devolvida na entrega por avaria" data-justificativa />
        <p className="text-xs text-ink-muted">{tamanho} de {JUSTIFICATIVA_MAX} caracteres, mínimo {JUSTIFICATIVA_MIN}.</p>
        {erro && <p role="alert" className="text-sm text-atrasado-texto">{erro}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn-secondary" onClick={onFechar} disabled={salvando}>Cancelar</button>
          <button type="button" className="btn-primary" onClick={() => void enviarManifestacao()} disabled={salvando} data-enviar-manifestacao>
            {salvando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}Enviar à SEFAZ
          </button>
        </div>
      </div>
    </Modal>
  );
}

/**
 * "Importar nota › Pela chave": a NF-e que não chegou sozinha (emitida há tempo, ou que o PlugNotas perdeu). Pede a busca
 * de novo na SEFAZ; a nota entra na próxima atualização da lista.
 */
export function ReprocessarChaves({ onFechar }: { onFechar: () => void }) {
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const { validas, invalidas } = lerChaves(texto);

  async function reprocessar() {
    if (invalidas.length) { setErro(`Confira esta chave: ${invalidas[0]}`); return; }
    if (!validas.length) { setErro("Cole pelo menos uma chave de acesso de 44 números."); return; }
    setEnviando(true);
    setErro("");
    const { ok, dados } = await enviar("/api/fiscal/recebidas/reprocessar", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chaves: texto }),
    });
    setEnviando(false);
    if (!ok) { setErro(String(dados.erro ?? "Não foi possível pedir a nota. Tente de novo.")); return; }
    const n = Number(dados.enviadas ?? validas.length);
    toast(`${n === 1 ? "Chave enviada" : `${n} chaves enviadas`} à SEFAZ. A nota entra na próxima atualização da lista.`);
    onFechar();
  }

  return (
    <Modal aberto onFechar={onFechar} titulo="Importar pela chave" tamanho="md">
      <div className="space-y-3" data-reprocessar>
        <label className="block text-sm font-medium text-ink" htmlFor="chaves-reprocessar">Chaves de acesso da NF-e</label>
        <textarea id="chaves-reprocessar" className="input-base min-h-[120px] w-full font-mono text-xs" value={texto}
          onChange={(e) => { setTexto(e.target.value); setErro(""); }} placeholder="Uma por linha, com os 44 números" data-chaves autoFocus />
        <p className="text-xs text-ink-muted" data-contagem-chaves>
          {validas.length === 1 ? "1 chave válida" : `${validas.length} chaves válidas`}, até {MAX_CHAVES_REPROCESSAR} por vez.
        </p>
        {erro && <p role="alert" className="text-sm text-atrasado-texto">{erro}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn-secondary" onClick={onFechar} disabled={enviando}>Cancelar</button>
          <button type="button" className="btn-primary" onClick={() => void reprocessar()} disabled={enviando || validas.length > MAX_CHAVES_REPROCESSAR} data-enviar-reprocessar>
            {enviando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}Importar
          </button>
        </div>
      </div>
    </Modal>
  );
}

type ContaOpcao = ContaParecida & { parecida: boolean };

/** O valor combinado que mudou se acerta na compra: a conta e o custo da OS acompanham. A retenção não muda o custo: é só na conta */
const comoAcertar = (c: ContaOpcao, retido: boolean) => c.status === "PAGO_TOTAL" ? "acertar a diferença com o fornecedor"
  : !retido && /^Compra /.test(c.descricao) ? "editar a compra, e o custo da OS acompanha" : "ajustar o valor em Contas a pagar";

/** O Vincular: as contas parecidas e as do fornecedor primeiro; a busca acha qualquer outra (número, descrição ou fornecedor) */
export function VincularConta({ nota, onFechar }: { nota: NotaRecebidaLinha; onFechar: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [contas, setContas] = useState<ContaOpcao[] | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const [erro, setErro] = useState("");
  const [escolhida, setEscolhida] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let vivo = true;
    const t = setTimeout(async () => {
      const { ok, dados } = await enviar(`/api/fiscal/recebidas/${nota.id}/contas?q=${encodeURIComponent(q.trim())}`, { method: "GET" });
      if (!vivo) return;
      if (!ok) { setErro(String(dados.erro ?? "Não foi possível carregar as contas. Tente de novo.")); setContas([]); return; }
      setErro("");
      const lista = (dados.contas as ContaOpcao[]) ?? [];
      setContas(lista);
      setEscolhida((atual) => (atual && lista.some((c) => c.id === atual) ? atual : lista.find((c) => c.parecida)?.id ?? null));
    }, q ? 300 : 0);
    return () => { vivo = false; clearTimeout(t); };
  }, [nota.id, q, tentativa]);

  async function vincular() {
    if (!escolhida) return;
    setSalvando(true);
    const { ok, dados } = await enviar(`/api/fiscal/recebidas/${nota.id}/vincular`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contaPagarId: escolhida }),
    });
    setSalvando(false);
    if (!ok) { setErro(String(dados.erro ?? "Não foi possível vincular. Tente de novo.")); return; }
    toast(`Nota vinculada à conta ${dados.numero}.`);
    onFechar();
    router.refresh();
  }

  // O vínculo não muda a conta: valor combinado diferente ou imposto retido na nota ficariam para pagar errado sem ninguém ver
  const aPagar = nota.valorLiquido ?? nota.valor;
  const conta = contas?.find((c) => c.id === escolhida);
  const difere = !!conta && Math.round(conta.valor * 100) !== Math.round(aPagar * 100);

  return (
    <Modal aberto onFechar={onFechar} titulo="Vincular a uma conta a pagar" tamanho="lg">
      <div className="space-y-3" data-vincular>
        <p className="text-sm text-ink-muted">
          {nomeNota(nota)} · {nota.emitenteNome} · {formatarMoeda(aPagar)}
        </p>
        <label className="relative block">
          <span className="sr-only">Pesquisar conta a pagar</span>
          <Search className="w-4 h-4 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2" aria-hidden />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Número, descrição ou fornecedor"
            className="input-base w-full pl-9" data-busca-conta autoFocus />
        </label>
        {contas === null ? (
          <p className="flex items-center gap-2 text-sm text-ink-muted py-6 justify-center"><Loader2 className="w-4 h-4 animate-spin" aria-hidden />Carregando contas</p>
        ) : contas.length === 0 ? (
          erro ? <ErroAoCarregar compacto oque="as contas" motivo={erro} onTentar={() => { setErro(""); setTentativa((n) => n + 1); }} />
          : q.trim() ? <SemResultado compacto busca={q.trim()} onLimpar={() => setQ("")} data-sem-contas />
          : <PrimeiraVez compacto frase="Nenhuma conta deste fornecedor." texto="Pesquise pelo número ou pela descrição." data-sem-contas />
        ) : (
          <ul className="divide-y divide-surface-border border border-surface-border rounded-lg max-h-80 overflow-y-auto" role="radiogroup" aria-label="Contas a pagar">
            {contas.map((c) => (
              <li key={c.id}>
                <label className={cn("flex items-start gap-3 px-3 py-2.5 cursor-pointer hover:bg-surface-alt", escolhida === c.id && "bg-primary-50")} data-conta-opcao={c.id}>
                  <input type="radio" name="conta-vincular" className="mt-1" checked={escolhida === c.id} onChange={() => setEscolhida(c.id)} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2">
                      <span className="font-medium text-ink">{c.numero}</span>
                      <span className="text-sm text-ink truncate">{c.descricao}</span>
                      {c.parecida && <span className="text-[11px] font-medium text-acento" data-parecida>Mesmo fornecedor e valor</span>}
                    </span>
                    <span className="block text-xs text-ink-muted truncate">
                      {c.fornecedor} · {c.vencimento ? `vence ${formatarData(`${c.vencimento}T12:00:00Z`)}` : "sem vencimento"}{c.status === "PAGO_TOTAL" ? " · paga" : ""}
                    </span>
                  </span>
                  <span className="text-sm font-semibold tabular-nums text-ink shrink-0">{formatarMoeda(c.valor)}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
        {conta && difere && (
          <p role="status" className="text-sm text-atencao-texto" data-valor-diferente>
            {conta.numero} está em {formatarMoeda(conta.valor)}; a pagar pela nota{nota.valorLiquido != null ? ", já sem a retenção," : ""} {formatarMoeda(aPagar)}. Vincular não muda a conta: {comoAcertar(conta, nota.valorLiquido != null)}.
          </p>
        )}
        {erro && !!contas?.length && <p role="alert" className="text-sm text-atrasado-texto">{erro}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn-secondary" onClick={onFechar}>Cancelar</button>
          <button type="button" className="btn-primary" disabled={!escolhida || salvando} onClick={vincular} data-confirmar-vinculo>
            {salvando && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />}Vincular
          </button>
        </div>
      </div>
    </Modal>
  );
}

/**
 * A ART que não cobre mais nenhum plano vigente (decisão do Edione, 30/12/2026). O Frivo avisa e não encerra sozinho.
 *
 *  - Vale por alvo: a ART individual, ou cada item aberto da múltipla.
 *  - Está EM USO enquanto cobre um plano publicado em vigor (ou por começar), um rascunho com ela, um contrato ou local
 *    que nenhuma outra ART assumiu, ou uma obra (o orçamento com a ART) ainda aberta. Na dúvida, está em uso.
 *  - Um contrato ou local foi assumido por outra ART quando todos os planos em vigor dele saem com outro número.
 *  - Só é "sem uso" a que já cobriu um plano: a recém-cadastrada, ainda sem ligação nenhuma, não entra.
 */
import { itemQueCobre } from "@/lib/arts/art";
import { numeroArt } from "@/lib/arts/rotulo";
import { dataISO, efeitoDoContrato, hojeISO } from "@/lib/pmoc";
import { SITUACOES_FINAIS } from "@/lib/projetos/regras";

export interface PlanoNaConta {
  artId: string | null; artNumero: string | null; clienteId: string; unidadeId: string | null; contratoId: string | null;
  status: string; ativo: boolean; dataExpiracao: Date | string; contrato: { status: string } | null;
}
export interface ItemNaConta {
  id: string; clienteId: string | null; contratoId: string | null; unidadeId: string | null; encerradoEm: Date | string | null; manterSemUsoEm: Date | string | null;
  contrato: { status: string } | null;
}
export interface ArtNaConta {
  id: string; numero: string; tipo: string; clienteId: string; encerradaEm: Date | string | null; manterSemUsoEm: Date | string | null;
  itens: ItemNaConta[];
  orcamentos: { clienteId: string; status: string; projetos: { situacao: string }[] }[];
}
/** O alvo sem uso. `contratos` e `locais`: os que ele cobria (o aviso ao publicar olha por eles); `mantida`: não avisa mais */
export interface AlvoSemUso { artId: string; itemId: string | null; mantida: boolean; contratos: string[]; locais: string[] }

export const chaveDoAlvo = (a: { artId: string; itemId: string | null }) => (a.itemId ? `item:${a.itemId}` : `art:${a.artId}`);

export const mesmoNumero = (a: string | null, b: string) => !!a?.trim() && numeroArt(a).toLowerCase() === numeroArt(b).toLowerCase();
/** O plano sai com esta ART: pelo cadastro ou, sem cadastro, pelo número digitado */
const comEstaArt = (p: PlanoNaConta, a: { id: string; numero: string }) => p.artId === a.id || (!p.artId && mesmoNumero(p.artNumero, a.numero));

/** O orçamento segura a ART enquanto está aberto ou aprovado; com obra, enquanto alguma obra dele não terminou */
const orcamentoEmUso = (o: ArtNaConta["orcamentos"][number]) => (o.projetos.length
  ? o.projetos.some((p) => !(SITUACOES_FINAIS as readonly string[]).includes(p.situacao))
  : ["RASCUNHO", "ENVIADO", "APROVADO"].includes(o.status));

/** `trocados`: os planos que já saíram com esta ART e hoje têm outra (o histórico do plano) */
export function alvosSemUso(art: ArtNaConta, planos: PlanoNaConta[], trocados: PlanoNaConta[] = [], agora = new Date()): AlvoSemUso[] {
  if (art.encerradaEm) return [];
  const hoje = hojeISO(agora);
  const emPe = (p: PlanoNaConta) => p.ativo && dataISO(p.dataExpiracao)! >= hoje && efeitoDoContrato(p.contrato) !== "ENCERRADO";
  const vigentes = planos.filter((p) => p.status === "PUBLICADO" && emPe(p));
  const seguram = planos.filter((p) => emPe(p) && comEstaArt(p, art));
  const passados = [...planos.filter((p) => p.status === "PUBLICADO" && !emPe(p) && comEstaArt(p, art)), ...trocados];
  const abertos = art.itens.filter((i) => !i.encerradoEm);

  /** O contrato (ou o local) do item: ainda é desta ART, outra assumiu, ou o item não diz */
  const situacaoDoItem = (i: ItemNaConta): "COBRE" | "ASSUMIDO" | "NADA" => {
    if (!i.contratoId && !i.unidadeId) return "NADA";
    if (i.contratoId && efeitoDoContrato(i.contrato) === "ENCERRADO") return "NADA";
    const cliente = i.clienteId ?? art.clienteId;
    const dele = vigentes.filter((p) => (i.contratoId ? p.contratoId === i.contratoId : p.unidadeId === i.unidadeId && p.clienteId === cliente));
    return dele.length && dele.every((p) => !comEstaArt(p, art)) ? "ASSUMIDO" : "COBRE";
  };
  const ids = (l: (string | null)[]) => [...new Set(l.filter((x): x is string => !!x))];
  const alvo = (itemId: string | null, mantida: boolean, itens: ItemNaConta[], de: PlanoNaConta[]): AlvoSemUso => ({
    artId: art.id, itemId, mantida, contratos: ids([...itens, ...de].map((x) => x.contratoId)), locais: ids([...itens, ...de].map((x) => x.unidadeId)),
  });

  if (art.tipo !== "MULTIPLA") {
    const itens = abertos.map(situacaoDoItem);
    if (seguram.length || art.orcamentos.some(orcamentoEmUso) || itens.includes("COBRE")) return [];
    return passados.length || itens.includes("ASSUMIDO") ? [alvo(null, !!art.manterSemUsoEm, abertos, passados)] : [];
  }
  return abertos.flatMap((i) => {
    const cliente = i.clienteId ?? art.clienteId, situacao = situacaoDoItem(i);
    // O plano que nenhum item cobre com certeza conta para todos os itens do cliente dele
    const doItem = (p: PlanoNaConta) => { const x = itemQueCobre({ clienteId: art.clienteId, itens: abertos }, p); return x ? x.id === i.id : p.clienteId === cliente; };
    if (situacao === "COBRE" || seguram.some(doItem) || art.orcamentos.some((o) => o.clienteId === cliente && orcamentoEmUso(o))) return [];
    const de = passados.filter(doItem);
    return de.length || situacao === "ASSUMIDO" ? [alvo(i.id, !!(art.manterSemUsoEm || i.manterSemUsoEm), [i], de)] : [];
  });
}

/** O que a tela recebe de cada aviso */
export interface AvisoSemUso { artId: string; itemId: string | null; numero: string; clienteNome: string; /** Na múltipla: "Contrato CT-1 · Torre A" */ item: string | null }

/** Como o item se chama no aviso: o contrato, o local e o contratante; sem nenhum, o cliente */
export const nomeDoItem = (i: { contratoNumero?: string | null; unidadeNome?: string | null; contratante?: string | null; clienteNome: string }) =>
  [i.contratoNumero ? `Contrato ${i.contratoNumero}` : null, i.unidadeNome, i.contratante].filter(Boolean).join(" · ") || i.clienteNome;

export const ROTULO_SEM_USO = "Sem plano vigente";
export const fraseSemUso = (a: Pick<AvisoSemUso, "numero" | "item">) =>
  a.item ? `${a.item}, na ART ${numeroArt(a.numero)}: não cobre mais nenhum plano vigente.` : `A ART ${numeroArt(a.numero)} não cobre mais nenhum plano vigente.`;
export const NOTA_CREA = "Encerrar vale só no Frivo e não dá baixa no CREA.";

/** O histórico do plano guarda a ART que saiu (é por ele que se sabe que ela já cobriu um plano) */
export const ACAO_TROCA_ART = "ART do plano trocada";
export const detalheDaTrocaDeArt = (de: string, para: string | null) => `De ART ${de} para ${para ? `ART ${para}` : "sem ART"}.`;
export const artQueSaiu = (detalhes: string | null) => /^De ART (.+) para (?:ART |sem ART)/.exec(detalhes ?? "")?.[1] ?? null;

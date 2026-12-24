/**
 * O histórico do acesso ao portal (#607, item e): o que fica gravado e como a linha aparece na aba Portal da ficha do
 * cliente. Regras puras; a gravação e a leitura estão em historico-acesso-server.ts.
 */
export type AcaoDoAcesso =
  | "LIBEROU" | "CONVIDOU" | "REENVIOU_CONVITE" | "NOVA_SENHA" | "CRIOU_SENHA" | "INATIVOU" | "REATIVOU" | "BLOQUEOU" | "DESBLOQUEOU"
  | "TROCOU_LOCAIS" | "TROCOU_PAPEL" | "TROCOU_PERMISSOES" | "TROCOU_LIMITE" | "AUTOGESTAO";

export const TEXTO_DA_ACAO: Record<AcaoDoAcesso, string> = {
  LIBEROU: "Acesso liberado",
  CONVIDOU: "Convite enviado",
  REENVIOU_CONVITE: "Convite reenviado",
  NOVA_SENHA: "Senha provisória gerada",
  CRIOU_SENHA: "Senha criada pelo contato",
  INATIVOU: "Acesso inativado",
  REATIVOU: "Acesso reativado",
  BLOQUEOU: "Acesso bloqueado",
  DESBLOQUEOU: "Acesso desbloqueado",
  TROCOU_LOCAIS: "Locais trocados",
  TROCOU_PAPEL: "Papel trocado",
  TROCOU_PERMISSOES: "Permissões trocadas",
  TROCOU_LIMITE: "Limite de acessos trocado",
  AUTOGESTAO: "Convites pelo Administrador do cliente",
};
export const textoDaAcao = (acao: string) => TEXTO_DA_ACAO[acao as AcaoDoAcesso] ?? "Acesso alterado";

/** Quem fez: a equipe (nome do usuário), o Administrador do cliente pelo portal, ou o próprio contato */
export function textoDeQuemFez(e: { porNome: string | null; peloPortal: boolean; contatoId: string | null; porContatoId: string | null }): string {
  if (e.porContatoId && e.porContatoId === e.contatoId) return "pelo próprio contato";
  if (!e.porNome) return e.peloPortal ? "pelo portal" : "pela equipe";
  return e.peloPortal ? `por ${e.porNome}, pelo portal` : `por ${e.porNome}`;
}

export interface EventoDoAcesso {
  id: string;
  em: string;
  contato: string | null;
  texto: string;
  detalhe: string | null;
  quem: string;
}

/** As chaves ligadas nas permissões, para saber se a gravação mudou alguma (a ordem e o que está desligado não contam) */
const ligadas = (p: unknown) => Object.entries((p ?? {}) as Record<string, unknown>).filter(([, v]) => v === true).map(([k]) => k).sort().join();
export const permissoesMudaram = (antes: unknown, depois: unknown) => ligadas(antes) !== ligadas(depois);

/** O que mudou num acesso que já existia (a gravação sem mudança não deixa linha) */
export function mudancasDoAcesso(antes: { papel: string | null; locais: string[]; permissoes: unknown }, depois: { papel: string | null; locais: string[]; permissoes: unknown }): AcaoDoAcesso[] {
  const iguais = (a: string[], b: string[]) => [...a].sort().join() === [...b].sort().join();
  const m: AcaoDoAcesso[] = [];
  if (antes.papel !== depois.papel) m.push("TROCOU_PAPEL");
  else if (!iguais(antes.locais, depois.locais)) m.push("TROCOU_LOCAIS");
  if (permissoesMudaram(antes.permissoes, depois.permissoes)) m.push("TROCOU_PERMISSOES");
  return m;
}

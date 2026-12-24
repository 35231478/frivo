/**
 * Mudar as permissões dentro do usuário (como no Conta Azul). No Frivo a permissão mora no perfil: para a mudança valer só
 * para a pessoa, o salvar cria um perfil com o nome dela. O perfil que já é só dela é atualizado, sem criar outro.
 */
import type { Permissoes } from "@/lib/permissoes";

interface PerfilEscolhido { id: string; nome: string; tipo: string; cor?: string | null; exigirDoisFatores?: boolean; padraoSistema?: boolean; _count?: { usuarios?: number; colaboradores?: number } }

const NOME_MAX = 80;

/** As permissões concedidas ("modulo.acao" marcadas), para comparar sem ligar para chave ausente x false */
export const marcadas = (p: Permissoes) =>
  Object.entries(p ?? {}).flatMap(([m, acoes]) => Object.entries(acoes ?? {}).filter(([, v]) => v === true).map(([a]) => `${m}.${a}`)).sort().join(",");

/** `jaE`: a pessoa já está neste perfil (no usuário novo, ou trocando de perfil, ele é de outras pessoas ou de ninguém) */
export function planoDoPerfil(perfil: PerfilEscolhido, nomeDaPessoa: string, jaE: boolean): { id: string | null; novo: Record<string, unknown>; aviso: string } {
  const soDela = jaE && !perfil.padraoSistema && perfil._count?.usuarios === 1 && !perfil._count?.colaboradores;
  const pessoa = nomeDaPessoa.trim() || "a pessoa";
  const nome = `${perfil.nome} (${pessoa})`;
  return {
    id: soDela ? perfil.id : null,
    novo: {
      nome: nome.length <= NOME_MAX ? nome : `${perfil.nome.slice(0, NOME_MAX - 3 - Math.min(pessoa.length, 40))} (${pessoa.slice(0, 40)})`,
      tipo: perfil.tipo, ...(perfil.cor ? { cor: perfil.cor } : {}), exigirDoisFatores: perfil.exigirDoisFatores === true, descricao: "",
    },
    aviso: soDela ? `Ao salvar, muda o perfil ${perfil.nome}, usado só por ${pessoa}.` : `Ao salvar, vale só para ${pessoa}: cria o perfil ${nome}. O perfil ${perfil.nome} não muda.`,
  };
}

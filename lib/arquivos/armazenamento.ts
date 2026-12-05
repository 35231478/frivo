/**
 * ARQUIVOS FORA DO BANCO — o armazenamento (um lugar só). Por trás, hoje, o Vercel Blob PRIVADO; trocar por R2/S3 é
 * escrever outra implementação desta interface e escolhê-la em `armazenamento()`. Nada fora de lib/arquivos fala com
 * o fornecedor.
 *
 *  - LIGADO só quando a variável de ambiente BLOB_READ_WRITE_TOKEN existe (o Zé cria no painel da Vercel). Sem ela —
 *    prévia, CI, máquina local, ou antes de o Zé criar — `armazenamento()` devolve null e o sistema grava no banco,
 *    como sempre. O token nunca é lido por código nosso, nunca vai para log nem para tela: o SDK o lê sozinho.
 *  - Nenhum arquivo é público: gravar é sempre `access: "private"`; ler é pelo servidor (que já conferiu a permissão)
 *    ou por um endereço ASSINADO de poucos minutos.
 */
export interface Armazenamento {
  /** Grava os bytes na chave (nunca sobrescreve: a chave é nova a cada arquivo). `cacheSegundos`: cache do arquivo */
  gravar(chave: string, bytes: Uint8Array, mime: string, op?: { cacheSegundos?: number }): Promise<void>;
  /** Lê os bytes; null se o arquivo não existe */
  ler(chave: string): Promise<Uint8Array | null>;
  /**
   * Lê em FLUXO (sem juntar o arquivo inteiro na memória), para repassar um arquivo grande pelo nosso domínio; null se
   * o arquivo não existe. Opcional: sem ele, quem chama usa `ler`.
   */
  lerFluxo?(chave: string): Promise<ReadableStream<Uint8Array> | null>;
  /** Um endereço assinado de LEITURA desta chave, válido até `validoAteMs` (epoch em ms) */
  enderecoAssinado(chave: string, validoAteMs: number): Promise<string>;
  /** Apaga (só lib/arquivos chama, e só para arquivo que nunca foi referenciado no banco) */
  apagar(chave: string): Promise<void>;
}

let substituto: Armazenamento | null | undefined;

/** Testes: troca o armazenamento (null = desligado; undefined = volta ao normal, pela variável de ambiente) */
export function definirArmazenamento(a: Armazenamento | null | undefined) {
  substituto = a;
}

/** O armazenamento em uso, ou null quando está desligado (sem a variável de ambiente) */
export async function armazenamento(): Promise<Armazenamento | null> {
  if (substituto !== undefined) return substituto;
  if (!process.env.BLOB_READ_WRITE_TOKEN) return null;
  const { vercelBlob } = await import("@/lib/arquivos/vercel-blob");
  return vercelBlob;
}

/** Ligado? (para o diagnóstico; não diz nada do token além de "existe") */
export async function armazenamentoLigado(): Promise<boolean> {
  return !!(await armazenamento());
}

# Fotos fora do banco — passagem (parte b)

Parte (b), aprovada pelo Edione em 09/12/2026, tem três partes:

- as telas pedem só a miniatura;
- o navegador guarda a foto já vista;
- as fotos NOVAS vão para o armazenamento de arquivos, e não mais para o banco.

Não mexe em foto antiga: mover as antigas é a parte (c), depois.

Regras: um PR pequeno por vez, a partir da master, com CI verde e aviso PRONTO; na ordem do que corta mais tráfego primeiro.

Por que: a foto inteira em base64 fica dentro do banco (Neon). Cada tela que mostra foto faz o banco mandar o arquivo inteiro, e foi isso que estourou a cota de tráfego. O que conta é quantas vezes uma linha com a foto inteira sai do banco.

Medida: `docs/fotos-fora-do-banco/medir.sql` (consultas só de leitura, para rodar em produção). As 6 e 7 medem o que ainda nasce no banco (formulário, anexo de cliente e de contrato, pedido do cliente, ocorrência do PMOC, documento do colaborador): é por elas que se escolhe a ordem do que falta no item 1.

## Feito

| PR | O quê | Onde |
|---|---|---|
| 13 (#686, publicado) | O navegador guarda (30 dias, `immutable`) o anexo de cliente, o anexo de contrato e o documento da obra, que antes iam com `no-store` a cada abertura. Só onde o arquivo de um id nunca muda: o anexo só se exclui; o documento da obra, ao substituir, vira outro id. Ficaram de fora de propósito: ocorrência do PMOC e pedido do cliente (o arquivo é trocado no mesmo endereço), documento do colaborador (RH, sensível), ART, laudo, licitação e documentos da empresa (trocáveis no mesmo endereço). Sem SQL | `app/api/clientes/[id]/anexos/[anexoId]/route.ts`, `app/api/contratos/[id]/anexos/[anexoId]/route.ts`, `app/api/projetos/[id]/documentos/[documentoId]/route.ts`; testes em `tests/unit/leva-seguranca.test.ts` e `tests/unit/projetos-pg.test.ts` |
| 12 (#684, publicado) | IA da descrição do orçamento: a lista das candidatas (8 anexos e 12 fotos do atendimento) vem sem o conteúdo; cada foto é lida do banco (ou do armazenamento) uma a uma, só até juntar 4. Antes, as 20 vinham inteiras a cada clique em "Gerar descrição". Sem SQL | `lib/ia/descricao-orcamento.ts` (`contextoDaOs`); teste `tests/unit/fotos-fora-do-banco-ia-pg.test.ts` (log das consultas: 4 leituras de uma linha, nenhuma lista com o conteúdo) |
| 11 (#683, publicado) | Diário de obra (tela do escritório e link do cliente): a grade de 64 a 80 px pede `tam=mini` (a miniatura pronta no armazenamento; foto antiga, reduzida na hora) em vez da foto inteira; o link da foto continua abrindo a inteira. As rotas da foto do diário deixam de forçar cache de 1 hora: a foto do atendimento segue a regra de toda parte (30 dias no armazenamento, 1 dia no banco) e a imagem anexada à OS pelo link do cliente ganha 30 dias. A imagem anexada pelo link do cliente lê só as colunas que precisa. Sem SQL | `lib/projetos/diario.ts` (`miniaturaFotoDiario`), `lib/projetos/diario-server.ts` (`respostaFotoDiario`, `respostaFotoClienteDiario`), `app/api/projetos/[id]/diario/foto/[fotoId]/route.ts`, `app/(publico)/obra/diario/foto/[fotoId]/route.ts`, `components/projetos/projeto-diario.tsx`, `components/projetos/diario-cliente.tsx`; testes em `tests/unit/projetos-diario-relatorio-pg.test.ts`, `projetos-diario-cliente-pg.test.ts` e `projetos-diario-cliente.test.ts` |
| 10 (#680, publicado) | Foto NOVA do cupom da despesa de campo vai para o armazenamento (lançar, corrigir e reenviar a recusada); sem armazenamento, segue no banco marcada pendente. A correção diz "foto trocada" pelo sha256 (no armazenamento) ou pelo texto (no banco); a foto recém-enviada é apagada se a gravação não vale (duplicada ou já decidida). As 2 rotas da foto (escritório e app) leem do banco ou do armazenamento; SEM cache fixo, porque a correção troca a foto no mesmo endereço. SQL aditivo `prisma/sql/2027-05-19_despesas_campo_fotos_arquivo.sql` (rodar antes do merge); novo tipo de chave `despesa-cupom` | `prisma/schema.prisma` (`DespesaCampoFoto`), `lib/execucao/despesas.ts` (`guardarCupom`, `cupomTrocou`, `gravarCupom`, `fotoDaDespesa`), `app/api/despesas-campo/[id]/foto/route.ts`, `app/api/tecnico/despesas/[id]/foto/route.ts`, `lib/arquivos/chave.ts`; teste em `tests/unit/app-campo-leva2-despesas-pg.test.ts` |
| 9 (#678, publicado) | Anexo NOVO da proposta (foto enviada, foto copiada da OS, datasheet) vai para o armazenamento; sem armazenamento, segue no banco marcado pendente. A cópia da foto da OS não volta mais para o banco. As duas rotas que servem o anexo (tela interna e link público) leem do banco ou do armazenamento e passam a ter cache de 30 dias (antes: cada abertura da proposta relia todas as fotos). SQL aditivo `prisma/sql/2027-05-18_orcamento_anexos_arquivo.sql` (rodar antes do merge); novo tipo de chave `orcamento-anexo` (`lib/arquivos/chave.ts`: o tipo e a lista de `chaveDaEmpresa`) | `prisma/schema.prisma` (`OrcamentoAnexo`), `app/api/orcamentos/[id]/anexos/route.ts`, `.../anexos/fotos-os/route.ts`, `.../anexos/[anexoId]/route.ts`, `app/api/publico/orcamentos/[token]/anexos/[anexoId]/route.ts`, `lib/orcamentos/anexos-server.ts` (`SELECT_ARQUIVO_ANEXO_ORCAMENTO`, `linhaDoAnexo`); teste em `tests/unit/proposta-corporativa-pg.test.ts` |
| 8 (#677, publicado) | Foto NOVA do serviço adicional vai para o armazenamento (foto + miniatura), como a do atendimento; sem armazenamento, segue no banco marcada pendente. SQL aditivo `prisma/sql/2027-05-17_servicos_adicionais_fotos_arquivo.sql` (rodar antes do merge). Leitores passam pelo leitor da foto do atendimento: rota da foto (cache de 30 dias mantido), link do relatório (`sa`, miniatura pronta), relatório/PDF (`resolverFotosServico`), cópia para a proposta | `prisma/schema.prisma` (`ServicoAdicionalFoto`), `lib/execucao/acoes.ts` (`fotoAdicional`), `app/api/servicos-adicionais/fotos/[id]/route.ts`, `lib/relatorio-os/foto-servir.ts`, `lib/relatorio-os/dados.ts`, `lib/orcamentos/anexos-server.ts`; testes em `tests/unit/app-tecnico-pg.test.ts` e `tests/unit/r1-fotos-armazenamento-pg.test.ts` |
| 7 (#674, publicado) | Gravações em linhas com foto (legenda, antes/depois, apagar anexo, corrigir equipamento e "no relatório" da foto do chat) não devolvem mais a linha inteira com a foto: `select: { id: true }` | `lib/os/legenda-foto-server.ts`, `lib/execucao/antes-depois.ts`, `lib/execucao/acoes.ts`, `app/api/ordens/[id]/anexos/[anexoId]/route.ts`, `lib/execucao/comentarios.ts`; teste `tests/unit/fotos-fora-do-banco-gravacoes.test.ts` |
| 6 (#672, publicado) | Link do relatório, foto do chat: a miniatura (`tam=mini`) sai da miniatura do chat (≤ 15 KB, 256 px; a cópia de fora quando há), sem ler a foto inteira (até 200 KB); sem miniatura utilizável, a inteira, como antes | `lib/relatorio-os/foto-servir.ts` (caso `cf` de `fonteDaFoto`); teste em `tests/unit/r1-pagina-pg.test.ts` |
| 5 (#665, publicado) | PDF do relatório da atividade: a versão é calculada com as fotos por referência (sem ler nenhuma); as fotos só são lidas quando o PDF precisa ser gerado. A capa do cadastro do equipamento entra na versão pelo md5 calculado no banco. Depois de publicar, cada PDF guardado é gerado de novo uma vez (a conta da versão mudou) | `lib/relatorio-atividade-pdf-server.ts` (`PedidoPdf`, `assinaturaDasCapas`, `versaoDoPdf(x, extra)`), `app/(publico)/relatorio/atividade/[id]/pdf/route.ts`; teste em `tests/unit/r1-pdf-pg.test.ts` |
| 4 (#662, publicado) | Portal, tela do chamado: a página não lê mais o conteúdo dos anexos nem põe as fotos em base64 no HTML; cada foto vem de uma rota nova, com cache privado de 30 dias | `lib/portal/fotos-chamado.ts` (`ondeFotosDoChamado`: a regra "fotos da abertura" agora no banco; `enderecoFotoDoChamado`), `app/api/portal/chamados/[id]/fotos/[anexoId]/route.ts` (sessão do portal, cliente, `escopoDasOs`, só a foto da abertura), `app/(portal)/portal/(protegido)/chamados/[id]/page.tsx`; teste em `tests/unit/leva2-portal.test.ts` (I13) |
| 3 (#659, publicado) | Chat do escritório: a lista não lê mais a miniatura base64 do banco (só o id; a imagem vem da rota da miniatura, que já tinha cache de 1 ano); ampliar a foto passa a ter cache de 30 dias | `lib/execucao/comentarios.ts` (`SELECT_MENSAGEM_ENDERECO`, usado por `mensagensDaConversa` quando `miniatura: "endereco"`), `app/api/conversas/fotos/[fotoId]/route.ts`; teste em `tests/unit/arquivos-chat-pg.test.ts` (log das consultas: nenhuma lê `"miniatura"`) |
| 2 (#656, publicado) | Foto NOVA do atendimento vai para o armazenamento (foto + miniatura); o banco guarda só a chave; sem armazenamento, segue no banco marcada pendente | `lib/execucao/acoes.ts` (`adicionarFoto` usa `guardarFotoAtendimento` + `criarComArquivo`); teste em `tests/unit/execucao-os-pg.test.ts` |
| 1 (#655, publicado) | Galeria da OS: o navegador guarda as fotos (30 dias, `immutable`) em vez de `no-store`; a grade pede `?tam=mini` da foto do atendimento | `lib/arquivos/servidor.ts` (`respostaDoArquivo` aplica o cache também ao arquivo do banco; `CACHE_ARQUIVO_FIXO_SEGUNDOS`), `app/api/ordens/[id]/anexos/[anexoId]/route.ts`, `app/api/servicos-adicionais/fotos/[id]/route.ts`, `lib/os/galeria.ts` (campo `mini`), `lib/os/galeria-server.ts`, `components/os/os-fotos-anexos.tsx`, `components/os/ficha/atendimento-visita.tsx` |

## Falta (na ordem)

1. **Fotos novas no armazenamento.** FEITO para a foto do atendimento (PR 2), a do serviço adicional (PR 8), o anexo do orçamento (PR 9) e o cupom da despesa de campo (PR 10). Chat e anexo da OS já iam para o armazenamento.
   - Molde para um novo: `guardar` + `criarComArquivo` + `camposDoArquivo`; SQL aditivo (`chave_arquivo`, `sha256`, `arquivo_pendente` + índice); novo tipo de chave em `lib/arquivos/chave.ts`, no tipo E na lista de `chaveDaEmpresa`; leitura por `respostaDoArquivo`.
   - Ainda no banco (conferir volume antes de priorizar): anexo de cliente e de contrato (`respostaAnexo`), resposta de formulário (`arquivoUrl` em `respostas_formulario_equipamento` e `atividade_respostas`), pedido do cliente (`pedidos-cliente/[id]/anexo`), ocorrência do PMOC (`pmocs/[id]/ocorrencias/[ocorrenciaId]/anexo`).
   - O texto abaixo é o plano original do PR 2 (mantido como referência).
   - A foto do atendimento grava base64 no banco em `adicionarFoto` (`lib/execucao/acoes.ts`, por volta da linha 306: `url: v.arquivo.conteudo`).
     - Ligar `guardarFotoAtendimento` (`lib/arquivos/foto-atendimento.ts`): grava `chaveArquivo`, `chaveMiniatura` e `tamanho`, e deixa `url` vazio.
     - Se o armazenamento estiver desligado (sem `BLOB_READ_WRITE_TOKEN`), segue no banco como hoje.
   - O mesmo para o serviço adicional (`acoes.ts`, por volta da linha 677; tabela `servicos_adicionais_fotos`) e para a despesa de campo (`lib/execucao/despesas.ts:88`).
     - Essas duas tabelas talvez não tenham `chave_arquivo`: conferir no `prisma/schema.prisma`. Se faltar coluna, é SQL aditivo em `prisma/sql`.
   - A sincronização offline do app (`lib/execucao/sync.ts`) passa pelo mesmo caminho: conferir.
   - Conferido em 09/12: quem lê `fotos_atendimento` já usa o leitor do R1, que entende banco e armazenamento:
     - `lerFotoAtendimento`, `respostaFotoAtendimento` e `SELECT_LEITURA_FOTO_ATENDIMENTO`;
     - usam: relatório (`lib/relatorio-os/foto-servir.ts`), diário, orçamento, PMOC automático, ocorrências, portal e IA;
     - os outros leitores não pedem `url`.
     - Então gravar `url: ""` com `chaveArquivo` não quebra leitura.
   - Passo a passo em `adicionarFoto`:
     1. depois de `validarDataUrl`, `bytes = decodificarDataUrl(v.arquivo.conteudo)`;
     2. `g = await guardarFotoAtendimento(ctx.empresaId, bytes)`;
     3. no `create`, usar `...g.campos` no lugar de `url`;
     4. se o `create` falhar, apagar `g.guardados`. O padrão de limpeza está em `criarComArquivo` (`lib/arquivos/servidor.ts`).
   - Teste:
     - com `armazenamentoEmMemoria`: a linha nasce com `chaveArquivo`, `url` vazio e miniatura;
     - sem armazenamento: nasce no banco, com `arquivoPendente`.
2. **Chat.** FEITO no PR 3 (escritório). O app do técnico continua recebendo a miniatura embutida de propósito (guarda a conversa offline); a foto inteira do app (`app/api/tecnico/conversas/fotos/[fotoId]`) segue sem cache: pode receber o mesmo `CACHE_ARQUIVO_FIXO_SEGUNDOS` depois (área do App).
3. **Portal do cliente, tela do chamado.** FEITO no PR 4.
   - Visto de passagem (fora do escopo das fotos): a página do chamado filtra só por cliente, sem `escopoDasOs` (PC-03 diz que vale no detalhe). A rota da foto já aplica; um contato só com "Abrir chamados" que abrir o chamado de outro contato vê a página, mas não a foto.
4. **PDF do relatório da atividade.** FEITO no PR 5. Ficou de fora: as fotos de perfil do "Quem atendeu" (`fotosDePerfilParaPdf`, poucas e pequenas) e a assinatura do aceite seguem lidas a cada pedido. Com o armazenamento desligado, o PDF é gerado a cada pedido (como antes).
5. **Miniaturas do link do relatório.** Foto do chat: FEITO no PR 6. Foto do atendimento com `chaveMiniatura` já saía pronta.
   - Falta: anexo da OS (`ax`), foto do adicional (`sa`), resposta de formulário (`re`/`ra`) e foto antiga do atendimento (sem `chaveMiniatura`) ainda leem a foto inteira e reduzem a cada pedido (cache de 1 ano no navegador; cada navegador novo relê).
   - Caminho: guardar a miniatura reduzida no armazenamento na primeira vez (chave por ref) e servir dela; ou esperar a parte (c), que move as antigas e já grava a miniatura.
6. **Gravações que devolvem a linha inteira.** FEITO no PR 7: legenda (3 tipos), antes/depois, apagar anexo (2 pontos) e chat (2 pontos) agora pedem `select: { id: true }` (teste `tests/unit/fotos-fora-do-banco-gravacoes.test.ts` confere no código).
   - Revisto e mantido: `lib/execucao/desvincular-equipamento.ts:59` lê as linhas inteiras porque as guarda para desfazer (não é só contagem); ação rara.
   - Revisto e mantido: `lib/pmoc-ocorrencias-auto-server.ts:90` copia a foto do item para a ocorrência (precisa do conteúdo).
7. **Outros:**
   - IA: FEITO no PR 12.
   - Diário de obra: FEITO no PR 11. Ficou de fora: o PDF do relatório da obra e do boletim (`imagemFotoDiario`) segue lendo a foto inteira (o PDF precisa dela).
   - Cache fixo nas rotas com `no-store`: FEITO no PR 13 onde o arquivo de um id não muda (cliente, contrato, documento da obra). As outras trocam o arquivo no mesmo endereço: precisariam de versão na URL (ex.: `?v=<sha256 ou atualizadoEm>`) antes de ganhar cache.

## Como testar

- Testes de unidade em `tests/unit/fotos-fora-do-banco-*.test.ts`. Os cabeçalhos de cache e a URL `?tam=mini` são testados sem banco.
- Rotina de cada PR:
  1. `prisma generate`;
  2. tsc (`rm -rf .next` antes);
  3. `scripts/checar-sql-schema.sh origin/master`;
  4. vitest com `PG_TESTE_URL`;
  5. commit por arquivo;
  6. push;
  7. `subscribe_pr_activity`.
- Cada PR tem a seção Multiempresa com as 5 perguntas.

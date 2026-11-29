# PMOC PR C: o cliente e a fiscalização enxergam o PMOC

Continuação de `docs/pmoc-pronto-pra-janeiro.md`, proposta C:
- **C1:** o portal do cliente;
- **C2:** o QR do equipamento;
- **C3:** o laudo da qualidade do ar.

O C4, relatório mensal, não foi pedido nesta leva.

Não há tela nova no menu: tudo está dentro do PMOC, da ficha do cliente (o local) e do portal. Dados e prints são fictícios.

🔵 **SQL aditivo e idempotente** (detalhes em [Banco](#banco)):
- `prisma/sql/2027-03-10_pmoc_c_laudo_qualidade_ar.sql`: **já aplicado em produção**, sem mudança neste PR desde então.
- `prisma/sql/2027-03-11_pmoc_c_laudo_trilha.sql`: **novo** (a trilha do laudo, decisão 6). Roda **antes** do merge.

**Arquivos que ficaram de fora** (outra nuvem trabalha neles no PR B; esta leva só importa deles):
- `components/pmoc/pmoc-editor*` e `pmoc-cronograma*`;
- `lib/pmoc-cronograma*` e `lib/pmoc-documento*`;
- `app/(dashboard)/pmoc/page.tsx`.

## C1. O portal do cliente

Em **Documentos**, uma seção **PMOC** no topo, com um cartão por plano. Mostra só os planos **publicados e ativos** dos locais do cliente da sessão.

**Plano com a vigência encerrada (decisão 5):** fica no portal com o selo "Vigência encerrada" por **12 meses** depois do fim da vigência e então some, da lista, do documento e da ART (404).

**O que o cartão mostra:**
- **Plano:** o nome, o local, a vigência e a situação (Vigente, A iniciar ou Vigência encerrada).
- **Responsável técnico:** o nome e o registro, sem o prefixo repetido. Usa a mesma regra do relatório da OS (`registroRt`).
- **ART:** o número.
- **Botões:**
  - **Documento do plano:** o mesmo PDF do escritório, gerado na hora.
  - **ART:** o arquivo da ART, quando existe.
- **Manutenções feitas:** as OS do plano concluídas, com o número, a data e o link do relatório quando existe.
- **Próximas manutenções:** o previsto de hoje em diante que não foi feito nem cancelado, com o número da OS quando ela já existe ("a agendar" quando não).
- **Laudos da qualidade do ar do local:** a lista (C3), com o arquivo.

**Local sem plano (decisão 4):** se o local tem laudo e nenhum plano no portal, ganha um bloco próprio, "Laudos da qualidade do ar · local", abaixo dos planos. O portal nunca mostra a trilha do laudo, nem os botões de editar ou excluir.

**O que o portal já escondia continua escondido:**
- **"Ver documentos":** sem essa permissão, nem a seção aparece, e as rotas dão 403.
- **"Ver OS":** sem essa permissão, as manutenções feitas e próximas não aparecem.
- **Valores:** nada de valor em lugar nenhum (o PMOC não tem preço).
- **Rascunho e plano inativo:** nunca aparecem.
- **Local inativo:** não aparece.

**Isolamento:** toda consulta filtra pela empresa **e** pelo cliente da sessão. O plano de outro cliente dá 404 no documento, na ART e no laudo, mesmo quando, por dado inconsistente, aponta para um local deste cliente.

**Rotas do portal:**
- `/api/portal/pmocs/[id]/documento`
- `/api/portal/pmocs/[id]/art`
- `/api/portal/laudos/[id]/arquivo`

Todas usam a guarda `lib/pmoc-portal-rotas.ts`: a sessão do contato, sem troca de senha pendente, e "Ver documentos".

## C2. O QR do equipamento

A página pública do QR ganha o bloco **"Coberto pelo PMOC"**, que mostra:
- a frase "Plano em vigor até dd/mm/aaaa";
- o responsável técnico, com o registro;
- a **última manutenção do plano** neste equipamento (a data da conclusão da OS);
- a **próxima prevista** (não feita nem cancelada).

**Quando o equipamento conta como coberto:**
- O equipamento está **ativo** e é **do mesmo cliente** do plano (a regra do plano, `situacaoNoPlano`).
- O plano está **publicado, ativo, já começado e não expirado**.

Sem plano em vigor, o bloco não aparece.

**O que o bloco não mostra:**
- valores;
- o nome do plano (a página é pública);
- nada de outros equipamentos.

**Configurações › QR Code** ganhou a chave **"Mostrar a situação do PMOC"**:
- ela nasce **ligada**;
- o que já está gravado lê "ligada" pela mescla com o padrão, sem UPDATE.

Com a página pública desligada, nada aparece, como antes.

## C3. O laudo da qualidade do ar

**O que é:** um registro por **local** do cliente (a unidade), não por plano, porque a coleta vale para o ambiente. Cada laudo tem:
- a data da coleta;
- o laboratório;
- a validade, que a tela sugere como a coleta + 6 meses;
- o resultado: Conforme ou Não conforme;
- a observação;
- o arquivo: PDF, JPG ou PNG, até 4 MB. O tipo é decidido pelo conteúdo, e o arquivo vai para o armazenamento pelo `lib/arquivos` (chave `pmoc-laudo`).

**Laudo atual:** o da coleta mais recente. Os anteriores ficam na lista como "substituído por um laudo mais recente".

**Onde aparece:**
- **Ficha do cliente › Endereços:** cada local ganha o botão **"Laudos do ar"**, que abre a lista e o registro. Ele aparece com PMOC › Visualizar e com o módulo PMOC ligado.
- **Plano PMOC:** a seção **Laudos da qualidade do ar** do local do plano, abaixo do editor (o editor não foi tocado).
- **Portal:** dentro do cartão do plano, como descrito em C1. No local sem plano, num bloco próprio (decisão 4).

**Permissões:**

| Ação | Permissão |
|---|---|
| Ver e baixar | PMOC › Visualizar |
| Registrar | PMOC › Criar |
| Editar os dados e trocar o arquivo (decisão 6) | PMOC › Editar |
| Excluir (só desativa; o arquivo fica guardado) | PMOC › Excluir |

**Editar o laudo (decisão 6):** o lápis na linha do laudo abre o mesmo formulário do registro, já preenchido.
- **Os dados:** data da coleta, laboratório, validade, resultado e observação, com a mesma validação por campo.
- **O arquivo:** continua obrigatório. Ao editar, o campo vira "Trocar o arquivo": sem escolher outro, fica o atual; o laudo nunca fica sem arquivo. O arquivo antigo continua guardado.
- **A trilha:** cada laudo guarda quem fez e o quê, e a linha mostra "Histórico (n)", do mais recente ao mais antigo:
  - **Registrou o laudo:** o nome do arquivo.
  - **Editou os dados:** campo a campo, por exemplo "Validade: 10/07/2027 → 20/07/2027; Resultado: Conforme → Não conforme; Observação incluída".
  - **Trocou o arquivo:** "antigo.pdf → novo.pdf".
  - **Excluiu o laudo.**
- **Salvar sem mudar nada:** não grava nem deixa trilha.

**Situação:**
- **Vigente** até o último dia da validade.
- **Vencendo** quando faltam até N dias.
- **Vencido** a partir do dia seguinte à validade.

N é da empresa: **PMOC › Configurações › "Avisar quantos dias antes do vencimento do laudo"**, padrão 30.

**Aviso no sino e nas Pendências:** dois itens, "Laudo da qualidade do ar vencido" e "Laudo da qualidade do ar vencendo".
- **O que conta:** só o laudo atual, e só em local com um plano **publicado e ativo que ainda não expirou**. O cliente que saiu do PMOC não gera aviso.
- **Para onde o toque leva:** à ficha do cliente, aba Endereços, com os laudos daquele local já abertos.
  - Com vários locais, vai ao mais urgente.
  - Com um só, o detalhe mostra o cliente e o local.
- **Como o aviso sai:** um laudo novo tira o aviso do antigo.

**Local sem laudo nenhum (decisão 2):** o local com plano **em vigor** (publicado, ativo, já começado e não expirado) e nenhum laudo vira a linha **"Sem laudo da qualidade do ar"** nas Pendências.
- **Não conta no sino:** fica em `foraDoNumero`, como as contas do dia.
- O toque leva à ficha do cliente com os laudos do local abertos, para registrar o primeiro.
- Com o primeiro laudo, a linha sai.

## Banco

🔵 **Dois arquivos, aditivos e idempotentes, sem enum e sem UPDATE**, na ordem:

| Arquivo | O que | Para quê |
|---|---|---|
| `2027-03-10_pmoc_c_laudo_qualidade_ar.sql` (**já aplicado em produção**) | `laudos_qualidade_ar` (tabela nova) | O laudo do local. Apagar o local apaga os laudos dele; excluir na tela só desativa. |
| | `pmoc_configuracoes.dias_aviso_laudo` (coluna nova, padrão 30) | A antecedência do aviso do laudo. A linha que já existe passa a ler 30, sem UPDATE. |
| `2027-03-11_pmoc_c_laudo_trilha.sql` (**novo**, decisão 6) | `laudos_qualidade_ar_historico` (tabela nova) | A trilha do laudo: quem registrou, editou, trocou o arquivo ou excluiu, e o quê. Apagar o laudo apaga a trilha dele. Os laudos já registrados começam sem trilha. |

**Como rodar o novo** (antes do merge):

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-03-11_pmoc_c_laudo_trilha.sql
```

Pode rodar mais de uma vez.

## Testes

| Arquivo | O quê |
|---|---|
| `sql-pmoc-c-laudo.test.ts` | **O SQL no PostgreSQL:**<br>• o de 2027-03-10 (o de produção): uma tabela e uma coluna;<br>• o de 2027-03-11: a trilha, por cima de um banco que já tem laudos, sem mexer neles;<br>• a trilha recusa laudo que não existe e exige o nome de quem fez;<br>• o de 2027-03-10 nunca recebe a trilha;<br>• a configuração existente lê 30 sem UPDATE;<br>• roda três vezes;<br>• sem enum;<br>• apagar o local apaga os laudos e a trilha deles;<br>• igual ao que o Prisma espera. |
| `pmoc-c-pg.test.ts` | **PostgreSQL real, rotas reais, duas empresas e dois clientes.**<br>**C3:**<br>• registrar com o arquivo no armazenamento e sem ele;<br>• o erro por campo;<br>• o tipo pelo conteúdo;<br>• a lista e o atual;<br>• 404 de outra empresa, 403 de quem só vê;<br>• o aviso: só o atual, só com plano em vigor, a antecedência da empresa, laudo novo tira o aviso;<br>• excluir.<br>**C1:**<br>• só publicados e ativos do cliente;<br>• o vencido como encerrado;<br>• RT, ART, OS feitas e próximas, e as próximas sem a cancelada;<br>• sem "Ver OS";<br>• documento, ART e laudo com 404, 403 e 401;<br>• o plano inconsistente de outro cliente.<br>**C2:**<br>• coberto;<br>• fora do plano, inativo, de outro cliente, plano expirado ou ainda não começado, outra empresa.<br>**Decisões:**<br>• 2: só o local com plano em vigor e sem laudo; fora do número do sino; sai com o primeiro laudo;<br>• 4: o laudo do local sem plano, só do cliente, baixa pelo portal;<br>• 5: o encerrado aparece até 12 meses e some no dia seguinte, também no documento;<br>• 6: editar com a trilha campo a campo, nada mudou não grava, 403 sem Editar, 404 de outra empresa; trocar o arquivo com a trilha, sem arquivo recusa, tipo pelo conteúdo; excluir com a trilha; o portal sem a trilha. |
| `pmoc-c.test.ts` | **As regras puras:**<br>• validade sugerida;<br>• validação por campo;<br>• situação e texto;<br>• laudo atual;<br>• configuração;<br>• chave do arquivo;<br>• o item das Pendências e para onde leva;<br>• a chave do QR;<br>• a linha "Sem laudo da qualidade do ar";<br>• o que mudou, campo a campo, na trilha. |
| `pmoc-c-ui.test.ts` | **As telas:**<br>• a lista dos laudos;<br>• registrar com erro no campo e sem envio;<br>• excluir com confirmação;<br>• a ficha, só com a permissão e abrindo pelo aviso;<br>• o cartão do portal, com e sem "Ver OS";<br>• o bloco do QR;<br>• a trilha e o lápis só com Editar;<br>• editar com o formulário preenchido e sem trocar o arquivo;<br>• editar com o arquivo novo, com o erro no campo;<br>• o laudo do local sem plano no portal. |
| Ajustados de propósito | • `pendencias-pg`: a contagem traz a linha "sem laudo" (zero sem PMOC).<br>• `sql-pmoc-etapa3`: com o SQL do PMOC B-1 vindo do master, roda os dois.<br>• `sino-lidos` e `pendencias-regras`: os avisos novos do laudo, e a linha "sem laudo", que não tem aviso no número.<br>• `pmoc-etapa3-pg` e `-ui`: a configuração traz a antecedência do laudo.<br>• `sql-pmoc-etapa3`: a coluna nova vem de um arquivo posterior.<br>• `arquivos-nucleo`: o laudo também conta como referência do arquivo. |

**Mutação:** 32 mutantes nos itens C1 a C3 e 24 nas decisões, todos mortos. O sobrevivente das decisões, o arquivo vazio na troca, ganhou o caso no teste.
- Um sobreviveu na primeira rodada: o filtro do cliente no próprio plano, mascarado pelo filtro do local.
- Ganhou o caso do plano inconsistente de outro cliente.

**Defeitos achados antes de o PR existir:**
- **Pelos testes:** a regra que confere a chave do arquivo não aceitava o tipo novo. Corrigido, com teste.
- **Pelos prints, no navegador de verdade:** o registro do laudo era um `<form>` dentro da ficha do cliente, que também é um `<form>` (o modal não usa portal).
  - O que acontecia: o navegador enviava o formulário sozinho, a página recarregava e voltava para a aba Dados.
  - Agora: o registro não é um `<form>`, o botão salva, e o Enter num campo salva o laudo sem chegar à ficha.
  - Teste: um formulário de fora que nunca é enviado.
  - Conferido de novo no navegador: o registro completo, com o arquivo, funciona.

## Prints

Em `docs/prints/pmoc-c/`, com dados fictícios (Gelo Norte e Clínica Boa Saúde), em 390 px e 1366 px:
- o portal, Documentos › PMOC;
- o QR do equipamento;
- a ficha do cliente com os laudos do local;
- o registro do laudo;
- o plano com a seção do laudo;
- o sino e as Pendências com o aviso;
- a trilha do laudo (07) e o formulário de editar (08), decisão 6;
- as Pendências com "Sem laudo da qualidade do ar" (09), decisão 2: o sino segue com 2 e as Pendências mostram 3;
- o portal com o laudo do local sem plano (10), decisão 4.

## Decisões de produto

**Decididas e feitas neste PR:**
- **2:** o local com plano em vigor e nenhum laudo vira a linha "Sem laudo da qualidade do ar" nas Pendências, sem contar no sino.
- **3:** o aviso só para locais com plano publicado em vigor (confirmado).
- **4:** o laudo aparece no portal do local mesmo sem plano.
- **5:** o plano com a vigência encerrada fica no portal com o selo e some depois de 12 meses.
- **6:** editar os dados do laudo e trocar o arquivo, com a trilha; o arquivo continua obrigatório.
- **7 e 8:** confirmados como estavam.

**Para depois, quando avisarem:**
- **1:** o laudo no documento PDF do plano, num PR pequeno depois do PR B.

**Decididas depois, e feitas num PR pequeno à parte** (ver [Depois do PR C](#depois-do-pr-c-a-e-b)):
- **A:** a trilha abre o arquivo antigo, com a mesma permissão de ver o laudo.
- **B:** as 20 mais recentes, com "Carregar mais".

## Depois do PR C: A e B

🔵 **SQL novo, aditivo e idempotente:** `prisma/sql/2027-03-12_pmoc_c_laudo_trilha_arquivo.sql`. Roda **antes** do merge, depois do `2027-03-11` (já em produção).
- Cinco colunas **opcionais** na trilha (`laudos_qualidade_ar_historico`): `arquivo_nome`, `arquivo_tipo`, `arquivo_tamanho`, `chave_arquivo` e `conteudo`.
- Sem enum e sem UPDATE. As linhas que já existem ficam como estão.

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-03-12_pmoc_c_laudo_trilha_arquivo.sql
```

**A. Abrir o arquivo antigo pela trilha**
- **Ao trocar o arquivo,** a linha "Trocou o arquivo" guarda o arquivo que **saiu**: nome, tipo, tamanho e a chave no armazenamento. O conteúdo só é guardado quando o antigo estava no banco (pendente).
- **Na trilha,** essa linha ganha o link **"Abrir o anterior"**. O botão "Abrir laudo" continua abrindo o atual.
- **Permissão:** PMOC › Visualizar, a mesma de ver o laudo. Só desta empresa, e só enquanto o laudo não foi excluído.
- **Rota:** `/api/pmocs/laudos/[laudoId]/historico/[itemId]/arquivo`.
- **Linhas sem arquivo** (o registro, a edição, a exclusão e as trocas gravadas antes deste PR): sem o link; a rota dá 404.
- **A limpeza do armazenamento** passa a contar a trilha como referência, então o arquivo antigo nunca é tratado como "nunca referenciado".

**B. Trilha com "Carregar mais"**
- **"Histórico (n)"** mostra o total.
- **As 20 mais recentes** vêm com o laudo.
- **"Carregar mais"** traz as próximas 20 a partir da última da tela, até acabar; então o botão some. Se der erro, aparece o aviso e dá para tentar de novo.
- **Ordem:** a mais nova primeiro; com horários iguais, o id desempata. Nada se repete nem se perde entre as páginas.
- **Rota:** `/api/pmocs/laudos/[laudoId]/historico?depois=<id>`, com PMOC › Visualizar.
- **Recusada (404):** um cursor de outro laudo, ou um laudo de outra empresa.

**O portal** continua sem a trilha.

**Testes:**
- `pmoc-c-pg.test.ts` (PostgreSQL real):
  - a troca guarda o arquivo que saiu e ele abre pela trilha;
  - o antigo que estava no banco também abre;
  - só ver o laudo basta; sem PMOC, 403;
  - outra empresa, a linha sem arquivo, outro laudo e o laudo excluído dão 404;
  - o arquivo antigo conta como referenciado;
  - B: 20 e o total; as páginas pelo cursor, sem repetir nem pular, mesmo com horários iguais; exatamente 20 restantes; cursor de outro laudo, outra empresa e sem PMOC.
- `pmoc-c-ui.test.ts`:
  - "Abrir o anterior" só na troca que guardou o arquivo;
  - o total no título;
  - "Carregar mais" pede depois da última, junta, some no fim e mostra o erro.
- `sql-pmoc-c-laudo.test.ts`:
  - as cinco colunas opcionais, por cima de uma trilha que já tem linhas, que ficam como estão;
  - idempotente;
  - igual ao Prisma;
  - o de 2027-03-11 não muda.
- `arquivos-nucleo.test.ts`: o mock conta a trilha.

**Mutação:** 22 mutantes; 21 mortos e 1 equivalente (o valor inicial do botão, que o efeito recalcula ao montar). O sobrevivente da 1ª rodada, o filtro da empresa, só aparecia com o arquivo antigo guardado no banco (sem chave): ganhou esse caso.

**Prints** (`docs/prints/pmoc-c/`, 390 px e 1366 px):
- 11: a trilha com "Abrir o anterior";
- 11b: o botão "Carregar mais" no fim das 20;
- 12: a trilha depois de carregar tudo.

# PMOC PR C: o cliente e a fiscalização enxergam o PMOC

Continuação de `docs/pmoc-pronto-pra-janeiro.md`, proposta C:
- **C1:** o portal do cliente;
- **C2:** o QR do equipamento;
- **C3:** o laudo da qualidade do ar.

O C4, relatório mensal, não foi pedido nesta leva.

Não há tela nova no menu: tudo está dentro do PMOC, da ficha do cliente (o local) e do portal. Dados e prints são fictícios.

🔵 **SQL aditivo e idempotente:** `prisma/sql/2027-03-10_pmoc_c_laudo_qualidade_ar.sql` (detalhes em [Banco](#banco)). Ele roda **antes** do merge.

**Arquivos que ficaram de fora** (outra nuvem trabalha neles no PR B; esta leva só importa deles):
- `components/pmoc/pmoc-editor*` e `pmoc-cronograma*`;
- `lib/pmoc-cronograma*` e `lib/pmoc-documento*`;
- `app/(dashboard)/pmoc/page.tsx`.

## C1. O portal do cliente

Em **Documentos**, uma seção **PMOC** no topo, com um cartão por plano. Mostra só os planos **publicados e ativos** dos locais do cliente da sessão; o plano já vencido aparece como "Vigência encerrada".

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
- **Portal:** dentro do cartão do plano, como descrito em C1.

**Permissões:**

| Ação | Permissão |
|---|---|
| Ver e baixar | PMOC › Visualizar |
| Registrar | PMOC › Criar |
| Excluir (só desativa; o arquivo fica guardado) | PMOC › Excluir |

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

## Banco

`prisma/sql/2027-03-10_pmoc_c_laudo_qualidade_ar.sql` — 🔵 **aditivo e idempotente, sem enum.**

| O que | Para quê |
|---|---|
| `laudos_qualidade_ar` (tabela nova) | O laudo do local. Apagar o local apaga os laudos dele; excluir na tela só desativa. |
| `pmoc_configuracoes.dias_aviso_laudo` (coluna nova, padrão 30) | A antecedência do aviso do laudo. A linha que já existe passa a ler 30, sem UPDATE. |

**Como rodar:**

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-03-10_pmoc_c_laudo_qualidade_ar.sql
```

Pode rodar mais de uma vez.

## Testes

| Arquivo | O quê |
|---|---|
| `sql-pmoc-c-laudo.test.ts` | **O SQL no PostgreSQL:**<br>• uma tabela e uma coluna;<br>• a configuração existente lê 30 sem UPDATE;<br>• roda três vezes;<br>• sem enum;<br>• apagar o local apaga os laudos;<br>• igual ao que o Prisma espera. |
| `pmoc-c-pg.test.ts` | **PostgreSQL real, rotas reais, duas empresas e dois clientes.**<br>**C3:**<br>• registrar com o arquivo no armazenamento e sem ele;<br>• o erro por campo;<br>• o tipo pelo conteúdo;<br>• a lista e o atual;<br>• 404 de outra empresa, 403 de quem só vê;<br>• o aviso: só o atual, só com plano em vigor, a antecedência da empresa, laudo novo tira o aviso;<br>• excluir.<br>**C1:**<br>• só publicados e ativos do cliente;<br>• o vencido como encerrado;<br>• RT, ART, OS feitas e próximas, e as próximas sem a cancelada;<br>• sem "Ver OS";<br>• documento, ART e laudo com 404, 403 e 401;<br>• o plano inconsistente de outro cliente.<br>**C2:**<br>• coberto;<br>• fora do plano, inativo, de outro cliente, plano expirado ou ainda não começado, outra empresa. |
| `pmoc-c.test.ts` | **As regras puras:**<br>• validade sugerida;<br>• validação por campo;<br>• situação e texto;<br>• laudo atual;<br>• configuração;<br>• chave do arquivo;<br>• o item das Pendências e para onde leva;<br>• a chave do QR. |
| `pmoc-c-ui.test.ts` | **As telas:**<br>• a lista dos laudos;<br>• registrar com erro no campo e sem envio;<br>• excluir com confirmação;<br>• a ficha, só com a permissão e abrindo pelo aviso;<br>• o cartão do portal, com e sem "Ver OS";<br>• o bloco do QR. |
| Ajustados de propósito | `sino-lidos` e `pendencias-regras`: os dois avisos novos do laudo. |

**Mutação:** 32 mutantes, 32 mortos.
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
- o sino e as Pendências com o aviso.

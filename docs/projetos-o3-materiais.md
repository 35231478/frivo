# Projetos / obras — O-3, PR A: os materiais da obra (necessidades, compra e nota ligadas à obra)

A O-2 trouxe a planilha de custo (`docs/projetos-o2-custo.md`). Este PR faz a obra enxergar os próprios materiais sem
ninguém digitar de novo:
- a **aba Materiais**: o que a planilha de custo prevê, contra o estoque, a separação, os pedidos, as notas e o consumo;
- **Solicitar compra dos faltantes** a partir da obra, pelo mesmo fluxo do orçamento;
- **a obra no pedido de compra e na nota de compra** (inteira ou por item);
- **a reserva para a obra** pela separação da OS que já existe.

Não há segundo estoque nem segundo financeiro: tudo é lido do Estoque, de Compras e das OS.

🔵 **SQL aditivo e idempotente:** `prisma/sql/2027-03-19_projetos_o3_materiais.sql`.
- **Duas colunas opcionais:**
  - `pedidos_compra_interno.projeto_id`;
  - `notas_compra_itens.projeto_id`.
- **Mais:** dois índices e duas chaves com `ON DELETE SET NULL`.
- **Nada mais muda:** nenhuma tabela nova, nenhum enum, nenhuma linha alterada, nenhum perfil tocado.
- **Conferido** em `sql-projetos-o3-materiais`: aplicado duas vezes, dá exatamente o schema do Prisma. Os SQL tests
  anteriores da obra aplicam o arquivo novo.

Prints com dados fictícios em `docs/prints/projetos-o3-materiais/`, a 390 px e a 1366 px.

## A etapa no material da planilha de custo

A coluna da direita da planilha de custo virou **Etapa / origem** quando a obra tem etapas.
- **Cada item de material** pode ter a etapa em que será usado. O banco já tinha a coluna desde a O-2.
- **A mão de obra não tem etapa.**
- **No celular,** o cartão mostra a etapa.
- **Copiar de outra obra** leva a etapa pelo nome, como na planilha do contrato.
- **A etapa de outra obra** é recusada no campo da linha.

## A aba Materiais

**Quando aparece:** só quando a planilha de custo tem algum item ligado a um produto do catálogo (caminho curto).
- Quem vê a obra (Projetos › Visualizar) vê a aba.
- **Não há custo nenhum nela:** só quantidades. O custo real vem no PR B, atrás de Ver custo e margem.

**As colunas, por material:**

| Coluna | De onde vem |
|---|---|
| Previsto | Os itens da planilha de custo com o produto, somados; por etapa embaixo do nome |
| Em estoque | O saldo do Estoque, que já é o disponível (líquido das reservas de todas as OS). "—" quando o produto não controla estoque ou o Estoque está desligado |
| Reservado | O separado nas OS da obra e ainda não usado nem devolvido |
| Solicitado | O que falta chegar dos pedidos da obra em Solicitado |
| Comprado | O que falta chegar dos pedidos da obra em Em cotação ou Parcial (pedido − o que a nota vinculada já trouxe) |
| Recebido | Os itens das notas lançadas ligados à obra, na unidade do produto (quantidade × fator) |
| Usado | O consumo nas OS da obra: a separação consumida e o material lançado em campo fora da separação. A linha de campo ligada à separação já está no consumido dela e não soma de novo |
| Saldo | Previsto − usado. Negativo, em vermelho: usou mais que o previsto |
| Falta | O que ainda precisa ser comprado |

**A falta, etapa por etapa:**
1. O que resta usar em cada etapa (previsto − usado) é coberto **na ordem em que as etapas começam**. A sem data e a sem
   etapa vêm primeiro.
2. A cobertura vem, nesta ordem, do reservado, do estoque e do que está a caminho nos pedidos.
3. **O produto que não controla estoque** não tem estoque: o recebido dele cobre direto.
4. **O recebido do produto de estoque não cobre de novo:** ele já está no saldo, ou foi usado.
5. O usado numa etapa que não prevê o produto (ou numa OS sem etapa) abate a primeira etapa que ainda tem o que usar.

**Os filtros:**
- **Mostrar:** Toda a obra, ou o que falta nas próximas 2, 4 ou 8 semanas. O período olha as etapas que começam até o
  fim dele; a já começada, a sem data e a sem etapa entram sempre.
- **Etapa:** o previsto, o usado e a falta da etapa escolhida. Estoque, pedidos e recebido continuam os da obra.

**No celular:** cartões com os mesmos números.

**Embaixo:** os pedidos de compra da obra, na mesma seção de compras da OS e do orçamento. Abrir, editar, enviar ao
fornecedor e "Solicitar compra de material" à mão funcionam ali, e o pedido nasce ligado à obra.

## Solicitar compra dos faltantes

O mesmo fluxo do orçamento (`lib/orcamentos/compra-faltantes`, `planoDaSolicitacao`).
- **O que pede:** a falta do período escolhido no filtro (Toda a obra pede tudo o que falta).
- **O pedido:**
  - nasce **Solicitado**, ligado à obra, sem valor estimado;
  - observação: "Gerado da obra OBR-N: materiais que faltam para as próximas 2 semanas.";
  - o histórico do pedido e a trilha da obra registram.
- **Idempotente:**
  - a falta já desconta o que está a caminho nos pedidos da obra;
  - uma trava por obra põe dois cliques juntos em fila: um cria, o outro diz que já está tudo pedido;
  - com um pedido da obra ainda em Solicitado, o que falta **entra nele**;
  - só quando todos já foram para cotação nasce um pedido novo, e só com a diferença.
- **Nada falta:** "Nenhum material da obra está faltando." Com tudo a caminho, mostra o pedido.
- **Não compra:** a obra encerrada ou cancelada, e a obra inativa.
- **Permissão:** Projetos › Visualizar **e** (Compras › Gerenciar **ou** Projetos › Editar), com o módulo Compras
  ligado. Sem Compras ligado, o botão não aparece.
- **O pedido da obra em Compras:**
  - a origem aparece como **Obra OBR-N**, com link para a aba Materiais, também no PDF interno;
  - a lista de pedidos ganhou a origem **Obra** no filtro e pesquisa pelo número da obra;
  - quem vê a obra vê o pedido;
  - quem edita a obra edita o pedido (as mesmas regras da OS e do orçamento).

## A obra na nota de compra

**Pelo pedido:** vincular a NF ao pedido da obra (à mão ou no lançamento) grava a obra nos itens da NF que casaram.
- O item já ligado a outra obra fica como está.
- Desvincular tira a obra que veio do pedido.

**À mão:** a nota de compra ganhou o cartão **Obra**, antes e depois de lançar.
- **Obra da nota:** escolher uma obra grava todos os itens.
- **Por item:** cada item com a sua obra, ou sem obra. Quando os itens já estão em obras diferentes, o cartão abre em
  "Por item".
- **Trilha da obra:** "Ligou nota de compra: NF 456/1 (Fornecedor): a nota inteira" ou "2 itens"; o que saiu entra como
  "Desligou nota de compra".
- **Erro no campo do item:** obra de outra empresa, obra inativa.
- **Permissão:**
  - ligar pede Estoque › Gerenciar **ou** Compras › Gerenciar, **e** Projetos › Visualizar;
  - quem só vê a nota vê a obra ligada, sem editar.
- **O que conta no custo** (PR B):
  - o item que entra pelo estoque conta quando é usado na OS;
  - o que não passa pelo estoque conta pela nota;
  - nada conta duas vezes.

## Reservar para a obra (a separação da OS)

Sem tela de depósito: a reserva é a **separação da OS** que o Estoque já tem.
- **Na tabela:** **Reservar** em cada material que controla estoque, para quem tem Estoque › Separar material, com o
  Estoque ligado e uma OS aberta na obra.
- **O formulário:**
  - **a OS**: vem marcada a próxima da etapa do material;
  - **a quantidade**: sugere o que falta reservar, até o estoque.
- **O que acontece, numa transação só:**
  - o material entra na OS no item **"Materiais da obra OBR-N"**, um serviço de **valor zero**: a obra é cobrada pelas
    medições;
  - entra como incluso no serviço, com o último custo de compra guardado;
  - é separado pelo mesmo `separarMateriais` do Estoque: a RESERVA no razão, com o estado e o histórico da OS;
  - reservar de novo na mesma OS soma no mesmo material.
- **Dali em diante, é a separação de sempre:**
  - aparece na OS e no "O que levar" do técnico;
  - o uso em campo abate a reserva;
  - a sobra volta pela devolução;
  - desfazer é na separação da OS (o modal tem o link).
- **Saldo que não cobre não trava:** a reserva é feita e volta o aviso, como na separação.
- **A recusa, no campo:**
  - a OS concluída ou cancelada, ou de fora da obra;
  - o produto que não controla estoque;
  - a quantidade zero.

## Testes

- **`projetos-materiais-regras`** (puro):
  - a falta por etapa na ordem de início, coberta pelo reservado, o estoque e os pedidos;
  - o horizonte;
  - o produto sem estoque coberto pelo recebido, e o recebido do produto de estoque que não cobre de novo;
  - o usado fora da etapa;
  - usou mais que o previsto;
  - itens repetidos e etapa alheia;
  - a visão de uma etapa;
  - o pendente do pedido;
  - os pedidos das telas.
- **`projetos-materiais-pg`** (PostgreSQL real, rotas reais, contas à mão no arquivo):
  - a etapa gravada na planilha de custo, e a etapa alheia no campo;
  - as necessidades e o horizonte;
  - solicitar compra: dois cliques juntos, acrescentar no Solicitado, nada a pedir com tudo a caminho, só a diferença
    num pedido novo;
  - o pedido na obra, a origem Obra e o filtro;
  - a NF vinculada ao pedido da obra (recebido sobe, comprado desce, desvincular desfaz);
  - a nota ligada à mão (inteira, por item, trilha, recusas, permissões);
  - reservar: o item de valor zero, a RESERVA, o saldo, a fila de separação, as recusas no campo, o aviso de saldo;
  - o usado sem contar duas vezes;
  - multiempresa, módulo e permissões.
- **`projetos-materiais-ui`** (DOM real):
  - a aba só com material;
  - a tabela e os cartões;
  - o período e a etapa;
  - o corpo de "Solicitar compra dos faltantes";
  - quem só visualiza;
  - reservar (sugestões, erro no campo);
  - a etapa na planilha de custo;
  - a obra da nota (inteira, por item, só leitura).
- **`sql-projetos-o3-materiais`:**
  - duas vezes por cima da O-1, da O-2 e da O-4, igual ao Prisma;
  - o SET NULL;
  - só aditivo.

## Decisões de produto (para o dono confirmar)

1. **A reserva para a obra mora numa OS da obra**, no item "Materiais da obra OBR-N" de valor zero, incluso no serviço.
   - É o que deixa a separação, o "O que levar" do técnico, o abatimento do uso em campo e a devolução funcionarem sem
     nada novo.
   - Desfazer é pela separação da OS.
2. **A falta cobre as etapas na ordem em que começam,** com o reservado, o estoque disponível (de toda a empresa) e o
   que está a caminho nos pedidos da obra. Outra obra pode usar o mesmo estoque antes: o número é de agora.
3. **"Solicitar compra dos faltantes" pede a falta do período do filtro** (Toda a obra pede tudo).
   - Pede também o produto que não controla estoque, diferente do orçamento: a obra compra material que vai direto para
     o local.
   - O pedido não leva o orçamento da obra, para não contar duas vezes no "Solicitar" do orçamento.
4. **Ligar a nota à obra** pede quem cuida da nota (Estoque › Gerenciar ou Compras › Gerenciar) e quem vê as obras.
   Vale antes e depois de lançar a nota.
5. **O pedido da obra** é visto por quem vê a obra e editado por quem edita a obra, como o da OS e o do orçamento.

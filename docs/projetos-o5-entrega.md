# Projetos / obras — O-5, PR C: a entrega da obra

A obra termina com os equipamentos na ficha do cliente, o start-up de cada um, as pendências zeradas ou justificadas, a
garantia aplicada e o termo de entrega assinado. Ninguém redigita o que já está no sistema.

🔵 **SQL aditivo e idempotente:** `prisma/sql/2027-03-24_projetos_o5_entrega.sql`.
- **Uma coluna em `equipamentos`:** `projeto_id` (a obra que instalou), opcional, `ON DELETE SET NULL`, com índice.
- **Uma coluna em `projetos`:** `garantia_meses` (a garantia da obra, em meses), opcional.
- **Duas tabelas novas:**
  - `projeto_pendencias` (punch list): descrição, responsável (`SET NULL`), prazo, situação, justificativa, quem resolveu
    e quando; `ON DELETE CASCADE` com a obra; índices na obra, na empresa e no responsável.
  - `projeto_termos_entrega` (um por obra, `projeto_id` único): o token do link (único), a situação, a assinatura (nome,
    documento, imagem, IP), o documento anexado (`SET NULL`) e o envio; `ON DELETE CASCADE` com a obra.
- **Nada mais muda:** nenhuma linha alterada, nenhum enum, nenhum perfil tocado. O equipamento e a obra que já existem
  ficam sem obra e sem garantia da obra.
- **Conferido** em `sql-projetos-o5-entrega`: aplicado duas vezes por cima dos SQLs anteriores da obra, igual ao Prisma,
  só aditivo. Os SQL tests anteriores da obra aplicam o arquivo novo (a tabela `projetos` continua igual à do Prisma).

Prints com dados fictícios em `docs/prints/projetos-o5-entrega/` (a aba Entrega a 390 e 1366 px).

## A aba Entrega

Nova aba da obra (Projetos › Visualizar), com quatro seções. Toda mudança pede Projetos › Editar.

### Equipamentos da obra

**A lista:** tipo, marca e modelo, capacidade, nº de série, TAG (`patrimonio`), setor, ambiente (`localizacao`) e a
garantia. Tabela no computador, cartões no celular.

**Cadastrar equipamentos** (Projetos › Editar e Equipamentos › Criar), sem redigitar:
- **Já cadastrados em campo:** os equipamentos das atividades das OS da obra (do cliente da obra, ainda sem obra) vêm
  marcados. Salvar liga cada um à obra; nunca duplica.
- **Linha do contrato:** a linha escolhida da planilha do contrato vira tantas linhas quanto a quantidade inteira
  (2,5 vira 2), com a descrição à vista. Sem valores.
- **Repetir para as linhas abaixo:** leva tipo, marca, modelo e capacidade para as linhas de baixo (série e TAG não).
- **Salvar na ficha do cliente:** um pedido, uma transação.
  - Os novos nascem no local da obra, com a obra. A obra sem local recusa no campo do local: "Defina o local da obra."
  - Cada linha passa pelas regras do cadastro (tipo ativo da empresa, marca e modelo obrigatórios); o erro cai no campo da
    linha (`linha:<i>.marca`). A série que já existe no cliente (ou repetida no lote) é recusada na linha.
  - O QR de cada novo sai quando o módulo QR Codes está ligado; a falha do QR não desfaz o equipamento.
  - Depois da entrega, o equipamento que entra já ganha a garantia da obra.
  - **Trilha:** "Cadastrou 2 equipamentos na ficha do cliente; ligou à obra 1 equipamento cadastrado em campo."

### Start-up

Cada equipamento da obra com o último resultado, tirado das atividades das OS da obra em que ele está:
- **Sem start-up:** nenhuma passagem (a cancelada e a concluída sem o equipamento atendido não contam).
- **Em andamento:** a passagem mais recente está aberta.
- **Concluído em dd/mm/aaaa (OS-N):** a mais recente foi concluída com o equipamento atendido (o checklist respondido).

**Gerar OS de start-up** (Projetos › Editar e Ordens de serviço › Criar):
- Tipo de OS (obrigatório, no campo), técnico (obrigatório, como em toda OS nova), data e os equipamentos.
- Uma OS para o cliente e o local da obra, ligada à obra ("VINCULADA"), com uma atividade do tipo escolhido e os
  equipamentos. Pelo caminho de abertura de toda OS (`lib/os/abertura`: número, quem executa, a 1ª atividade, a Central).
- O checklist sai da configuração de checklists (tipo de equipamento e tipo de OS). Nada fixo.
- **Trilha:** "OS-2027-0012 (Start-up): 2 equipamentos."

### Pendências da obra (punch list)

- **Nova, editar, resolver, justificar, reabrir e excluir**, cada uma na trilha da obra.
- **Justificar** pede o texto (no campo); a justificativa vai no termo.
- **Vencida:** prazo antes de hoje e ainda aberta, em destaque.
- **A trava:** com pendência aberta, a obra não é entregue — "Resolva ou justifique as N pendências abertas." Vale na
  mudança de situação de sempre (o botão "Marcar como entregue" mostra a recusa), no "Entregar sem termo", no envio e no
  anexo do termo. Reabrir o encerramento não confere.

### Termo de entrega e garantia

- **Garantia da obra (meses):** editável aqui e no modal da entrega, com a trilha.
- **A situação do termo:** não enviado, enviado (aguardando) ou assinado (por quem e quando).
- **Ver o termo** (o PDF), **Enviar para assinatura** e **Anexar termo assinado**.

## O caminho curto: "Marcar como entregue"

O botão principal do cabeçalho abre um modal pequeno: a garantia em meses e três opções.
- **Enviar o termo para assinatura:** WhatsApp, e-mail ou copiar o link (e gerar novo link).
- **Anexar o termo assinado:** quem assinou e o arquivo.
- **Entregar sem termo:** como antes (a mudança de situação), travado pelas pendências abertas.

## O termo de entrega

**O que leva** (nunca custos nem valores):
- a empresa, a obra, o cliente e o local; a data da entrega ("Na assinatura deste termo" antes dela);
- os equipamentos: tipo, marca e modelo, capacidade, série, TAG, ambiente, garantia até e o start-up;
- as pendências justificadas, com a justificativa;
- a garantia da obra (antes da entrega, "se assinado hoje");
- a assinatura: assinado, o nome, o documento, a data e a imagem; senão, as linhas para assinar.

**O PDF** (`lib/projetos/termo-pdf.ts`, a maquinaria de `lib/pdf/desenho`) é gerado na hora, sempre com o estado guardado
do termo: pelo escritório (`/api/projetos/[id]/entrega/termo/pdf`) e pelo link (`/obra/termo/<token>/pdf`).

**Pelo link** (`/obra/termo/<token>`):
- **O token:** 24 bytes aleatórios em base64url, coluna única, criado no primeiro envio. **Gerar novo link** troca o
  token; o anterior deixa de abrir (404). A obra inativa não abre.
- **A assinatura:** nome, CPF ou cargo (opcional) e o quadro de assinatura (obrigatório), o mesmo da aprovação da medição.
  O IP fica gravado.
- **Assinado:** a obra vai para Entregue na mesma transação (a trilha, a data da entrega e a garantia). A obra já entregue
  só registra a assinatura. O termo assinado não assina de novo (409).
- **Com pendência aberta:** a página mostra "Termo em revisão pela empresa." e a assinatura é recusada.

**Anexado pelo escritório:** o arquivo vira documento "Termo de entrega" da obra ("Termo de entrega assinado por …") e a
obra vai para Entregue, travada pelas pendências abertas.

**O envio:** WhatsApp (contato principal), e-mail pelo servidor (modelo "Termo de entrega da obra",
`PROJETO_TERMO_ENTREGA`) ou o e-mail de quem envia, e copiar o link. **Trilha:** "Enviou o termo de entrega por WhatsApp
para 62999990000."

## A garantia da obra

- **Na entrega**, os equipamentos da obra **sem garantia nenhuma** (nem início, nem fim) recebem início = entrega e fim =
  entrega + meses. A garantia do fabricante já cadastrada nunca é sobrescrita.
- **A conta:** o dia que não existe no mês de chegada fica no último dia dele (31/01 + 1 mês = 28/02).
- **Trilha:** "Garantia da obra (12 meses, até 15/03/2028) aplicada a 2 equipamentos sem garantia."
- **Na ficha do cliente:** a seção "Obras entregues", com a obra, a entrega, "Garantia até dd/mm/aaaa" e a situação (em
  garantia, vencendo, vencida), por `situacaoGarantia`.
- **Na OS do escritório:** ao lado do equipamento instalado por uma obra, "Obra OBR-N", "garantia até" e o selo da garantia.

## Permissões

| O quê | Pede |
|---|---|
| Ver a aba Entrega, o PDF do termo | Projetos › Visualizar |
| Pendências, garantia, termo, entregar | Projetos › Editar |
| Cadastrar equipamentos | Projetos › Editar e Equipamentos › Criar |
| Gerar OS de start-up | Projetos › Editar e Ordens de serviço › Criar |

Sem a permissão, o botão some e o servidor responde 403. O administrador passa sempre.

## Testes

- **`projetos-entrega-regras`** (puro): a conta dos meses e o fim do mês, a garantia só para quem não tem, a trava das
  pendências, a vencida, a justificativa obrigatória, o start-up (cancelada, concluída sem o equipamento, a mais recente),
  as linhas do contrato (inteiro, limite), repetir para baixo, a validação por linha e o token do termo.
- **`projetos-entrega-pg`** (PostgreSQL real, rotas reais):
  - o lote: o do campo ligado e não duplicado, os novos no local da obra, a trilha, os erros por linha (marca, tipo de
    outra empresa, tipo inativo, série repetida), a obra sem local;
  - o QR só com o módulo ligado;
  - a multiempresa, o cliente e as permissões (403);
  - as pendências com a trilha; a aberta trava a mudança de situação, o "Entregar sem termo", o envio e o anexo;
  - o termo pelo link: a assinatura entrega a obra (data, trilha, IP) e aplica a garantia só a quem não tinha; o token
    antigo e o errado, 404; assinado não assina de novo; a pendência reaberta deixa o termo em revisão;
  - o termo anexado: o documento "Termo de entrega", a obra entregue e a garantia;
  - a OS de start-up: o cliente, o local, a obra, os equipamentos na atividade e o start-up de cada um;
  - a ficha do cliente (vigente, vencendo, vencida) e a OS com a obra e a garantia;
  - o PDF do termo: `%PDF-`, sem custo nem valor do contrato. O relógio fixo em 2027.
- **`projetos-entrega-ui`** (DOM real): as seções da aba, os botões por permissão, a justificativa no campo, a grade em
  lote (o corpo e o erro do servidor na linha e no local) e o modal da entrega (as três opções, os meses, a recusa na faixa).
- **`sql-projetos-o5-entrega`.**
- **Mutação à mão:** 14 mutantes, todos mortos (a trava das pendências; a garantia do fabricante sobrescrita; o
  equipamento do campo duplicado; sem o filtro da empresa; sem o filtro do cliente; o novo link sem trocar o token; a
  assinatura duas vezes; o QR sem o módulo; a conta dos meses sem o fim do mês; o PDF com o valor da obra; a obra sem
  local; sem a permissão de criar equipamento; a assinatura sem a trava; a justificativa sem o texto).

## Decisões de produto

1. **O start-up não é um conceito novo:** é a passagem do equipamento pelas atividades das OS da obra. Vale a mais recente;
   a cancelada e a concluída sem o equipamento atendido não contam.
2. **A OS de start-up pede um técnico**, como toda OS nova (quem executa é obrigatório). Outros entram depois, na OS.
3. **A garantia da obra só vai para o equipamento sem garantia nenhuma** (nem início, nem fim). Mudar os meses depois da
   entrega só alcança quem ainda está sem garantia.
4. **O tipo do equipamento é obrigatório no lote** (a regra do cadastro); a série que já existe no cliente é recusada na
   linha, para não nascer duplicado.
5. **Ligar o equipamento do campo não pede o local da obra;** só os novos pedem.
6. **A trava vale também no envio e no anexo do termo.** Na assinatura pelo link, a recusa diz ao cliente que o termo está
   em revisão pela empresa.
7. **O termo também vale depois da entrega:** a obra entregue sem termo pode receber o termo depois; a assinatura só fica
   registrada, sem mudar a situação.
8. **O termo é gerado na hora**, nunca guardado como arquivo; o que fica guardado é a assinatura (ou o documento anexado).
9. **"Termo de entrega"** entrou como tipo de documento da obra.

## A sugestão de contrato ou PMOC (PR D)

Depois da entrega, o sistema **sugere** um contrato de manutenção ou um plano PMOC para os equipamentos instalados pela
obra. Nunca cria nada sozinho: um clique abre a tela de criação já preenchida, e só o salvar de quem usa grava.

**Sem SQL:** nenhuma coluna, nenhuma tabela. A dispensa fica na trilha da obra.

### Quando aparece

Todas as condições juntas (`lib/projetos/sugestao.ts`, regra pura):
- a obra está **Entregue ou Encerrada**;
- a obra está **ativa**;
- tem ao menos **um equipamento ativo instalado por ela** (`equipamento.projetoId`, do cliente da obra);
- **nem todos estão cobertos.**

**Coberto** é o equipamento:
- **num plano PMOC** ativo, do mesmo cliente e não expirado (o dia da expiração ainda vale). O rascunho conta;
- ou **num local com contrato de manutenção** do cliente (`ContratoUnidade` do local do equipamento): tipo manutenção
  preventiva, corretiva, completa ou assistência técnica; situação ativo, em renovação ou aguardando assinatura; sem fim
  antes de hoje.

**O que sugere:** o contrato, quando o local do equipamento sem cobertura não tem contrato; o PMOC, sempre junto. Quando
o local do PMOC atinge 60.000 BTU/h, o PMOC leva o selo "Obrigatório por lei" (ver "O PMOC obrigatório por lei").

### O cartão

- **Onde:** no Resumo da obra e no alto da aba Entrega. Os dados vêm do servidor com a página
  (`sugestaoDaObra(empresaId, projetoId)` em `lib/projetos/sugestao-server.ts`), filtrados pela empresa e pelo cliente.
- **O texto:** "3 equipamentos instalados sem contrato de manutenção nem plano PMOC" ("2 de 5 …" quando parte está
  coberta).
- **Criar contrato de manutenção** (Contratos › Criar): `/contratos/novo?clienteId=…&unidadeIds=…&origemObra=OBR-N`, com
  os locais dos equipamentos sem cobertura.
- **Criar plano PMOC** (PMOC › Criar e o módulo PMOC ligado): `/pmoc/novo?clienteId=…&unidadeId=…&equipamentoIds=a,b&origemObra=OBR-N`,
  com o local da obra (ou o que tem mais equipamentos sem cobertura) e todos os equipamentos sem cobertura.
- **Agora não** (Projetos › Editar): esconde o cartão desta obra.
- **Sem nenhum dos dois botões de criar,** o cartão não aparece.

### A dispensa

- `POST /api/projetos/[id]/sugestao/dispensar` (Projetos › Editar). **Trilha:** "Dispensou a sugestão de contrato de
  manutenção ou plano PMOC (2 equipamentos sem cobertura)." (ação "Sugestão de contrato ou PMOC").
- **Lida no carregamento:** a linha mais recente da trilha com a ação `SUGESTAO` e o texto começando por "Dispensou".
- **Volta sozinha** quando entra na obra equipamento cadastrado depois da dispensa (o `criadoEm` mais novo dos
  equipamentos da obra contra a data da trilha).
- **Sem sugestão, ou a obra inativa:** 409 ("Não há sugestão para esta obra."). Outra empresa: 404.

### A tela de criação preenchida

**Contrato novo** (`ContratoForm`):
- lê também `unidadeIds` (lista separada por vírgula); entram só os locais do cliente escolhido. Com eles, o endereço do
  cliente não é sugerido como local;
- com `origemObra`, a descrição dos serviços nasce "Manutenção dos equipamentos da obra OBR-N";
- sem os parâmetros, tudo como antes.

**PMOC novo** (`PmocEditor`, mudança mínima):
- a página lê `clienteId`, `unidadeId`, `equipamentoIds` e `origemObra` e passa ao editor, que já abre com o cliente e o
  local escolhidos e mostra "2 equipamentos da obra OBR-N entram no plano ao salvar.";
- criado o plano, os equipamentos entram pela rota de sempre (`POST /api/pmocs/[id]/equipamentos`, que confere o
  cliente); a recusa vira aviso e o plano fica criado;
- trocar o cliente na tela descarta os equipamentos da obra;
- sem os parâmetros, tudo como antes.

### Permissões

| O quê | Pede |
|---|---|
| Ver o cartão | Projetos › Visualizar e um dos botões de criar |
| Criar contrato de manutenção | Contratos › Criar |
| Criar plano PMOC | PMOC › Criar e o módulo PMOC ligado (os equipamentos entram com PMOC › Editar) |
| Agora não | Projetos › Editar |

### Testes

- **`projetos-sugestao-regras`** (puro): cada condição (situação, obra ativa, equipamento ativo, todos cobertos), o PMOC
  que cobre (ativo, cliente, expiração, rascunho), o contrato que cobre (tipo, situação, fim, o local), a dispensa e a
  volta, o texto e os links.
- **`projetos-sugestao-pg`** (PostgreSQL real, rotas reais): só depois da entrega; os locais e os links; o equipamento
  inativo e o de outro local; o plano criado pelo caminho da sugestão cobre, o expirado, o inativo e o de outro cliente
  não; o contrato de manutenção cobre, instalação, cancelado, vencido e o de outro cliente não; o "Agora não" com a
  trilha, o 409 e a volta com equipamento novo; a multiempresa, o cliente e o 403. O relógio fixo em 2027.
- **`projetos-sugestao-ui`** (DOM real): o cartão no Resumo e na Entrega, os links, cada botão pela permissão e pelo
  módulo, o "Agora não"; o contrato novo com os locais da URL e a descrição; o PMOC novo com o cliente, o local e os
  equipamentos depois de criar, a recusa, a troca de cliente e o caminho de sempre.
- **Mutação à mão:** 19 mutantes, todos mortos (a situação; a obra ativa; o equipamento inativo; o PMOC expirado; o PMOC
  inativo; o tipo do contrato; a situação do contrato; o fim do contrato; a dispensa; a volta com equipamento novo; a
  linha da trilha que não é dispensa; sem o filtro da empresa; sem o filtro do cliente nos equipamentos; sem o filtro do
  cliente nos contratos; a rota sem Editar; o botão do contrato sem a permissão; o botão do PMOC sem o módulo; o PMOC
  sem os equipamentos; o contrato sem os locais da URL).

### Decisões de produto

1. **O PMOC é sempre sugerido junto com o contrato.** A obrigatoriedade pela capacidade do local veio depois, só como
   selo no cartão (ver "O PMOC obrigatório por lei").
2. **O rascunho do PMOC cobre:** é o plano em preparo, o que a própria sugestão abre; sem isso, o cartão voltaria logo
   depois de seguir a sugestão.
3. **Só o contrato de manutenção cobre** (preventiva, corretiva, completa e assistência técnica). O de instalação, que
   costuma ser o da própria obra, e o de locação não cobrem.
4. **O contrato aguardando assinatura cobre:** a sugestão já foi seguida. Suspenso, encerrado, cancelado e vencido não.
5. **O cartão só aparece para quem pode agir:** sem Contratos › Criar e sem PMOC › Criar (ou com o módulo PMOC
   desligado), não aparece.
6. **A dispensa vale até entrar equipamento novo** na obra, pela data de cadastro do equipamento. O equipamento antigo
   ligado à obra depois da dispensa não traz o cartão de volta.
7. **O PMOC sugerido leva todos os equipamentos sem cobertura,** mesmo os de outro local do cliente (o plano aceita
   equipamento do mesmo cliente); o local do plano é o da obra.
8. **Os equipamentos entram no PMOC depois de criado,** pela rota de sempre; a recusa não desfaz o plano.

### O PMOC obrigatório por lei

Lei 13.589/2018 e Portaria 3.523/1998: sistemas a partir de 60.000 BTU/h (5 TR) precisam de PMOC. **Sem SQL.**

- **A soma:** a capacidade de **todo equipamento ativo do cliente no local** (`unidadeId`), não só os da obra, filtrada
  pela empresa e pelo cliente. A lei olha o sistema instalado no local.
- **A leitura** (`capacidadeBtuh`, regra pura): BTU/h, BTU, Btus e TR × 12.000; o número sem unidade é BTU/h (como
  `formatarCapacidade`); "12.000" é milhar, "7,5" e "7.5" são decimais. Outra unidade (kW, kcal/h), texto ilegível,
  vazio ou zero: sem capacidade, fora da soma.
- **As constantes:** `LIMITE_PMOC_OBRIGATORIO_BTUH = 60_000` e `BTUH_POR_TR = 12_000` em `lib/projetos/sugestao.ts`; a dica
  é montada a partir do limite.
- **O local:** o do link do PMOC (o da obra, ou o de mais equipamentos sem cobertura). Se ele não atinge o limite e outro
  local da sugestão atinge, o link do PMOC vai para esse (o de maior capacidade).
- **A partir do limite** (o limite exato conta), na parte do PMOC do cartão: o selo "Obrigatório por lei" com a dica ⓘ
  da lei e "Total no local: 72.000 BTU/h". A sugestão ganha
  `pmocObrigatorio`, `capacidadeBtuh`, `semCapacidade` e o `motivoPmoc` (o texto da dica).
- **Abaixo do limite:** sem selo e sem total; o resto do cartão como antes.
- **Os sem capacidade:** acima ou abaixo do limite, sempre que houver, o cartão avisa "3 equipamentos sem capacidade
  cadastrada" (abaixo do limite, eles podem ser o que falta para chegar a ele).
- **Testes:** os da regra (a leitura, o limite exato, a contagem, as constantes, o local), os do PostgreSQL (o equipamento
  de fora da obra levando o local a 60.000, o inativo, o de outra empresa e o de outro cliente fora) e os da tela (o selo
  com a dica, sem selo abaixo do limite, a linha da contagem). **Mutação à mão:** 8 mutantes, 7 mortos; sobreviveu só a
  retirada do filtro do cliente na soma, equivalente (os locais já vêm dos equipamentos do cliente, e o local pertence a
  um só cliente). Fica como defesa.

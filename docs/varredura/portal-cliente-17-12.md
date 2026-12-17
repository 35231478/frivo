# Varredura do portal do cliente, 17/12

Área: o portal inteiro, usado como um cliente usaria. Entram as telas de `app/(portal)`, as APIs de `app/api/portal` e as páginas públicas que o portal abre (orçamento, relatório da OS, confirmação do serviço e QR Code). Do escritório, só o convite de acesso (aba Portal da ficha do cliente).

A varredura anterior (08/12) está em `docs/varredura/portal-cliente.md`, com os achados PC-01 a PC-26. Os achados daqui começam em PC2-01.

## 0. Como foi feita

- **Base:** a master de 17/12/2026 (60e44f722), já com menus, largura máxima, Faturas no lugar de Medições, boletos Inter e Itaú, PMOC com ambientes e a resposta do cliente no chamado.
- **Banco de QA local** (`frivo_qa`) com a empresa demo "Polar Climatização" (`scripts/vendas/seed-demo.ts`) e uma carga de teste por cima:
  - **Colégio Novo Horizonte:** três locais (Matriz, Unidade Norte, Unidade Sul). Tem equipamentos e OS em cada local, dois orçamentos enviados, uma fatura para aprovar, uma conta em aberto sem boleto e um serviço esperando confirmação.
  - **Clínica Vitta:** um local, com PMOC vigente.
  - **Outra empresa**, "Gelo Sul", com o cliente Mercado Sul, um equipamento com QR Code e uma OS.
- **Perfis:**
  - **Ana** (Clínica): cliente de um local, com todas as permissões.
  - **Carlos** (Colégio): cliente com vários locais, com todas as permissões. Faz o papel de administrador.
  - **Rui** (Colégio): o "usuário de um local", zelador da Unidade Sul. Tem "Ver histórico de OS" e "Abrir chamados".
  - **Paula** (Colégio): só "Abrir chamados".
  - **Vera** (Colégio): contato novo, convidado pela tela do escritório durante a varredura.
  - **Bruno** (Mercado Sul): o contato da outra empresa.
- **Navegador:** Chromium a 1366x768 e a 390x844 (iPhone 13 emulado), com o portal compilado (`next build`), não o modo de desenvolvimento.
- **Em cada tela:** status, erro no console, rolagem horizontal, "undefined", "NaN", "Invalid Date", data impossível, texto em inglês, emoji e "(s)". Também cada link da tela, aberto um a um para conferir o status.
- **Isolamento:** 46 trocas de id em telas, APIs e PDFs, por empresa, por cliente e por contato (seção 3).
- **Tipo:** Quebrado, Sem ação, Redundante, Termos, Sujeira, Segurança.
- **Seguro:** corrigido aqui, sem mudar regra nem dado. **Decisão:** precisa da resposta do Edione antes de mexer.

## 1. Achados

| Código | Tipo | Seguro ou Decisão | Onde | O que acontece | Grupo |
|---|---|---|---|---|---|
| PC2-01 | Quebrado | Seguro | 404 e erro dentro do portal | Um chamado de outra pessoa (o 404 do isolamento) ou um endereço `/portal/...` que não existe abre a tela do Frivo, fora do menu. "Ir para o início" leva ao site de vendas do Frivo. O erro inesperado faz o mesmo. | A |
| PC2-02 | Quebrado | Seguro | Abrir chamado, a 1366 | O meio do cartão "Urgente" (e do "Crítico") é o (i) da definição. Clicar ali abre a ajuda e não escolhe a urgência. No teste, o chamado saiu Normal sem o cliente perceber. | A |
| PC2-03 | Sem ação | Seguro | Faturas, aprovar | Depois de assinar, o bloco some sem nenhuma confirmação. O cliente não sabe se a aprovação foi registrada. | B |
| PC2-04 | Sujeira | Seguro | Faturas a 390 | "Confirmar aprovação" encosta em "Cancelar" ("aprovaçãoCancelar"). | B |
| PC2-05 | Termos | Seguro | Início | A fatura para aprovar diz "Medição para aprovar". O portal chama de Fatura. | B |
| PC2-06 | Termos | Seguro | Título da aba | A tela Faturas tem o título "Portal — Financeiro". | B |
| PC2-07 | Termos | Seguro | Detalhe do chamado | O cliente escolhe "Urgente" e o detalhe mostra "Prioridade: Alta". | C |
| PC2-08 | Termos | Seguro | Título da aba | Abrir chamado tem o título "Portal — Novo Chamado". | C |
| PC2-09 | Termos | Seguro | Entrar | "Use o e-mail e a senha fornecidos pela empresa." Com o convite, quem cria a senha é o próprio cliente. | C |
| PC2-10 | Termos | Seguro | Link do convite | A primeira senha aparece como "Criar nova senha", sem saudação. O título da aba diz o mesmo. | C |
| PC2-11 | Sem ação | Decisão | Faturas, aprovar | A aprovação pede nome, CPF e assinatura, mas não mostra o que está sendo cobrado (itens, OS do mês) nem tem "Ver a fatura". O detalhe existe na página pública, que ainda diz "Medição" no título, no número e em "Medição aprovada". | — |
| PC2-12 | Termos | Decisão | Faturas | Debaixo de "Fatura de novembro/2026" aparece o número "MED-9001". O prefixo é da numeração do escritório. | — |
| PC2-13 | Sem ação | Decisão | Orçamento | Não existe "Pedir ajuste": só aprovar ou recusar (recusar pede o motivo). | — |
| PC2-14 | Sem ação | Decisão | Orçamentos | Não há lista de orçamentos no portal. O orçamento só aparece em "Precisa de você" enquanto está enviado. Aprovado ou recusado, some do portal. | — |
| PC2-15 | Sem ação | Decisão | Perfil | Não há tela de perfil. Logado, não há como trocar a senha (`/portal/trocar-senha` devolve ao Início) nem ver os próprios dados. No celular, o nome de quem está logado não aparece. | — |
| PC2-16 | Sem ação | Decisão | Contatos e acessos | O cliente não vê as pessoas com acesso, não convida, não desativa e não há limite. Já decidido no #607 (Parte 3); falta construir. | — |
| PC2-17 | Segurança | Decisão | Usuário de um local | O Rui, zelador da Unidade Sul, vê os três locais: chamados, Agenda, Início e os orçamentos endereçados a ele. O papel "Usuário de local" ainda não existe, e nenhuma permissão limita o contato a um local. Já decidido no #607; é a próxima frente e leva SQL aditivo. | — |
| PC2-18 | Sem ação | Decisão | Notas fiscais | Não há seção de notas fiscais no portal. A NF emitida não chega ao cliente por aqui. | — |
| PC2-19 | Sujeira | Decisão | Páginas abertas pelo portal | O orçamento e o relatório da OS mostram o logo do Frivo no topo, não o da empresa. O relatório oferece PT/EN/ES e "Enviar por E-mail/WhatsApp" com "Prezados", que são ações do escritório. | — |
| PC2-20 | Termos | Decisão | Orçamento | O Início diz "Orçamento ORC-9002" e o documento diz "Orçamento Nº 9002". | — |

### Grupos de correção

- **A** (PC2-01, PC2-02): o 404 e o erro do portal dentro do menu, com a saída para o Início do portal; o endereço `/portal/...` que não existe cai nesse 404; a urgência é escolhida por qualquer ponto do cartão.
- **B** (PC2-03 a PC2-06): faturas: a confirmação depois de aprovar, o cabeçalho do quadro no celular e os termos.
- **C** (PC2-07 a PC2-10): os termos do chamado, da entrada e do convite.

### Para levar ao Edione (Decisão)

1. **PC2-11 e PC2-12, a fatura para aprovar.**
   - Recomendo um "Ver a fatura" ao lado do valor, abrindo o detalhe, com a página pública dizendo Fatura quando aberta pelo portal.
   - O número também iria sem o prefixo do escritório.
   - Mexe na página pública da medição, que o escritório também manda por e-mail.
2. **PC2-13 e PC2-14, os orçamentos.**
   - "Pedir ajuste" seria um terceiro botão, ao lado de Aprovar e Recusar, que devolve o orçamento ao escritório com o pedido, sem recusar.
   - Uma lista de orçamentos no portal (enviados, aprovados, recusados) permite achar depois o que foi aprovado.
   - Os dois mudam o ciclo do orçamento.
3. **PC2-15, o perfil.** "Minha conta" no menu, com nome, e-mail, a troca de senha e as preferências de aviso.
4. **PC2-16 e PC2-17, as pessoas e o escopo por local.** Já decididos no #607. A ordem combinada segue:
   1. escopo por local, com o teste de cerca;
   2. escritório;
   3. convite;
   4. pessoas no portal;
   5. avisos.
5. **PC2-18, as notas fiscais.** Mostrar a NF emitida (PDF e XML) em Faturas, junto do boleto. Depende de como a NF é guardada hoje.
6. **PC2-19 e PC2-20, as páginas públicas.**
   - A marca da empresa no lugar do Frivo.
   - Esconder as ações do escritório quando a página é aberta pelo portal.
   - O mesmo formato de número nos dois lugares.
   - As páginas são de outra frente.

## 2. Observações (sem correção aqui)

- **O1, os boletos:** não foram mexidos (o do Inter está em produção). Na base de QA não há boleto emitido, porque o Inter e o Itaú pedem credencial. A segunda via não foi exercitada. Na conta sem boleto, o portal mostra "Boleto indisponível · fale com a empresa", com telefone e e-mail. O PDF do boleto respondeu 404 para a conta de outro cliente, 403 sem "Ver boletos" e 401 sem sessão.
- **O2, o QR Code sem login:** mostra o equipamento, a próxima manutenção e o histórico com o nome dos técnicos. É o desenho atual da etiqueta. O QR da outra empresa mostra só a marca dela.
- **O3, valores no orçamento:** o Rui não tem "Ver valores", mas abre o orçamento endereçado a ele e vê os valores no documento. É o desenho atual: o orçamento foi mandado para ele.
- **O4, dado de demonstração:** "ART ART-1020250000417" aparece duplicado porque o número do seed já começa com "ART-". Uma ART real é só o número.

## 3. O que foi conferido e está certo

- **Telas:** Início, Chamados, Abrir chamado, detalhe do chamado, Equipamentos e detalhe, Agenda, Documentos, Faturas e Registrar reclamação.
  - Foram abertas com os cinco perfis nas duas larguras e todas responderam 200.
  - Nenhuma teve erro no console, rolagem horizontal, "undefined", "NaN", data impossível, texto em inglês, emoji ou "(s)".
  - Os links de cada tela foram abertos um a um, e nenhum quebrou.
- **Menu por permissão:**
  - Paula vê Início e Chamados.
  - Rui vê Início, Chamados e Agenda.
  - Os outros veem as seis seções.
  - No celular, "Mais" abre Documentos e Faturas e fecha ao navegar.
  - Pelo endereço, as seções sem permissão mostram "Sem permissão para ver esta seção".
- **Entrada:**
  - Senha errada mostra "E-mail ou senha inválidos." e envio vazio aponta os dois campos.
  - "Esqueci minha senha" responde igual para e-mail com e sem cadastro.
  - O link inválido e o link sem token avisam ao abrir.
  - Sem sessão, toda rota do portal volta ao login.
  - "Sair" encerra a sessão, e o Voltar do navegador continua no login.
- **Convite:**
  - O escritório libera o acesso pela aba Portal. Sem e-mail configurado, avisa e mostra a senha provisória uma vez.
  - O link do convite abre o formulário. Senha curta é recusada no campo.
  - A senha criada entra, e o link usado de novo diz "Este link já foi usado".
- **Chamado:**
  - Aberto com local, tipo, urgência e foto, a 1366 e a 390, pelo Carlos e pela Paula. A OS é gravada com local, anexo, origem Portal e quem abriu.
  - Urgente grava a prioridade Alta. A foto aparece no detalhe.
  - A resposta com anexo grava, avisa ("Resposta enviada. A equipe foi avisada.") e o anexo abre.
  - Abas de Chamados: Carlos 3, 4, 11 e 18; Paula 1, 0, 0 e 1. A busca filtra.
- **Equipamentos:**
  - O filtro de local vai para o endereço (5 de 13 na Unidade Sul) e volta igual depois do detalhe.
  - O detalhe traz o histórico com os links das OS, "Abrir chamado" e "Registrar reclamação". A reclamação grava.
- **Agenda e Documentos:**
  - O filtro de local funciona (Unidade Norte: 2 próximas visitas).
  - Os relatórios trazem serviço e local e abrem em nova aba, com "Imprimir / PDF".
  - O relatório mensal do contrato baixa em PDF.
  - O documento do PMOC da Ana abre em PDF.
- **Orçamento:**
  - Pelo Início, o ORC-9001 abre em nova aba e é aprovado com nome, CPF e assinatura. Some de "Precisa de você", e "Imprimir / PDF" abre.
  - O ORC-9002 foi recusado pelo Rui com o motivo rápido "Prazo não atende", gravado com o nome dele.
- **Fatura:** a MED-9001 foi aprovada em Faturas, com nome, CPF e assinatura, e sai de "Aguardando aprovação". Falta a confirmação na tela (PC2-03).
- **QR Code sem login:** o equipamento abre com "Abrir chamado" (nome, e-mail ou telefone e o problema). O QR inexistente responde 404 com "Etiqueta não encontrada".
- **Isolamento: 46 trocas de id, todas com o resultado esperado.**
  - Com a sessão do Colégio, abrir algo de outro cliente ou de outra empresa dá 404. Vale para a OS, o equipamento, a foto do equipamento, o documento e a ART do PMOC, o relatório mensal do contrato, o PDF do boleto, a foto da ocorrência e a resposta no chamado.
  - O chamado e a reclamação com local ou equipamento de outra empresa dão 400.
  - Com a sessão da Gelo Sul, abrir a OS, o chamado, a foto, o anexo da resposta, o PMOC ou o contrato da Polar dá 404. O chamado com local ou equipamento da Polar dá 400.
  - Para a Paula, o chamado do Carlos (mesmo cliente) dá 404 na página, na foto, no anexo e na resposta. O PMOC, o contrato, a foto do equipamento e o boleto dão 403.
  - Sem sessão, todas as APIs respondem 401.
  - A sessão do portal não abre o painel do escritório, e a API do escritório volta ao login.

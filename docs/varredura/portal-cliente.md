# Varredura do portal do cliente

Área: todas as telas do portal do cliente (`app/(portal)`, `components/portal`, `app/api/portal`) e o que o escritório usa para administrar o acesso (aba Portal da ficha do cliente). Fora daqui: páginas públicas (orçamento, aceite, relatório), app do técnico e o resto do escritório.

## 0. Como foi feita

- **Base:** master de 08/12/2026.
- **Banco local fictício** com a empresa demo "Polar Climatização" (`scripts/vendas/seed-demo.ts`).
- **Clientes:**
  - Clínica Vitta: um local, PMOC publicado.
  - Colégio Novo Horizonte: três locais (Matriz, Unidade Norte, Unidade Sul), equipamentos e OS em cada um.
  - Outra empresa ("Gelo Sul", com o cliente Mercado Sul), para a troca de ids entre empresas.
- **Contatos do portal:**
  - Ana (Clínica) e Carlos (Colégio): todas as permissões.
  - Paula (Colégio): só "Abrir chamados".
  - Rui (Colégio): acesso liberado pela tela do escritório durante a varredura.
  - Bruno (Mercado Sul): o contato da outra empresa.
- **Navegador:** Chromium a 1366x768 e a 390x844 (iPhone 13 emulado). Para cada tela foram conferidos:
  - erro no console;
  - rolagem horizontal;
  - texto com "(s)" ou "(a)";
  - emoji.
- **Filtros:** cada um provado pela contagem de linhas antes e depois. Por exemplo, em Equipamentos o local deu Matriz 5, Unidade Norte 4 e Unidade Sul 4, de 13.
- **Isolamento:** 37 trocas de id em páginas e APIs, com resultado esperado e obtido (seção 3).
- **Gravidade:**
  - **Alta:** grava errado ou mostra o que não devia.
  - **Média:** atrapalha ou faz perder tempo.
  - **Baixa:** polimento, inclusive texto em excesso.

## 1. Achados

| Código | Gravidade | Onde | Como reproduzir | Corrigido em |
|---|---|---|---|---|
| PC-01 | Alta | Abrir chamado | Cliente com mais de um local. Escolher só o equipamento e enviar: a OS é gravada sem local (o campo Local continua vazio, o servidor não completa). | #581 |
| PC-02 | Alta | `POST /api/portal/chamados` | Enviar o local Unidade Sul com um equipamento da Unidade Norte: o chamado é criado apontando dois locais. Um equipamento inativo também é aceito pelo id. | #581 |
| PC-03 | Média | Chamados, detalhe, Início, histórico do equipamento | Entrar como contato só com "Abrir chamados": ele vê as 19 OS do cliente, inclusive as que outras pessoas abriram e as do escritório. O próprio código diz que ele acompanha o que abre. | #581 |
| PC-04 | Média | Limite do chamado do portal | O limite contava 10 por hora por IP. Todo o escritório do cliente sai pelo mesmo IP: o 11º chamado do dia trava todo mundo ("Tente de novo em 56 min"). Envio recusado na validação também gastava a vez. | #581 |
| PC-05 | Média | Chamados | Escolher a aba Concluídos e pesquisar, abrir um chamado e voltar: a lista volta na primeira aba, sem a busca. | #581 |
| PC-06 | Média | Chamados a 390 | As abas rolam de lado sem indicação: "Visitas programadas" aparece cortada, Concluídos e Todos ficam fora da tela. | #581 |
| PC-07 | Média | Chamados | Cliente com três locais: não há como ver só os chamados de um local. | #581 |
| PC-08 | Baixa | Detalhe do chamado | A descrição começa com "[Vazando água]", que já é o título. O local aparece no subtítulo e de novo em Detalhes. | #581 |
| PC-09 | Baixa | Abrir chamado | O botão "Enviar chamado" usa cor própria, fora do botão primário do sistema. No celular, ele não ocupa a largura como os outros formulários do portal. | #581 |
| PC-10 | Baixa | Chamados | A lista mostra as 200 OS mais recentes e não avisa quando corta. | #581 |
| PC-11 | Baixa | Equipamentos | Contador "13 equipamento(s)". | #583 |
| PC-12 | Baixa | Equipamentos a 1366 | Com filtro, o contador aparece duas vezes (na barra e no rodapé). | #583 |
| PC-13 | Baixa | Equipamentos | Com todos os equipamentos na mesma situação, aparece um único atalho "13 Em dia", igual ao total, e ele não filtra nada. | #583 |
| PC-14 | Baixa | Detalhe do equipamento | O bloco "Ocorrências do PMOC" aparece vazio para cliente sem PMOC. | #583 |
| PC-15 | Baixa | Documentos | "Contrato CT-41 vence em 12 dia(s)." | PR Documentos, Agenda e Faturas |
| PC-16 | Média | Documentos, Relatórios | A linha mostra "REL-906 · Relatório de Manutenção / novembro/2026", sem o serviço e o local. Não há filtro, e a lista para em 100 sem aviso. | PR Documentos, Agenda e Faturas |
| PC-17 | Média | Agenda | Cada visita traz o técnico com todas as especialidades, separadas por travessão. A atrasada diz "era 12/11 — a reagendar". É texto demais para quem quer saber quando o técnico vem. | PR Documentos, Agenda e Faturas |
| PC-18 | Média | Agenda e Início | "Próximas visitas" é uma lista no Início (só visitas programadas, com hora) e outra na Agenda (mistura chamados, deixa de fora a visita em execução, sem hora). | Proposta do painel |
| PC-19 | Média | Agenda e Documentos | Cliente com três locais: não há filtro de local. | PR Documentos, Agenda e Faturas |
| PC-20 | Baixa | Faturas | O portal chama de Fatura, mas o botão diz "Aprovar esta medição" e "Aprovar medição". | PR Documentos, Agenda e Faturas |
| PC-21 | Média | Definir senha (link do e-mail) | Abrir `/portal/definir-senha` com link vencido ou inválido: o formulário aparece e o erro só vem depois de digitar e enviar as duas senhas. | PR Acesso |
| PC-22 | Baixa | Convite (mensagem do escritório) | A mensagem de acesso começa com "Prezado(a)". | PR Acesso |
| PC-23 | Baixa | Escritório, ficha do cliente, aba Portal | O mesmo contato aparece como "Aguardando 1º acesso" por fora e "Acesso ativo" por dentro. O último acesso não aparece. | PR Acesso |
| PC-24 | Baixa | Agenda | As listas param em 50 (próximas e atrasadas) e 30 (histórico) sem aviso. | PR Documentos, Agenda e Faturas |
| PC-25 | Baixa | Início | O subtítulo repete o nome do cliente, que já está no topo. | Proposta do painel |
| PC-26 | Média | Equipamentos | Filtrar por local e pesquisar, abrir um equipamento e voltar: os filtros somem. | #583 |

## 2. Observações (sem correção aqui)

- **O1:** a página pública de confirmação do serviço mostra a marca Frivo no topo. A página pública é de outra sessão.
- **O2:** não existe tela de Avisos no portal. Os avisos saem por e-mail e WhatsApp, pela preferência de cada contato (Ordens, Orçamentos, Financeiro), e não por local. O "A caminho" do técnico aparece na linha do tempo do chamado. Fica para a proposta de acessos por local.
- **O3:** o contato só com "Abrir chamados" continua vendo as confirmações de serviço pendentes do cliente inteiro. É de propósito: quando a empresa exige a confirmação antes de um chamado novo, a trava vale para o cliente todo, e esconder a pendência deixaria a pessoa travada sem saber por quê. A proposta de acessos por local decide isso.
- **O4:** os chamados abertos antes da correção do PC-01 continuam sem local (no banco de teste, CHM-2 e CHM-4). Não há UPDATE: o escritório completa na OS, se quiser.

## 3. O que foi conferido e está certo

- **Telas:** as 10 telas e os detalhes, para os três contatos do Colégio e da Clínica, nas duas larguras. Todas responderam 200, sem erro no console, sem rolagem horizontal e sem emoji.
- **Filtros:**
  - Chamados, abas: 2, 2, 10 e 14 linhas.
  - Chamados, busca: "Norte" deu 5, "OS-1232" deu 1, e "zzz" mostrou a lista vazia com Limpar.
  - Equipamentos: local (5, 4, 4), tipo (Piso-teto 2, Split 11), busca e "agrupar por local" (3 grupos).
- **Isolamento.** Com sessão do Colégio, abrir a OS, o equipamento, o documento do PMOC, a ART, o relatório mensal do contrato, a foto do equipamento ou o anexo do pedido de outro cliente ou de outra empresa dá:
  - 404 em todos;
  - 400 no chamado com local ou equipamento alheio;
  - o painel do escritório com a sessão do portal volta ao login do escritório;
  - a API do escritório responde 401.
- **Sem sessão ou sem permissão:**
  - Sem sessão: 401 nas APIs e o login nas páginas.
  - Paula (só "Abrir chamados"): 403 no PMOC, no relatório do contrato e na foto do equipamento; "Sem permissão" na página do equipamento.
- **Acesso:**
  - O escritório libera o acesso e a senha provisória aparece uma vez.
  - O primeiro acesso exige a troca de senha: as outras páginas voltam para a troca, e as APIs respondem 403 até trocar.
  - Senha errada mantém o e-mail digitado.
  - "Esqueci a senha" responde igual para e-mail com ou sem cadastro.
  - Sair encerra a sessão.
- **Fluxos:**
  - Chamado com foto e local grava a OS com local, anexo e quem abriu, e a foto aparece no detalhe.
  - O orçamento abre em nova aba.
  - A confirmação do serviço tem "Voltar ao portal".
  - O relatório abre.
  - O PDF mensal do contrato baixa ("Contrato CT-41 - relatorio 2026-11.pdf").
  - O documento do PMOC abre para o dono.

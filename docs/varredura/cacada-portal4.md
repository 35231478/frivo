# Caçada de defeitos: Portal do cliente, 4ª volta (22/12/2026)

Varredura do portal do cliente em `origin/master`: sessão, permissões do contato, isolamento entre clientes e empresas,
totais, ações, datas, módulos e 390px. Não houve vazamento entre empresas nem entre clientes: todas as rotas e páginas
filtram pela empresa E pelo cliente da sessão, e trocar o id dá 404.

Os prints antes e depois, em 1440 e 390, estão em `docs/varredura/prints/cacada-portal4/` (base de QA, dados fictícios).

## Corrigidos

### P4-1. Contato sem "Aprovar faturas" aprovava a fatura e a medição de obra
- **Reproduzir:** contato com "Ver financeiro" e "Ver valores", sem "Aprovar faturas". Em Faturas, "Ver a fatura" abre `/medicao/<token>/imprimir`. Tirando `/imprimir` do endereço, a página mostra "Aprovar fatura"; nome, CPF e assinatura aprovavam a fatura, que virava conta a receber. Na obra, o mesmo tirando `/pdf` do link da medição (aprovava ou recusava).
- **Causa:** as rotas públicas de aprovação (`/api/publico/medicoes/[token]/aprovar`, `/api/publico/obras/medicoes/[token]/aprovar` e `/recusar`) aceitam só o token, que é o link do e-mail, e o portal entrega o token também a quem não aprova.
- **Correção:** com a sessão do portal do MESMO cliente aberta no navegador, a aprovação e a recusa pelo link seguem a permissão do contato (`lib/portal/aprovar-pelo-portal-server.ts`): 403 "Sem permissão para aprovar faturas." Sem sessão do portal (o link do e-mail), continua como sempre; a sessão de outro cliente não muda nada.
- **Fica de fora:** quem copia o endereço para outro navegador, sem a sessão do portal, ainda aprova, como qualquer pessoa com o link do e-mail. Recomendação: o portal servir a impressão e o PDF por rota própria (`/api/portal/...` por id, com a sessão), sem expor o token a quem não aprova.
- **Teste:** `cacada-portal4-aprovar-pg` (4 casos). Os dois de 403 falham sem a correção.
- **Prints:** `antes-` e `depois-fatura-aprovar-sem-permissao-{1440,390}.png`.

### P4-2. Reativar o contato devolvia o acesso ao portal sem conferir o limite e o Administrador único
- **Reproduzir:** inativar o contato A, que é Administrador do portal (inativo, ele não ocupa vaga nem conta como Administrador). Liberar B como Administrador. Reativar A: o cliente ficava com dois Administradores, os dois podendo gerir Pessoas. O mesmo caminho estourava o limite de acessos, e devolvia o acesso a um e-mail que já era o login de outro contato.
- **Correção:** `PATCH /api/clientes/[id]/contatos/[contatoId]` com `{ ativo: true }`: se o acesso não cabe (outro Administrador, limite cheio ou e-mail em uso), o contato volta sem o acesso (como no "Revogar") e a tela avisa "Contato reativado sem o acesso ao portal: …. Libere o acesso de novo pela aba Portal, se precisar." Cabendo, volta como estava. O aviso aparece na própria janela de reativar, como o "concluiu em parte" dos outros cadastros (`InativarRegistro`); a lista se atualiza ao fechar.
- **Teste:** `portal-acessos-escritorio-pg` › "caçada P4-2…". Falha sem a correção.
- **Prints:** `antes-` e `depois-reativar-contato-administrador-{1440,390}.png`.

### P4-3. Módulo Portal desligado só valia no layout
- **Reproduzir:** o contato está com o portal aberto. A empresa desliga o módulo Portal (Loja de Módulos). O contato clica no menu (Faturas, Chamados, Documentos) e continua vendo os dados: na navegação pelo menu, o Next não roda de novo o layout, que era o único que conferia. As APIs já respondiam 403.
- **Correção:** `requirePortalSession` (usada por todas as páginas do portal) confere o módulo e manda para `/portal/indisponivel`, com a mensagem de sempre e o "Sair". Religado, essa página volta ao Início.
- **Teste:** `modulos-portal-pg` › "caçada P4-3…". Falha sem a correção.
- **Prints:** `antes-` e `depois-portal-desligado-navegando-{1440,390}.png`.

### P4-4. Chamado do portal aberto em local inativo
- **Reproduzir:** `POST /api/portal/chamados` com o `unidadeId` de um local inativo do cliente, ou com um equipamento desse local. A OS nascia no local inativo. O local padrão do Usuário de local pode ter sido inativado depois, e a tela de novo chamado listava os equipamentos dos locais inativos.
- **Correção:** a API só aceita local ativo (também pelo equipamento) e a tela lista só os equipamentos dos locais ativos.
- **Teste:** `portal-cerca-local-pg` › "caçada P4-4…". Falha sem a correção.
- **Prints:** sem print (a tela já não oferecia o local inativo; a prova é a resposta da rota).

## Registrado, sem correção

Os arquivos destes estão em PRs abertos de outras sessões (#1387, #1385, #1375, #1368, #1381, #1358, #1353). A sessão do Portal foi avisada.

- **"Ver valores" desligado, valores pelo link:** quem aprova e não tem "Ver valores" abre a página de aprovação da fatura, que mostra os totais. Na obra, a linha da medição sempre leva ao boletim ou ao PDF com valores. Recomendação: sem "Ver valores", não gerar link para documento com valores, ou a página pública esconder os valores com a sessão do portal sem a permissão.
- **Documentos:** a "Fatura de mês/ano" (`MEDICAO_COMPLETA`) aponta para `/relatorio/os/<token>`, que monta o relatório de serviço da OS, não a medição completa (a rota antiga `/relatorio/<token>` é que a mantém). A mesma lista traz relatórios de OS cancelada.
- **Início › "Contrato vencendo"** aparece para quem não tem "Ver documentos".
- **Início › orçamentos:** pega os 20 enviados mais antigos e só depois tira os vencidos. Com 20 ou mais vencidos ainda como ENVIADO, os válidos somem de "Precisa de você".
- **Faturas › Pagamentos:** o recebimento parcial não aparece em lugar nenhum (o saldo em aberto já desconta, corretamente).
- **Login em empresa inativa:** o login parecia aceito e voltava ao login sem mensagem. Já corrigido no #1377 (PC3-2).
- **Suspeitas (não comprovadas):** corrida no convite de Pessoas, no pedido de compra e no limite de acessos (não são atômicos); Administrador do portal que reenvia o convite de um Usuário de local criado pela empresa recebe o link de criar a senha dele; Documentos ignora o escopo de "Ver OS"; o PDF do boleto exige só "Ver boletos"; valor do orçamento no Início para o Usuário de local (a aba Orçamentos esconde).

## Sem defeito (conferido)

- **Isolamento:** todas as rotas `/api/portal/*` e as páginas filtram por empresa e cliente da sessão; ids trocados dão 404 (boletos, notas, laudos, PMOC, relatório do contrato, comentários, anexos, fotos, obra, pedido, Pessoas).
- **Usuário de local:** o escopo do local vale em OS, equipamentos, PMOC, laudos, contratos, obras, ocorrências, orçamentos, chamado e reclamação.
- **Sessão:** revogar, bloquear, inativar, trocar a senha e "Sair" derrubam a sessão na leitura seguinte; a troca de senha obrigatória bloqueia as APIs.
- **Convite e recuperação:** links de uso único, presos ao e-mail; a resposta pública é sempre a mesma.
- **Totais:** só A_RECEBER e ATRASADO; o saldo é o valor menos o recebido; boleto pago ou cancelado não é oferecido.
- **Datas:** o vencimento não aparece um dia antes, e "vencido" só depois do dia.
- **Duplo clique:** os formulários desabilitam o botão e a aprovação da medição é atômica.
- **390px:** tabelas com versão em cartões.

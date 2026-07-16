# loja-node

Estrutura inicial de uma API Node.js para gestão de loja.

## Estrutura

- src/config/db.js: configuração do pool do MariaDB
- src/middleware/auth.js: middleware de autenticação via JWT
- src/routes: endpoints de autenticação e domínio
- src/utils/pagination.js: helper para paginação

## Como iniciar

1. Instale as dependências com `npm install`
2. Ajuste as variáveis no arquivo `.env`
3. Rode `npm start`

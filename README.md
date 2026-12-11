# MTPrev Digital — Frontend

Portal em Next.js com App Router e Material UI. O tema acompanha a paleta do MTPrev e as classes do Tailwind cuidam dos layouts e dos estilos específicos das telas.

## Desenvolvimento local

Com Node.js 24:

```bash
npm ci
npm run dev
```

Abra `http://localhost:5173`. O Next.js encaminha `/api` para `http://127.0.0.1:8000`. Para usar outra API, copie `.env.example` para `.env` e configure `API_UPSTREAM` com a origem da API, por exemplo `https://api.exemplo.edu.br`.

## Docker

```bash
docker compose up --build -d
```

Abra `http://localhost:8080`. O Next.js encaminha `/api` para a API publicada na porta 8000 do host. Para usar outra origem acessível pelo contêiner, defina `API_UPSTREAM` no `.env` e execute `docker compose up -d` para aplicar a alteração.

`NEXT_PUBLIC_URL_PUBLICA` é opcional e define o endereço usado pelo QR Code de cadastro. O valor é incorporado durante o build. No Docker, execute `docker compose up --build -d` após alterá-lo.

## Testes

```bash
npm test
npm run typecheck
npm run build
```

`npm run build` produz o build de produção. Execute `npm start` para servi-lo em `http://localhost:3000`. As chamadas de dados e os cookies de sessão passam pela mesma origem do portal, usando `/api/v1`.

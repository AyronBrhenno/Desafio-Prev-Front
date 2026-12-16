/** @type {import("next").NextConfig} */
const config = {
  allowedDevOrigins: ["127.0.0.1"],
  async redirects() {
    return [
      { source: "/simulador", destination: "/servicos", permanent: false },
      { source: "/painel", destination: "/painel/dashboard", permanent: false },
      { source: "/painel/fila", destination: "/painel/solicitacoes", permanent: false },
      { source: "/painel/fila/:id", destination: "/painel/solicitacoes/:id", permanent: false },
      { source: "/painel/revisao", destination: "/painel/aprovacoes", permanent: false },
      { source: "/painel/revisao/:id", destination: "/painel/solicitacoes/:id", permanent: false },
    ];
  },
};

export default config;

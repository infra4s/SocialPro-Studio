// Gera HTML estático das páginas legais (privacidade, termos, exclusão de dados) depois do
// `vite build`, para que robôs sem JavaScript (como o da Meta na análise do app) leiam o conteúdo.
// O app continua sendo uma SPA: ao carregar o JS, o React substitui o HTML pré-renderizado.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createServer } from "vite";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";

const pages = [
  { route: "/privacidade", module: "/src/pages/privacidade.tsx", title: "Política de Privacidade" },
  { route: "/termos", module: "/src/pages/termos.tsx", title: "Termos de Serviço" },
  { route: "/exclusao-de-dados", module: "/src/pages/exclusao-de-dados.tsx", title: "Exclusão de Dados" },
];

const vite = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
try {
  const shell = await readFile("dist/index.html", "utf8");

  for (const p of pages) {
    const { default: Page } = await vite.ssrLoadModule(p.module);
    const body = renderToStaticMarkup(
      React.createElement(MemoryRouter, { initialEntries: [p.route] }, React.createElement(Page)),
    );
    const title = `${p.title} — 4Scale Social`;
    const html = shell
      .replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`)
      .replace(/(<meta property="og:title" content=")[^"]*"/, `$1${title}"`)
      .replace('<div id="root"></div>', `<div id="root">${body}</div>`);
    if (html === shell || !html.includes(body)) throw new Error(`Falha ao injetar ${p.route}`);
    const dir = `dist${p.route}`;
    await mkdir(dir, { recursive: true });
    await writeFile(`${dir}/index.html`, html);
    console.log(`prerender: ${p.route} (${body.length} bytes)`);
  }
} finally {
  await vite.close();
}

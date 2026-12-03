import type { AppProps } from "next/app";
import type { CommandPostItem } from "@/lib/blog";

import { ThemeProvider as NextThemesProvider } from "next-themes";

import { SiteShell } from "@/layouts/default";
import { Head } from "@/layouts/head";

import "@/styles/globals.css";

type PageShellProps = {
  title?: string;
  description?: string;
  commandPosts?: CommandPostItem[];
};

export default function App({ Component, pageProps }: AppProps) {
  const shell = pageProps as PageShellProps;

  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="dark"
      enableSystem={false}
      storageKey="ttawdtt-theme-dark"
    >
      <Head description={shell.description} title={shell.title} />
      <SiteShell commandPosts={shell.commandPosts}>
        <Component {...pageProps} />
      </SiteShell>
    </NextThemesProvider>
  );
}

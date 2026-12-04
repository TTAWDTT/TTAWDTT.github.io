import { Html, Head, Main, NextScript } from "next/document";

export default function Document() {
  return (
    <Html suppressHydrationWarning data-scroll-behavior="smooth" lang="zh-CN">
      <Head>
        <link
          as="font"
          crossOrigin="anonymous"
          href="/fonts/lxgw-wenkai-ui.woff2"
          rel="preload"
          type="font/woff2"
        />
        <link
          as="font"
          crossOrigin="anonymous"
          href="/fonts/plus-jakarta-sans-normal.woff2"
          rel="preload"
          type="font/woff2"
        />
        <link as="image" href="/scenes/snowfall-forest.jpg" rel="preload" />
      </Head>
      <body className="antialiased">
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}

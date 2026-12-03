import React from "react";
import NextHead from "next/head";

import { siteConfig } from "@/config/site";

type HeadProps = {
  title?: string;
  description?: string;
};

export const Head = ({ title, description }: HeadProps) => {
  const pageTitle = title ? `${title} · ${siteConfig.name}` : siteConfig.name;
  const pageDescription = description || siteConfig.description;

  return (
    <NextHead>
      <title>{pageTitle}</title>
      <meta key="title" content={pageTitle} property="og:title" />
      <meta content={pageDescription} property="og:description" />
      <meta content={pageDescription} name="description" />
      <meta
        key="viewport"
        content="viewport-fit=cover, width=device-width, initial-scale=1.0"
        name="viewport"
      />
      <link href="/favicon.ico" rel="icon" sizes="any" />
      <link href="/logo.png" rel="icon" type="image/png" />
      <link href="/logo.png" rel="apple-touch-icon" />
    </NextHead>
  );
};

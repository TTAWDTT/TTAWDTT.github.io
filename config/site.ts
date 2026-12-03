export type NavKey = "about" | "blogs" | "papers";

export type NavItem = {
  key: NavKey;
  label: string;
  href: string;
};

export type SiteConfig = typeof siteConfig;

export const siteConfig = {
  name: "Zhen Luo",
  author: "Zhen Luo",
  quote: "在文字里缓慢校准自己。",
  description:
    "Zhen Luo, AI Agents, Representation Learning, and Weather Prediction.",
  navItems: [
    {
      key: "about",
      label: "About",
      href: "/about",
    },
    {
      key: "blogs",
      label: "Blogs",
      href: "/blog",
    },
    {
      key: "papers",
      label: "Papers",
      href: "/papers",
    },
  ] as const satisfies readonly NavItem[],
  links: {
    github: "https://github.com/TTAWDTT",
    repo: "https://github.com/TTAWDTT/TTAWDTT.github.io",
    cnop: "https://github.com/TTAWDTT/CNOP",
    email: "mailto:luoz061114@gmail.com",
  },
};
